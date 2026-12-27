import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const expand = (p: string) => path.resolve(p.replace(/^~(?=\/|$)/, os.homedir()));

const movies = path.join(os.homedir(), 'Movies');
const videos = path.join(os.homedir(), 'Videos');
const home = fs.existsSync(movies) ? movies : fs.existsSync(videos) ? videos : os.homedir();

export const ROOT = expand(process.env.STASH_DIR || path.join(home, 'Stash'));
/** Notes, thumbnails and unfinished downloads. Hidden, and inside the folder so it moves with the videos. */
export const HIDDEN = path.join(ROOT, '.stash');
export const THUMBS = path.join(HIDDEN, 'thumbs');
export const TEMP = path.join(HIDDEN, 'tmp');
/** The folder as the owner knows it. In Docker the real path is only a mount point. */
export const SHOWN_ROOT = process.env.STASH_SHOWN_AS || ROOT;
/** Inside a container there is no Finder and no browser login to use. */
export const IN_DOCKER = process.env.STASH_IN_DOCKER === '1';
/** Only this computer by default. The container listens more widely, and compose.yaml keeps its port local. */
export const HOST = process.env.STASH_HOST || '127.0.0.1';
export const PORT = Number(process.env.PORT || 4310);
export const YTDLP = process.env.YTDLP_PATH || 'yt-dlp';
export const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
export const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

for (const dir of [ROOT, THUMBS, TEMP]) fs.mkdirSync(dir, { recursive: true });
