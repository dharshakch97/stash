# Stash

A private web app that runs on the owner's Mac. Paste a YouTube, Instagram or X link, and the video is saved into real folders on that computer. The app shows what is in those folders.

Read `docs/DECISIONS.md` for how the project got here, what was ruled out and why. The design is in `design/`; look at `design/screens/*.png` before changing the interface.

## Rules the owner has set

- **Videos stay on the device.** Never upload them or add cloud storage. The app shows the videos in the Stash folder, with the same paths as on disk.
- **Threads is on hold.** Pasting a Threads link shows "not supported yet". Do not build it until asked.
- **Web app first, then an Android app.** The owner chose an Android APK on 27 December 2026. It downloads on the phone itself, with no server, and asks on first launch which folder to use. The owner shares the APK by link with a few people, not as a wide release.
- **Private use for now.** No sign-up or login. The owner will look at accounts for other people later.
- **The name is "Stash" for now.**
- New downloads go to the app's own subfolder by default. The owner can name the video before downloading, and later move it to any existing subfolder or a new one.
- The home page has no folder cards. Folders are in the left panel, opened by the menu button.
- "Recently saved" has three views: grid, names only, and details (file name, size, type, quality).
- Each app keeps its own colour: YouTube red, Instagram purple to orange, X black. The paste bar changes to match the link.

## Commands

```bash
brew install yt-dlp ffmpeg   # once
npm install
npm start            # builds, then serves http://localhost:4310
npm run dev          # http://localhost:5180 with live reload, API on 4310
npm test             # links, names, folder rules, qualities, error messages
npm run typecheck
npm run docker         # the same app in Docker, on 4310
npm run docker:update  # rebuild with the newest yt-dlp
```

This is an npm workspaces monorepo: `apps/server`, `apps/web` and `packages/*`. `apps/mobile` is outside the workspaces, with its own lockfile, because Expo needs an exact React version. Import shared code as `@stash/shared`.

Needs Node 22.13 or newer, because it uses the built-in `node:sqlite`.

## Branches and pull requests

- Never commit to `main`. Use `feature/<what-it-adds>` for new things and `fix/<what-was-wrong>` for bugs, then open a pull request. `release/<version>` is for fixing a version while `main` moves on.
- GitHub rules protect `main` and `release/**`: a pull request, a passing `checks` job, no force push, no deletion.
- Merging a change to `apps/mobile`, `packages/shared` or the release workflow publishes an APK to phones, so leave merging to the owner. The pull request's title becomes the release note, so write it for someone using the app.

## Upkeep

- Bugs and ideas are in GitHub Issues. Put "Closes #<number>" in the pull request that finishes one. The repository is public, so keep private details out of them.
- Dependabot opens library updates monthly. Expo, React and React Native are left out: update them together with `npx expo install --fix` in `apps/mobile`. The checks do not build the APK, so build it before merging an Android library update.

## Where things are

| Path | What it does |
|---|---|
| `packages/shared/src/ytdlp.ts` | yt-dlp arguments, qualities and sizes, reading its answer, progress, readable errors. Used by the server and the phone |
| `packages/shared/src/index.ts` | Link matching (`matchLink`), safe file names (`safeName`), the list of apps, shared types |
| `apps/server/src/config.ts` | Paths and settings from the environment |
| `apps/server/src/library.ts` | Scans, moves, renames and deletes the real files and folders |
| `apps/server/src/downloader.ts` | Previews, the download queue, yt-dlp arguments, readable errors |
| `apps/server/src/db.ts` | SQLite tables and profile settings |
| `apps/server/src/index.ts` | Fastify API and the local-only security checks |
| `Dockerfile`, `compose.yaml` | Server and web pages in one container |
| `apps/web/src/store.tsx` | Shared page state, refreshing and job polling |
| `apps/web/src/pages/`, `apps/web/src/components/` | React screens |
| `apps/web/src/styles.css` | All styling. App colours are the `.app-youtube`, `.app-instagram`, `.app-x` classes |

## How it works, and what must stay true

- **The folder is the library.** Default: `~/Movies/Stash/<App>/<Subfolder>/<name>.mp4`. `scan()` runs on every library request and updates the database to match the files, never the other way round.
- **SQLite holds only what a file cannot:** source link, note, watch position, length, jobs, settings. It is in the hidden `.stash` folder inside the library, with thumbnails and unfinished downloads.
- **Notes follow files moved in Finder** by matching the inode and size, or size and exact modified time when only one file fits (Docker on a Mac changes inodes). Missing files are marked, not deleted from the database.
- **Never overwrite a video.** Use `freePath()`, which adds " (2)". `rename()` in the Android module does the same.
- **HTML codes in titles are read once, before `safeName()`,** so characters such as `<` are still removed. `fixedName()` finds files saved before that, and `NameFixes` in both apps offers to rename them.
- **Never build a path from user input directly.** Use `safeName()` and `folderPath()`, which refuse anything outside the Stash folder.
- **yt-dlp runs through `spawn` without a shell**, with `--` before the link. Keep it that way.
- **One download at a time**, into `.stash/tmp`, then moved into place when complete.
- **Docker and `npm start` share one library, so never run both at once.** In the container the server listens on 0.0.0.0, and `compose.yaml` publishes it to 127.0.0.1 only. Finder and browser logins are turned off there (`IN_DOCKER`).
- **The server listens on 127.0.0.1 only** and refuses other hosts, origins and cross-site requests, because it can delete files. Opening it to a phone or network needs a password and a deliberate decision.
- **Quality means the shorter side**, so 1080p is right for upright videos too. H.264 is preferred because it plays everywhere.
- Browser login (cookies) is off by default, is never used for YouTube, and is chosen in Profile.

## Android app (`apps/mobile`)

Expo and React Native. The screens follow `design/screens/08` to `13` and are written separately from `apps/web`, because the phone has no server and cannot use web pages. `src/App.tsx` has the home, app and watch pages; `src/SaveScreen.tsx` is the save screen, `src/save.ts` looks up and downloads, `src/queue.ts` runs the queue, and `src/library.ts` holds the videos. `modules/stash-downloader` is the Kotlin part: the folder picker, yt-dlp through youtubedl-android, and copying files. `android/` is generated by `expo prebuild`; change `app.json` instead.

- Videos go through Android's folder access (SAF), so there are no file paths, only `content://` addresses. Downloads finish in the app's cache, then are copied to `<chosen folder>/Stash/<App>/<Subfolder>`.
- Pasting a link only looks it up. Nothing downloads until Save is tapped. The quality id `audio` means M4A (older than MP3, and kept for saved settings).
- Choices are remembered only when changed by hand: `quality`, `folder.<app>` and `sharedLinks` (`usual` or `ask`) in the module's settings.
- Text links use `LinkText`. Android cuts off a normal underline in Figtree.
- `keep()` must give Android the right type (`audio/mpeg` for MP3), or it adds .mp4 to the name.
- yt-dlp updates itself in the app once a day, from the button in Profile, and when `siteChanged()` recognises an error a newer version may fix. `withUpdate()` then tries once more, never in a loop.
- `res/xml/stash_network.xml` adds the public ISRG Root X1 certificate for GitHub's addresses only, because Android 7.0 does not have it. Never turn certificate checks off.
- Show errors from the Kotlin module through `messageOf()`, which removes the text Expo puts in front.
- `.github/workflows/android-apk.yml` builds, signs and publishes the APK when a merge to `main` or `release/**` changes the app, or by hand. `version.json` (versionCode, version, notes, url, sha256) goes beside it in this public repository, so the app reads it without a token. Never put a GitHub token in the app. Only `main` moves the shared "latest" link. The signing key is in GitHub secrets and in `~/.stash-android` on the owner's Mac. Never commit it, and never replace it: phones refuse updates signed with another key.
- Tested on virtual Android 7 and 16 phones on 27 December 2026: choosing a folder, YouTube in 1080p, Instagram, playback, cancel. The owner confirmed YouTube, Instagram and X on a real Android 16 phone the same day.
- **For each release,** add an entry under "Releases and changes" in `README.md` (new, fixed) and update "Coming next". The version is `app.json`'s first two numbers plus the workflow's run number.
- The icon is `apps/web/public/icon.svg`; the PNG files in `apps/mobile/assets` are made from it.
- **All saving goes through the queue.** `Queue.kt` owns it (kept in the app's settings, because `ShareActivity` adds links when no JavaScript is running). `src/queue.ts` works through it one at a time, run by the background service `SaveService` as the headless task `StashQueue`. The page and the service share one JavaScript runtime.
- Cancelling removes the item. Code in the middle of saving notices because `queueUpdate` returns false. An item cut short goes back to waiting, and after three tries it is marked failed.
- `ShareActivity` has no page and needs `documentLaunchMode="always"`, or a second share straight after the first is lost.
- The save screen's look-up may run beside a download, under its own process name. yt-dlp is never replaced while it is running.
- Sharing, the queue, cancel, resuming after the app was killed and "Ask each time" were tested on virtual Android 16; sharing two links also on Android 7 (28 December 2026).
- **Copied links:** read only when Stash's window has the focus. Android blocks reading in the background; do not work around it. `takeCopied()` checks the time of the copy first, because Android 12 and newer show a note on every read. `seenLinks` holds the last 300 links that were copied, pasted, shared or saved, so none is picked up twice. Turned off, the clipboard is not read at all.
- **Updates to Stash:** `Updates.kt` reads `version.json` from the newest GitHub release, downloads the APK over HTTPS, checks the sha256 and hands it to `PackageInstaller`. Only addresses under this repository's releases are accepted. `src/Update.tsx` looks at most every six hours when Stash opens, and again when Update is tapped. Never install during a save.
- Android's install question can only open while Stash is in front, so `Updates.ask()` shows it when Stash comes back. `UpdateReceiver` shows the notification after the update.
- To test updating, build two versions whose `RELEASES` points to a local server (10.0.2.2 from a virtual phone). Never commit that. Tested this way on virtual Android 7 and 16 (2 January 2027).
- **Notes and watch positions** are in `src/marks.ts`, in the app's settings under `marks`. The key is app, folder, name and size. `follow()` finds files moved outside Stash by size and time, only when one file fits. Marks without a file are kept. Rename, move and delete through `library`, never `Stash` directly, so the marks go along.
- After a move or rename the file has a new address and `expo-video` loads it from the start. `WatchScreen.tsx` ignores its clock until `sourceLoad`, or the saved place is lost.
- Moving, renaming, deleting, notes and resuming were tested on virtual Android 7 and 16 (2 January 2027).
- Not built yet: renaming and deleting subfolders, opening the original link, selecting several videos.

## Writing in the interface

Plain words, sentence case, short sentences. Errors say what happened and what to do next. Do not add ALL-CAPS labels or decoration.

## State of the project

Working and tested with local test videos: preview, naming, quality, subfolders, progress, cancel, retry, library views, search, player with resume, notes, move, rename, delete, profile, phone-width layout.

**Confirmed by the owner on 27 December 2026:** real YouTube, Instagram and X links download and save to the device. If one fails later, update yt-dlp first (`brew upgrade yt-dlp`), then run `yt-dlp -v "<link>"` in Terminal to see the full error.

Not built: Threads, accounts, selecting several videos at once.
