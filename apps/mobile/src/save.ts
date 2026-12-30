import { APPS, explain, formatArgs, percentOf, readInfo, safeName, siteChanged, type AppId, type Found } from '@stash/shared';
import Stash from '../modules/stash-downloader/src';

const LOGIN_HELP = 'This post needs a login, which this version cannot use yet.';
const UPDATE_HELP = 'Stash updated its downloader and tried twice. Try again tomorrow.';
const COMMON = ['--ignore-config', '--no-playlist', '--playlist-items', '1'];

export interface Step { text: string; percent: number | null }
export interface Link { app: AppId; url: string; folder: string }
export interface Choice { name: string; quality: string; folder: string }

/** The site has probably changed, so a newer yt-dlp may help. */
class SiteChanged extends Error { changed = true; }

/** Runs `job`. When it fails because the site changed, updates yt-dlp and runs it once more. */
export async function withUpdate<T>(job: () => Promise<T>, onUpdate: () => void): Promise<T> {
  try { return await job(); } catch (e) {
    if (!(e as SiteChanged).changed) throw e;
    onUpdate();
    // Without a newer version a second try can still work, because sites also refuse now and then.
    await Stash.updateDownloader().catch(() => {});
    return job();
  }
}

const readable = (app: AppId) => (e: Error): never => {
  if (e.message.includes('CANCELLED')) throw new Error('Stopped.');
  const text = e.message.slice(Math.max(0, e.message.indexOf('ERROR')));
  const Kind = siteChanged(text) ? SiteChanged : Error;
  throw new Kind(explain(text, app, LOGIN_HELP, UPDATE_HELP));
};

// The save screen looks up one link at a time, so a new lookup waits for a cancelled one to end.
let last: Promise<unknown> = Promise.resolve();

/** Asks the site what the video is and which qualities it has. Downloads nothing. */
export function lookUp(link: Link, queued = false): { found: Promise<Found>; cancel: () => void } {
  let stopped = false, running = false;
  const check = () => { if (stopped) throw new Error('Stopped.'); };
  const work = async () => {
    check();
    await Stash.prepare();
    check();
    running = true;
    const out = await Stash.lookUp([...COMMON, '-J'], link.url, queued).catch(readable(link.app)).finally(() => { running = false; });
    let info;
    try { info = JSON.parse(out.slice(out.indexOf('{'))); } catch { throw new Error('The site sent back something unexpected. Try again.'); }
    return readInfo(info, link);
  };
  const found = queued ? work() : last.then(work);
  if (!queued) last = found.catch(() => {});
  return { found, cancel: () => { stopped = true; if (running) Stash.cancelLookUp(); } };
}

/** Downloads one link into Stash/<app>/<folder>/ and returns the new file. */
export async function saveVideo(link: Link, choice: Choice, onStep: (s: Step) => void): Promise<string> {
  let shown = 0;
  const watch = Stash.addListener('onLine', ({ line }) => {
    if (line.startsWith('POST')) return onStep({ text: choice.quality === 'mp3' ? 'Making the MP3' : 'Finishing', percent: 99 });
    const percent = percentOf(line, choice.quality);
    if (percent !== null && percent > shown) { shown = percent; onStep({ text: 'Downloading', percent }); }
  });
  try {
    onStep({ text: 'Getting ready', percent: null });
    await Stash.prepare();
    const dir = await Stash.newTemp();
    const out = await Stash.run([
      ...COMMON, ...formatArgs(choice.quality), '--newline', '--no-simulate', '--no-mtime',
      '--progress', '--progress-template', 'download:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.vcodec)s',
      '--progress-template', 'postprocess:POST',
      '--print', 'after_move:FILE %(filepath)s',
      '-o', `${dir}/video.%(ext)s`,
    ], link.url).catch(readable(link.app));
    const file = out.split(/\r?\n/).find((l) => l.startsWith('FILE '))?.slice(5).trim();
    if (!file) throw new Error('The video could not be downloaded.');
    onStep({ text: 'Putting it in your folder', percent: 100 });
    return await Stash.keep(file, APPS.find((a) => a.id === link.app)!.name, choice.folder, safeName(choice.name, 'Untitled video'));
  } finally {
    watch.remove();
    await Stash.clearTemp().catch(() => {});
  }
}
