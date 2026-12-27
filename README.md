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

Threads, the phone app, sign-up, and selecting several videos at once.

## How the code is arranged

- `server/library.ts` reads and changes the real folders
- `server/downloader.ts` runs yt-dlp, one download at a time
- `server/db.ts` SQLite, for what a file cannot hold
- `server/index.ts` the API, which answers only to this computer
- `shared/types.ts` link matching and types used on both sides
- `src/` the React pages

`npm test` checks the links, names and folder rules.
