# GN 2.0

A single-page browser game site with no ads or trackers of its own, and optional accounts with cloud saves. It runs entirely on GitHub Pages and uses Firebase for accounts.

Most games come from the community-run gn-math library on jsDelivr. GN Originals adds about 690 open-source games: 65 hand-picked ones in their own row, plus 667 tiny js13kGames entries under the js13k tag. The hand-picked ones include 2048, Hextris, HexGL, A Dark Room, Untrusted, Trimps and Bubble Shooter. All of them are kept with their licenses in [SCHSwork/GN-originals](https://github.com/SCHSwork/GN-originals). About 420 games from the Selenite, 55GMS, BCHS and Radon unblocked sites are added too (see below). About 320 **partner games** from html5games.com (Famobi) and about 2,000 from Playgama are linked too; those can show Famobi's ads and are always marked **AD** (see below).

## Features

**Playing**
- **Today's pick** (game of the day) at the top of the page, the same for everyone each day
- **Smart search** that handles typos, missing spaces and abbreviations ("geomtry dash", "fnaf"), and works together with tag filters. When few names match ("horror", "two player games", "sudoku") it shows every game of that kind or the closest ones
- Sort by name, newest, date added, popular, trending, top rated or my most played
- Filter by **genre** (17 genres), **source** (library / GN Originals / js13k / partner games), **show** (not played yet, played, favorites, hide broken, well liked) and **type** (ports, Flash, emulators…)
- **NEW** badges on the 12 most recently added games
- **Your games**: one compact row that switches between Recent and Favorites (☆ on any card)
- **Find me a game**: describe what you want ("chill puzzle, nothing scary", "games like Slope", "zombies") and get suggestions with reasons, plus picks based on what you play. It uses `config/game-info.json` (genres, a one-line description and keywords for every game), runs in the browser, and sends nothing anywhere. Optional **AI picks**: set `AI_FINDER_URL` in `js/finder.js` to a Cloudflare Worker running `tools/ai-finder-worker.js` (which calls a [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) server), and the finder also asks an AI to choose from the matching games. Players can switch it off in the finder, and it falls back to the normal results if the AI is slow or down
- **Game jam games switch** above All games hides the js13k games everywhere
- **Partner games switch** above All games hides the html5games.com games everywhere
- **Random game** button (hold it for options: genre, source, unplayed only, favorites, skip broken)
- **Keyboard shortcuts** (press **?**) and full keyboard / screen-reader support
- **Keys go to the game**: the game gets the keyboard as soon as it opens and after you click a button above it (`js/game-keys.js`); emulator games show which key is which console button
- **My Stats** (Settings): total play time, games tried, % of the library explored and your most-played games
- **Loading bar** with real progress, size and time left for big games; games over 60 MB also say "this is a big game, it can take a minute to load" so nobody closes one thinking it's stuck
- Fullscreen, **mute** (or Alt+M), rate and close from the game's top bar; a **⋯ More** menu holds favorite, restart, game info, **save backups**, **copy link to this game**, open in new tab, download, report broken and **clear this game's data** (only that game's saves are removed; other games aren't touched)
- **Volume, speed and keys** (⋯ More, `js/game-tune.js`), remembered per game: a volume slider, Faster/Fastest graphics for games that lag on slow Chromebooks, WASD as arrows or arrows as WASD, a frames-per-second counter, the time, and a reminder for the end of class
- **Save backups** (`js/game-extras.js`): each time a game closes, its progress is copied into the browser's `gnmath-backups` database (the last 3 different ones per game, plus copies made before clearing or restoring). ⋯ More → Save backups restores one, backs up now, or saves/loads a backup file. Backups only cover what the site saw the game save, the same list "Clear this game's data" uses, and they're left out of cloud saves.
- **Download sizes**: games over 5 MB show their size on the card, and Show → **⚡ Quick to load** lists games under 10 MB. The nightly game check (`tools/check_games.mjs`) measures what each working game downloads while it starts and saves it to `config/game-sizes.json` (kilobytes per game id). js13k and WASM-4 games are always small, so they count as quick without being measured.
- **Game links**: `?play=<id>` opens that game when the site loads (⋯ More → Copy link makes one), then it's taken out of the address bar

**GN Originals**
- A row of open-source games from [SCHSwork/GN-originals](https://github.com/SCHSwork/GN-originals), also under the **GN Originals** tag
- Each game's Info panel shows who made it, its license and its source code
- They still load if the main game library is down
- To add one, follow the steps in that repo's README; the site picks it up on its own

**Partner games (may contain ads)**
- About 2,000 more come from [Playgama](https://playgama.com/), uploaded there by their developers, listed in `config/partner-games-playgama.json` (ids 220000+). They play from `playgama.com/export/game/<slug>` and follow the same rules below. Only games without in-game purchases are listed, brand knock-offs and gambling or dating themes are left out, and GN 2.0 has no Playgama account, so it earns nothing.
- About 320 free games from [html5games.com](https://html5games.com/), made and hosted by Famobi. html5games.com lets any site link its games for free as long as the games keep their own ads, so these games are **linked, not copied**: they load from `play.famobi.com` in a sandboxed frame (it can open new tabs but can't navigate GN 2.0 away), and their ads can't be removed.
- Every one has a yellow **AD** badge on its card, a "May contain ads from html5games.com" notice above the game and an explanation in its Info panel. They're never Today's pick, and the Privacy Policy and Terms explain them.
- If html5games.com is blocked on the network (common at schools), the site notices that their pictures can't load and hides them automatically, with a note on the switch; players can still choose to show them.
- GN 2.0 doesn't earn anything from these ads and sends Famobi nothing about players.
- The list is `config/partner-games.json` (ids 200000+; `pkg` is the Famobi game id, `thumb` the cover file name). Entries with `"libraryDuplicate": true` are games the library or GN Originals already has, so they're hidden. To remove one, delete its entry.

**UBZone games**
- About 90 games from the unblockedzone site and the repos it uses ([s0n-1m-cr1n3/sc13nc3](https://github.com/s0n-1m-cr1n3/sc13nc3)) that GN 2.0 didn't already have: Eaglercraft versions and clients, FNF mods, Baldi games, Bendy, Undertale, Subway Surfers, Infinite Craft and more. Pick **UBZone games** under Source to see just them.
- The list is `config/ubzone-games.json` (ids 300000+). It's pinned to one checked commit (`ref`), and `pins` pins every other repo the games load from to the commit that was scanned. `js/ubzone.js` rewrites the games' links (`@main`, `@latest`, no version) to those commits, so the games always load the scanned version, never a newer one.
- It also takes out Google Analytics, Tag Manager, Cloudflare analytics and ad-bidding tags from game pages before they run, and leaves a do-nothing `gtag()` so the games don't break.
- Every game file and every outside folder it loads (including compressed Unity code) was scanned before it was listed. Still left out: ad SDKs built into the game code, games that redirect to Yandex, developer site locks, repos that are deleted or private, games whose Unity files load more code from a branch at run time, a broken file, a missing file, and two kidnapping/abuse joke games.
- The 3 Scratch games open on scratch.mit.edu in a new tab.
- **Ro16 [DEMO]** (a 2016-style block game, about 300 MB) has its own page, `play/ro16/`, and opens in a new tab. It uses threads, which need cross-origin isolation: `play/ro16/coi-serviceworker.js` (MIT, [gzuidhof/coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker)) adds the headers GitHub Pages can't, only for that folder. The page loads every file from the checked commit, starts the game's threads from a same-origin copy of its script, and blocks every web request except its own files (the engine tries a developer's `localhost:4015` test server, which fails either way).
- Each game lists its `sources`: the exact repos (and commits) its files come from. They're shown in the game's Info panel, on the takedown form when someone picks a UBZone game, and on the request in Admin Panel → Takedowns, so rights holders can also go to the original repos or file a DMCA notice with GitHub.
- `probes` lists one small file in every repo (at its pinned commit). The status light checks the unblockedzone one from the player's network; the GN Status page ([SCHSwork/Homework-](https://github.com/SCHSwork/Homework-)) checks all of them every minute in the browser and every 10 minutes from its server monitor. When you change `ref` or `pins`, update `probes` to match.
- To add more later, scan the new files the same way and only point `ref` or `pins` at commits you've checked.

**Selenite and 55GMS games**
- 213 more games from two other unblocked sites, checked the same way as the UBZone games: 66 from Selenite ([selenite-cc/selenite-old](https://github.com/selenite-cc/selenite-old), its last copy on GitHub; the current Selenite repo was taken off GitHub) and 147 from 55GMS ([55gms/assets](https://github.com/55gms/assets)). Pick **Selenite games** or **55GMS games** under Source to see just them.
- The lists are `config/selenite-games.json` (ids 400000+) and `config/55gms-games.json` (ids 500000+), in the same format as `config/ubzone-games.json`, each pinned to one checked commit (`ref`). An entry can name the game's maker (`by`); `sources` defaults to the game's folder at that commit. `roots` points files a page loads from its own site (`/assets/js/game-loader.js`, `/emulatorjs/…`) at their copy in a checked repo, and `drop` lists site files to take out instead (55GMS's `/assets/js/script.js` carries its analytics and ads).
- `js/ubzone.js` handles all three collections (`MIRROR_COLLECTIONS`). Selenite and 55GMS pages also go through the site's ad cleaner: game-portal SDK files (Poki, CrazyGames, GameDistribution, GameAnalytics) and frame-busting code are taken out before the game runs, and the stand-in SDK answers the games' calls with no ads.
- Left out: games that pull in other ad networks (CPMStar, AdSense/H5 ads, GameMonetize, Kongregate, Lagged, Famobi, GameSnacks, GamePush, ubg235 wrappers), games whose Flash file shows ads, games that load code from a branch of another repo, games that need 55GMS's own server (now.gg streams, Roblox), games GN 2.0 already had, and the 55GMS Flash games (they need the 55GMS player's `?swf=` link).
- Every listed game was opened in a test browser (`tools/check_games.mjs`) before it was added, and games that didn't start or tried to reach an ad host (Poki's ad servers, Newgrounds/CPMStar ads inside Flash files, FRVR, tracking counters) were taken out.

**BCHS and Radon games**
- 208 more: 194 Flash games from BCHS Unblocked Games ([tw31122007/BCHS-Unblocked-Games](https://github.com/tw31122007/BCHS-Unblocked-Games)) and 14 HTML5 games from Radon Games' files repo ([Radon-Games/Radon-Games-Assets](https://github.com/Radon-Games/Radon-Games-Assets)). Pick **BCHS games** or **Radon games** under Source.
- Lists: `config/bchs-games.json` (ids 600000+) and `config/radon-games.json` (ids 700000+), same format as the other collections. BCHS entries point straight at a `.swf` file; `mirrorSwfPage` in `js/ubzone.js` makes the page that plays it with the site's own Ruffle, and blocks links the game tries to open.
- Every Flash file was unpacked and searched before it was listed: files with CPMStar, Newgrounds, Google/DoubleClick, Spil, GamezHero or pre-roll ads in them were left out (111 of them), as were files over jsDelivr's 20 MB limit. MochiAds and MochiBot (both long shut down) are allowed, and blocked anyway.
- Radon's main repo doesn't hold its games (they play from its own server); only the ones in its old files repo (February 2023) are listed.

**Reliable**
- Every game-library file has three sources (jsDelivr → GitHub → githack). Failed or filtered sources are skipped automatically, and the last game list is kept as an offline backup. When the source a game uses is down or blocked, its links move to one that's been checked and works (jsDelivr's backup addresses, then githack, then GitHub), both in the page and for files the game asks for while it runs (`adaptGameToMirrors` / `gameMirrorHook` in js/app.js). When GitHub is the only source left, scripts and stylesheets are loaded from it as local copies, since browsers won't run them straight from GitHub.
- Downloads a game makes while it runs also avoid repos jsDelivr refuses (`refusedRepoHook` in `js/app.js`): Bendy and the Ink Machine's own loader asked for files from an account jsDelivr blocks, and crashed. Files that moved go to their new place (`GAME_FILES_MOVED`).
- **Nightly game check** (`tools/check_games.mjs`, GitHub Actions): opens games in a test browser and marks the ones that don't start, crash or freeze. It waits for big games to finish downloading and counts a game as crashed if a script fails and the screen is left blank or stuck on loading. Results are in the Admin Panel under **Game check** (`config/game-health.json`).
- **Weekly source scan** (`tools/source_scan.mjs`, Sundays): goes through every repo the games download from (`config/game-sources.json`, noted by the nightly check). Repos and accounts jsDelivr starts refusing are added to the site's list by themselves, so those games switch to GitHub before anyone notices; repos deleted from GitHub get their files added to the GN 2.0 Server's rescue list; game files missing at their source are listed under Game check. Results: `config/source-scan.json`.
- **Duplicates**: when two collections have the same game (checked by its files, not just the name), the extra copy is hidden and its links and favorites go to the main one (`SAME_GAMES` in `js/app.js`; add `"extra id": "main id"` to merge another pair).
- **Error log** (Admin Panel → Errors): errors players run into are sent automatically (`js/errors.js`), added up by the GN 2.0 Server, with which kinds of device each happens on. A resolved error opens again if it comes back. Errors that don't affect the game (service workers, mouse lock before a click, missing fonts, Wake Lock) aren't logged.

**Clean games**
- Ad loaders, ad banners and Google Analytics are stripped from every library and GN Originals game before it runs, and known ad and tracking hosts are blocked as a backup.

**Accounts and saves** (optional, username only, no email)
- Cloud saves of all game progress and site settings, synced every 2 minutes, when a game closes and on sign-out
- Asks which copy to keep if another device saved newer progress
- Change password and delete account from the Account panel
- **Export / Import Data** to back up progress to a file (same format as cloud saves)
- **Delete account** removes the account, its cloud save and its ratings and reports

**Community**
- Like / dislike ratings (one vote per account), shown on cards after 3 votes
- **Report Broken**: games reported by 3+ people in 14 days get a warning flag on their card

**Privacy tools**
- **Panic button** (⚠ in the header, or the <kbd>`</kbd> key) jumps to a safe site. The site and key can be changed in Settings.
- Tab cloak presets (Canvas, Classroom, Drive) and **Hide page in tab previews**: a blank white cover when you're about to leave the tab (switching tabs or windows, the mouse heading to the tab bar, or, on the strongest setting, any edge or holding Ctrl/Alt), gone as soon as you move the mouse or press a key, fullscreen games included
- `/` jumps to the search bar

**Settings**
- Light/dark mode, color themes, custom color, card size, font size, compact header, reduced motion

## Owner panel

Open it from **Settings → Owner Panel**. It unlocks with a **GitHub token** for an account that can push to this repo. The token is checked with GitHub and saved only in that browser.

From the panel you can:
- set the site to **open**, **locked** or **shut down**
- see **broken reports** (most reported first) and disable a game in one click
- make accounts **trusted reporters**: one report from them flags a game right away
**Admin Panel** (Settings → Admin Panel, for game admins, no GitHub token needed):
- see every account (username, joined, last seen, ratings/reports/submissions), with search and filters
- make or remove **game admins** and **trusted reporters**, **suspend** accounts (with a reason), remove an account's ratings and reports, or delete its submissions
- the first game admin is added once in the Firebase console (`admins/<account id>`); after that, admins add others from the panel
- **Sessions**: everyone on the site now, with Find screen, jumpscares, **pranks** (they work in fullscreen and on the game itself) and **boots**. These are stamped with the real time, not the sending computer's clock, so a computer with a wrong clock can still send them.
- **Errors** and **Game check** (see Reliable above)

Owner Panel also lets you:
- review **game submissions** sent with "Submit a game": approve, mark added, reject (with a note) or delete. This needs a one-time admin setup: in the Firebase console, add a document `admins/<your account id>` (the panel shows the id), and publish the latest `config/firestore.rules`
- disable individual games
- set an announcement banner, a message of the day and extra footer links
- choose **new-visitor defaults** (theme, card size, sort, and so on)

Changes are saved to `config/owner-settings.json` in this repo, and every visitor loads them on their next visit.

**Making a token:** go to github.com → Settings → Developer settings → Fine-grained tokens → **Generate new token**. Give it access to **only this repository**, with **Contents: Read and write**. Never commit a token or paste it anywhere public.

## Files

```
index.html             the page (plus the tiny tab-cloak script that must run first)
sw.js                  background helper: caches covers, lets the site open offline
manifest.json          app name and icons for "install as app"
CHANGELOG.md           everything that's changed, newest first (also in the site footer)
vendor/libs/           the site's own copies of libraries games load from CDNs (jQuery, JSZip,
                       Phaser, p5…), made by tools/vendor_libs.py; listed in config/local-libs.json
covers-small/          small copies of the game covers (same picture, scaled to fit 640 px),
                       made daily by tools/build_small_covers.py; listed in config/small-covers.json

css/styles.css         the shared styles, scenes, and the style picker's previews
css/skins/<style>.css  one file per site style (Arcade, Aquarium, Receipt...), loaded only
                       while that style is on; edit a style's look there
js/
  ui.js                notices, dialogs, accessibility helpers (loaded first)
  originals.js         GN Originals: loads games.json from SCHSwork/GN-originals
  partners.js          partner games from html5games.com: AD badges, player, blocked-network check
  app.js               game list, search, cards, player, ad/tracker removal,
                       backup sources, settings, owner panel, panic button, tab cloak
  accounts.js          accounts and cloud saves (Firebase)
  lazy.js              loads owner.js, feedback.js, submit.js and identify.js
                       the first time they're needed
  owner.js             the Owner Panel
  library.js           favorites, recent, play time, stats, Today's pick,
                       ratings and reports, keyboard shortcuts
  filters.js           Genre / Source / Show filters
  finder.js            game finder and random game options
  submit.js            Submit a game form and owner review
  admin-core.js        Role checks, profile heartbeat, action log (every page)
  admin.js             Admin Panel: accounts, roles, suspensions (loaded when opened)
  loading-bar.js       game loading bar
  game-menu.js         the ⋯ More menu and per-game data clearing
  game-tune.js         ⋯ More → Volume, speed and keys
  url-options.js, service-worker-setup.js    small start-up helpers
  skins.js             site styles: the list, the picker, loading css/skins/ files,
                       and the Aquarium and Pop-up book animations
  scenes.js            scene backgrounds, your own picture, the frame-rate limit for
                       looping animations, and Lighter effects (auto-detects slow devices)

assets/icons/          site icon at every size
config/
  owner-settings.json  site-wide settings, written by the owner panel
  firestore.rules      Firebase database security rules
  game-info.json       genres, description and keywords for every game (used by filters and the finder)
  partner-games.json   the html5games.com partner games (may contain ads)
tools/
  smoke_test.mjs       quick browser test of the site, run on every push
  check_games.mjs      the nightly game check (config/game-health.json, game-sizes.json,
                       game-sources.json)
  build_play_counts.mjs  saves play counts to config/play-counts.json, daily
  source_scan.mjs      the weekly source scan (config/source-scan.json, rescue-files.json,
                       and the jsDelivr lists in js/app.js)
  stamp_versions.py    run after editing css/ or js/ (including css/skins/) so browsers load the new version
```

## Firebase setup

Accounts, cloud saves, ratings and reports use the Firebase project set in `FIREBASE_CONFIG` in `index.html`. That config is meant to be public; the database rules are what keep data safe.

To use a different project:
1. Create a Firebase project (the free Spark plan is enough).
2. **Authentication → Sign-in method:** enable **Email/Password**.
3. **Firestore Database:** create the `(default)` database in production mode.
4. **Firestore → Rules:** paste in `config/firestore.rules` and click **Publish**. Republish it whenever that file changes.
5. **Project settings → Your apps → Web:** register an app, then copy its config into `FIREBASE_CONFIG` in `index.html`.

If `FIREBASE_CONFIG` is set to `null`, the account features are turned off and the rest of the site still works.

## Legal

The site includes a Privacy Policy, Terms of Use and a DMCA page (links in the footer). Games belong to their creators. Takedown requests for library games go to the gn-math library that hosts the files. For GN Originals, open an issue on SCHSwork/GN-originals. Partner games aren't hosted here at all; they're links to html5games.com, and removal requests go to the site's email.
