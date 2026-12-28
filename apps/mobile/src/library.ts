import { APPS, type AppId } from '@stash/shared';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import Stash, { type About, type SavedFile } from '../modules/stash-downloader/src';
import { saveVideo, type Choice, type Link, type Step } from './save';

export interface Video extends SavedFile { id: AppId; title: string; type: string; isAudio: boolean }
export interface AppFolders { id: AppId; name: string; defaults: string[]; folders: string[] }

export type Library = ReturnType<typeof useLibrary>;

/** The videos in the chosen folder, and the one download that may be running. Lives above the screens, so moving around does not stop it. */
export function useLibrary(root: string | null | undefined) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [apps, setApps] = useState<AppFolders[]>(APPS.map((a) => ({ ...a, folders: a.defaults })));
  const [step, setStep] = useState<Step | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { files, folders } = await Stash.list();
      setVideos(files.flatMap((f) => {
        const app = APPS.find((a) => a.name.toLowerCase() === f.app.toLowerCase());
        const dot = f.name.lastIndexOf('.');
        const type = f.name.slice(dot + 1).toUpperCase();
        return app ? [{ ...f, id: app.id, title: f.name.slice(0, dot), type, isAudio: type === 'MP3' || type === 'M4A' }] : [];
      }));
      setApps(APPS.map((a) => {
        const own = folders.filter((f) => f.app.toLowerCase() === a.name.toLowerCase() && !a.defaults.includes(f.name)).map((f) => f.name);
        return { ...a, folders: [...a.defaults, ...own.sort((x, y) => x.localeCompare(y))] };
      }));
    } catch (e) { setMessage({ text: (e as Error).message, bad: true }); }
  }, []);

  useEffect(() => {
    if (!root) return;
    void refresh();
    // Files may have been changed in another app.
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => sub.remove();
  }, [root, refresh]);

  const save = async (link: Link, choice: Choice) => {
    setMessage(null);
    try {
      await saveVideo(link, choice, setStep);
      setMessage({ text: 'Saved. It is in the list below.', bad: false });
      await refresh();
      return true;
    } catch (e) {
      setMessage({ text: (e as Error).message, bad: true });
      return false;
    } finally { setStep(null); }
  };

  return { videos, apps, step, message, setMessage, refresh, save };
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
