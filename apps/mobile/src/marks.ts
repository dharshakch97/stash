import Stash, { type SavedFile } from '../modules/stash-downloader/src';

/** What a file cannot hold: your note and where you stopped. */
interface Mark { note?: string; at?: number; savedAt: number }
type Place = Pick<SavedFile, 'app' | 'folder' | 'name' | 'size'>;

// The size is part of the key, so another video that later gets the same name does not get this one's note.
const keyOf = (f: Place) => `${f.app}/${f.folder}/${f.name}/${f.size}`;
const sizeIn = (key: string) => Number(key.slice(key.lastIndexOf('/') + 1));

let marks: Record<string, Mark> = (() => { try { return JSON.parse(Stash.getSetting('marks') || '{}'); } catch { return {}; } })();
const keep = () => Stash.setSetting('marks', JSON.stringify(marks));

export const noteOf = (f: Place) => marks[keyOf(f)]?.note ?? '';
export const placeOf = (f: Place) => marks[keyOf(f)]?.at ?? 0;

export function mark(f: SavedFile, change: { note?: string; at?: number }) {
  const key = keyOf(f);
  const next = { ...marks[key], ...change, savedAt: f.savedAt };
  if (!next.note && !next.at) { if (!marks[key]) return; delete marks[key]; } else marks[key] = next;
  keep();
}
export function forget(f: Place) { if (marks[keyOf(f)]) { delete marks[keyOf(f)]; keep(); } }
export function carry(from: Place, to: Place) {
  const found = marks[keyOf(from)];
  if (!found || keyOf(from) === keyOf(to)) return;
  delete marks[keyOf(from)];
  marks[keyOf(to)] = found;
  keep();
}

/** Files moved or renamed in another app keep their size and time. Follow one only when it is the only match. */
export function follow(files: SavedFile[]) {
  const here = new Set(files.map(keyOf));
  const lost = Object.entries(marks).filter(([key]) => !here.has(key));
  if (!lost.length) return;
  const free = files.filter((f) => !marks[keyOf(f)]);
  for (const [key, m] of lost) {
    const same = (size: number, savedAt: number) => size === sizeIn(key) && savedAt === m.savedAt;
    const fits = free.filter((f) => same(f.size, f.savedAt));
    // Marks with no file are kept, because the file may come back.
    if (fits.length !== 1 || lost.filter(([k, other]) => same(sizeIn(k), other.savedAt)).length !== 1) continue;
    delete marks[key];
    marks[keyOf(fits[0])] = m;
    keep();
  }
}
