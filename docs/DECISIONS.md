# Decisions so far

A summary of the planning discussion from 26 and 27 December 2026. `CLAUDE.md` has the rules that apply now; this file explains how they came about.

## The problem

The owner likes videos on Instagram, YouTube and X and wants to keep them to watch later, even offline. The apps do not allow downloading, and the browser tools that do are full of ads.

## How it developed

1. **yt-dlp** was chosen as the downloader: free, open source, and it covers all three sites.
2. **A first simple version** (one server file, one page) was written and then replaced. None of it is used.
3. **Design came first**, before any code. The first design had large folder cards on the home page. The owner asked for changes:
   - app name top left; search and profile icon top right
   - a menu button that opens a left panel with every subfolder
   - a smaller headline above the paste bar
   - the name beside the paste bar changes with the copied link
   - "Recently saved" with grid, names and details views
   - no folder cards on the home page
   - a custom name before downloading
   - a profile page with name, username, join date and stats
   - the phone layout to match
4. **Storage changed.** A home server reached from the phone was suggested. The owner did not want videos uploaded anywhere: they stay on the device, and the app shows that folder.
5. **An Android app was discussed**, because a web page cannot run yt-dlp on a phone. The owner chose to do the web app first, so it runs on the Mac as a local server with a browser page.
6. **Threads was put on hold.** Neither yt-dlp nor gallery-dl supported it when checked on 26 December 2026.
7. **The phone app will be an Android APK.** On 27 December 2026 the owner ruled out using the Mac as the downloader for the phone, because it needs two devices switched on. A cloud server was discussed and not chosen: YouTube often blocks them. The app will ask where to keep videos when first opened.
8. **The code became a monorepo with Docker**, before starting the Android app. Docker runs the server and web app. It does not run the phone app.
9. **The APK is shared by link**, built by GitHub Actions and published as a GitHub release. The owner wants a link for a few people, not a wide release.

## Technical choices

| Choice | Why |
|---|---|
| Local Node server with a web page | A browser cannot run yt-dlp or manage folders by itself |
| Fastify, React, Vite, TypeScript | Suits the owner's JavaScript and Node background |
| SQLite through `node:sqlite` | One user, one file, nothing to install. PostgreSQL and a queue library were considered and are not needed |
| Plain SQL and plain CSS | Drizzle and Tailwind were planned, then dropped to keep the app small |
| Library inside `~/Movies` | A normal place for videos, easy to open in Finder |
| "Show in Finder" instead of "Save to device" | The file is already on the device |

## The name

"Stash" is a working name for private use. If the app is ever public, choose another:

- Stash is already the name of a self-hosted video organiser.
- "Hoard" was considered. A similar app called Hoarder was renamed Karakeep in 2025 after a trademark dispute.
- Hindi ideas: Sanjo (संजो, from "to save with care"), Pitara (पिटारा, a box of interesting things). None has been checked for availability.

## Later

- **Phone app.** Android is realistic: React Native with Expo, a small Kotlin module and the youtubedl-android library, installed as an APK. iPhone does not allow an app to run a downloader like this. Whether the owner's phone is Android has not been confirmed.
- **Accounts.** Downloading videos for other people brings legal, blocking and bandwidth problems. Settle those before opening sign-ups.
- **Threads**, once there is a dependable way to download from it.
- **Selecting several videos** to move or delete together.

## Risks to remember

- Sites change often and break downloads. Updating yt-dlp usually fixes it.
- YouTube may ask to confirm "you are not a bot".
- Some Instagram and X posts need a login. Heavy use with a login can get an account limited.
- Downloading generally goes against these sites' terms. Keep it to personal viewing and do not re-upload.
- There is only one copy of the videos unless the Stash folder is backed up.
