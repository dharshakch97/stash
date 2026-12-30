import { cleanTitle, safeName, type AppId, type QualityChoice } from './index.ts';

const lastError = (stderr: string) => stderr.split('\n').filter((l) => l.startsWith('ERROR')).pop()?.replace(/^ERROR:\s*/, '').trim() ?? '';

type Problem = 'robot' | 'silent' | 'no-video' | 'login' | 'gone' | 'quality' | 'changed' | 'offline' | 'other';
// The first match counts.
const PROBLEMS: [Problem, RegExp][] = [
  ['robot', /not a bot|sign in to confirm/],
  ['silent', /unable to obtain file audio codec|does not contain any stream/],
  ['no-video', /no video|there is no video|unsupported url/],
  ['login', /login|log in|cookies|private|rate-limit|registered users|not available.*(logged|authentic)/],
  ['gone', /http error 404|video unavailable|has been removed|does not exist/],
  ['quality', /requested format/],
  ['changed', /http error 403|unable to extract|nsig|signature/],
  ['offline', /getaddrinfo|associated with hostname|resolve|timed out|connection|network/],
  // yt-dlp says this when it did not understand the site's answer.
  ['changed', /please report this issue/],
];
const problemOf = (line: string): Problem => PROBLEMS.find(([, words]) => words.test(line.toLowerCase()))?.[0] ?? 'other';

/** True when a newer yt-dlp may help, because the site has probably changed. */
export const siteChanged = (stderr: string) => ['changed', 'quality'].includes(problemOf(lastError(stderr)));

/** Turns yt-dlp's error into something a person can act on. The original text is kept at the end. */
export function explain(stderr: string, app: AppId, loginHelp: string, updateHelp = 'Update yt-dlp, then try again.'): string {
  const line = lastError(stderr);
  const help: Record<Problem, string> = {
    robot: 'YouTube is asking to confirm you are not a bot. Wait a while, then try again.',
    silent: 'This video has no sound to save.',
    'no-video': 'There is no video at that link.',
    login: app === 'youtube' ? 'This video is private or needs a login.' : loginHelp,
    gone: 'That video was not found. It may have been deleted.',
    quality: 'That quality is not available. Choose another.',
    changed: `The site refused the download or has changed something. ${updateHelp}`,
    offline: 'Could not reach the site. Check your internet connection.',
    other: 'The video could not be downloaded.',
  };
  return [help[problemOf(line)], line && `(${line.slice(0, 300)})`].filter(Boolean).join(' ');
}

export function formatArgs(quality: string): string[] {
  if (quality === 'audio') return ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'];
  if (quality === 'mp3') return ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0'];
  // "res" is the shorter side, so 1080 also means 1080 wide for upright videos. H.264 plays everywhere.
  const sort = quality === 'best' ? 'vcodec:h264,acodec:aac' : `res:${quality},vcodec:h264,acodec:aac`;
  return ['-f', 'bv*+ba/b', '-S', sort, '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
}

/** 'audio' is M4A. The id is older than MP3, and saved settings and downloads still use it. */
export const isAudioChoice = (quality: string) => quality === 'audio' || quality === 'mp3';
export const extensionOf = (quality: string) => (quality === 'audio' ? '.m4a' : quality === 'mp3' ? '.mp3' : '.mp4');

const STEPS = [2160, 1440, 1080, 720, 480, 360, 240, 144];
/** What can be chosen as the usual quality. */
export const USUAL: { id: string; label: string }[] = [...STEPS.map((s) => ({ id: String(s), label: s === 2160 ? '2160p (4K)' : `${s}p` })), { id: 'mp3', label: 'MP3 audio' }, { id: 'audio', label: 'M4A audio' }];

/** Reads a line of our own --progress-template. Null when it says nothing about progress. */
export function percentOf(line: string, quality: string): number | null {
  const [mark, done, total, guess, vcodec] = line.split(' ');
  const all = Number(total) || Number(guess);
  if (mark !== 'PROG' || !all) return null;
  // Picture and sound arrive as two files. Sound is small, so it is the last few percent.
  const part = Math.min(1, Number(done) / all);
  return Math.round(vcodec === 'none' && !isAudioChoice(quality) ? 92 + part * 7 : part * 92);
}

interface Format { width?: number; height?: number; ext?: string; vcodec?: string; acodec?: string; filesize?: number; filesize_approx?: number; url?: string; tbr?: number }

/** The qualities a video really has, best first, then audio. Sizes are estimates. */
export function qualitiesFrom(formats: Format[], duration: number | null): QualityChoice[] {
  const lines = (f: Format) => (f.width && f.height ? Math.min(f.width, f.height) : f.height ?? 0);
  const bytes = (f?: Format) => (f ? f.filesize ?? f.filesize_approx ?? (f.tbr && duration ? Math.round((f.tbr * 1000 * duration) / 8) : null) : null);
  const video = formats.filter((f) => f.vcodec !== 'none' && lines(f) > 0);
  const audio = formats.filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none').sort((a, b) => (b.tbr ?? 0) - (a.tbr ?? 0));
  const heights = [...new Set(video.map(lines))].sort((a, b) => b - a);

  const out: QualityChoice[] = [];
  for (const step of STEPS) {
    // Sites use odd sizes such as 1072 or 716, so match to the nearest usual step.
    const near = heights.filter((h) => h <= step * 1.05 && h > step * 0.75);
    if (!near.length) continue;
    const top = video.filter((f) => lines(f) === near[0]);
    const pick = top.find((f) => f.vcodec?.startsWith('avc')) ?? top[0];
    const v = bytes(pick);
    const a = pick.acodec === 'none' ? bytes(audio[0]) : 0;
    out.push({ id: String(step), label: `${step}p`, size: v === null ? null : v + (a ?? 0) });
  }
  if (!out.length) out.push({ id: 'best', label: 'Best available', size: null });
  if (audio.length || video.some((f) => f.acodec !== 'none')) {
    // The best MP3 setting averages about 245 kbit/s, whatever the original was.
    out.push({ id: 'mp3', label: 'MP3', size: duration ? Math.round((245_000 * duration) / 8) : null });
    // X does not say how big its sound is. 128 kbit/s is usual.
    out.push({ id: 'audio', label: 'M4A', size: bytes(audio.find((f) => f.ext === 'm4a') ?? audio[0]) ?? (duration ? Math.round((128_000 * duration) / 8) : null) });
  }
  return out;
}

/** Starts on the usual choice, or the nearest one below it that this video has. */
export function startQuality(qualities: QualityChoice[], usual: string): string {
  if (qualities.some((q) => q.id === usual)) return usual;
  const steps = qualities.filter((q) => Number(q.id));
  const most = Number(usual) || 1080;
  return (steps.find((q) => Number(q.id) <= most) ?? steps.at(-1) ?? qualities[0]).id;
}

export interface Found {
  title: string;
  duration: number | null;
  thumbUrl: string | null;
  folder: string;
  qualities: QualityChoice[];
  /** How many videos the post holds. Only the first is saved. */
  count: number;
}

/** Turns yt-dlp's -J answer into what the save screen shows. Throws an error a person can read. */
export function readInfo(info: any, link: { app: AppId; folder: string }): Found {
  const item = Array.isArray(info?.entries) ? info.entries.find(Boolean) : info;
  if (!item) throw new Error('There is no video at that link.');
  if (item.is_live) throw new Error('This is a live stream. Save it after it ends.');
  const formats: Format[] = item.formats ?? [];
  const duration = Number(item.duration) || null;
  const isGif = link.app === 'x' && formats.some((f) => f.url?.includes('/tweet_video/'));
  const qualities = qualitiesFrom(formats, duration);
  return {
    title: safeName(cleanTitle(String(item.title ?? info.title ?? '')), 'Untitled video'),
    duration,
    thumbUrl: typeof item.thumbnail === 'string' ? item.thumbnail : null,
    folder: isGif ? 'GIFs' : link.folder,
    qualities: isGif ? qualities.filter((q) => !isAudioChoice(q.id)) : qualities, // GIFs on X are silent
    count: Number(info.playlist_count ?? info.n_entries) || 1,
  };
}
