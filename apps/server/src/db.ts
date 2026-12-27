import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Settings } from '@stash/shared';
import { HIDDEN } from './config.ts';

/**
 * The folder on disk is the library. This database only holds what a file cannot:
 * where it came from, notes, the last watched position and the download queue.
 */
export const db = new DatabaseSync(path.join(HIDDEN, 'stash.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL UNIQUE,
    inode TEXT NOT NULL,
    size INTEGER NOT NULL,
    missing INTEGER NOT NULL DEFAULT 0,
    saved_at TEXT NOT NULL,
    source_url TEXT,
    original_title TEXT,
    duration REAL,
    width INTEGER,
    height INTEGER,
    probed INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    position REAL NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    app TEXT NOT NULL,
    folder TEXT NOT NULL,
    name TEXT NOT NULL,
    original_title TEXT,
    quality TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    progress REAL NOT NULL DEFAULT 0,
    error TEXT,
    video_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// Added later, so libraries made before it need the column.
if (!db.prepare("SELECT 1 FROM pragma_table_info('videos') WHERE name = 'mtime'").get()) {
  db.exec("ALTER TABLE videos ADD COLUMN mtime TEXT NOT NULL DEFAULT ''");
}

const DEFAULTS: Omit<Settings, 'joined'> = { name: '', username: '', quality: '1080', loginFrom: '' };

db.prepare("INSERT OR IGNORE INTO settings VALUES ('joined', ?)").run(new Date().toISOString());

export function getSettings(): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } as Settings;
}

export function saveSettings(patch: Partial<Settings>) {
  const put = db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const key of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) {
    if (typeof patch[key] === 'string') put.run(key, patch[key].trim());
  }
  return getSettings();
}
