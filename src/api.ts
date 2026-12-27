import type { AppId, Health, Job, Library, Preview, Settings, Video } from '../shared/types.ts';

async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: data === undefined ? undefined : { 'content-type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new Error('Stash is not running. Start it again in Terminal.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? 'Stash is not running. Start it again in Terminal.');
  return body as T;
}

export const api = {
  library: () => call<Library>('GET', '/library'),
  jobs: () => call<Job[]>('GET', '/jobs'),
  settings: () => call<Settings>('GET', '/settings'),
  health: () => call<Health>('GET', '/health'),
  saveSettings: (patch: Partial<Settings>) => call<Settings>('PATCH', '/settings', patch),
  preview: (url: string) => call<Preview>('POST', '/preview', { url }),
  addJob: (job: { previewId: string; name: string; quality: string; folder: string }) => call<Job>('POST', '/jobs', job),
  retryJob: (id: number) => call('POST', `/jobs/${id}/retry`),
  removeJob: (id: number) => call('DELETE', `/jobs/${id}`),
  updateVideo: (id: number, patch: { title?: string; folder?: string; note?: string; position?: number }) => call<Video>('PATCH', `/videos/${id}`, patch),
  deleteVideo: (id: number) => call('DELETE', `/videos/${id}`),
  showVideo: (id: number) => call('POST', `/videos/${id}/show`),
  createFolder: (app: AppId, name: string) => call<{ name: string }>('POST', '/folders', { app, name }),
  renameFolder: (app: AppId, name: string, newName: string) => call<{ name: string }>('PATCH', '/folders', { app, name, newName }),
  deleteFolder: (app: AppId, name: string) => call('DELETE', '/folders', { app, name }),
};

export function formatSize(bytes: number | null): string {
  if (bytes === null) return '';
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  if (bytes < 1e9) return `${Math.round(bytes / 1e6)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

export function formatTime(seconds: number | null): string {
  if (!seconds) return '';
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
