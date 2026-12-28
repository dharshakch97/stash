import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { explain, formatArgs, matchLink, percentOf, readInfo, safeName, type AppId, type Job, type JobStatus, type Preview } from '@stash/shared';
import { IN_DOCKER, TEMP, YTDLP } from './config.ts';
import { db, getSettings } from './db.ts';
import { addSaved, folderPath, freePath, UserError } from './library.ts';

export const BROWSERS = ['chrome', 'safari', 'firefox', 'brave', 'edge'];

function commonArgs(app: AppId): string[] {
  const args = ['--ignore-config', '--no-playlist', '--playlist-items', '1', '--js-runtimes', `node:${process.execPath}`];
  const { loginFrom } = getSettings();
  // YouTube works without a login, and using one there risks the account for nothing.
  if (!IN_DOCKER && app !== 'youtube' && BROWSERS.includes(loginFrom)) args.push('--cookies-from-browser', loginFrom);
  return args;
}

const loginHelp = IN_DOCKER
  ? 'This post needs a login, which does not work in Docker. Stop Docker and use npm start instead.'
  : 'This post needs a login. Choose a browser you are logged in with on your profile page, then try again.';

const notFound = (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? 'yt-dlp is not installed. In Terminal, run: brew install yt-dlp ffmpeg' : e.message);

// ---------- preview ----------
const previews = new Map<string, Preview & { thumbUrl: string | null }>();

export function getPreview(id: string) {
  const p = previews.get(id);
  if (!p) throw new UserError('That preview has expired. Paste the link again.', 404);
  return p;
}

export async function preview(raw: string): Promise<Preview> {
  const link = matchLink(raw);
  if (!link.ok) throw new UserError(link.reason);
  const info = await new Promise<any>((resolve, reject) => {
    const child = spawn(YTDLP, [...commonArgs(link.app), '-J', '--', link.url], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.on('error', (e) => reject(new UserError(notFound(e), 503)));
    child.on('close', (code) => {
      if (code !== 0) return reject(new UserError(explain(err, link.app, loginHelp), 422));
      try { resolve(JSON.parse(out)); } catch { reject(new UserError('The site sent back something unexpected.', 502)); }
    });
  });
  let found;
  try { found = readInfo(info, link); } catch (e) { throw new UserError((e as Error).message, 422); }
  const saved = db.prepare('SELECT id, path FROM videos WHERE source_url = ? AND missing = 0').get(link.url) as { id: number; path: string } | undefined;
  const p = {
    id: crypto.randomUUID(), url: link.url, app: link.app, ...found,
    hasThumbnail: found.thumbUrl !== null,
    alreadySaved: saved ? { id: saved.id, title: path.parse(saved.path).name } : null,
  };
  previews.set(p.id, p);
  if (previews.size > 30) previews.delete(previews.keys().next().value!);
  const { thumbUrl: _, ...rest } = p;
  return rest;
}

// ---------- queue, one download at a time ----------
interface JobRow { id: number; url: string; app: AppId; folder: string; name: string; original_title: string | null; quality: string; status: JobStatus; progress: number; error: string | null; video_id: number | null }

let current: { id: number; child: ChildProcess } | null = null;

const getJob = (id: number) => db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as unknown as JobRow | undefined;
const setJob = (id: number, status: JobStatus, progress: number, error: string | null = null, videoId: number | null = null) =>
  db.prepare('UPDATE jobs SET status = ?, progress = ?, error = ?, video_id = ? WHERE id = ?').run(status, progress, error, videoId, id);
const toJob = (r: JobRow): Job => ({ id: r.id, app: r.app, folder: r.folder, name: r.name, status: r.status, progress: r.progress, error: r.error, videoId: r.video_id });

export const listJobs = () => (db.prepare('SELECT * FROM jobs ORDER BY id DESC LIMIT 50').all() as unknown as JobRow[]).map(toJob);

export function addJob(previewId: string, rawName: string, quality: string, folder: string): Job {
  const p = getPreview(previewId);
  if (!p.qualities.some((q) => q.id === quality)) throw new UserError('Choose a quality from the list.');
  if (!fs.existsSync(folderPath(p.app, folder))) throw new UserError('That subfolder does not exist.', 404);
  const r = db.prepare('INSERT INTO jobs (url, app, folder, name, original_title, quality) VALUES (?, ?, ?, ?, ?, ?)')
    .run(p.url, p.app, folder, safeName(rawName, p.title), p.title, quality);
  next();
  return toJob(getJob(Number(r.lastInsertRowid))!);
}

export function retryJob(id: number) {
  const j = getJob(id);
  if (!j || !['failed', 'cancelled'].includes(j.status)) throw new UserError('Only a stopped download can be tried again.', 409);
  setJob(id, 'queued', 0);
  next();
}

/** Stops a running or waiting download, or clears a finished one from the list. */
export function removeJob(id: number) {
  const j = getJob(id);
  if (!j) return;
  db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
  if (current?.id === id) stop(current.child);
}

// yt-dlp starts ffmpeg, so stop the whole group rather than just yt-dlp.
function stop(child: ChildProcess) {
  try { process.kill(-child.pid!, 'SIGTERM'); } catch { child.kill(); }
}

export function startQueue() {
  fs.rmSync(TEMP, { recursive: true, force: true });
  fs.mkdirSync(TEMP, { recursive: true });
  db.exec("UPDATE jobs SET status = 'queued', progress = 0 WHERE status IN ('downloading', 'finishing'); DELETE FROM jobs WHERE status = 'done'");
  next();
}
export const stopQueue = () => { if (current) stop(current.child); };

function next() {
  if (current) return;
  const job = db.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1").get() as unknown as JobRow | undefined;
  if (!job) return;

  const dir = path.join(TEMP, String(job.id));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  setJob(job.id, 'downloading', 0);

  // No shell is used, and "--" ends the options, so a link can never be read as a command.
  const child = spawn(YTDLP, [
    ...commonArgs(job.app), ...formatArgs(job.quality), '--newline', '--no-simulate', '--no-mtime',
    '--progress', '--progress-template', 'download:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.vcodec)s',
    '--progress-template', 'postprocess:POST', '--print', 'after_move:FILE %(filepath)s',
    '-o', path.join(dir, 'video.%(ext)s'), '--', job.url,
  ], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  current = { id: job.id, child };

  let buf = '', err = '', file = '', ended = false, shown = 0;
  const onLine = (line: string) => {
    if (line.startsWith('FILE ')) file = line.slice(5).trim();
    else if (line.startsWith('POST')) setJob(job.id, 'finishing', 99);
    else if (line.startsWith('PROG ')) {
      const percent = percentOf(line, job.quality);
      if (percent === null) return;
      if (percent > shown) { shown = percent; db.prepare('UPDATE jobs SET progress = ? WHERE id = ?').run(Math.round(shown), job.id); }
    }
  };
  child.stdout!.setEncoding('utf8').on('data', (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop()!; lines.forEach(onLine); });
  child.stderr!.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-8000); });

  const finish = (code: number | null, startError?: string) => {
    if (ended) return;
    ended = true;
    if (buf) onLine(buf);
    current = null;
    try {
      const now = getJob(job.id); // gone if it was cancelled; the folder may have been renamed
      if (now) {
        if (startError) setJob(job.id, 'failed', 0, startError);
        else if (code !== 0 || !file || !fs.existsSync(file)) setJob(job.id, 'failed', 0, explain(err, job.app, loginHelp));
        else {
          const target = folderPath(now.app, now.folder);
          fs.mkdirSync(target, { recursive: true });
          const to = freePath(target, now.name, path.extname(file));
          fs.renameSync(file, to);
          setJob(job.id, 'done', 100, null, addSaved(to, { url: now.url, originalTitle: now.original_title }));
        }
      }
    } catch (e) {
      setJob(job.id, 'failed', 0, `The video could not be put in its folder. ${(e as Error).message}`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
    next();
  };
  child.on('error', (e) => finish(1, notFound(e)));
  child.on('close', (code) => finish(code));
}
