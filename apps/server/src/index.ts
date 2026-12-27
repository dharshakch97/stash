import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AppId, Health, Settings } from '@stash/shared';
import { FFMPEG, HOST, IN_DOCKER, PORT, SHOWN_ROOT, YTDLP } from './config.ts';
import { getSettings, saveSettings } from './db.ts';
import * as downloads from './downloader.ts';
import * as library from './library.ts';

const run = promisify(execFile);
const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 200_000 });

// This server can change files on the computer, so it answers only to this computer and to its own
// pages: other websites open in the same browser are refused.
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
app.removeContentTypeParser('text/plain');
app.addHook('onRequest', async (req, reply) => {
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  const badOrigin = origin !== undefined && !LOCAL.test(origin.replace(/^https?:\/\//, ''));
  if (!LOCAL.test(req.headers.host ?? '') || badOrigin || (req.url.startsWith('/api') && site === 'cross-site')) {
    return reply.code(403).send({ error: 'Stash only answers to this computer.' });
  }
});

app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
  if (e instanceof library.UserError) return reply.code(e.status).send({ error: e.message });
  if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: 'That request was not understood.' });
  app.log.error(e);
  return reply.code(500).send({ error: `Something went wrong: ${e.message}` });
});

const text = (max: number) => ({ type: 'string', maxLength: max }) as const;
const body = (properties: object, required: string[] = []) => ({ schema: { body: { type: 'object', properties, required } } });
const idOf = (req: FastifyRequest) => Number((req.params as { id: string }).id);

// ---------- library ----------
app.get('/api/library', async () => library.scan());

app.patch('/api/videos/:id', body({ title: text(500), folder: text(300), note: text(20_000), position: { type: 'number', minimum: 0 } }), async (req) =>
  library.updateVideo(idOf(req), req.body as object));
app.delete('/api/videos/:id', async (req) => { library.deleteVideo(idOf(req)); return { ok: true }; });

app.post('/api/videos/:id/show', async (req) => {
  const file = library.fullPath(library.getRow(idOf(req)));
  if (IN_DOCKER) throw new library.UserError('Finder cannot be opened from Docker. Open the Stash folder yourself.');
  if (process.platform === 'darwin') await run('open', ['-R', file]);
  else if (process.platform === 'win32') await run('explorer', [`/select,${file}`]).catch(() => {});
  else await run('xdg-open', [path.dirname(file)]);
  return { ok: true };
});

app.get('/api/videos/:id/thumb', async (req, reply) => {
  const file = await library.thumbnail(library.getRow(idOf(req)));
  if (!file) return reply.code(404).send({ error: 'No picture' });
  return reply.type('image/jpeg').header('cache-control', 'private, max-age=86400').send(fs.createReadStream(file));
});

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.opus': 'audio/ogg', '.ogg': 'audio/ogg', '.aac': 'audio/aac', '.wav': 'audio/wav',
};

/** Sends the file, or the part of it the player asks for when you skip around. */
app.get('/api/videos/:id/file', async (req: FastifyRequest, reply: FastifyReply) => {
  const file = library.fullPath(library.getRow(idOf(req)));
  const { size } = fs.statSync(file);
  reply.type(MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream').header('accept-ranges', 'bytes');
  let start = 0, end = size - 1;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), size - 1); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return reply.code(416).header('content-range', `bytes */${size}`).send();
    reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`);
  }
  return reply.header('content-length', end - start + 1).send(fs.createReadStream(file, { start, end }));
});

// ---------- subfolders ----------
app.post('/api/folders', body({ app: text(20), name: text(300) }, ['app', 'name']), async (req) => {
  const b = req.body as { app: AppId; name: string };
  return { name: library.createFolder(b.app, b.name) };
});
app.patch('/api/folders', body({ app: text(20), name: text(300), newName: text(300) }, ['app', 'name', 'newName']), async (req) => {
  const b = req.body as { app: AppId; name: string; newName: string };
  return { name: library.renameFolder(b.app, b.name, b.newName) };
});
app.delete('/api/folders', body({ app: text(20), name: text(300) }, ['app', 'name']), async (req) => {
  const b = req.body as { app: AppId; name: string };
  library.deleteFolder(b.app, b.name);
  return { ok: true };
});

// ---------- downloads ----------
app.post('/api/preview', body({ url: text(2000) }, ['url']), async (req) => downloads.preview((req.body as { url: string }).url));
app.get('/api/preview/:id/thumb', async (req, reply) => {
  const { thumbUrl } = downloads.getPreview((req.params as { id: string }).id);
  if (!thumbUrl?.startsWith('https://')) return reply.code(404).send({ error: 'No picture' });
  const r = await fetch(thumbUrl, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const type = r?.headers.get('content-type') ?? '';
  if (!r?.ok || !type.startsWith('image/')) return reply.code(404).send({ error: 'No picture' });
  return reply.type(type).send(Buffer.from(await r.arrayBuffer()));
});
app.get('/api/jobs', async () => downloads.listJobs());
app.post('/api/jobs', body({ previewId: text(60), name: text(500), quality: text(10), folder: text(300) }, ['previewId', 'name', 'quality', 'folder']), async (req) => {
  const b = req.body as { previewId: string; name: string; quality: string; folder: string };
  return downloads.addJob(b.previewId, b.name, b.quality, b.folder);
});
app.post('/api/jobs/:id/retry', async (req) => { downloads.retryJob(idOf(req)); return { ok: true }; });
app.delete('/api/jobs/:id', async (req) => { downloads.removeJob(idOf(req)); return { ok: true }; });

// ---------- profile ----------
app.get('/api/settings', async () => getSettings());
app.patch('/api/settings', body({ name: text(100), username: text(60), quality: { enum: ['2160', '1440', '1080', '720', '480', '360', 'audio'] }, loginFrom: { enum: ['', ...downloads.BROWSERS] } }), async (req) =>
  saveSettings(req.body as Partial<Settings>));
app.get('/api/health', async (): Promise<Health> => {
  const [ytdlp, ffmpeg] = await Promise.all([
    run(YTDLP, ['--version']).then((r) => r.stdout.trim(), () => null),
    run(FFMPEG, ['-version']).then(() => true, () => false),
  ]);
  return { ytdlp, ffmpeg };
});

// ---------- the built web page ----------
const dist = path.resolve(import.meta.dirname, '../../web/dist');
if (fs.existsSync(dist)) await app.register(fastifyStatic, { root: dist });
app.setNotFoundHandler((req, reply) => {
  if (req.method === 'GET' && !req.url.startsWith('/api') && fs.existsSync(path.join(dist, 'index.html'))) return reply.sendFile('index.html');
  return reply.code(404).send({ error: 'Not found' });
});

library.ensureDefaults();
library.scan();
try {
  await app.listen({ port: PORT, host: HOST });
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
  console.error(`\n  Port ${PORT} is already in use. Stash may already be running: http://localhost:${PORT}\n`);
  process.exit(1);
}
downloads.startQueue();
console.log(`\n  Stash is running:  http://localhost:${PORT}\n  Videos are kept in: ${SHOWN_ROOT}\n`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { downloads.stopQueue(); process.exit(0); });
