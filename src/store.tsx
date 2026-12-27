import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Job, Library, Settings } from '../shared/types.ts';
import { api } from './api.ts';

interface Store {
  library: Library | null;
  jobs: Job[];
  settings: Settings | null;
  error: string;
  query: string;
  setQuery: (q: string) => void;
  setSettings: (s: Settings) => void;
  refresh: () => Promise<void>;
  refreshJobs: () => Promise<void>;
  /** Runs an action, refreshes the library, and shows any problem at the top of the page. */
  act: (fn: () => Promise<unknown>) => Promise<boolean>;
  clearError: () => void;
}

const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);

export const isActive = (j: Job) => ['queued', 'downloading', 'finishing'].includes(j.status);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const doneCount = useRef(0);

  const refresh = useCallback(async () => {
    try { setLibrary(await api.library()); setError(''); } catch (e) { setError((e as Error).message); }
  }, []);
  const refreshJobs = useCallback(async () => {
    try {
      const list = await api.jobs();
      setJobs(list);
      const done = list.filter((j) => j.status === 'done').length;
      if (done !== doneCount.current) { doneCount.current = done; await refresh(); }
    } catch (e) { setError((e as Error).message); }
  }, [refresh]);
  const act = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); await refresh(); return true; } catch (e) { setError((e as Error).message); return false; }
  }, [refresh]);

  useEffect(() => {
    void refresh();
    void refreshJobs();
    api.settings().then(setSettings, () => {});
    // Files may have been changed in Finder while this page was in the background.
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh, refreshJobs]);

  // Lengths and qualities are read in the background after a file appears.
  const unread = library?.videos.some((v) => v.duration === null && Date.now() - Date.parse(v.savedAt) < 60_000);
  useEffect(() => {
    if (!unread) return;
    const t = setTimeout(refresh, 1500);
    return () => clearTimeout(t);
  }, [unread, library, refresh]);

  const active = jobs.some(isActive);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(refreshJobs, 1000);
    return () => clearInterval(t);
  }, [active, refreshJobs]);

  const value = useMemo(() => ({ library, jobs, settings, error, query, setQuery, setSettings, refresh, refreshJobs, act, clearError: () => setError('') }), [library, jobs, settings, error, query, refresh, refreshJobs, act]);
  return <Context value={value}>{children}</Context>;
}
