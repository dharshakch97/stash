import { NativeModule, requireNativeModule } from 'expo';

export interface SavedFile { uri: string; name: string; app: string; folder: string; size: number; savedAt: number }

export interface Listing { folders: { app: string; name: string }[]; files: SavedFile[] }
export interface About { duration: number; lines: number; picture: string | null }

declare class StashDownloader extends NativeModule<{ onLine: (e: { line: string }) => void; onQueue: () => void; onUpdate: (e: { percent: number }) => void }> {
  /** The name of the chosen folder, or null when none is chosen or it can no longer be used. */
  getFolder(): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  /** Gets the downloader ready and, once a day, updates yt-dlp. */
  prepare(): Promise<void>;
  /** Gets the newest yt-dlp now and returns its version. Fails while a video is being saved. */
  updateDownloader(): Promise<string>;
  downloaderVersion(): Promise<string>;
  /** The installed version of Stash. */
  appVersion(): { version: string; code: number };
  /** version.json of the newest release. */
  newestVersion(): Promise<string>;
  /** False until the owner lets Stash install apps. Android asks for this once. */
  mayInstall(): boolean;
  askToInstall(): void;
  /** Downloads and checks the APK in a version.json, then lets Android ask the owner. Stash closes when it works. */
  installUpdate(update: string): Promise<void>;
  /** Runs yt-dlp and returns what it printed. */
  run(args: string[], url: string): Promise<string>;
  /** The same without onLine events, for answers too long to send line by line. */
  lookUp(args: string[], url: string, queued: boolean): Promise<string>;
  cancelLookUp(): void;
  /** The queue as JSON. It is kept on the phone, and src/queue.ts works through it. */
  queue(): string;
  /** False when the same link is already waiting. */
  queueAdd(item: string): boolean;
  /** False when the item was cancelled. */
  queueUpdate(id: string, change: string): boolean;
  /** Also stops yt-dlp when this is the item being saved. */
  queueRemove(id: string): void;
  /** Starts the background service, which runs the StashQueue task. */
  queueStart(): void;
  showProgress(id: string, title: string, text: string, percent: number): void;
  showFinished(id: string, title: string, text: string): void;
  /** Text shared while "Ask each time" is chosen, once. */
  takeShared(): string | null;
  /** Text with a link copied since the last call. Null when Stash is not in front. */
  takeCopied(): string | null;
  /** An empty temporary folder for one download. */
  newTemp(): Promise<string>;
  clearTemp(): Promise<void>;
  /** Copies a finished download into Stash/<app>/<folder>/ and removes the temporary file. Never overwrites. */
  keep(file: string, app: string, folder: string, name: string): Promise<string>;
  list(): Promise<Listing>;
  /** Keeps the file's ending. Adds " (2)" when the name is taken. Returns the new name. */
  rename(uri: string, app: string, folder: string, name: string): Promise<string>;
  /** Moves a file to another subfolder of the same app, which is made when needed. Returns its name there. Never overwrites. */
  move(uri: string, app: string, folder: string, to: string): Promise<string>;
  remove(uri: string, app: string, folder: string): Promise<void>;
  createFolder(app: string, name: string): Promise<void>;
  /** `version` changes when the file does, so an old picture is not shown. */
  about(uri: string, version: string): Promise<About>;
  getSetting(key: string): string;
  setSetting(key: string, value: string): void;
  /** When the app was first installed, in milliseconds. */
  joined(): number;
}

/** What went wrong, without the "Call to function ... has been rejected" that Expo puts before it. */
export const messageOf = (e: unknown) => (e as Error).message.split('Caused by: ').pop()!.trim();

export default requireNativeModule<StashDownloader>('StashDownloader');
