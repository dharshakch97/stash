export * from './ytdlp.ts';

export type AppId = 'youtube' | 'instagram' | 'x';

export interface AppInfo {
  id: AppId;
  /** Shown on screen, and also the real folder name on disk. */
  name: string;
  /** Subfolders that always exist. The first is where videos go by default. */
  defaults: string[];
}

export const APPS: AppInfo[] = [
  { id: 'youtube', name: 'YouTube', defaults: ['Videos', 'Shorts'] },
  { id: 'instagram', name: 'Instagram', defaults: ['Reels', 'Posts', 'Stories'] },
  { id: 'x', name: 'X', defaults: ['Videos', 'GIFs'] },
];

/** Turns what someone typed into a safe file or folder name in any language. */
export function safeName(raw: string, fallback = ''): string {
  let name = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim();
  // File systems limit names to 255 bytes; leave room for " (12).mp4"
  while (new TextEncoder().encode(name).length > 200) name = [...name].slice(0, -1).join('');
  name = name.replace(/[. ]+$/, '');
  return name || fallback;
}

const HTML_CODES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** X sends "&" as "&amp;". Each code is read once, so "&amp;lt;" becomes "&lt;". */
const readHtmlCodes = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, dec, hex, name) => {
  if (name) return HTML_CODES[name.toLowerCase()];
  const code = dec ? Number(dec) : parseInt(hex, 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

/** Posts on X end with a link to themselves, which is no use in a file name. */
export function cleanTitle(title: string): string {
  const raw = readHtmlCodes(title);
  return raw.replace(/(\s*https?:\/\/t\.co\/\w+)+\s*$/i, '').replace(/\s+-\s*$/, '').trim() || raw;
}

/** A better name for a file saved while HTML codes were still left in names, or null when it is fine. */
export function fixedName(title: string): string | null {
  const better = safeName(readHtmlCodes(title));
  return better && better !== safeName(title) ? better : null;
}

export type LinkMatch =
  | { ok: true; app: AppId; url: string; folder: string }
  | { ok: false; app: AppId | 'threads' | null; reason: string };

/** Works out which app a link is from. Used by the paste bar and by the server. */
export function matchLink(raw: string): LinkMatch {
  const text = raw.trim();
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, app: null, reason: 'That is not a link.' };
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|music)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'youtube.com' || host === 'youtu.be') {
    const short = parts[0] === 'shorts';
    const id = host === 'youtu.be' ? parts[0]
      : short || parts[0] === 'live' ? parts[1]
      : u.searchParams.get('v');
    if (!id || !/^[\w-]{6,20}$/.test(id)) {
      return { ok: false, app: 'youtube', reason: 'Open the video on YouTube and copy its own link. Channels and playlists cannot be saved.' };
    }
    return { ok: true, app: 'youtube', folder: short ? 'Shorts' : 'Videos', url: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` };
  }

  if (host === 'instagram.com') {
    // A post link can also be written as /username/reel/CODE/
    const at = parts.findIndex((p) => ['p', 'reel', 'reels', 'tv', 'stories', 'share'].includes(p));
    const kind = parts[at];
    const complete = kind === 'stories' ? parts.length >= at + 3 : at >= 0 && parts[at + 1];
    if (!complete) {
      return { ok: false, app: 'instagram', reason: 'Copy the link of a reel, post or story. Profiles cannot be saved.' };
    }
    const folder = kind === 'stories' ? 'Stories' : kind === 'p' || kind === 'tv' ? 'Posts' : 'Reels';
    const path = parts.slice(at, at + 3).join('/');
    return { ok: true, app: 'instagram', folder, url: `https://www.instagram.com/${kind === 'stories' || kind === 'share' ? path : `${kind === 'reels' ? 'reel' : kind}/${parts[at + 1]}`}/` };
  }

  if (host === 'x.com' || host === 'twitter.com') {
    const at = parts.indexOf('status');
    const id = at > 0 ? parts[at + 1] : undefined;
    if (!id || !/^\d+$/.test(id)) {
      return { ok: false, app: 'x', reason: 'Copy the link of a single post on X that has a video.' };
    }
    return { ok: true, app: 'x', folder: 'Videos', url: `https://x.com/${parts[at - 1]}/status/${id}` };
  }

  if (host === 'threads.net' || host === 'threads.com') {
    return { ok: false, app: 'threads', reason: 'Threads is not supported yet.' };
  }
  return { ok: false, app: null, reason: 'Paste a link from YouTube, Instagram or X.' };
}

export interface Video {
  id: number;
  app: AppId;
  folder: string;
  title: string;
  file: string;
  /** Path inside the Stash folder, for example YouTube/Videos/name.mp4 */
  path: string;
  type: string;
  quality: string;
  size: number;
  duration: number | null;
  isAudio: boolean;
  savedAt: string;
  sourceUrl: string | null;
  originalTitle: string | null;
  note: string;
  position: number;
}

export interface Folder { name: string; isDefault: boolean }

export interface Library {
  root: string;
  /** Running in a container, where Finder and browser logins are out of reach. */
  inDocker: boolean;
  apps: { id: AppId; folders: Folder[] }[];
  videos: Video[];
}

export interface QualityChoice { id: string; label: string; size: number | null }

export interface Preview {
  id: string;
  url: string;
  app: AppId;
  title: string;
  duration: number | null;
  hasThumbnail: boolean;
  folder: string;
  qualities: QualityChoice[];
  /** How many videos the post holds. Only the first is saved. */
  count: number;
  alreadySaved: { id: number; title: string } | null;
}

export type JobStatus = 'queued' | 'downloading' | 'finishing' | 'done' | 'failed' | 'cancelled';

export interface Job {
  id: number;
  app: AppId;
  folder: string;
  name: string;
  status: JobStatus;
  progress: number;
  error: string | null;
  videoId: number | null;
}

export interface Settings {
  name: string;
  username: string;
  joined: string;
  quality: string;
  /** Browser whose login is used for posts that need one. Empty means none. */
  loginFrom: string;
}

export interface Health { ytdlp: string | null; ffmpeg: boolean }

/** Finds the link in text shared from another app, such as "Look at this! https://youtu.be/... #fun". */
export function findLink(text: string): LinkMatch {
  const links = (text.match(/https?:\/\/[^\s<>"]+/gi) ?? []).map((l) => matchLink(l.replace(/[).,!?;:'\]]+$/, '')));
  return links.find((l) => l.ok) ?? links.find((l) => l.app) ?? links[0] ?? matchLink(text);
}
