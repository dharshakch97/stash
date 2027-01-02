# Stash

Paste a YouTube, Instagram or X link and keep the video on your own computer. Nothing is uploaded anywhere.

## Set up once

You need Node.js 22.13 or newer, and two free tools:

```bash
brew install yt-dlp ffmpeg
npm install
```

## Start it

```bash
npm start
```

Open http://localhost:4310. Press Ctrl+C in Terminal to stop.

While changing the code, use `npm run dev` and open http://localhost:5180 instead.

## Or start it with Docker

You need only Docker Desktop. yt-dlp and ffmpeg are inside the container.

```bash
npm run docker
```

Without Node, use `docker compose up --build`. Open http://localhost:4310. It uses the same Stash folder, so run either this or `npm start`, never both at once.

Two things work only with `npm start`: "Show in Finder", and using your browser login for posts that need one. If downloads start failing, run `npm run docker:update`.

## Android app

On an Android phone, version 7 or newer, open this link, then open the downloaded file to install it:

https://github.com/dharshakch97/stash/releases/latest/download/stash.apk

It downloads on the phone itself, so it needs no computer. It asks where to keep your videos, then works like the web app: paste a link, and find your videos by folder or search. It can save in the background, and it tells you when there is a new version. The first time you update, Android asks you to allow Stash to install apps.

Merging a pull request that changes the Android app into `main` publishes a new version, and the link above then gives that one. Merging into a `release/` branch also publishes a version, but only on the releases page: the link does not change. Changes to the web app or the documents do not publish anything. Each version also has a `version.json`, with its number, notes, APK address and checksum, which the app uses to find updates. To publish by hand, open **Actions > Android APK > Run workflow** on GitHub.

To build it on a Mac, install Java 17 and the Android SDK, set `JAVA_HOME` and `ANDROID_HOME`, then run `npm install` and `npm run apk` in `apps/mobile`.

## Where your videos are

In `~/Movies/Stash`, in real folders you can open in Finder:

```
Stash/
  YouTube/    Videos, Shorts, and your own
  Instagram/  Reels, Posts, Stories, and your own
  X/          Videos, GIFs, and your own
```

The folder is the library. Files you add, move, rename or delete in Finder show up the same way in the app. To keep it somewhere else, copy `.env.example` to `.env` and set `STASH_DIR`.

A hidden `.stash` folder inside it holds notes, source links, watch positions and thumbnails. To back everything up, copy the whole Stash folder while the app is stopped.

## When a download fails

- **It worked before:** the site probably changed. Run `brew upgrade yt-dlp`.
- **"This post needs a login":** choose your browser under Profile, "When you save". Use it only when needed; saving a lot this way can get an account limited. Safari also needs Full Disk Access for Terminal.
- **"Confirm you are not a bot":** wait a while and try again.

Save videos for your own viewing. They belong to the people who made them.

## Releases and changes

Everything that has changed, newest first. The Android version is on the app's [releases page](https://github.com/dharshakch97/stash/releases). The web app has no releases: it is always the code in this repository.

### Android 0.8, 2 January 2027

New, as in the web app:

- Move a video to another subfolder, or to a new one. Rename it, or delete it. No file is ever overwritten
- Write a note for each video. Search finds words in notes too
- Videos and audio continue where you stopped

Notes and places follow a file when you move or rename it, also in a file manager. They are kept in the app on the phone, so removing Stash removes them. The videos stay.

Better:

- In the icon, every play button is at the centre of its card and leans with it, and more of the red and black cards shows, in both apps

### Android 0.7, 2 January 2027

New:

- Updates from inside the app. When there is a new version, Stash shows "Update available" on the home page and in Profile. It downloads the update, checks it, then Android asks you to confirm
- A notification says when the update is installed, and opens Stash

Install this version from the link once. After that, Stash can update itself.

### Android 0.6, 30 December 2026

New:

- "Update downloader now" in Profile, with the current yt-dlp version
- When saving or looking up a video fails because the site has changed, Stash updates yt-dlp and tries once more

Fixed:

- On Android 7.0, yt-dlp was never updated, because the phone did not trust GitHub's certificate
- Some errors began with technical text

### Android 0.5.9 and web app, 30 December 2026

Fixed:

- Files saved earlier with codes such as `&amp;` in their names: Stash lists them on the home page and offers to rename them. No file is overwritten, and notes are kept
- The line under "Cancel" and other text links in the Android app was cut off

Better:

- While a video is looked up, the save screen shows its link
- The web app shows the outline of the save screen too, instead of a spinner

### Android 0.5.8, 30 December 2026

New:

- When you open Stash after copying a link from YouTube, Instagram or X, it starts saving it. Each copied link is used only once
- Profile has a setting to turn this off. "Ask each time" now covers copied links too

### Android 0.4, 28 December 2026

New:

- Share a link to Stash from YouTube, Instagram or X. It saves without opening the app, with your usual quality and the default subfolder
- "Ask each time" in Profile opens the save screen for shared links instead
- Saving goes on in the background, with progress and Cancel in a notification
- Several links can wait in a queue. They are saved one at a time, and the queue is kept after a restart
- Links that could not be saved stay in the list with the reason, to try again or remove

### Android 0.3.5 and web app, 28 December 2026

Fixed:

- Names of new videos from X show `&` instead of `&amp;`
- M4A shows an estimated size for videos from X
- With no internet, the Android app tells you to check your connection

Better in the Android app:

- While a video is looked up, the save screen shows its outline instead of an empty page

### Android 0.3.3 and web app, 28 December 2026

New in the Android app:

- Pasting a link looks up the video first and opens a save screen. Nothing downloads until you tap Save
- Choose from the qualities the video really has, with estimated sizes
- Save the sound only, as MP3 or M4A
- Choose the name and the subfolder, or make a new subfolder, before saving
- The last quality, and the last subfolder for each app, are remembered
- Audio files show a music icon and have their own player
- A Profile setting for links shared to Stash: use the usual choice, or ask each time. It takes effect when sharing is added

New in the web app:

- MP3, next to M4A (which was called "Audio only")
- The last quality and subfolder are remembered here too
- 240p and 144p, for old videos that have nothing better

### Android 0.2.2, 27 December 2026

New:

- A top bar with the folder menu, search and profile
- A folder menu with every subfolder, how many videos each has, and "New subfolder"
- A page for each app in its own colours, with a tab for each subfolder
- Search by video name or folder
- A profile with your name, videos and storage for each app, and where videos are kept
- "Recently saved" as pictures, names only, or details
- A new app icon: three video cards, also used in the web app's browser tab

Fixed:

- Names of new videos from X no longer end in "https t.co ..." (web app too)
- The "Saved" message still shows after you visit another screen while a video saves

### Android 0.1.1, 27 December 2026

New:

- The first Android app: choose a folder, save from YouTube, Instagram and X, and play the video
- Android 7 and newer, on 64-bit and 32-bit phones
- yt-dlp updates itself once a day
- The APK is built, signed and published by GitHub Actions

Fixed before release:

- On Android 7, the folder picker did not show the phone's own storage

### Web app, 27 December 2026

New:

- One repository for the web app, server and Android app
- Docker, with `npm run docker`

Fixed:

- In Docker, a video moved in Finder lost its note

### Web app, 26 December 2026

- The first version: save by link, choose the name, quality and subfolder, watch, take notes, move, rename, delete, search and profile

## Coming next

Later, for both: selecting several videos at once.

On hold: Threads, which has no dependable downloader yet, and sign-up for other people.

Known limits:

- Sites change often. If saving fails, update yt-dlp (`brew upgrade yt-dlp`). The Android app does this by itself.
- X sometimes refuses downloads for a while. Try again later.
- iPhones cannot install the app.
- Some phone brands stop apps in the background to save battery. If saving stops, allow background use for Stash in the phone's battery settings. The queue goes on when Stash is opened.

## Branches

`main` and `release/` branches change only through a pull request, and its checks must pass first. They cannot be deleted or force-pushed.

- `feature/<what-it-adds>`, for example `feature/share-to-stash`
- `fix/<what-was-wrong>`, for example `fix/keyboard-covers-save`
- `release/<version>`, for example `release/0.3`, to fix a version while `main` moves on

## How the code is arranged

One repository with npm workspaces. Run every command from the top folder.

- `apps/server/` the API. In `src/`: `library.ts` reads and changes the real folders, `downloader.ts` runs yt-dlp one download at a time, `db.ts` is SQLite for what a file cannot hold, `index.ts` answers only to this computer
- `apps/web/` the React pages
- `apps/mobile/` the Android app, with its own `npm install`. The Kotlin part that runs yt-dlp is in `modules/stash-downloader`
- `packages/shared/` link matching, safe names and types used by every app
- `Dockerfile`, `compose.yaml` the server and web pages in one container

`npm test` checks the links, names and folder rules.
