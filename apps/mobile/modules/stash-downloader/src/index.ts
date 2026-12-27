import { NativeModule, requireNativeModule } from 'expo';

export interface SavedFile { uri: string; name: string; app: string; folder: string; size: number; savedAt: number }

declare class StashDownloader extends NativeModule<{ onLine: (e: { line: string }) => void }> {
  /** The name of the chosen folder, or null when none is chosen or it can no longer be used. */
  getFolder(): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  /** Gets the downloader ready and, once a day, updates yt-dlp. Returns its version. */
  prepare(): Promise<string>;
  /** Runs yt-dlp and returns what it printed. */
  run(args: string[], url: string): Promise<string>;
  cancel(): void;
  /** An empty temporary folder for one download. */
  newTemp(): Promise<string>;
  clearTemp(): Promise<void>;
  /** Copies a finished download into Stash/<app>/<folder>/ and removes the temporary file. Never overwrites. */
  keep(file: string, app: string, folder: string, name: string): Promise<string>;
  list(): Promise<SavedFile[]>;
}

export default requireNativeModule<StashDownloader>('StashDownloader');
