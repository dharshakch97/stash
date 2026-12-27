import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { APPS, safeName, type AppId, type Library, type Video } from '../shared/types.ts';
import { FFMPEG, FFPROBE, ROOT, THUMBS } from './config.ts';
import { db } from './db.ts';

const run = promisify(execFile);

const VIDEO_TYPES = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv']);
const AUDIO_TYPES = new Set(['.m4a', '.mp3', '.opus', '.ogg', '.aac', '.wav']);

export class UserError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export interface VideoRow {
  id: number; path: string; inode: string; size: number; missing: number; saved_at: string;
  source_url: string | null; original_title: string | null; duration: number | null;
  width: number | null; height: number | null; probed: number; note: string; position: number;
}

const appInfo = (id: string) => {
  const app = APPS.find((a) => a.id === id);
  if (!app) throw new UserError('That app is not supported.');
  return app;
};

/** The folder on disk for an app's subfolder. Refuses anything that could point elsewhere. */
export function folderPath(app: string, folder: string): string {
  const info = appInfo(app);
  if (!folder || safeName(folder) !== folder.normalize('NFC')) throw new UserError('That folder name cannot be used.');
  return path.join(ROOT, info.name, folder);
}

export function ensureDefaults() {
  for (const app of APPS) for (const f of app.defaults) fs.mkdirSync(path.join(ROOT, app.name, f), { recursive: true });
}

/** A path in the folder that is not taken: "name.mp4", then "name (2).mp4". */
export function freePath(dir: string, name: string, ext: string): string {
  for (let n = 1; ; n++) {
    const p = path.join(dir, n === 1 ? name + ext : `${name} (${n})${ext}`);
    if (!fs.existsSync(p)) return p;
  }
}

function listDirs(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
  } catch { return []; }
}

/** Brings the database in line with the files that are really there. */
export function scan(): Library {
  if (!fs.existsSync(ROOT)) throw new UserError(`The Stash folder is missing: ${ROOT}`, 503);
  ensureDefaults();

  const rows = db.prepare('SELECT * FROM videos').all() as unknown as VideoRow[];
  const byPath = new Map(rows.map((r) => [r.path, r]));
  const found = new Map<string, { inode: string; size: number; time: Date }>();
  const apps: Library['apps'] = [];

  for (const app of APPS) {
    const base = path.join(ROOT, app.name);
    const names = listDirs(base);
    const custom = names.filter((n) => !app.defaults.includes(n)).sort((a, b) => a.localeCompare(b));
    apps.push({ id: app.id, folders: [...app.defaults.map((name) => ({ name, isDefault: true })), ...custom.map((name) => ({ name, isDefault: false }))] });
    for (const folder of names) {
      for (const e of fs.readdirSync(path.join(base, folder), { withFileTypes: true })) {
        const ext = path.extname(e.name).toLowerCase();
        if (!e.isFile() || e.name.startsWith('.') || !(VIDEO_TYPES.has(ext) || AUDIO_TYPES.has(ext))) continue;
        const rel = path.join(app.name, folder, e.name);
        const st = fs.statSync(path.join(ROOT, rel), { bigint: true });
        found.set(rel, { inode: String(st.ino), size: Number(st.size), time: st.birthtimeMs > 0n ? st.birthtime : st.mtime });
      }
    }
  }

  // A file that moved or was renamed outside the app keeps its inode, so its notes can follow it.
  const lost = new Map(rows.filter((r) => !found.has(r.path)).map((r) => [r.inode, r]));
  db.exec('BEGIN');
  try {
    for (const [rel, f] of found) {
      const known = byPath.get(rel);
      if (known) {
        if (known.missing || known.inode !== f.inode || known.size !== f.size) {
          db.prepare('UPDATE videos SET missing = 0, inode = ?, size = ?, probed = 0 WHERE id = ?').run(f.inode, f.size, known.id);
        }
        continue;
      }
      const moved = lost.get(f.inode);
      if (moved && moved.size === f.size) {
        db.prepare('UPDATE videos SET path = ?, missing = 0 WHERE id = ?').run(rel, moved.id);
        lost.delete(f.inode);
      } else {
        db.prepare('INSERT INTO videos (path, inode, size, saved_at) VALUES (?, ?, ?, ?)').run(rel, f.inode, f.size, f.time.toISOString());
      }
    }
    for (const r of lost.values()) if (!r.missing) db.prepare('UPDATE videos SET missing = 1 WHERE id = ?').run(r.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  void probeNew();

  const live = db.prepare('SELECT * FROM videos WHERE missing = 0 ORDER BY saved_at DESC, id DESC').all() as unknown as VideoRow[];
  return { root: ROOT, apps, videos: live.map(toVideo) };
}

export function toVideo(r: VideoRow): Video {
  const [appName, folder, file] = r.path.split(path.sep);
  const ext = path.extname(file);
  const isAudio = AUDIO_TYPES.has(ext.toLowerCase());
  const lines = r.width && r.height ? Math.min(r.width, r.height) : null;
  return {
    id: r.id, app: APPS.find((a) => a.name === appName)!.id, folder, file, path: r.path,
    title: file.slice(0, -ext.length), type: ext.slice(1).toUpperCase(), isAudio,
    quality: isAudio ? 'Audio only' : lines ? `${lines}p` : '',
    size: r.size, duration: r.duration, savedAt: r.saved_at, sourceUrl: r.source_url,
    originalTitle: r.original_title, note: r.note, position: r.position,
  };
}

export function getRow(id: number): VideoRow {
  const row = db.prepare('SELECT * FROM videos WHERE id = ? AND missing = 0').get(id) as unknown as VideoRow | undefined;
  if (!row || !fs.existsSync(path.join(ROOT, row.path))) throw new UserError('That video is no longer in the folder.', 404);
  return row;
}

export const fullPath = (row: VideoRow) => path.join(ROOT, row.path);

// ---------- length and quality, read in the background ----------
let probing: Promise<void> | null = null;
export function probeNew(): Promise<void> {
  return (probing ??= (async () => {
    for (;;) {
      const row = db.prepare('SELECT * FROM videos WHERE probed = 0 AND missing = 0 LIMIT 1').get() as unknown as VideoRow | undefined;
      if (!row) return;
      let duration: number | null = null, width: number | null = null, height: number | null = null;
      try {
        const { stdout } = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'format=duration:stream=width,height', '-of', 'json', path.join(ROOT, row.path)], { timeout: 30_000 });
        const info = JSON.parse(stdout);
        duration = Number(info.format?.duration) || null;
        width = info.streams?.[0]?.width ?? null;
        height = info.streams?.[0]?.height ?? null;
      } catch { /* unreadable file or no ffprobe: show it without these details */ }
      db.prepare('UPDATE videos SET probed = 1, duration = ?, width = ?, height = ? WHERE id = ?').run(duration, width, height, row.id);
    }
  })().finally(() => { probing = null; }));
}

// ---------- thumbnails, made once when first shown ----------
const making = new Map<string, Promise<string | null>>();
export function thumbnail(row: VideoRow): Promise<string | null> {
  const out = path.join(THUMBS, `${row.id}-${row.size}.jpg`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (AUDIO_TYPES.has(path.extname(row.path).toLowerCase())) return Promise.resolve(null);
  let job = making.get(out);
  if (!job) {
    const at = Math.min(5, (row.duration ?? 0) * 0.2);
    const part = `${out}.part.jpg`;
    job = run(FFMPEG, ['-y', '-v', 'error', '-ss', String(at), '-i', fullPath(row), '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', part], { timeout: 30_000 })
      .then(() => { fs.renameSync(part, out); return out; })
      .catch(() => null)
      .finally(() => making.delete(out));
    making.set(out, job);
  }
  return job;
}

// ---------- changes ----------
export function updateVideo(id: number, patch: { title?: string; folder?: string; note?: string; position?: number }): Video {
  const row = getRow(id);
  const video = toVideo(row);
  const title = patch.title === undefined ? video.title : safeName(patch.title);
  if (!title) throw new UserError('Give the video a name.');
  const folder = patch.folder ?? video.folder;
  if (title !== video.title || folder !== video.folder) {
    const dir = folderPath(video.app, folder);
    if (!fs.existsSync(dir)) throw new UserError('That subfolder does not exist.', 404);
    const ext = path.extname(row.path);
    const from = fullPath(row);
    const wanted = path.join(dir, title + ext);
    // On a Mac "Name" and "name" are the same file, so changing only capitals is not a clash.
    const sameFile = fs.existsSync(wanted) && fs.statSync(wanted).ino === fs.statSync(from).ino;
    const to = sameFile ? wanted : freePath(dir, title, ext);
    fs.renameSync(from, to);
    const rel = path.relative(ROOT, to);
    db.prepare('DELETE FROM videos WHERE path = ? AND id <> ?').run(rel, id);
    db.prepare('UPDATE videos SET path = ? WHERE id = ?').run(rel, id);
  }
  if (patch.note !== undefined) db.prepare('UPDATE videos SET note = ? WHERE id = ?').run(patch.note, id);
  if (patch.position !== undefined) db.prepare('UPDATE videos SET position = ? WHERE id = ?').run(patch.position, id);
  return toVideo(getRow(id));
}

export function deleteVideo(id: number) {
  const row = getRow(id);
  fs.rmSync(fullPath(row));
  fs.rmSync(path.join(THUMBS, `${row.id}-${row.size}.jpg`), { force: true });
  db.prepare('DELETE FROM videos WHERE id = ?').run(id);
}

export function createFolder(app: AppId, raw: string): string {
  const name = safeName(raw);
  if (!name) throw new UserError('Give the subfolder a name.');
  const dir = folderPath(app, name);
  if (fs.existsSync(dir)) throw new UserError(`${appInfo(app).name} already has a subfolder called ${name}.`, 409);
  fs.mkdirSync(dir, { recursive: true });
  return name;
}

export function renameFolder(app: AppId, from: string, raw: string): string {
  const info = appInfo(app);
  if (info.defaults.includes(from)) throw new UserError('This subfolder is used for new videos, so its name stays the same.');
  const src = folderPath(app, from);
  if (!fs.existsSync(src)) throw new UserError('That subfolder does not exist.', 404);
  const name = safeName(raw);
  if (!name) throw new UserError('Give the subfolder a name.');
  const dst = folderPath(app, name);
  if (fs.existsSync(dst) && fs.statSync(dst).ino !== fs.statSync(src).ino) throw new UserError(`${info.name} already has a subfolder called ${name}.`, 409);
  fs.renameSync(src, dst);
  db.prepare('UPDATE jobs SET folder = ? WHERE app = ? AND folder = ?').run(name, app, from);
  scan(); // files kept their inodes, so notes follow them
  return name;
}

export function deleteFolder(app: AppId, name: string) {
  const info = appInfo(app);
  if (info.defaults.includes(name)) throw new UserError('This subfolder is used for new videos, so it stays.');
  const dir = folderPath(app, name);
  if (!fs.existsSync(dir)) throw new UserError('That subfolder does not exist.', 404);
  const left = fs.readdirSync(dir).filter((f) => f !== '.DS_Store');
  if (left.length) throw new UserError('Move or delete the files in this subfolder first.', 409);
  fs.rmSync(path.join(dir, '.DS_Store'), { force: true });
  fs.rmdirSync(dir);
}

/** Registers a finished download so it keeps its source link. */
export function addSaved(file: string, info: { url: string; originalTitle: string | null }): number {
  const rel = path.relative(ROOT, file);
  const st = fs.statSync(file, { bigint: true });
  db.prepare('DELETE FROM videos WHERE path = ?').run(rel);
  const r = db.prepare('INSERT INTO videos (path, inode, size, saved_at, source_url, original_title) VALUES (?, ?, ?, ?, ?, ?)')
    .run(rel, String(st.ino), Number(st.size), new Date().toISOString(), info.url, info.originalTitle);
  void probeNew();
  return Number(r.lastInsertRowid);
}
