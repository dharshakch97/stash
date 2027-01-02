import { APPS, type AppId } from '@stash/shared';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import Stash, { messageOf, type About, type SavedFile } from '../modules/stash-downloader/src';
import { carry, follow, forget, mark, noteOf } from './marks';
import { onSaved } from './queue';

export interface Video extends SavedFile { id: AppId; title: string; type: string; isAudio: boolean; note: string }
export interface AppFolders { id: AppId; name: string; defaults: string[]; folders: string[] }

export type Library = ReturnType<typeof useLibrary>;

/** The videos in the chosen folder, and the last message about them. */
export function useLibrary(root: string | null | undefined) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [apps, setApps] = useState<AppFolders[]>(APPS.map((a) => ({ ...a, folders: a.defaults })));
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { files, folders } = await Stash.list();
      follow(files);
      const all = files.flatMap((f) => {
        const app = APPS.find((a) => a.name.toLowerCase() === f.app.toLowerCase());
        const dot = f.name.lastIndexOf('.');
        const type = f.name.slice(dot + 1).toUpperCase();
        return app ? [{ ...f, id: app.id, title: f.name.slice(0, dot), type, isAudio: type === 'MP3' || type === 'M4A', note: noteOf(f) }] : [];
      });
      setVideos(all);
      setApps(APPS.map((a) => {
        const own = folders.filter((f) => f.app.toLowerCase() === a.name.toLowerCase() && !a.defaults.includes(f.name)).map((f) => f.name);
        return { ...a, folders: [...a.defaults, ...own.sort((x, y) => x.localeCompare(y))] };
      }));
      return all;
    } catch (e) { setMessage({ text: messageOf(e), bad: true }); return []; }
  }, []);

  useEffect(() => {
    if (!root) return;
    void refresh();
    // Files may have been changed in another app.
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    const saved = onSaved(() => { setMessage({ text: 'Saved. It is in the list below.', bad: false }); void refresh(); });
    return () => { sub.remove(); saved(); };
  }, [root, refresh]);

  /** After a change, the same video with its new name, folder and address. */
  const changed = async (from: Video, folder: string, name: string): Promise<Video> => {
    carry(from, { ...from, folder, name });
    const now = (await refresh()).find((v) => v.app === from.app && v.folder === folder && v.name === name);
    if (!now) throw new Error('The file was changed, but it could not be found again. Go back and open it from the list.');
    return now;
  };
  const rename = async (v: Video, title: string) => changed(v, v.folder, await Stash.rename(v.uri, v.app, v.folder, title));
  const move = async (v: Video, folder: string) => changed(v, folder, await Stash.move(v.uri, v.app, v.folder, folder));
  const remove = async (v: Video) => { await Stash.remove(v.uri, v.app, v.folder); forget(v); await refresh(); };
  const setNote = (v: Video, note: string) => { mark(v, { note }); setVideos((all) => all.map((o) => (o.uri === v.uri ? { ...o, note } : o))); };

  return { videos, apps, message, setMessage, refresh, rename, move, remove, setNote };
}

const known = new Map<string, About>();
const keyOf = (v: SavedFile) => `${v.uri} ${v.size}-${v.savedAt}`;
export async function about(v: SavedFile): Promise<About> {
  const key = keyOf(v);
  const found = known.get(key) ?? await Stash.about(v.uri, `${v.size}-${v.savedAt}`);
  known.set(key, found);
  return found;
}
export function useAbout(v: SavedFile): About | null {
  const [info, setInfo] = useState<About | null>(known.get(keyOf(v)) ?? null);
  useEffect(() => {
    let stale = false;
    about(v).then((i) => { if (!stale) setInfo(i); }, () => {});
    return () => { stale = true; };
  }, [v.uri, v.size, v.savedAt]);
  return info;
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export function formatSize(n: number): string {
  if (n === 0) return '0 MB';
  if (n < 1e6) return `${Math.max(1, Math.round(n / 1e3))} KB`;
  return n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`;
}
export function formatTime(seconds: number): string {
  const t = Math.round(seconds), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), ss = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
