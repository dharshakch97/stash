import { APPS, cleanTitle, explain, formatArgs, safeName, type AppId } from '@stash/shared';
import Stash from '../modules/stash-downloader/src';

const LOGIN_HELP = 'This post needs a login, which this version cannot use yet.';
const UPDATE_HELP = 'Stash updates its downloader once a day, so try again later.';
const COMMON = ['--ignore-config', '--no-playlist', '--playlist-items', '1'];

export interface Step { text: string; percent: number | null }

/** Downloads one link into Stash/<app>/<folder>/ and returns the new file. */
export async function saveVideo(link: { app: AppId; url: string; folder: string }, onStep: (s: Step) => void): Promise<string> {
  let shown = 0;
  const watch = Stash.addListener('onLine', ({ line }) => {
    if (line.startsWith('POST')) return onStep({ text: 'Finishing', percent: 99 });
    if (!line.startsWith('PROG ')) return;
    const [, done, total, guess, vcodec] = line.split(' ');
    const all = Number(total) || Number(guess);
    if (!all) return;
    // Picture and sound arrive as two files. Sound is small, so it is the last few percent.
    const part = Math.min(1, Number(done) / all);
    const percent = Math.round(vcodec === 'none' ? 92 + part * 7 : part * 92);
    if (percent > shown) { shown = percent; onStep({ text: 'Downloading', percent }); }
  });
  try {
    onStep({ text: 'Getting ready', percent: null });
    await Stash.prepare();
    const dir = await Stash.newTemp();
    onStep({ text: 'Looking up the video', percent: null });
    const out = await Stash.run([
      ...COMMON, ...formatArgs('1080'), '--newline', '--no-simulate', '--no-mtime',
      '--progress', '--progress-template', 'download:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.vcodec)s',
      '--progress-template', 'postprocess:POST',
      '--print', 'before_dl:NAME %(title)s', '--print', 'after_move:FILE %(filepath)s',
      '-o', `${dir}/video.%(ext)s`,
    ], link.url).catch((e: Error) => {
      if (e.message.includes('CANCELLED')) throw new Error('Stopped.');
      throw new Error(explain(e.message.slice(e.message.indexOf('ERROR')), link.app, LOGIN_HELP, UPDATE_HELP));
    });
    const find = (key: string) => out.split(/\r?\n/).find((l) => l.startsWith(`${key} `))?.slice(key.length + 1).trim();
    const file = find('FILE');
    if (!file) throw new Error('The video could not be downloaded.');
    onStep({ text: 'Putting it in your folder', percent: 100 });
    return await Stash.keep(file, APPS.find((a) => a.id === link.app)!.name, link.folder, safeName(cleanTitle(find('NAME') ?? ''), 'Untitled video'));
  } finally {
    watch.remove();
    await Stash.clearTemp().catch(() => {});
  }
}
