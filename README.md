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

## Android app (test version)

On an Android phone, version 7 or newer, open this link, then open the downloaded file to install it:

https://github.com/dharshakch97/stash/releases/latest/download/stash.apk

It downloads on the phone itself, so it needs no computer. It asks where to keep your videos, saves pasted links there and plays them. Keep the app open while it saves.

To publish a new version, open **Actions > Android APK > Run workflow** on GitHub. The link above always gives the newest one.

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

## Not included yet

Threads, the full phone app, sign-up, and selecting several videos at once.

## How the code is arranged

One repository with npm workspaces. Run every command from the top folder.

- `apps/server/` the API. In `src/`: `library.ts` reads and changes the real folders, `downloader.ts` runs yt-dlp one download at a time, `db.ts` is SQLite for what a file cannot hold, `index.ts` answers only to this computer
- `apps/web/` the React pages
- `apps/mobile/` the Android app, with its own `npm install`. The Kotlin part that runs yt-dlp is in `modules/stash-downloader`
- `packages/shared/` link matching, safe names and types used by every app
- `Dockerfile`, `compose.yaml` the server and web pages in one container

`npm test` checks the links, names and folder rules.
