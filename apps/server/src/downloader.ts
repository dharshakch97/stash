import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { matchLink, safeName, type AppId, type Job, type JobStatus, type Preview, type QualityChoice } from '@stash/shared';
import { IN_DOCKER, TEMP, YTDLP } from './config.ts';
import { db, getSettings } from './db.ts';
import { addSaved, folderPath, freePath, UserError } from './library.ts';

export const BROWSERS = ['chrome', 'safari', 'firefox', 'brave', 'edge'];

const STEPS = [2160, 1440, 1080, 720, 480, 360];

function commonArgs(app: AppId): string[] {
  const args = ['--ignore-config', '--no-playlist', '--playlist-items', '1', '--js-runtimes', `node:${process.execPath}`];
  const { loginFrom } = getSettings();
  // YouTube works without a login, and using one there risks the account for nothing.
  if (!IN_DOCKER && app !== 'youtube' && BROWSERS.includes(loginFrom)) args.push('--cookies-from-browser', loginFrom);
  return args;
}

/** Turns yt-dlp's error into something a person can act on. The original text is kept at the end. */
export function explain(stderr: string, app: AppId): string {
  const line = stderr.split('\n').filter((l) => l.startsWith('ERROR')).pop()?.replace(/^ERROR:\s*/, '').trim() ?? '';
  const l = line.toLowerCase();
  let help = '';
  if (/not a bot|sign in to confirm/.test(l)) help = 'YouTube is asking to confirm you are not a bot. Wait a while, then try again.';
  else if (/no video|there is no video|unsupported url/.test(l)) help = 'There is no video at that link.';
  else if (/login|log in|cookies|private|rate-limit|registered users|not available.*(logged|authentic)/.test(l)) help = app === 'youtube' ? 'This video is private or needs a login.' : IN_DOCKER ? 'This post needs a login, which does not work in Docker. Stop Docker and use npm start instead.' : 'This post needs a login. Choose a browser you are logged in with on your profile page, then try again.';
  else if (/http error 404|video unavailable|has been removed|does not exist/.test(l)) help = 'That video was not found. It may have been deleted.';
  else if (/requested format/.test(l)) help = 'That quality is not available. Choose another.';
  else if (/http error 403|unable to extract|nsig|signature/.test(l)) help = 'The site has changed something. Update yt-dlp, then try again.';
  else if (/getaddrinfo|resolve|timed out|connection|network/.test(l)) help = 'Could not reach the site. Check your internet connection.';
  return [help || 'The video could not be downloaded.', line && `(${line.slice(0, 300)})`].filter(Boolean).join(' ');
}

const notFound = (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? 'yt-dlp is not installed. In Terminal, run: brew install yt-dlp ffmpeg' : e.message);

// ---------- preview ----------
interface Format { width?: number; height?: number; vcodec?: string; acodec?: string; filesize?: number; filesize_approx?: number; url?: string; tbr?: number }

export function qualitiesFrom(formats: Format[], duration: number | null): QualityChoice[] {
  const lines = (f: Format) => (f.width && f.height ? Math.min(f.width, f.height) : f.height ?? 0);
  const bytes = (f?: Format) => (f ? f.filesize ?? f.filesize_approx ?? (f.tbr && duration ? Math.round((f.tbr * 1000 * duration) / 8) : null) : null);
  const video = formats.filter((f) => f.vcodec !== 'none' && lines(f) > 0);
  const audio = formats.filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none');
  const bestAudio = audio.toSorted((a, b) => (b.tbr ?? 0) - (a.tbr ?? 0))[0];
  const heights = [...new Set(video.map(lines))].sort((a, b) => b - a);

  const out: QualityChoice[] = [];
  for (const step of STEPS) {
    // Sites use odd sizes such as 1072 or 716, so match to the nearest usual step.
    const near = heights.filter((h) => h <= step * 1.05 && h > step * 0.75);
    if (!near.length) continue;
    const top = video.filter((f) => lines(f) === near[0]);
    const pick = top.find((f) => f.vcodec?.startsWith('avc')) ?? top[0];
    const v = bytes(pick);
    const a = pick.acodec === 'none' ? bytes(bestAudio) : 0;
    out.push({ id: String(step), label: `${step}p`, size: v === null ? null : v + (a ?? 0) });
  }
  if (!out.length) out.push({ id: 'best', label: 'Best available', size: null });
  if (audio.length || video.some((f) => f.acodec && f.acodec !== 'none')) out.push({ id: 'audio', label: 'Audio only', size: bytes(bestAudio) });
  return out;
}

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
      if (code !== 0) return reject(new UserError(explain(err, link.app), 422));
      try { resolve(JSON.parse(out)); } catch { reject(new UserError('The site sent back something unexpected.', 502)); }
    });
  });
  const item = Array.isArray(info.entries) ? info.entries.find(Boolean) : info;
  if (!item) throw new UserError('There is no video at that link.', 422);
  if (item.is_live) throw new UserError('This is a live stream. Save it after it ends.', 422);

  const formats: Format[] = item.formats ?? [];
  const isGif = link.app === 'x' && formats.some((f) => f.url?.includes('/tweet_video/'));
  const saved = db.prepare('SELECT id, path FROM videos WHERE source_url = ? AND missing = 0').get(link.url) as { id: number; path: string } | undefined;
  const p = {
    id: crypto.randomUUID(), url: link.url, app: link.app,
    title: safeName(String(item.title ?? info.title ?? ''), 'Untitled video'),
    duration: Number(item.duration) || null,
    thumbUrl: typeof item.thumbnail === 'string' ? item.thumbnail : null,
    hasThumbnail: typeof item.thumbnail === 'string',
    folder: isGif ? 'GIFs' : link.folder,
    qualities: qualitiesFrom(formats, Number(item.duration) || null),
    count: Number(info.playlist_count ?? info.n_entries) || 1,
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

export function formatArgs(quality: string): string[] {
  if (quality === 'audio') return ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'];
  // "res" is the shorter side, so 1080 also means 1080 wide for upright videos. H.264 plays everywhere.
  const sort = quality === 'best' ? 'vcodec:h264,acodec:aac' : `res:${quality},vcodec:h264,acodec:aac`;
  return ['-f', 'bv*+ba/b', '-S', sort, '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
}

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
      const [, done, total, guess, vcodec] = line.split(' ');
      const all = Number(total) || Number(guess);
      if (!all) return;
      // Picture and sound arrive as two files. Sound is small, so it is the last few percent.
      const part = Math.min(1, Number(done) / all);
      const percent = vcodec === 'none' && job.quality !== 'audio' ? 92 + part * 7 : part * 92;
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
        else if (code !== 0 || !file || !fs.existsSync(file)) setJob(job.id, 'failed', 0, explain(err, job.app));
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
