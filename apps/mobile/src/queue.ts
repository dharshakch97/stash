import { extensionOf, findLink, startQuality, type AppId } from '@stash/shared';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import { lookUp, saveVideo, withUpdate, type Choice, type Link, type Step } from './save';

export interface Item {
  id: string;
  /** What was shared or pasted. */
  text: string;
  status: 'waiting' | 'saving' | 'failed';
  tries: number;
  app?: AppId;
  /** These three are set on the save screen. A shared link gets them when its turn comes. */
  name?: string;
  quality?: string;
  folder?: string;
  error?: string;
  /** Picked up from what was copied, so the list says why it is there. */
  copied?: boolean;
}
export interface Queue { items: Item[]; step: Step | null }

/** The last quality chosen by hand. */
export const usualQuality = () => Stash.getSetting('quality') || '1080';

let now: Queue = { items: JSON.parse(Stash.queue()), step: null };
const watchers = new Set<() => void>();
const tell = (change: Partial<Queue>) => { now = { ...now, ...change }; watchers.forEach((w) => w()); };
Stash.addListener('onQueue', () => tell({ items: JSON.parse(Stash.queue()) }));
export const useQueue = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => now);

const savedWatchers = new Set<() => void>();
/** Calls back when a file has been saved while the app is running. */
export const onSaved = (w: () => void) => { savedWatchers.add(w); return () => { savedWatchers.delete(w); }; };

// Links that were shared, pasted or copied before, so a copied link is never picked up twice.
const seen = (): string[] => { try { return JSON.parse(Stash.getSetting('seenLinks') || '[]'); } catch { return []; } };
export function remember(url: string) { Stash.setSetting('seenLinks', JSON.stringify([url, ...seen().filter((u) => u !== url)].slice(0, 300))); }

/** A supported link copied in another app, once. Null when there is none, or this is turned off in Profile. */
export function copiedLink(): Link | null {
  if (Stash.getSetting('copiedLinks') === 'off') return null;
  const text = Stash.takeCopied();
  const link = text ? findLink(text) : null;
  if (!link?.ok || seen().includes(link.url)) return null;
  remember(link.url);
  // Shared a moment ago, and still in the queue.
  if (read().some((i) => { const l = findLink(i.text); return l.ok && l.url === link.url; })) return null;
  return link;
}
/** Queues a copied link with the usual quality and the default subfolder, like a shared one. */
export function addUsual(link: Link) { Stash.queueAdd(JSON.stringify({ text: link.url, app: link.app, copied: true })); Stash.queueStart(); }

/** False when the same link is already waiting. */
export function add(link: Link, choice: Choice): boolean {
  const added = Stash.queueAdd(JSON.stringify({ text: link.url, app: link.app, ...choice }));
  Stash.queueStart();
  return added;
}
export const remove = (id: string) => Stash.queueRemove(id);
export function retry(id: string) { Stash.queueUpdate(id, JSON.stringify({ status: 'waiting', tries: 0, error: '' })); Stash.queueStart(); }
/** After Stash was closed in the middle of something. */
export const resume = () => { if (!running && read().some((i) => i.status !== 'failed')) Stash.queueStart(); };

const read = (): Item[] => JSON.parse(Stash.queue());
const change = (id: string, to: Partial<Item>) => Stash.queueUpdate(id, JSON.stringify(to));
class Cancelled extends Error {}

async function saveOne(item: Item) {
  const keep = (to: Partial<Item>) => { if (!change(item.id, to)) throw new Cancelled(); };
  let title = item.name ?? 'Saving a video', shown = 0;
  const show = (step: Step) => {
    tell({ step });
    // Android ignores notifications that change too often.
    if (step.text === 'Downloading' && Date.now() - shown < 700) return;
    shown = Date.now();
    const waiting = read().filter((i) => i.status === 'waiting').length;
    Stash.showProgress(item.id, title, [step.percent === null || step.percent > 98 ? step.text : `${step.percent}%`, waiting && `${waiting} waiting`].filter(Boolean).join(', '), step.percent ?? -1);
  };

  const link = findLink(item.text);
  if (!link.ok) throw new Error(link.reason);
  remember(link.url);
  keep({ status: 'saving', app: link.app, tries: item.tries + 1, error: '' });
  let { name, quality, folder } = item;
  if (!name || !quality || !folder) {
    show({ text: 'Looking up the video', percent: null });
    const found = await lookUp(link, true).found;
    name = title = found.title; quality = startQuality(found.qualities, usualQuality()); folder = found.folder;
    keep({ name, quality, folder });
  }
  await saveVideo(link, { name, quality, folder }, (step) => { keep({}); show(step); });
  const inFront = AppState.currentState === 'active';
  if (!inFront) Stash.showFinished(item.id, 'Saved', `${name}${extensionOf(quality)}`);
}

let running: Promise<void> | null = null;
/** Works through the queue, one link at a time. The background service runs this, and it carries on without a page. */
export function runQueue(): Promise<void> {
  running ??= work().finally(() => { running = null; tell({ step: null }); });
  return running;
}

async function work() {
  // Nothing is being saved yet, so anything marked that way was cut short.
  for (const i of read()) if (i.status === 'saving') change(i.id, { status: 'waiting' });
  while (true) {
    if (!(await Stash.getFolder())) return;
    const item = read().find((i) => i.status === 'waiting');
    if (!item) return;
    try {
      if (item.tries >= 3) throw new Error('Stash was closed three times while saving this. Try again with Stash open.');
      await withUpdate(
        // Read again, because the first try may have found the name and quality.
        () => saveOne({ ...item, ...read().find((i) => i.id === item.id), tries: item.tries }),
        () => { tell({ step: { text: 'Updating the downloader', percent: null } }); Stash.showProgress(item.id, 'Updating the downloader', 'Then Stash tries again', -1); },
      );
      Stash.queueRemove(item.id);
      savedWatchers.forEach((w) => w());
    } catch (e) {
      tell({ step: null });
      const message = messageOf(e);
      if (!read().some((i) => i.id === item.id)) continue; // cancelled
      if (message === 'Stopped.') { change(item.id, { status: 'waiting' }); return; } // Android ended the background time
      change(item.id, { status: 'failed', error: message });
      if (AppState.currentState !== 'active') Stash.showFinished(item.id, 'Could not save a video', message);
    }
  }
}
