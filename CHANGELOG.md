# Changelog

All the changes to GN 2.0, newest first.

## 2026-12-25 — Sudoku, Four in a Row, a clock in games, and readable text in every style
- **Sudoku** and **Four in a Row**, made for GN 2.0 (`play/sudoku/`, `play/four/`), since players search for them and there were none. Sudoku has four levels, notes, hints, undo and best times; every puzzle has exactly one answer. Four in a Row plays against the computer (Easy, Medium, Hard) or a friend on the same keyboard. Searching "connect 4" finds it.
- **The time in games, and a reminder** (⋯ More → Volume, speed and keys): show the clock over the game, or set one reminder ("Remind me at 10:43") for the end of class, so there's time to save. Both show in fullscreen, where the Chromebook's own clock is hidden.
- **Text you couldn't read, in 27 of the 36 site styles.** Every panel was checked in every style:
  - Denim hid the ⋯ More menu, dialogs, the GN Craft banner and the home tabs (cream on cream). Soft UI and Spreadsheet hid the whole bar above a game (white on white).
  - Buttons in a light accent color had white text (yellow, mint, sky blue). `--on-primary` (js/ui.js) now picks white or near-black for the color in use, custom colors included.
  - Links in panels were the browser's dark blue, on dark panels.
- **The finder and Random include GN 2.0's own games.** Agar Arena, Draw & Guess, nitro.car, King Dies Rich and others were skipped as if they were links to other sites. (Random leaves out the ones that need other players or an account.)
- **The home page starts faster on slow Chromebooks:** the NEW badge recounted every game's date for every card.
- **Settings:** switches and menus have names for screen readers.
- **GN 2.0 Server:** the library copy tries again when GitHub answers 503, instead of being skipped until the next run.

## 2026-12-24 — Better search, and less to download
- **Searches that match no names show games anyway** (`searchMore` in `js/finder.js`). The search box only knew names, so "horror" found one game and "two player games", "mini golf" and "sudoku" found none. It now shows every game of that kind, or the closest ones, using the game finder's descriptions. Well-known games GN 2.0 doesn't have ("fortnite", "btd6") lead to the nearest thing (`SEARCH_INSTEAD`), with an "Ask for this game" button. A game that's turned off says so.
- **Filters that hide what you searched for say so**, with a button to clear them.
- **Game info works at school again.** For library games it asked GitHub, which answers 60 questions an hour per network, and a school is one network: after that it stayed on "Loading..." for good. It also downloaded over 2 MB of play counts. It now opens right away from what the site already has, and shows the description, kind, download size and your play time.
- **81 UBZone covers are small again: 74 MB is now 1.5 MB.** Their repo was deleted from GitHub, and the daily job then deleted the small copies it had. A cover whose source is gone now keeps its copy, and covers are also read from jsDelivr and the GN 2.0 Server.
- **Play counts where the GN 2.0 Server is blocked** come from a small file on the site (`config/play-counts.json`, 10 KB, saved daily by `play-counts.yml`) instead of 2.4 MB in 20 requests to jsDelivr.
- **Nightly game check:** a game that stays blank until you click gets a click before it's called broken. EaglerCraft 0.3.0 was never broken.

## 2026-12-24 — Volume, faster graphics and movement keys
- **⋯ More → Volume, speed and keys…** (`js/game-tune.js`), remembered for each game:
  - **Volume**, 0 to 100%. Before there was only mute.
  - **Graphics: Full, Faster or Fastest**, for games that lag on Chromebooks. The game is drawn smaller and stretched over the same space, so it draws half (Faster) or a quarter (Fastest) of the dots. In a test where the graphics were the slow part, frames per second went from 5 to 11 and 19. It works right away for games that fill the window; games that always draw at one size don't change, and the panel says so. Kept on the device, not in cloud saves.
  - **Movement keys:** WASD can work as the arrow keys (the up and down arrows on a Chromebook are half size), or the arrows as WASD. Typing in a text box still types letters.
  - **Show frames per second**, for all games.
- A game that stays under 20 frames a second offers Faster, once per game.
- **Mute works in UBZone games.** Their pages never got the sound code, so the button did nothing.

## 2026-12-24 — Firebase reads, the approve button and missing game files
- **The GN 2.0 Server stops wasting Firebase reads.** When a player's Live Save couldn't become a cloud save, the server tried again every minute for good and asked Firebase about every piece each time: 27,000 reads on December 24 with nobody online, more than half the free 50,000 a day. Failures now wait 5 minutes, 15 minutes, 1 hour, 6 hours, then once a day (`promoteWaiting` in `server/server.js`), and the third one in a row shows in Server Activity.
- **"Works, add it" adds the game.** The job that adds play-tested games couldn't read the Firebase key (the secret has a line break in the middle of it, which Google's Python library turns down), so no approved game was ever added. `tools/apply_game_tests.py` now reads it the way the other tools do.
- **A game file missing at its source comes from the GN 2.0 Server, then GitHub** (`gameFileElsewhere` in `sw.js`). When a repo is deleted, jsDelivr loses some of its files from one hour to the next; Antidisestablishmentarianism and FNAE Last Breath failed the game check that way while the server had every file.
- **Read player reports** (Actions) can also read ideas (`type: feature`), with their votes.

## 2026-12-25 — Shell Shockers on the GN 2.0 Server
- **Shell Shockers** (Multiplayer): the 2019 version (0.17.0), run entirely by the GN 2.0 Server with LegacyShell, a fan-made remake of the game's server and page, pinned to one commit. Its own self-updating isn't used.
- **Bots fill public matches up to 6 players** and leave as people join (`GN_SHELL_FILL`). Their names start with "Bot". Private games have none.
- **No accounts:** sign-in, sign-up, the shop and every staff or database command are refused for anyone coming through the tunnel, so no passwords are kept. The analytics, admin panel and Discord add-ons are off.
- **Server:** `shellshock` in `server/games.sh` (pm2 gn-shell-services 4590, gn-shell-game 4591, gn-shell-web 4592, all on 127.0.0.1), passed through at `/shell/` by `GAME_ROUTES`. It works at every server address. Game files are cached for a day.

## 2026-12-24 — Free games in Recompilers
- **Eight ready-to-play open-source games** on the Recompilers page: Freedoom (Phase 1 and 2), The Powder Toy, OpenTTD, C-Dogs SDL, Brogue, Angband, NetHack and Simon Tatham's Puzzle Collection (18 puzzles). `recompilers/games.json` lists them; their files are GN-originals' `recompilers-games` branch, built by `.github/recompilers/build-games.py` from each project's own download.
- **Command & Conquer: Red Alert and Tiberian Dawn:** the open-source engine (Vanilla Conquer) is here, and players choose the folder with their own game files or the free demo. EA never licensed the game files for sharing, so GN 2.0 doesn't host them.
- **LibreQuake** added: the Quake engine with free levels. It's big, so it has a branch of its own in GN-originals (`recompilers-game-quake`, `OWN_SHA` in `recompilers/sw.js`). SuperTux is packaged the same way (`recompilers-game-supertux`) but not listed: in tests it stuck on the first level's title card.
- **32-bit Windows programs work now** (most older games): Wine turned them away before (`WINEGEX_WOW64`).
- **Saves are kept on the device** between plays, for these games and for programs players add.
- **Fixed choppy sound:** it played 10 ms of sound, then 10 ms of silence. The engine's sound player now keeps 60 ms queued, a change `recompilers/sw.js` makes as it serves the engine (`enginePart`).
- **The loading screen says more:** which step it's on, how many Windows files are loaded, the time so far and, from a game's second start on a device, about how long is left.

## 2026-12-24 — Low memory warning
- **Games too heavy for the device ask first:** on a device with about 4 GB of memory, games over 200 MB say they may freeze or crash the tab, with "Play anyway" and "Go back" (from 60 MB on 2 GB devices). It asks once per game. Sizes are the nightly game check's (`config/game-sizes.json`); browsers that don't say how much memory there is (Firefox, Safari) get no warning. `lowRamWarning` in `js/library.js`.
- **Recompilers** warns the same way before a program starts, counting the 2 GB the engine reserves.
- **Recompilers' downloaded engine files are deleted after 2 weeks unused**, like game files. Programs players added stay.

## 2026-12-23 — Recompilers: Windows games in the browser
- **New page, `recompilers/`** (home page tab "Windows games"): add a game's folder or a single .exe you own, press Play, and it runs on 64-bit Wine in the browser. It uses Stellite's open-source engine (BrowserPorts/stellite-gex, AGPL-3.0), which translates the program to WebAssembly and draws with WebGPU. The engine and Wine are built by GN-originals' "Build Recompilers engine" workflow onto its `recompilers-page` and `recompilers-wine` branches, and the page downloads them through jsDelivr (then GitHub, then the GN 2.0 Server), pinned to a commit.
- The player's files never leave their device: they're kept in the browser's storage for this page only, with a Remove button each, and a button to clear the downloaded engine files.
- The page checks the device first (WebGPU and the isolated page the engine needs) and says plainly when it can't run, as on Chromebooks with WebGPU turned off.
- `recompilers/` has its own service worker, which gives only that page the cross-origin isolation headers the engine needs, so the rest of the site and its embedded games are unaffected.
- The site's service worker no longer deletes the Recompilers page's storage (or the engine's) when the site updates.
- Fixed: coming from the home page, Play stayed gray until the page was reloaded by hand. The page now reloads itself once when it isn't isolated yet.
- Fixed: Play opened a "This site can't be reached" page on hosts that drop `.html` from addresses (learnresearch.org). The Recompilers service worker now passes the redirect through.
## 2026-12-22 — Broken games fixed
The game check listed 19 broken games and 3 slow ones. All are fixed, or hidden where the game can't be saved, except BitGun.io, which plays but is heavy enough to freeze the test browser:
- **EvoWars.io, RigBMX, RigBMX 2, PacMan (Horror):** their pictures are asked for in a way browsers let WebGL use (`gameImageHook`).
- **Pizza Tower, Andy's Apple Farm:** never started for anyone. Scripts a game adds while it runs, from a repo jsDelivr refuses, now run from a local copy (`refusedRepoHook`).
- **Happy Wheels:** jsDelivr serves its repo again, so it's off the refused list. Pages that use module scripts take them from the GN 2.0 Server when their repo is refused.
- **Happy Sheepies:** every copy of its data file on GitHub had lost 512 bytes. The original was rebuilt (it matches the checksum in the game) and is in GN Originals.
- **osu!, Steal A Brainrot, Squidward's Sizzlin' Scare, Cat Connection, Sandtrix, Pew Pew, Escape Road 2, Aquatic Beast Force:** small repairs to their pages as they open, listed with the reason for each in `GAME_PAGE_FIXES` (js/app.js).
- **Schools that block jsDelivr and the GN 2.0 Server:** game code over jsDelivr's 20 MB limit now comes from GitHub there. AdVenture Capitalist crashed on every load on those networks.
- **Mad Skills Motocross 2, Fish Eat Fish, Knife Merge, Reel Tycoon:** they start from their Poki script's `onload`, which went away with the script when it was removed, so they sat on a loading or white screen (`sdkTagOnload` in js/ubzone.js).
- **Hidden:** Smash Karts (needs Tall Team's servers, which are too unreliable), Touhou Mother and Flying Gorilla (files gone everywhere), Drift Boss and You Are Jeff Bezos (don't run on other sites).
- **Game check:** it was sending test plays, errors and "game not loading" reports to the GN 2.0 Server through the new Tailscale address. It doesn't any more. It can use game files kept on the server (OMORI only failed in the test because it couldn't), skips hidden games, tries again after a crash with Playwright's own Chromium if Chrome won't start, and says why it crashed on the run's page.

## 2026-12-19 — Backups and more ways to reach everything
So a takedown of GitHub, the domain or one host can't take GN 2.0 down with it:
- **Code backups:** the GN 2.0 Server keeps a full git copy (every branch, tag and commit) of each GN repo listed in `config/code-backups.json`, refreshed every 30 minutes. Branches deleted on GitHub stay in the copy. Once a day per changed repo it also writes a bundle file (the whole history in one file, restored with `git clone NAME.bundle`); the newest 5 stay on the server and the newest goes to Cloudflare R2, ahead of the deleted-games copy, always inside the free 10 GB. If a repo disappears from GitHub, the server says so in its events. Status is in Owner Panel > Server, next to the save backup. Private repos need a read-only token (Owner Panel > Code Backups).
- **More than one server address:** every address of the GN 2.0 Server is listed in `js/servers.js`. If the one in use stops answering, the site asks all of them and switches to the first that does, and remembers it. Draw & Guess, Gamble Zone, Agar Online and GN Craft use the list too, and the service worker caches game files from any of them. Listed: data.learnresearch.org and the Tailscale address gn-server.tailfad7c9.ts.net.
- **Tailscale Funnel:** the server installs Tailscale by itself (`server/tailscale.sh`, run by the updater until it's done) to get a second, free address at `*.ts.net` that doesn't go through Cloudflare or learnresearch.org. The one-time sign-in link and the "allow Funnel" link show in Owner Panel > Server Addresses (owner only). Once it's on, `/health` reports the address and the site remembers it, so it can switch there if the main address is lost.
- **Copies on other hosts:** a new workflow (`mirror-hosts.yml`) pushes every branch to other git hosts and publishes the site to Cloudflare Pages after each publish, once their keys are saved as repo secrets. A GitLab copy publishes the site too (`.gitlab-ci.yml`).

## 2026-12-18 — Games start faster the second time
Game files are now kept on the player's device, the way Stellite keeps theirs:
- Any game file whose address is pinned to a commit (jsDelivr, GitHub or the GN 2.0 Server, with a 40-character commit id) can never change, so the service worker saves it and never downloads it again. A copy saved from one source also answers the others, so a mirror switch doesn't download it twice.
- Files stream straight to disk while the game gets its copy, so big files (Suroi, Godot games) don't sit in memory on a Chromebook. Games that ask for part of a file ("bytes=a-b") get that part from the saved copy.
- Kept small, since each person signed in to a shared Chromebook has their own copy: at most 250 MB per user (or 5% of the space the browser gives the site, if that's less), the files used least recently going first. A game not played for 2 weeks is deleted, and nothing new is saved once the Chromebook has under about 2 GB free. Its own cache, so site updates don't throw it away.
- Settings > Games > "Game files on this device" shows how much is saved and has a Clear button.

## 2026-12-18 — Earn tokens without gambling
New **Earn** tab in the shop (also linked as "Earn more" next to the balance in Gamble Zone). Everything is paid by the GN 2.0 Server, so a browser can't award itself tokens:
- **Playing games:** 100 tokens a minute, up to 6,000 a day. Counted from the tab's "still here" check-ins every 2 minutes, only while signed in with a game open and the tab in front and focused (`a: 1`); per account, so extra tabs don't pay more, and a long gap pays nothing extra.
- **Trying new games:** 300 tokens the first time someone plays each game added in the last 2 weeks (the server checks `config/added-dates.json`).
- **Reports that get fixed:** 2,000 tokens when a game you reported broken is marked fixed (the server sees it in game stats and pays everyone who reported it in the 2 weeks before), or a "Report a problem" bug report of yours is marked Fixed (checked with one Firebase read, paid once).
- **Poly Track leaderboard:** a verified run in a track's top 10 pays 500, top 3 2,000, #1 5,000; moving up later pays the difference. Paid when the server's verifier verifies the run, so made-up times never pay. The site links the browser's Poly Track racer to the account when Poly Track is opened or closed (`/api/polytrack/link`, kept in `polytrack-links.json`).
- Rewards the server pays on its own (fixed reports, Poly Track places) show a pop-up on GN 2.0; the Earn tab shows today's playing progress and recent earnings.

## 2026-12-18 — Scarier jumpscares
- **Sound:** the scream is now a real recording instead of one made by the browser: five CC0 screams from OpenGameArt ("Screams of horror" and "Female Scream 1"), each mixed with an instant impact, a lower copy of the scream underneath and a deep hit from the CC0 "Horror Hit Soundpack 1", loud from the very first instant (`assets/scare/scream1-5.mp3`, about 27 KB each, plus `shriek.mp3` for the last flash). It loads during the fake crash; the browser-made sound is only the fallback.
- The scream now starts the instant the face shows. Before, it had its own timer, so when the picture had to wait to load, the scream came first.
- **Picture:** the old paintings looked like art, not a scare. They're replaced by three ghoul faces drawn for GN 2.0 (pale face out of the dark, hollow black eyes with pinpoint pupils, black streaks, a gaping mouth ringed with teeth), shown whole on black.
- **Motion:** the face rushes at the screen from the dark (0.11 s), shakes hard the whole time and keeps creeping closer, instead of just appearing and sitting there.

## 2026-12-18 — Jumpscares show a picture again
- Jumpscares showed only a black screen: the built-in pictures were linked from Wikimedia Commons at a size (1400 px) Wikimedia no longer serves, so every picture and its backup failed. The four public-domain paintings now live on the site itself (`assets/scare/`, 160–330 KB each), so they load wherever GN 2.0 loads, even on networks that block Wikimedia.
- A built-in picture is no longer sent as a link: the player's own page picks one of its copies. Links to the old Wikimedia copies from pages that haven't updated yet are swapped for the site's own.
- A jumpscare never hits with nothing to show: if the picture isn't loaded yet it waits up to 3 more seconds, and a custom picture that fails uses a built-in one.

## 2026-12-18 — Firebase use: fewer reads, honest counts
- Live Save promotion (a Live Save becoming the Firebase cloud save) no longer reads the save record from Firebase first: the GN 2.0 Server already keeps a live copy of it. That was the server's biggest reader (761 reads by mid-morning). The transaction that does the write still re-reads the record, so a copy a moment behind can't overwrite newer progress. Checking which game data Firebase already has is now counted too (`liveSavePromote:blobs`).
- Usage counts were too high: about 40 places counted a Firebase call by hand that the automatic counter already counts (the profile heartbeat, game stats, reports and messages, error reports, admin screens), so those were counted twice, the second time as "other". Those hand counts are gone, and every remaining one has a label, so "other" should now be close to empty and the server status shows what really uses Firebase.

## 2026-12-18 — Players list and more to buy
- **Players:** anyone can now see who's on GN 2.0 and look up anyone's profile. Open it from Account → Players or by clicking "N online" at the bottom of the page. It shows who's online now (and what they're playing), who was on today, and a search by username. Tapping a player opens their profile card, which now also says whether they're online or when they were last on. It all comes from the GN 2.0 Server (signed-in tabs already keep a live connection to it), so it costs no Firebase reads; each username is looked up once and kept in `players.json`. The owner isn't listed, only found by name.
- **New site looks:** Emerald, Ruby, Ice and Neon site colors; the Midnight Lounge scene; Silver, Neon and Ruby cursors; Silver, Neon and Rainbow game cards.
- **New profile stuff:** 18 more profile pictures, 6 frames (including an animated Galaxy and a Royal one), 7 banners, 6 name colors and 7 titles. Name colors and titles can now be bought in the shop on GN 2.0 too, not only in Gamble Zone.
- **Fun extras** (Shop → More): a Name glow for 24 hours (20K tokens, up to 30 days) and the Spotlight for 1 hour (50K tokens, up to a day), which puts you at the top of the Players list.
- Prices go from 2,500 tokens to 5 million, so there's something to buy soon and big goals to save for.

## 2026-12-18 — Bought abilities show up right away
- A Jumpscare or Prank (one use or 24-hour pass) bought in the shop or in Gamble Zone didn't show in Account → Abilities until the page was reloaded: the site only checked for abilities when it opened. Reported by surron.
- The site now watches the player's abilities live (through the GN 2.0 Server's stream, so no extra Firebase reads), so the Abilities button appears in every open tab the moment one is bought, including from Gamble Zone in another tab.
- The server updates its own copy the instant it gives an ability, instead of waiting for Firebase's watch to catch up.
- Buying a Jumpscare or Prank now shows a Use now button that goes straight to Abilities, in the shop on GN 2.0 and on the Gamble Zone page (which opens GN 2.0 at Abilities). The shop's Abilities tab also has a Use your abilities button for anyone who has some.

## 2026-12-17 — githack retired as a game source
- githack is no longer used for anything: it was too unreliable. Links games have to it are moved to jsDelivr (or its Fastly, G-Core and Cloudflare networks), GitHub, or the GN 2.0 Server, as if githack were always down, so they're never waited on.
- The jobs only githack did now go to the GN 2.0 Server, which sends scripts with the right type: game scripts over jsDelivr's 20 MB limit, repos jsDelivr refuses when GitHub is blocked, and GN Originals pages that loaded from GitHub. The three Subway Surfers city pages and Ro16 use the server instead too.
- Statically (the other GitHub CDN) was tested as a replacement and left out: big files came at about 1 KB/s, and it labels scripts and wasm as plain text.
- jsDelivr refuses Nailington/3kh0-assets (Papery Planes); links to it go straight to GitHub now.

## 2026-12-17 — The GN 2.0 Server reads Firebase for everyone
- The server keeps one live copy of the small things every tab used to read from Firebase itself: roles (admin, mod, suspended), abilities, the cloud save record, boots, Find screen and pranks, site mode and messages from mods. Tabs get them from the server (`/api/fs/me` and a live stream), so Firebase is read once per change instead of once per tab, and again every time school Wi-Fi dropped the connection.
- Nothing gets worse when the server can't help: any part it doesn't have live, and everything when it can't be reached, comes from Firebase the way it always did. A cloud save is only trusted from the server when it says this device's save is still the newest; anything else (another device saved) is checked with Firebase, and Firebase is asked at least every 30 minutes anyway.
- The server's own save sync uses the live copy too, and its boots listener no longer reads every boot ever made on each restart.
- Firebase use is now counted per feature, from every browser (for the whole day, not just who's online) and from the server, and shown in the server status (`firebase`). The site's usage pacer uses this fuller count.

## 2026-12-17 — Fewer Firebase reads for ratings
- Ratings and broken reports now come from the GN 2.0 Server, which keeps one live copy. Before, every open browser read all 16 ratings documents from Firebase about every 10 minutes, roughly half of the free daily reads on a busy school day. Browsers only read Firebase themselves if the server can't be reached, and those reads are now counted by the usage pacer.

## 2026-12-17 — Abilities for a while, owner fix
- Admin Panel: the site owner is now recognized on every device (it no longer depended on a saved setting), so the Abilities editor shows again on player cards.
- Abilities can be given for 1 hour, 3 hours, 1 day, 3 days, 1 week, or until taken away. They stop working on their own when the time runs out (the database rules check it too), and the card shows when they end.

## December 17, 2026 — Saving a note on a report

### Fixed
- **Admin → Reports:** the "Note for the sender" only saved when you changed the report's status, so a note typed on a report that was already Fixed (or confirmed, or rejected) was never saved and the player never saw it. Typing a note now shows a **Save note** button (Enter works too) that keeps the status as it is.

## December 17, 2026 — Player info readable again in the Admin Panel

### Fixed
- **Admin Panel → Online now:** a player's info (opened, browser, screen, session ID…) was squeezed into one small box, two letters a line. It now spans the whole card. This morning's change for long error text made it worse by letting words break anywhere; that's now only for code and stack traces.

## December 17, 2026 — Error reports cleared out

### Fixed
- **OMORI** showed "couldn't start" while its 78 MB downloaded: its resize script threw an error every 0.1 s until the game's canvas existed. It now waits for the canvas.
- **BoxRob** crashed calling GameAnalytics (tracking the site blocks). Games now get a harmless stand-in for it, like the ones for removed ad scripts.
- **SpongeBob SquarePants: Tasty Pastry Party** and **Krabby Katch** are hidden: the repo their files were in was deleted, it was too big for jsDelivr to keep a copy, and every other copy found only has the page, pointing back at it.
- **Coil** didn't start on Chromebooks: its graphics code reused the name of a built-in function (`distance`), which stricter graphics drivers refuse.
- Three site errors: typing in search before the site finished loading, the game-size label running too early, and signing out while a cloud save was uploading.

### Changed
- **A closed game stops reporting errors.** Closing or switching games cancels the old game's unfinished downloads, and it reported each one (FNF vs Sky and vs Soft: 10 at once, filed under the game opened next). One game's files that didn't load also count as one kind of error now, not one per file.
- **Fewer false error reports.** No longer reported: a game asking for something the browser refuses (mouse lock, a service worker, keeping the screen on, keyboard lock), ad scripts the site removed from games, page animations the browser skipped, permissions a player didn't give, and cloud saves that timed out on a slow connection (they're tried again anyway).

## December 17, 2026 — Admin Panel draws properly on phones

### Fixed
- **Admin Panel on phones:** the Errors tab could show up half-drawn over the home page (no background, side tabs missing, a sideways scrollbar). Long unbroken error text now wraps instead of widening the panel, the panel can't scroll sideways, and long lists only draw the rows on screen, so Chrome on Android has much less to draw.

## December 17, 2026 — Message a player from their account

### Added
- **Admin → Accounts:** each account has a "Message <name>" button. They get a notice on the site and can reply; the conversation is in Reports & ideas.

## December 16, 2026 — Pick the old game bar

### Added
- **Settings → Look → Game bar:** New (the compact one) or Classic, the bar from before: the title on two lines with the (i) button, and the words on Fullscreen, More and Close. Reset look to default goes back to New.

## December 16, 2026 — A tidier bar above games

### Changed
- **The bar above a game** is shorter and less busy. The game's name and who made it are on one line, and clicking the name opens Game info (the separate (i) button is gone; Game info is also in More). The buttons are all the same size and grouped: random, mute and fullscreen together, like and dislike joined into one piece, then More (⋯) and Close. On narrow screens the maker's name and the word "Close" are hidden to make room.

## December 16, 2026 — Spend Gamble Zone tokens on GN 2.0

### Added
- **Token shop.** Your token balance shows in the top bar; click it to spend tokens without going to Gamble Zone. Tabs: Profile, Site look, Abilities, Gifts and More.
- **Profile cards.** Click a player's name around GN 2.0 to see their card: banner, profile picture in a frame, name color, title, VIP crown, rank among the richest players, biggest win, and up to three showcase games you can click to play. Profile pictures (25 icons), frames (up to an animated rainbow one), banners and extra showcase slots are in the shop. Your picture also shows next to your name on the site and in your Account panel; click it to see your own card.
- **Gifts.** Send tokens to a friend by username, with a note. After 25 bets and 3 days of Gamble Zone, up to 250,000 a day; each player can get up to 500,000 a day in gifts.
- **Boost an idea.** Approved ideas on the ideas board have a Boost button: 5,000 tokens a vote, up to 20 of yours per idea and 100 boosted votes per idea.
- **Priority game requests.** For 25,000 tokens a submitted game goes to the top of the staff's list, with a "Priority request" tag. Staff still decide.
- **Longer Save Rewind.** 100,000 tokens keeps your hourly save snapshots 7 days instead of 2, for 30 days (buying again adds 30 days).

## December 16, 2026 — Unity saves when a Chromebook is closed

### Fixed
- **Live Save** asks the open game to write what it keeps in memory (Unity games hold saves there until asked) about once a minute, but skipped that when the tab was being hidden. Closing a Chromebook's lid hides the tab, so the cloud got the game's save from up to a minute earlier, and a reported Just Shapes & Beats run was missing on the next visit. It now asks the game first when the tab is hidden too.

## December 16, 2026 — Big game saves survive a cloud load, and Orbiting Asteroids gets its graphics back

### Fixed
- **Cloud saves:** when a save is too big for the cloud, the biggest pieces of game data are left out and stay on the device. But loading a cloud save replaced each game's whole database, so those pieces were deleted anyway. Now that the cloud save has the rest, a load keeps this device's copy of what's missing. This only works for saves made from now on.
- **404 Orbiting Asteroids** went black for good when a low-memory Chromebook dropped its graphics (WebGL). It now asks for them back and restarts itself.

## December 16, 2026 — Dumb Ways to Die's moose level works with a mouse

### Fixed
- **Dumb Ways to Die**: the moose level (plug the bullet holes) couldn't be won on a computer. It only counted a hole while a finger stayed on it, and a mouse is one finger. Now a hole you click (or drag over) stays plugged. The game's .swf is kept in GN Originals with only that level changed; everything else is the same.

## December 16, 2026 — Four reported games back

### Fixed
- **Henry Stickmin: Fleeing the Complex** and **Binding of Isaac: Wrath of the Lamb** didn't load for players whose network refuses GitHub's file host while githack is blocked. Their game files are too big for jsDelivr, and the backup sources were only GitHub and githack. The GN 2.0 Server is now the last backup for every game file from GitHub, so these load from it when the other two fail.
- Game files (.swf, .data, .wasm and the like) that arrive as a web page now count as a failed download and come from the next source. jsDelivr keeps GitHub's "Unicorn!" error page as Isaac's .swf, and school filters answer with block pages, which games then tried to run ("Invalid SWF").
- **Make a SuperBoat** didn't load where githack is blocked: its files moved to jsDelivr, which blocks that repo's owner ("User genizy is blocked"). Files from repos jsDelivr refuses now go to the GN 2.0 Server (or GitHub) instead. AndreajnRcm4's repos are on that list now too.
- **Royal Towers: Medieval TD** showed only its coin counter on a white screen. The page pins its 124×55 `<body>` in place with the full-size game hanging out of it, and the player hides what hangs out. Any pinned box much smaller than the game inside it now gets the whole window (it already did for empty ones).

## December 16, 2026 — New Account panel, Messages inbox, and Gamble Zone without emojis

### Changed
- **Account panel**: a profile header (your initial, name, level and title, email, Gamble Zone title, tokens and Shield), big shortcuts (Messages, Abilities, Admin/Mod Panel, Gamble Zone) and tabs: **Saves** (save now, load, earlier saves), **Profile** (change username) and **Sign-in & security** (Google, password, email, delete account). Everything it did before is still there.
- **Messages inbox** (Report a problem, Suggest a feature, and the Messages shortcut): your reports, ideas and conversations a mod started are listed on the left, unread first with a red count; the open one is on the right with its status, game, details, the mod's note and the chat. New reports and ideas are written on the right too, and open as a conversation once sent. On a phone it shows one side at a time with a back button.
- **Gamble Zone draws icons instead of emojis**: the game menu, avatars, emotes, badges, slot and scratch-card symbols, Mines and Towers tiles, and the Rocket crash. Owned items and saves don't change (the server still stores them the same way). Icons are from Tabler Icons (MIT licence); the frog, fox, panda, lion, monkey, cowboy, unicorn and goat were drawn to match.
- **Gamble Zone look**: a soft felt-green glow behind the page, gold for the game you're on, panels with a bit of depth, and shop cards that lift when you point at them.

## December 16, 2026 — New Admin and Mod Panel layout

### Changed
- **The Admin Panel and Mod Panel are a wide window with the tabs down the side** (with icons and their counts), instead of a narrow popup with tabs wrapping over three lines. Each tab has a title and a line saying what it's for. On a narrow screen the tabs become a row along the top.
- **Lists use the whole height** (no small scrolling boxes inside), and search bars and filters stay at the top while you scroll.
- **Account rows**: a colored initial, the name, level and role badges, and online status on the right. Their Liked / Disliked / Reported / Reports & ideas boxes sit side by side, and an opened one spreads across.

## December 16, 2026 — Live sessions search, and no emojis

### Changed
- **Admin Panel → Sessions**: a search box (players, games, browser, time zone or session ID) and a filter (Playing a game, Browsing, Signed in, Guests, Possible bots, GN Light) at the top, which stay put while you scroll. The list no longer sits in its own small scrolling box, so an opened session shows in full, with its details in two columns.
- **No emojis** in what was added today: the Shield, VIP crown and notices use the site's own icons, and Gamble Zone's gift box and GN 2.0 perks use drawn icons. Gamble Zone badges (which are emojis) no longer show next to names on GN 2.0; name colors, titles and the VIP crown still do.

## December 16, 2026 — New Abilities panel

### Changed
- **Account → Abilities looks new.** Each ability is a card with a ring that fills up while it gets ready, plus how many one-time uses are left or when a pass ends (and a "Get more" link when it's used up). Your Shield has its own card. The jumpscare style (Instant / Build-up / Random wait), which prank, and the boot length are picked once at the top instead of on every row. Everyone online is a row with a colored initial, their Gamble Zone flair, what they're doing, and colored buttons that show the wait right on them. There's a search box for finding a player, and a friendlier screen (with a link to the shop) for accounts without abilities.

## December 16, 2026 — Shields, and keeping abilities from turning into chaos

### Added
- **Shield** (Gamble Zone shop): other players' Jumpscares and Pranks can't reach you while it lasts. 1 hour (2,500), 24 hours (25,000) or 7 days (100,000); buying more adds to the time. Admins still get through. If someone tries, you see "Your Shield blocked a jumpscare from …" and they're told you're shielded. Shown in your Account panel and the shop.

### Changed
- **Limits so abilities don't take over the site** (checked by the database rules, so they can't be skipped):
  - Someone hit by a player's Jumpscare, Prank or Find screen can't be hit by any player again for **5 minutes**.
  - Bought one-time uses have to be at least **2 minutes** apart (stocking up on 100 doesn't let you fire them all at once).
  - The Abilities panel checks first (Shield, or hit in the last 5 minutes) and says so, without using anything up.
  - Admins aren't affected by any of this; the site owner still can't be targeted.

## December 16, 2026 — Gamble Zone perks for GN 2.0

### Added
- **Gamble Zone shop → GN 2.0 perks**, unlocked for good with tokens and turned on in **Settings → Colors → Gamble Zone exclusives**:
  - Exclusive scenes: **Gold Rush** (250K), **High Roller** (500K), **Diamond Vault** (1M), **Jackpot** (2.5M)
  - Exclusive site colors: **Gold** (150K) and **Rainbow** (5M, slowly cycles; one small step a second so it's easy on slow computers)
  - **Gold cursor** (200K) and **Diamond cursor** (750K)
  - **Golden game cards** (1M): a gold outline on every game, in every site style
  - **VIP crown** (10M): a 👑 next to your name on GN 2.0
- **Gamble Zone shop → Abilities on GN 2.0**: **Jumpscare** or **Prank** for one use (10,000 tokens each) or for 24 hours (500,000; 30 minutes between Jumpscares, 15 between Pranks). They show up in Account → Abilities with how many uses are left or when the pass ends. The database rules check them (perkRent/), so they can't be faked, and a one-time use is used up the moment it's used.
- **Gamble Zone flair on the site**: name color, badge, title and VIP crown now show next to names on the ideas board and in the Admin Panel's account list, not just in your own Account panel.

### Fixed
- Abilities given by the owner: **Pranks** couldn't be used (the database didn't let their time be saved), and the **Sneaky** jumpscare style was turned down. Both work now.

## December 16, 2026 — Gamble Zone: token gifts and four new games

### Changed
- Admins can give up to **1 trillion** tokens at a time (was 1 billion), and bets go up to 1 trillion. Balances top out at 1 quadrillion, which keeps every amount exact; winnings past that aren't added.

### Added
- **Admins can give Gamble Zone tokens.** Admin Panel → Accounts → open an account → **Gamble Zone tokens**: shows their balance and recent gifts; type an amount (negative takes tokens away, never below 0) and an optional note. The GN 2.0 Server checks it's really an admin (admins/ in Firebase, or the owner), and keeps a log of every grant. The player gets a pop-up in Gamble Zone saying who gave them tokens, with the note.
- **Video Poker** (Jacks or Better, full-pay 9/6 table): deal five, hold the ones you want, draw once.
- **Baccarat**: bet on Player (2×), Banker (1.95×) or Tie (9×), with the real drawing rules.
- **Scratch Card**: scratch nine spots; three of the same prize wins it (up to about 100×).
- **Diamonds**: five gems in seven colours, paid like a poker hand (up to about 50× for five of a kind).
- All of them are decided on the GN 2.0 Server like the other games, so the page can't be edited to win.

## December 16, 2026 — Change your username

### Added
- **Account → Change username.** Players can pick a new username once every 14 days (enforced by the database rules, not just the page). Saves, progress, roles and everything else stay the same, since they're kept by account ID. The old name is saved for them for 14 days, so nobody else can take it, and they can switch back to it any time in that window (switching back doesn't count as another change). After that, anyone can take it. Accounts with a password confirm it first, and the new name works in the sign-in box right away. Accounts from before emails sign in with their username, so they're told to add an email first. Admins can let someone change early by deleting their `nameChanges/<account ID>` document in Firebase.

## December 16, 2026 — Messages on reports

### Added
- **Mods and players can message each other about a report.** Every "Report a problem" report now has a conversation: a mod can ask "which level?" and the player types back, like a short chat. Messages show up live in a second or two on both sides.
- **Players get a notice when a mod messages them**, with an Open button (held until their game is closed, so it never covers one), a red count on the Account button, and a "new messages from the mods" button in the Account panel. In Report a problem → "Your reports and messages", each report has a Messages button (red when there's something new).
- **Admin → Reports**: a Messages button on every report opens the conversation right in the list. Reports a player replied to get a red "New reply" tag, go to the top, count on the tab, and have their own filter ("New replies from players"), plus "Conversations". Buttons for "No reply needed" and "Close conversation" (they can still read it but not reply). Staff get a live notice with an Open button when a player replies.
- **Admin → Errors → "Message <player>"**: when an automatic error came from a signed-in account, you can message that player about it ("what were you doing when it crashed?"). It starts a conversation with them even though they didn't send a report.

### Changed
- Database rules: `feedback/<id>/msgs` (the messages; only the sender and staff can read them, nobody can edit one), `inbox/<uid>` (a player's unread count), `modInbox/latest` (newest reply, for staff). Deleting or withdrawing a report deletes its messages too.

## December 15, 2026 — The GN 2.0 Server runs the status checks

### Changed
- **The status page's checks now come from the GN 2.0 Server.** GitHub was supposed to run them every 10 minutes but only ran them about twice a day. The server now runs the same checks (a signed copy, `server/status-monitor.mjs`) every 10 minutes and uploads the results to SCHSwork/Homework-'s `status-data` branch. GitHub's run stays as the backup and only does anything when the server hasn't reported for 15 minutes.
- **Owner Panel → Server → Status Uploads**: where the GitHub token for this goes (Contents: read and write on SCHSwork/Homework- only), with step-by-step instructions, the upload's status and a "Run a check now" button. Problems show in Server Activity.

## December 14, 2026 — Thank-you when a report gets fixed

### Added
- **"Your report was fixed" pop-up.** When staff mark a game fixed (game menu → Mark fixed) or mark a "Report a problem" bug report as Fixed, everyone who reported it gets a pop-up saying it's fixed, with a thank-you (and a Play it button for a game). Each one shows once per account (seen on one Chromebook means it won't show on another), never while a game is open, and only for fixes from the last 14 days.

### Changed
- Marking a game fixed keeps the old broken reports instead of deleting them (they still stop counting, so the warning flag goes away), so the site knows who to thank.

### Fixed
- **A Small World Cup** loads again (its data file's host now sends an empty file; it loads the full game from another repo).
- **Crazy Cattle** no longer shows a crash pop-up after it loads.
- **Exit Path** no longer opens with a "lag" alert that counted as a crash.

## December 13, 2026 — Server Activity log

### Added
- **Owner Panel → Server → Server Activity.** A log of everything the GN 2.0 Server did by itself in the last 30 days, grouped by day, with filters (Problems, Updates, Saves & backups, Games & library, Minecraft & AMP, VM & services, Hourly summaries). Only the owner can see it.
- The server now records much more on its own: every update the updater installs or rolls back, the VM starting up (and whether it shut down normally first), network-card freezes, disk errors and out-of-memory from the system log, cloudflared/playit/AMP stopping or starting, multiplayer game programs crashing or restarting, AMP instances and their servers starting and stopping (including an instance that's on but whose server never started), the game cache being cleared, Track of the Week downloads, and a summary of each hour (requests, people online, games started, cloud saves, game files served).

## December 13, 2026 — Three more games back, and two fixed again

### Fixed
- **Love Letters** asked for its game files whole, but its source keeps them in parts. It now joins the parts.
- **Human Expenditure Program** stopped with "effekseer is not defined". It now loads from its port's own repo.
- **Doge Miner** loaded a broken one-line script from its source that stopped the page. That script is gone.
- **Ice Dodo** still stopped when its news request to onionfist.com failed. That request now gets an empty answer.
- **Doom 3** still couldn't start: the repo it used never had the game's data. It now loads from a copy that does.

## December 13, 2026 — Jumpscares use real pictures only

### Changed
- **Jumpscares no longer use the drawn faces.** They always show a picture: your own jumpscare pictures, or one of the built-in paintings. If a picture doesn't load, another built-in painting takes its place.
- **Instant is now the default jumpscare style.** The Build-up style (fake crash first) is still there to pick in Admin Panel → Sessions.
- **New jumpscare style: Random wait.** Nothing happens at first, their game keeps going, and at a random moment 4–14 seconds later the picture hits with no warning. Pick it next to Instant and Build-up.

## December 13, 2026 — Six more games back

### Fixed
- **Ice Dodo** stopped with "aiptag is not defined" because its ad code expected an ad library. It now skips the ads.
- **Doom 3** asked for its files on a branch its source had renamed. It now loads them from the current version.
- **Fear & Hunger 2: Termina** asked for files by their old names after its source renamed them all to lowercase. It now uses the source's own page, which asks for the new names.
- **Slendytubbies 2** started the game before Unity's loader was ready. It now waits for it.
- **Ultrapool** and **Trombone Champion** came from repos that were deleted. Both now load the same builds from other copies on GitHub.

## December 13, 2026 — Partner games removed

- **Partner games are gone.** The free games from html5games.com (Famobi) and Playgama, marked AD, were blocked on almost every school network, so they're no longer listed or downloaded. The Partner games switch and filter are gone too, and the privacy policy and credits no longer mention them.
- The game lists for them (over 500 KB) aren't downloaded anymore, so the site loads lighter.

## December 13, 2026 — Cloud saves on new accounts, and three games back

### Fixed
- **Cloud saves failed for accounts that hadn't verified their email or picked a username.** Closing a game tried to save to the cloud, the save rules turned it down, and each try sent a "Missing or insufficient permissions" error report (25 of them). GN 2.0 now waits until the account is ready before saving, and refreshes the sign-in once before giving up on a save.
- **"Transition was skipped" errors** from page animations that the browser cut short. These were harmless but filled the error reports, so they're now ignored.
- **Parking Fury 3D** stopped at "abort(184)". It now loads a newer build (1.2.5) of the game.
- **Rolling Sky** asked for files its source doesn't have. It now joins the game's split files the way its source stores them.
- **Blumgi Rocket** asked for a script its source had renamed. It now asks for the new name.

## December 13, 2026 — Home page, FNAF 4 clicks and 1024 Moves

### Fixed
- **Empty home page for players with a saved "Sort games by" choice.** Their sort ran before `js/library.js` had loaded and threw "renderPersonalRows is not defined" (24 times on Dec 10), which stopped the rest of `js/app.js`, so no games were listed. A slow download of `library.js` could also stop the game cards ("getZoneStats is not defined"). `app.js` no longer needs `library.js` to draw the first cards, and `library.js` sorts and redraws them (badges, ratings, Recent and Favorites) once it loads.
- **FNAF 4 menus didn't respond to clicks** whenever the game didn't fit the frame (a 1280×720 game on most Chromebooks). Clickteam Fusion games work out where you clicked without counting the shrink and centering, so a click in the middle of the game landed in its top-left corner. `js/game-fit.js` now hands these games the click position they expect. Works for every Clickteam game (`#MMFCanvas`).

## December 12, 2026 — GN Craft browser sign-in works again

### Fixed
- **Browser players got "GN Craft couldn't check your sign-in".** GN Proxy's sign-in plugin asks the GN 2.0 Server whether a player's join pass is good. Java asks to switch that request to HTTP/2, and the GN 2.0 Server handed every such request to its WebSocket handler (Poly Track, multiplayer games), which hung up on it ("header parser received no bytes"). Those requests are now answered normally.

## December 12, 2026 — Loading bar for games that come in pieces

### Fixed
- **Big games that download in pieces** (Build.data.part1, .part2…) made the loading bar fill up for the first piece, sit near done, then start over for the next one, and sometimes say the game was ready between pieces. The bar now knows the whole size from the first piece (every piece's size is already in `config/part-sizes.json`), so it moves smoothly from start to finish and doesn't call the game ready while pieces are still coming.

## December 12, 2026 — No more freezing when switching games

### Fixed
- **"Page Unresponsive" when closing a game and opening a big one.** Closing a game starts a full cloud save, which packs every game's saved data on the page's own thread, and the next game's frame runs on that same thread. A big save (like Five Nights at Winston's, 16.6 MB) and a big game loading (like Stone Grass Mowing Simulator, 59 MB) at the same time froze the page. The full cloud save now waits until the game has finished loading (like Live Save already did), then a few seconds more. It never waits when the tab is hidden or the Chromebook is closed, and never more than 3 minutes. "Save now" still saves right away.

## December 12, 2026 — 3D is the main look

- **3D is now GN 2.0's look.** Everyone who was on the old default look moves to 3D with the same color theme, light/dark mode and scene they had. New visitors start on 3D. Anyone on another style keeps it.
- The old look is still there as **Flat** in Settings → Look. Picking it sticks.
- 3D: cards lean toward the mouse, games open like apps on a phone, a grid background with floating cubes, a framed game screen, and 3D moves on every button.

## December 12, 2026 — Unity games start again

### Fixed
- **About 30 Unity games made with the Yandex plugin** (Build a Big Army, Twisted Rope 3D, Monster Box 3D, Camouflage and Sniper, Mega Car Jumps, Robot Invasion, Car Survival 3D, Flip Master and more) showed "couldn't start (StartUnityInstance is not a function)". They start the game both when their loader arrives and when the Yandex SDK is ready, and GN 2.0's Yandex stand-in was ready before the loader. Twisted Rope 3D and Monster Box 3D never started at all. An early start now waits for the loader, and the game starts only once (starting twice on one canvas crashes Unity). Fixed for every game page in one place (`fixUnityStarter` in `js/app.js`).
- **Gamble With Friends** (and any other Unity development build) crashed mid-game with "'FS' was not exported". Live Save and autosave looked for the game's file system, and on those builds just looking at `Module.FS` stops the game. They now read it without setting off the trap.
- **Game check**: uses Google Chrome when the machine has it. Playwright's own Chromium can't play AAC audio, so 14 Unity games with sound (Gamble With Friends, Brawl Simulator 3D...) were marked broken since December 9 with "Unable to decode audio data".

## December 12, 2026 — Broken games fixed

### Fixed
- **Windows XP** works again. Selenite's copy loaded its files from Glitch, which has shut down. It's now ShizukuIchi's open-source Windows XP in React (MIT), built for GN 2.0 and kept in GN Originals (`games/winxp`). Same id, so favorites carry over.
- **Smash Karts** plays Tall Team's own GitHub Pages copy of smashkarts.io (`ghp1tallteam.github.io`) at its own address in the player, so it's always the version their servers expect. The library's copy was an old build with files missing that never got past "Loading...". It shows Tall Team's ads.
- **Fork n Sausage** levels load (Unity's StreamingAssets folder is found from the page's `<base>`, not the site's address).
- **Games whose files come from githack** (AdVenture Capitalist and others) switch to jsDelivr when a network blocks githack, and files too big for jsDelivr come from the GN 2.0 Server.

## December 11, 2026 — Multiplayer games' files moved to GN Originals

### Changed
- **Suroi, Swordbattle.io and Survev load from GN Originals** (`SCHSwork/GN-originals`, `games/suroi`, `games/swordbattle`, `games/survev`, pinned to a commit) instead of the site's own `play/` folder, the same way PolyTrack and the other GN Originals games load. Together they were about 283 MB of the site, so every small change re-uploaded them and GitHub Pages deploys were timing out. They keep their ids, so favorites and play counts carry over, and they still play on the GN 2.0 Server.
- Checked-collection lists (`config/ubzone-games.json` and the others) can give a game as `"gh": "owner/repo@commit/path.html"`, a page in another checked repo.
- **Site deploys** run from `.github/workflows/pages.yml`, which waits up to 30 minutes instead of GitHub's built-in 10.

## December 9, 2026 — GN Light gets the live link

### Added
- **GN Light gets pranks, jumpscares and Find screen**, and boots land instantly. It keeps one open connection to the GN 2.0 Server (`/api/live/<session id>`, Server-Sent Events) instead of checking Firebase: the server watches for new ones with one listener (it only reads when an admin sends something) and passes each to the browser it's for. The prank code (`js/identify.js`) only downloads on GN Light when the first one arrives. Receipts work the same as on GN 2.0. If the link is down, GN Light checks for a boot with each "still here" as before.
- Admin Panel → Sessions shows the prank, jumpscare and Find screen buttons for GN Light sessions again, and abilities (perks) can be used on them.
- `/api/status` shows how many GN Light browsers are on the live link (`live`).

## December 9, 2026 — Keeping pranks working

### Added
- **Smoke test checks every prank** on every push: all 17 on the game list and on a game (a small game page of its own, so it doesn't depend on downloading one), that each one happens (the screen flips, confetti falls, the bug moves, inverted controls turn Left into Right inside the game, random inputs reach it...) and that it cleans up after itself.
- **Test on yourself**: your own row in Admin Panel → Sessions explains that Find screen, jumpscares and pranks work on you too, through Firebase like a real one, with the receipt.
- **GN Light sessions can be booted** from Admin Panel → Sessions (GN Light checks within 2 minutes). Pranks, jumpscares and Find screen aren't offered for them, since GN Light doesn't listen for them.
- **Check every game** (`.github/workflows/game-check-all.yml`, run from the Actions tab): splits all the games across 9 machines at once (about 2.5 hours instead of a week), then `tools/merge_game_checks.mjs` saves the results like the nightly check. `tools/check_games.mjs --shard=i/n` checks one share.

### Fixed
- **Bridge Race, Color Match** (YouTube Playables ports): saved progress never loaded. The game asks for its save while starting, and the answer went to the game before it existed ("Cannot read properties of null (reading 'SendMessage')"); messages now wait until it's ready.
- The game check's list of sources counted the site's own lists and cover pictures for every game; only the game's own downloads count now.
- Emojis taken out of the README and the emulator controls tip.

## December 9, 2026 — Pranks that get there

### Added
- **Receipts for pranks and jumpscares**: the player's browser writes back when it gets one (`got`, `r` on `identify/<session id>`; new rule in `config/firestore.rules`), and the Admin Panel says what happened: "got the Upside down", "isn't looking at the site right now, it will play when they come back", "their game is from another site, so it can't change its controls", or, with no receipt in 15 seconds, that their page isn't listening (closed, asleep, GN Light, or live updates blocked). `watchReceipt` in `js/admin.js`.

### Changed
- Prank text without emojis: the fake update ends with "Just kidding. Nothing was installed." (was "just kidding 😜 … Back to your game!"), and the running button closes when it's caught (no "gotcha 😜").

### Fixed
- A prank or jumpscare sent to a tab the player wasn't looking at played to nobody. Every tab of a browser shares one session, so now the tab being looked at plays it, and if none is, it waits (up to 10 minutes) until they come back; it never plays twice. `listenIdentify` in `js/realtime.js`.
- If the live connection failed once, the page stopped hearing Find screen, jumpscares and pranks until it was reloaded. It connects again now (3 seconds, then longer, up to 2 minutes).
- Inverted controls: arrows and WASD pressed while the site had the keyboard (after clicking the game's top bar) were swapped but sent to the site, so the game never got them. They go into the game now.
- Games from another site (partner games, the multiplayer games): in fullscreen no prank could move them, so moving pranks take the game out of fullscreen first and move its frame. Controls pranks can't reach them and say so.

## December 9, 2026 — Catching broken games sooner

### Added
- **Weekly source scan** (`tools/source_scan.mjs`, `.github/workflows/source-scan.yml`, Sundays): goes through every repo the games download from. A repo or account jsDelivr starts refusing is added to `JSD_REFUSED_REPOS` / `JSD_REFUSED_OWNERS` in `js/app.js` by itself (and stamped), so those games switch to GitHub; repos deleted from GitHub get their files added to `config/rescue-files.json` for the GN 2.0 Server; game files missing at their source are listed. Results in `config/source-scan.json` and in the Admin Panel under **Game check → Weekly source scan**.
- The nightly game check notes which repos each game downloads from (at which commit) and which of its files come back 404: `config/game-sources.json`.
- **Duplicates merged** (`SAME_GAMES` in `js/app.js`): Cut the Rope #212 (the same page as #85), Pokemon Crystal #500100 (the same ROM as #887) and UBZone's Bendy #300044 (the same build as Bendy and the Ink Machine #215) are hidden while the main copy is on. Their `?play=` links open the main copy, and favorites and recents of them show as the main copy. Checked by their files: the other same-name games (Tetris Game Boy and NES, the two Sonic.EXE games, the two Match 3 games, Crazy Cattle's Unity and Godot versions) are different games and stay.
- **Big games say so** while they load: games over 60 MB (measured by the game check) show "This is a big game (166 MB), so it can take a minute to load. It's not stuck." on the loading screen and in a notice over the game, once per visit (`bigGameNote` in `js/library.js`).
- Admin Panel → Errors: each error shows which kinds of device it happened on ("Only on Chrome/131 · ChromeOS" or "On 4 kinds of device", with counts under Devices). Counted by the GN 2.0 Server (`devices` on each `errorLogs` entry).

### Changed
- **Nightly game check** (`tools/check_games.mjs`): a game counts as broken when the site says it crashed or stopped responding, not only when it couldn't start, and when a script failed and, once everything downloaded, the screen is frozen and blank or still on a loading screen. Before, a game passed as soon as anything showed (often just its loading bar). It waits up to 3 minutes for big downloads (was 90 seconds).
- Games with no cover (SAS: Zombie Assault 3) show their name picture; their card asked for a picture at "undefined", which also failed the smoke test's search step.
- **Boots, pranks, jumpscares and Find screen** are stamped with the real time, from the time GitHub's server sends with the page (`serverNow` in `js/admin.js`), not the sending computer's clock. A boot sent from a computer whose clock was behind ended early or never took effect.

## December 8, 2026

### Changed
- Pranks: every prank does what was picked on computers set to reduce motion too. (December 7 had them turn moving pranks into Upside down there, so most pranks came out as Upside down.)

### Fixed
- Moto X3M and Moto X3M 2: fit the window instead of looking zoomed in (the page had no doctype).

## December 7, 2026 — Game errors and pranks

### Fixed
- **Bendy and the Ink Machine**: crashed while loading. Its own loader asks jsDelivr for files from an account jsDelivr blocks, so it got "User genizy is blocked" for its game code. Downloads a game makes while it runs now avoid refused repos too (`refusedRepoHook`).
- **Bendy (UBZone)**: its loader asked for files that aren't in UBZone's repo; it now uses the library copy's files (`GAME_FILES_MOVED`).
- **Nitro Clash, Clash Royale, Fragzone** (UBZone): showed "crashed". UBZone's ad-popup script was still in the page without its ad box, and Unity treats any error on the page as its own. The script is taken out.
- **Buckshot Roulette**: no sound. Its audio worklet comes from GitHub, which labels it plain text; it's now loaded with the right type (`audioWorkletHook`).
- **Escape Road 3**: an error from its add-on SDK ("config is not defined") made the site show "couldn't start"; the setting it needs is made global.
- **Angry Birds Chrome**: Google's old payments library (plain http, blocked by browsers) is taken out.
- **60s Burger Run, Tiny Fishing, Super Mario Bros**: leftover lines (Google Sites start-up calls, a cheat menu made before the game) threw errors; taken out.
- **Pranks**: Upside down, Mirror, Spin, Earthquake, Shrink, Wobble and Gravity did nothing in fullscreen (the browser won't move a fullscreen element) and, with a game open, went on the whole site (blank screen, black game, giant game). They now go on the game's own page; on the game list they turn around the middle of the screen. Gravity drops a full-screen game most of the way out of view.
- Pranks, jumpscares and Find screen that arrive while the player is on the site start right away, without trusting the sender's clock.
- The Featured row could fail to show when the site loaded quickly ("isFavorite is not defined").
- The bot check counted the mouse move Chrome sends by itself when a page loads (headless bots too) as a person; moves that don't move are ignored now.

### Changed
- Errors that don't affect the game aren't logged and don't show the crash box: service workers, "Permissions check failed", mouse lock before a click, "[object Event]" (a font that didn't load) and Wake Lock refusals.
- The status page (SCHSwork/Homework-) shows names for every collection's games, not "Game 300094".

### Added
- New library games to test: Pokemon Emerald Quest, Pokemon Gaia, Rocket League.

## December 5, 2026

### Added
- Rescue list: the 6 deleted repos that had no backup (Dice a Million, Cut the Rope, Clustertruck, Azahar, PEAK, Trombone Champ) plus Slither.io's files jsDelivr lists, recorded by opening each game (`tools/build_rescue_list.mjs`).
- Rescue from a game's official site: `config/rescue-files.json` `fallback` names a site per repo@commit, and the server fetches files gone from jsDelivr from there once (Slither.io's 26 images).

## December 4, 2026

### Fixed
- **nitro.car**: Create Party works again. Its party servers refuse older releases, so the page reads nitro.car's current release from its latest.json (falling back to a checked one), still only from nitrocargit/files and still without the ad script.

### Changed
- Library pins: Kindergarten 3 to 5499207 ("fix softlock"; reviewed).

## December 3, 2026 — Server outage log

### Added
- The GN 2.0 Server records its own outages with exact times (`state/outages.json`, in `/api/status`): it saves the time every 30 seconds and logs a gap of 3+ minutes on start (PC/VM off or restarting), checks its own `/health` through Cloudflare every 2 minutes (tunnel or internet down), and notes GN Craft going quiet. Older outages are filled in from gaps in saved history.

## December 3, 2026 — Gamble Zone

### Added
- **Gamble Zone** (`play/gamblezone/`): casino games for fun with free tokens. No real money anywhere: tokens can't be bought or cashed out, everyone starts with 1,000, and anyone below 50 (with nothing in play) can refill to 1,000 for free. Sign in with a GN 2.0 account to play.
  - Live with everyone: **Rocket** (crash; one shared round, auto cash out, player list, emotes), **Blackjack** tables (5 seats, 3:2, dealer stands on 17, double) and **Texas Hold'em** tables (2–6 players, no limit, side pots). Public tables at three stakes, plus private rooms with a 5-letter code.
  - On your own: Plinko, Mines, Dice, Limbo, Towers, Hi-Lo, Keno, Wheel, Coin Flip, Slots and Roulette (European).
  - **Shop**: avatars, emotes, Rocket skins, card backs, table felt, chips, name colors, badges and titles, bought with tokens. Leaderboard (richest, biggest wins, recent big wins).
  - Everything is decided on the GN 2.0 Server (`server/casino.js`, `/api/gz/...`): balances, bets, results (crypto random numbers), the shop. Tokens in play when the server restarts are handed back. Saved in `state/gamblezone.json`.
- Gamble Zone flair (avatar, name color, badge, title) and token balance show in the GN 2.0 account panel.

### Changed
- `server/update.sh` installs `casino.js` together with `server.js` (and rolls both back if the new version doesn't start); the sign workflow signs it too. If `casino.js` fails to load, the rest of the server keeps running.

## December 3, 2026 — Multiplayer games and a Multiplayer tab

### Added
- **Multiplayer** home tab and a "Multiplayer (online with others)" choice under Show: games played live with other people on the GN 2.0 Server. A game is in it when its list entry has `"multiplayer": true` (GN Craft, Agar Online and the four below). `renderMultiplayerShelf` in `js/originals.js`.
- Four open-source multiplayer games, each with its game screen on the site and its server on the GN 2.0 Server:
  - **Draw & Guess** (`play/drawing/`): Scribble.rs (BSD-3), a skribbl.io-style drawing game with public and private rooms. Its pages are made by its server, so the GN page shows them from `data.learnresearch.org/draw/`; its cookies were changed to work inside the GN player (SameSite=None; Partitioned), and up to 24 players per IP are allowed (whole schools share one).
  - **Survev** (`play/survev/`): survev (GPL-3), the open-source remake of surviv.io. Two small changes so it works through one address: matches are reached by path (`/survev/p<port>/play`), and its API server talks to the game server directly. No accounts database; per-IP limits off. A round needs at least 2 players, like the original.
  - **Suroi** (`play/suroi/`): Suroi (GPL-3), a surviv.io-inspired battle royale. Region "GN 2.0"; its example staff logins (passwords the same as their names) are removed.
  - **Swordbattle.io** (`play/swordbattle/`): swordbattle.io (GPL-3), with 30 AI bots. Its ads, analytics and partner SDKs (CrazyGames, Playlight, AdSense, AdinPlay, GameMonetize, GamePix, Google Analytics) are taken out; its accounts server isn't run, so log in doesn't work but playing does.
  - Each folder has the game's license, `GN-SOURCE.md` (where it comes from) and `GN-CHANGES.diff` (GN 2.0's changes to its game screen).
- **Server:** `server/games.sh` (signed and run by `update.sh` like agar.sh) installs each game server at a pinned commit, builds it and keeps it running with pm2 on 127.0.0.1 (gn-draw 4510, gn-survev-api 4520, gn-survev-game 4521 with matches on 4530+, gn-suroi 4570 with matches on 4571+, gn-sword 4580), with memory caps. Build tools: pnpm, Bun and Yarn from npm (pinned), Go 1.27.4 from go.dev (checksum checked). If something fails, update.sh runs it again an hour later.
- `server.js`: one router for all the multiplayer games (`GAME_ROUTES`, `gameProxy` for HTTP, `gameUpgrade` for WebSockets), replacing Agar Online's own, and `GET /api/games` (each game up or not, and what games.sh last said).

### Not added
- **Diep.io** (diepcustom): its game screen downloads diep.io's own game code from static.diep.io and patches it as it runs, so it isn't open source on the game side (same problem as real Agar.io).

## December 3, 2026 — Agar Online (multiplayer on the GN 2.0 Server)

### Added
- **Agar Online** (`play/agar-online/`): real multiplayer Agar.io-style games, with 20 bots so the map is never empty. Agar Arena stays as the offline version.
  - Game server: MultiOgarII (open source, Apache 2.0), pinned to commit 2fa3f12, installed and kept running by `server/agar.sh` on the GN 2.0 Server (pm2 "gn-agar", 127.0.0.1:4500, stats on 4501). `update.sh` runs agar.sh by itself, and again whenever it changes; it's signed like the other server files.
  - Players connect to `wss://data.learnresearch.org/agar/ws`: `server.js` passes that WebSocket straight through to the game server, so nothing new is opened to the internet. `GET /api/agar` says if it's up and how many are playing.
  - Every player arrives from 127.0.0.1 through the tunnel, so the game server's built-in logins (admin/moder/user for 127.0.0.1, which would have let anyone type `/login admin`) are removed and its per-IP limits are off. Chat has its bad-word filter on.
  - Game screen: the Cigar client (open source, Apache 2.0) with jQuery 1.11.3 kept in the folder, a GN 2.0 menu, no skins gallery (needed PHP), and a message when the server is down.
  - Real Agar.io can't be copied: its game code only runs on agar.io's own addresses and plays on Miniclip's servers.

## December 3, 2026 — King Dies Rich now runs from GN 2.0's own files

### Changed
- **King Dies Rich** no longer loads from kingdiesrich.com: the whole game (code, sprites, sounds, fonts, about 23 MB) is copied into `play/kingdiesrich/`, so it keeps working if their site is blocked or goes down. Tested with kingdiesrich.com blocked: menus, a full run and the after-run screens all load with no missing files.
  - Paths were made relative so it works under any folder (the site, the learnresearch.org mirror, the GN 2.0 Server). Their `_next` folder is now `x_next`, because GitHub Pages (Jekyll) leaves out folders starting with `_`.
  - Google Analytics and the X (Twitter) pixel are taken out. Their online parts (cloud saves on their server, leagues, the paid store, stats) can't work away from their site, so they're answered as offline straight away. The game saves in the browser, so GN 2.0 saves now include it (`noSaves` removed).
  - Missing files, if a later version adds some: the original site keeps its files under `/assets/` and `/_next/`.

## December 3, 2026 — King Dies Rich and Agar Arena

### Added
- **King Dies Rich** (requested), a pixel-art siege roguelite by Outlane. Its developer offers it free in the browser, so `play/kingdiesrich/` shows their official page (kingdiesrich.com/play) in the normal player instead of copying the game. The game saves progress in the player's own browser on its own site, so GN 2.0 cloud saves can't include it. Their page has optional purchases and Google Analytics, which run on their site, not GN 2.0's. Cover: the game's own published picture, made smaller.
- **Agar Arena** (Agar.io was requested), an Agar.io-style game made for GN 2.0 (`play/agar/`). The real Agar.io can't be added: it only runs on Miniclip's servers and doesn't let other sites show it (only CrazyGames, Miniclip and Facebook), and the "unblocked" copies online are just frames of it or private servers with ads. Agar Arena plays offline against 26 bots: split (Space), eject mass (W, hold to keep feeding), viruses that pop big cells and can be fed 7 times to shoot a new one, merging, leaderboard and minimap. Your best mass is kept with your saves. The library's Agario Minigame (700000) is still there too.
- Game Info sources can now link a game's official site (`ubzoneSourceLinks` in `js/ubzone.js`).

## December 3, 2026 — GN Craft banner stays up

### Changed
- **The GN Craft banner on the home page no longer has an ×.** It stays until the player presses **Don't show this again** (under "Commands and tips"), which hides it for good on that browser. Players who closed it with the old × (a 30-day hide) see it again.
- **Reset the banner for everyone** (Dec 3), so it shows again even for anyone who already pressed "Don't show this again". To do it again later, change the date at the end of `HIDE_KEY` in `js/gncraft.js`.

## December 1, 2026 — Games looking for files on GN 2.0's own address

### Fixed
- **Checked every library page for the "wrong address" problem** behind the Deal or No Deal and Fork n Sausage fixes (a game asking GN 2.0 for its files instead of the game's own folder). Those two fixes already cover every Selenite Flash game and every Unity game.
  - Only 10 of 877 library pages use short file paths without a `<base>`; every other catalog page gets one from the site. Of those 10, only Vena was really broken; the others are just missing an icon, a stylesheet or a loading picture.
  - Pages that build file paths from the page's own address all worked when tested.
- **Emulator.JS showed "couldn't start"** because its page tries to register a service worker from jsDelivr, which a browser never allows inside GN 2.0. Service-worker errors no longer count toward the "game broken" box (`js/errors.js`). Godot games that use coi-serviceworker benefit too.

### Removed
- **Vena (838)** is hidden: the library has only its page, not the game's files (the game is only on itch.io), so it has never loaded.

## December 1, 2026 — Rescuing games from deleted repos

### Added
- **The GN 2.0 Server keeps files from game repos deleted from GitHub.** `s0n-1m-cr1n3/sc13nc3` and `matheveryday25/math` (most Ubzone games) were deleted. Their files now only exist in jsDelivr's cache, and the server's library copy can't download a deleted repo.
  - When a game asks the server for a file GitHub no longer has, it copies it from jsDelivr's cache into `rescue/` (kept forever, up to 40 GB).
  - Every hour it also copies any file listed in `config/rescue-files.json` that it doesn't have yet. That list holds 517 files from 77 games; `tools/build_rescue_list.mjs` made it by opening each game and recording what it downloads. Ro16, about 300 MB, now also lists the server as its last download source.
  - When jsDelivr drops these files, the site's last fallback, the server, still has them. Status is in `/api/status` → `rescue`.

## December 1, 2026 — Game check fixes

### Fixed
- **That's Not My Neighbor (216) didn't load.** The library's page points at a commit of its source repo that no longer exists (the repo's history was rewritten). It now uses `washed/216.html`, pointed at the current commit, with Google Analytics removed. That commit's engine file has an obfuscated block, which I deobfuscated: it only blanks the game on a site whose home page heading is "Marz Library", so it does nothing here. Undertale Yellow (456) has the same kind of block, with the same target.
- **Undertale (300088) was reported as not starting** by 3 players (Game health on the GN 2.0 Server). The game runs, but its page reads a `#tick-worker` element it doesn't have, and that error counted as a failed start. Fixed in `fixMirrorPageBugs` (`js/ubzone.js`).
- **Brotato Paws (300048) was marked broken** by the game check ("Preloader has already been declared"). Its page loads the Godot engine twice; the leftover second tag is now removed.

### Removed
- **sandstone (469)** is hidden: it's a web proxy, not a game, and it no longer starts.
- **Six Ubzone games are hidden** because their files are gone everywhere: Nebula Client, Odd Future Client, Pi Client, Pneumonoultramicroscopicsilicovolcanoconiosis, PreCCM Client and Where's Baldi. Their source repos, `s0n-1m-cr1n3/sc13nc3` and `matheveryday25/math`, were deleted from GitHub, and these files weren't cached anywhere. The list is `HIDDEN_GAMES` in `js/app.js`.

## December 1, 2026 — New games wait for a staff test

### Changed
- **New library games are cleaned, checked and added automatically, but players don't see them until someone on staff has played one.** The bot (every 6 hours) cleans and checks each new game and commits it straight to main, no pull request, marked `"testing"` in `config/library-washed.json`.
  - Staff (admins and mods) get a notice and find the games in **Admin/Mod Panel → New games**.
  - While a staff member plays one, a bar above the game unlocks **Works, add it** and **Broken** after a minute of play.
  - The answer is saved in Firestore (`gameTests/`, staff only, also in the action log). Every 15 minutes `.github/workflows/game-tests.yml` (`tools/apply_game_tests.py`) makes games marked working public. Players' pages never read Firebase for this.
  - Games marked broken stay hidden, with the tester's note shown in the New games tab.
- The "NEW" badge date for these games is the day they go live, not the day they were cleaned.
- `tools/wash_library_games.py --live <ids>` skips the staff test, for games already tested by hand.

## December 1, 2026 — 23 new library games

### Added
- **23 new games from the library** (883–905): 10 Bullets, Pokémon Black, White, Black 2, White 2, Platinum, Crystal, Crystal Clear, Prism, Unbound and Radical Red, Mario B3313, Super Smash Bros Remix, F-Zero X, 115 in 1, Mario Kart DS CTGP Nitro, Earthbound, Ape Escape, NBA Jam Tournament Edition, Ultimate Mortal Kombat 3, Marvel vs Capcom Clash of Super Heroes, Sonic Classics and Sonic Megamix. All cleaned and checked: no ad script, no trackers, game files locked to the commits checked. Removed from some pages: a tab-cloak script (886, 893, 900, 904, 905) and Ape Escape's warning pop-up, which the site read as a crash.

### Fixed
- **The library bot skipped games whose emulator link names a renamed branch** (`bubblfan/emu@master`, now `main`); it now falls back to the repo's current branch. It also now locks links that end right at the branch name (`.../emu@main"`), which it used to leave unlocked.

## December 1, 2026 — Sandboxels 1.13.2

### Changed
- **Sandboxels is now 1.13.2** (it was 1.11.2). It's R74n's own page from their R74nCom/sandboxels repo, locked to that commit (`washed/309.html`), with only Google Analytics removed. 1.13.3 only exists on neal.fun, where Sandboxels moved. R74n's own notice asking players to use their main website still shows (players can close it); it was left in on purpose.

## November 30, 2026 — n-gon update, Unity StreamingAssets fix

### Changed
- **n-gon is up to date** (November 29 instead of October 8): seeds rework, autopilot, new levels and more. It's landgreen's own page from landgreen/n-gon, locked to that commit (`washed/180.html`).

### Fixed
- **Fork n Sausage got stuck before its first level** ("Unable to load asset bundle"). Unity looks for StreamingAssets from the page's own address and ignores its `<base>`, so it asked GN 2.0 for the game's level files. Game pages now get the full address (`unityStreamingAssetsFix` in `js/app.js`); this helps any Unity game that keeps files in StreamingAssets.

## November 30, 2026 — Deal or No Deal

### Fixed
- **Deal or No Deal never started** ("Could not fetch movie"). Its page brings an old copy of Ruffle that looked for `dealornodeal.swf` on GN 2.0's own address instead of the game's folder. Selenite Flash pages now use the site's own Ruffle and get the full address of their game file (`fixMirrorRuffle` in `js/ubzone.js`).

## November 30, 2026 — Poly Track 0.6.3

### Changed
- **Poly Track is now version 0.6.3** (it was 0.5.2): multiplayer, car customization, new community tracks and Kodub's latest fixes. Kodub is shutting down 0.5.2's leaderboard server, so the old copy's leaderboards would have stopped working. It's Kodub's own web release, kept in GN Originals (`games/polytrack/`) and copied to the GN 2.0 Server like the other originals. It's still game 123, so favorites, play counts and ratings stay. Records from 0.5.2 don't carry over (Kodub resets them with every big update).

## November 29, 2026 — Bug fixes

### Fixed
- **Spacebar Clicker never started.** Its page had been saved after the game had run, so the blank item its script copies was missing. A repaired copy now loads from `washed/473.html`.
- **The game check called some games OK that couldn't start** (a loading screen looked like a running game). When the site itself says a game "couldn't start", the check now marks it broken.

## November 25, 2026 — Game check fixed, lighter page, tests

### Fixed
- **The nightly game check had stopped working.** Since the bot check was added, the test browser got the math practice page instead of the site, so every run crashed at the start while GitHub still showed it as passed. Before that, a game that froze the test browser could take the whole run down after a few games. The check now gets past the bot check, gives each worker its own browser and restarts it when a game freezes it, checks the new batch before retrying old failures, and shows as failed if it crashes. It also no longer talks to the GN 2.0 Server.

### Changed
- **The page downloads about 12% less script.** The Owner Panel, the report and ideas forms, the submit form and the Find screen, jumpscare and prank code now download the first time they're needed (`js/lazy.js`).

### Added
- **A quick test on every change** (`tools/smoke_test.mjs`, "Smoke test" in Actions): the site loads, search works, a game opens, and the parts loaded on demand run without errors.

## November 25, 2026 — nitro.car

### Added
- **nitro.car**, a multiplayer car soccer game (requested). Its files are proprietary, so they aren't copied here: `play/nitrocar/` loads the game's own release from jsDelivr when you open it, from one checked commit, with Google's ad script removed. Play runs on nitro.car's own servers, so nothing is saved on GN 2.0,. Its cover is the game's own published preview picture, made smaller.

## November 23, 2026 — FNAF 4 clicks

### Fixed
- **You couldn't click in FNAF 4.** "Fit game to screen" scaled Clickteam games, and in some of them (FNAF 4) clicks stopped working once the game was scaled. Clickteam games are now only centered, never scaled, like games we can't identify.

## November 22, 2026 — Sessions show the right account

### Fixed
- **Admin Panel → Sessions could show the wrong account.** An account remembers the last browser it was used on, so after switching accounts on a browser the old one could still claim that session. Now the account seen most recently wins, an account that hasn't checked in from that browser for 15 minutes doesn't count, and signing out clears the link. Your own session says "(you)".

## November 22, 2026 — Pranks

### Added
- **Pranks in Admin Panel → Sessions**, next to Jumpscare: Upside down, Mirror, Spin, Earthquake, Wobble, Shrink, Weird colors, Fart sound, Confetti, Fake update ("just kidding" at the end) and Message (type up to 140 letters; it shows who sent it). Each one undoes itself after a few seconds and the game keeps running. Nothing flashes, and the moving ones are skipped for people whose computer is set to reduce motion.
- **More pranks:** Gravity (everything falls and piles up, then floats back), Bug crawl (click it to squish it), Running button (a "Click to keep playing" button that dodges the mouse a few times), Ghost cursor (a second, fake mouse pointer), Inverted controls (left/right and up/down swapped for arrows and WASD in their game, 25 seconds) and Random inputs (random key presses and clicks in their game, 20 seconds).
- **Pranks ability.** The owner can give someone Pranks in their Abilities, with its own wait time (10 minutes to start).

## November 22, 2026 — Owner Panel in tabs

### Changed
- **The Owner Panel is split into four tabs** instead of one long page: **Site** (website status, announcement, MOTD, status indicator, new visitor defaults, footer links), **Games** (submissions, broken reports, trusted reporters, disable games, zone cache), **Server** (GN 2.0 Server, off-PC backup, Minecraft) and **Setup** (GitHub sync, danger zone). It opens on the tab you used last.
- **Search box at the top** finds a setting across every tab.

## November 22, 2026 — No more duplicate usernames

### Fixed
- **Two accounts could have the same username.** Accounts from before emails own their name through how they sign in, not a claim, so a new account could sign up with the same name. Old accounts now claim their name as soon as they sign in, and the admin backfill that claims the rest runs once a day instead of only once ever.

### Added
- **Admin Panel: "Duplicate names" filter.** Accounts that share a username get a badge: **Owns name** on the one that has it, **Duplicate name** on the other.

## November 21, 2026 — Hide page in tab previews, reworked

### Fixed
- **The cover came on over the game and stayed there.** Moving the mouse onto a game counted as leaving the page (a game is a page inside the page), and so did clicking into one, so the screen went grey while you played and only came back if the mouse left the game. Now only really leaving counts: the window losing focus, or the mouse going off the edge of the window.
- **The cover comes off as soon as you're back**: moving the mouse over the page or the game, clicking or pressing a key. Before, moving over the game did nothing.
- **Fullscreen games get covered too.** A fullscreen game is drawn above the site, so the cover never showed over it.

### Changed
- **The cover is a plain white page** (like a page that's still loading) instead of grey, and sits above everything.
- **"How strongly" is now "When to hide it"**, with three choices that say what they do: when you switch tabs or windows; also when the mouse goes up to the tabs (recommended); also when the mouse leaves the page or you hold Ctrl or Alt (Ctrl+Tab and Alt+Tab never reach the page, so holding the key is the only warning). Holding Ctrl while pressing another key (sprinting in GN Craft, Ctrl+C) doesn't count. "Low-medium" becomes the first choice.

## November 21, 2026 — Game keys work right away

### Fixed
- **Games get your keys as soon as they open.** Opening a game left the keyboard on the game's card behind it, so keys did nothing until you clicked inside the game (and Space or Enter could press the card again). The game now gets the keyboard when it opens, and again a few times while it starts.
- **Clicking a button above the game no longer steals your keys.** After clicking Random game, Mute, Like, Close or a ⋯ More item, Space and Enter pressed that button again (Space to jump could start a different random game). A mouse click on those buttons now hands the keyboard back to the game. Using Tab and Enter on them still works like before.
- **Games inside a page inside a page** (a game page that loads the real game in its own frame) now get the keys too, not just the outer page.
- **Emulator games (GBA, DS, NES, PS1…) only listen on their own player,** so they ignored keys unless you'd clicked them. They get the keyboard now.
- **Leaving or entering fullscreen** gives the keyboard back to the game for every game, not just GN Craft.
- **Hide tab preview** no longer greys out the screen when you click into a game.

### Added
- **Emulator controls.** Emulator games say "press A" for a console button, which isn't the A key (A is Z, B is X, Start is Enter by default). When an emulator game starts, a note shows which key is which button, and ⋯ More → Controls shows it again.

## November 21, 2026 — Bendy, Crazy Cattle 3D and No Humanity fixes

### Fixed
- **71 BCHS games got their pictures.** 21 use the game's picture from Radon Games' collection; 50 Flash games that no collection had a picture for now show their own title screen. 4 BCHS games (Clear Vision 2, Metroid Elements, One Man Army 2, SAS: Zombie Assault 3), Fire Truck Dash and Thirty Dollar Website still have none.
- **Scripts a game page loads directly now have a backup.** If one fails to load (for example a school filter blocking githack), the same file is downloaded from the other sources and run before the game goes on. Crazy Cattle 3D showed "Engine is not defined" when this happened.
- **No Humanity** crashed with "abort(135)" when its data download failed or came back incomplete: it started without its data. It now checks the download and tries the other sources, and won't start without its files (fixed in GN-originals).
- **Bendy and the Ink Machine** crashed with "Unexpected identifier 'genizy'": jsDelivr refuses the repo its files come from and answers with an error message, which the game tried to run as code. Its files now always load from GitHub.

## November 21, 2026 — Bots get a different page

### Added
- **Bot check.** Before anything else loads, the page checks for browsers that can't be real: an "iPhone" with a computer-sized screen, no touch screen or a PC graphics chip, a "Safari" or "Firefox" with Chrome-only features, automated or headless browsers, and known crawlers. Those get a plain math practice page instead, and none of the site's scripts, Firebase or session tracking load for them. Only checks a real browser can never fail are used. Add `?botpage` to the address to see what bots see.
- **Cloud networks get the bot page.** The GN 2.0 Server checks whether a visit comes from a cloud server (AWS, Google Cloud, Azure, Hetzner and others), using the free iptoasn.com list, updated weekly. A network where someone played a game in the last 30 days is trusted (some school filters go through a cloud), and a browser that has signed in or played a game for a minute is never blocked this way. Counts are at `/api/bots` on the server and in its status.
- **Trap link.** A link people can't see or reach. A browser that opens it is remembered as a bot for 30 days, unless it has signed in or played here. Add `?notbot` to the address to clear it on a browser.
- **Bot score in Admin Panel → Sessions.** Each visit gets a score from soft signs (software graphics, no window, no languages, UTC time zone, a cloud network...). 3 or more shows a "Bot?" badge, 5 or more "Likely bot", and the signs are listed in the session's details. These don't block anyone; they're there to see what gets flagged.

### Changed
- **Visits only count after a real tap, click, key or mouse move,** so bots that just load the page don't show up in Sessions or the online count.

## Added
- **Bot check.** Before anything else loads, the page checks for browsers that can't be real: an "iPhone" with a computer-sized screen or no touch, a "Safari" or "Firefox" that has Chrome-only features, automated or headless browsers, and known crawlers. Those get a plain math practice page instead, and none of the site's scripts, Firebase or session tracking load for them, so they don't show up in the visitor list. Only checks a real browser can never fail are used. Add `?botpage` to the address to see what bots see.

## November 20, 2026 — Tamper alarm, smaller downloads, and more from the GN 2.0 Server

### Added
- **Tamper alarm.** When a game repo in the server's library copy changes, the changed files are checked for anything suspicious that wasn't there before (ad networks, crypto miners, packed code, scripts from a new site, the Oct 11 attack's markers). If something turns up, the copy keeps the old version and the change is listed on the server status page. Changes that turn out fine go in config/tamper-ok.json.
- **Smaller downloads.** Game code, pages, WebAssembly and Unity data from the GN 2.0 Server are compressed once and then sent compressed, often 60–70% smaller, which matters with the server's upload speed.
- **Game source report.** Once a day, each browser tells the server which game sources worked and which were blocked (nothing about the player). The server status page shows how often each source is blocked.
- **Drive health.** The server checks its drive (SMART), disk errors in the system log, and how fast free space is shrinking, and warns on the status page.

### Changed
- **Error reports go through the GN 2.0 Server,** which adds up the same error from many players and writes it to the Admin Panel's Errors list every 10 minutes, so far fewer Firebase writes. If the server is off, reports go straight to Firebase like before.
- **The library copy can't crowd out saves:** a repo that leaves less than 20 GB free is removed again and skipped for a week.

## November 20, 2026 — A full copy of the game library, and save backups off the PC

### Added
- **The GN 2.0 Server keeps a full copy of the game library.** Every GitHub repo the library's games come from is downloaded to the server (newest commit only, branches refreshed daily), not just the files someone already played. If jsDelivr is blocked or a game's repo disappears or gets tampered with, the game still loads from GN 2.0's own copy. The cache of other files is now capped at 15 GB, and copying pauses if the server's disk gets below 30 GB free.
- **Off-PC save backups.** The nightly backup of every save can also be copied to a Cloudflare R2 bucket (newest 7 kept). Set it up in Owner Panel → Off-PC Save Backup; the keys are write-only.

## November 20, 2026 — Save Rewind

### Added
- **Save Rewind.** While Live Save is on, the GN 2.0 Server keeps a copy of your progress from every hour of the last 2 days. If a game breaks or wipes its own save, open Account → Earlier cloud saves and go back to an hour before it happened. Your progress from right before you go back is kept for 7 days too, so you can change your mind.

## November 19, 2026 — Bigger Live Save rocket

### Changed
- The Live Save rocket in the game bar is bigger.

## Added
- **GN 2.0 now also runs at data.learnresearch.org**, served by the GN 2.0 Server, in case the main address is taken down or blocked. It checks for changes every 5 minutes and downloads the newest version of the site whenever there's one.

### Changed
- The Live Save rocket in the game bar is bigger.

## November 19, 2026 — Live Save

### Added
- **Live Save.** While you play signed in, your progress is saved to the GN 2.0 Server every 20 seconds, but only when something actually changed. Closing the tab or the Chromebook now loses a few seconds at most instead of up to 2 minutes, and leaving sends one last save.
- **The server turns your newest Live Save into your cloud save in Firebase** when you go offline (no activity for 5 minutes), and every 30 minutes during long sessions, so switching devices still picks up where you left off. The full cloud save still runs every 10 minutes as a safety net.
- **Light on slow computers.** It only saves when a game wrote something, only re-reads the game data that changed, waits for idle moments and never runs while a game is loading. If saving ever makes the page stutter on a computer, Live Save turns itself off there for a day and saves go back to every 2 minutes.
- If the GN 2.0 Server can't be reached, cloud saves work exactly like before.
- **The save status in the game bar shows the Live Save logo (a rocket lifting off) and "Live saved 12s ago"** while Live Save is working, counting up as you play (or "Live Save on" when nothing has changed yet). It goes back to the usual checkmark if Live Save isn't working on that computer.

## November 19, 2026 — GN 2.0's own play counts, and a faster backup source

### Changed
- **Play counts and the Popular sort use GN 2.0's own numbers** once the GN 2.0 Server has counted enough for that period (100 plays for today, 300 for the week, 1,000 for the month, 3,000 for the year). Until then, or if the server can't be reached, they use jsDelivr's numbers like before, which count every site using the game library.
- **The GN 2.0 Server becomes the second game source** (right after jsDelivr) once Cloudflare caches its game files. The site checks for this by itself, so nothing changes until the cache rule is on.

## November 19, 2026 — Online counts and broken games on the GN 2.0 Server

### Changed
- **"Online now", "N playing" and the week's Top 10 now run on the GN 2.0 Server.** Every open copy of the site used to write to Firebase every 2 minutes to say it was still there; now it tells the server instead, and the server adds everyone up and saves one summary to Firebase every few minutes. That was the site's biggest Firebase use after saves. "N playing" badges also update every 90 seconds instead of every 5 minutes.
- **The admin panel's Sessions, Visitors and abilities lists read from the server** when it's up, so they stay accurate.
- **If the server can't be reached**, everything works the old way through Firebase, and the server is tried again 5 minutes later.

### Added
- **Games that won't load for players get flagged automatically.** When a game crashes or never starts, the site tells the server. If 3 or more people hit it within a day and it fails for at least a quarter of its plays, its card shows "Not loading for many", and it's listed on the status page. Lost 3D graphics don't count, since that's the computer running low on memory, not the game.

## November 19, 2026 — Cloud saves kept in two places

### Changed
- **Cloud saves go to the GN 2.0 Server, with a copy in Firebase every 30 minutes.** Autosaves in between only go to the server, which keeps Firebase's usage low.
- **If the GN 2.0 Server is down,** saves go to Firebase instead. If your newest save is only on the server, the Firebase copy loads instead (at most about 30 minutes older), and the site tells you. Your newest save is kept in Account → Earlier cloud saves for a week, so you can switch back once the server is up.
- **If Firebase is down or out of its daily limit,** the server still has every save.
- Loading reads from the GN 2.0 Server first. If the server is down, or takes more than 8 seconds, Firebase is used too and whichever answers first wins.

## Changed
- **Every cloud save is now stored on both the GN 2.0 Server and Firebase.** If either one is down, saves still save and still load from the other. A save only fails if both are down at once.
- Loading a save reads from the GN 2.0 Server first and only uses Firebase if the server can't be reached, which keeps Firebase's usage down.

## November 19, 2026 — Cloud saves on the GN 2.0 Server

### Changed
- **Cloud save data now lives on the GN 2.0 Server instead of Firebase.** Firebase still signs players in and keeps the small record of which save is newest, but the save itself (up to ~18 MB per player, the biggest use of Firebase) goes to the GN 2.0 Server. It checks the player's Firebase sign-in, so nobody can read or change someone else's save.
- **Nothing is lost when the server is down.** If it can't be reached, saves go to Firebase like before, and loading tries the GN 2.0 Server first and then Firebase. Saves made before this change load from Firebase as always. If a save is on the GN 2.0 Server while it's down, the error says so.
- Deleting an account also deletes its saves on the GN 2.0 Server.

## November 19, 2026 — The GN 2.0 Server

### Added
- **GN 2.0 now has its own server, the GN 2.0 Server (data.learnresearch.org).** It's a backup the site never depends on:
  - **Last-resort game source.** When jsDelivr, its backups and githack are all blocked or down, games and game lists load from the GN 2.0 Server before falling back to GitHub (which can't run game scripts directly). It's tried last to keep its bandwidth for saves.
  - **Play counts for this site.** Opening a game sends a tiny note to the GN 2.0 Server, so it can count plays on GN 2.0 itself (the "plays" numbers on cards still come from jsDelivr, which counts every site using the library). Each browser gets a random id so one person reopening a game isn't counted over and over; it isn't tied to accounts.
  - **"GN 2.0 Server" row in the status light**, showing whether it can be reached. It never turns the light yellow or red, since the site works fine without it.

## November 18, 2026 — A scarier jumpscare

### Changed
- **The jumpscare comes with no warning now.** No shaking, no black screen and no sound before it: while they're reading the fake "isn't responding" box, at a different moment every time, a face is suddenly right there, filling the screen (no zoom in, it just appears), and stays there frozen, too close, twitching like a broken film. Cut to black, then one last inverted flash with a shriek.
- The fake error no longer names a game called "zone" when no game is open.

## November 18, 2026 — Games on computers without a graphics driver

### Fixed
- **The save panel could say "Not saved" with no reason.** It now always says what went wrong, in plain words, with Firebase's error code.
- **Dan The Man (and other Defold games) showed only a white screen on computers that draw 3D in software** (no graphics driver, "Microsoft Basic Render Driver", many school Chromebooks). The game was running the whole time; its page pins `<body>` in place with no size, and software drawing cut the game off to that empty box. The site now gives any such box around a game the whole window, which looks the same on every computer.

## November 18, 2026 — GameDistribution games: no more ad SDK

### Fixed
- **GameDistribution games (Dan The Man and others) were running GD's real ad SDK**, which reported every play to GameDistribution, GameMonkey and Azerion's trackers and could show ads. Their copies load the SDK from jsDelivr, which got past the ad-host list. The SDK's loader is now blocked whatever address it uses, and a stand-in answers the game the way the SDK would: ready right away, and every ad "finishes" at once (rewarded ads count as watched).
- Added gamemonkey.org, azerioncircle.com and headerlift.com to the blocked ad and tracker sites.

## November 18, 2026 — Saves too big for the cloud

### Fixed
- **"Save is too big for the cloud (40.1 MB)" stopped the save completely.** Now the biggest pieces of game data are left out, biggest first, until the rest fits (18 MB), and everything else saves as normal. Those are almost always a game's downloaded files, not save files, and they stay on this device. Save details and Account say what was left out ("2 items from /idbfs (31 MB)").
- It goes item by item rather than by whole database: Unity games all keep their saves in one shared database, so dropping it whole would have lost every Unity save.
- Emulator games' downloaded cores, ROMs and BIOS files aren't put in cloud saves anymore (their save states still are).

## November 18, 2026 — Scarier jumpscare sound

### Changed
- **New jumpscare sound** (still made by the browser, no recordings): a breath-in whoosh in the black moment, then on the hit a deep boom, a clashing horror-movie stinger chord, and a scream that sounds like a voice ("AAAH" vowel shapes, pitch jumping up with a wild, ragged vibrato, two voices slightly out of tune) with a metallic shriek on top, distorted and limited to be as loud as the speakers go. A little different every time. About 2 seconds.

## November 18, 2026 — People online graph

### Added
- **The site status panel shows a graph of people online over the last 24 hours**, under "N people online now": the most people on GN 2.0 in each 15 minutes, with the peak and when it was. Hover (or touch) the graph to see the count for any time. It's kept in the same live count everyone already reads every 5 minutes, so it costs no extra Firebase reads.

## November 18, 2026 — Real "isn't responding" box for broken games

### Added
- **When a game really breaks**, a red error bar goes across the top ("Error: Drive Mad isn't responding (what the game said)") and a box asks what to do: **Reload game**, **Report it** (opens Report a problem, filled in with what happened) or **Keep waiting**. "What the game said" shows the actual error.
- It only shows when the game actually stopped, not for the many harmless errors games log while working fine:
  - an error and then the game stopped drawing within 3 seconds ("isn't responding")
  - an engine game (Unity, Godot, Construct, Flash…) hit an error and its screen never started ("couldn't start")
  - its 3D graphics were lost and didn't come back ("lost its graphics")
  - its engine showed a fatal error message, which now shows in this box instead of the browser's plain pop-up ("crashed")
- Once per game opened. Paused games (tab left, jumpscare) don't count. Checked on nine popular games with no false alarms.

## November 18, 2026 — Jumpscare: fake crash, real pictures

### Changed
- **The jumpscare fakes a crash first.** Their game freezes (it really stops), a red error bar starts blinking at the top ("Error: Drive Mad stopped responding (WebGL context lost…)"), then a normal-looking "Drive Mad isn't responding" box pops up with an error ding, with Wait and Reload buttons. While they're reading it, the screen cuts to black and silent for a moment, then the scare hits: the picture fills the screen, warped and shaking, with the scream and two red flashes. About 7 seconds in all; their game unfreezes after.
- **Real pictures:** with no pictures of your own added, it uses public-domain paintings from Wikimedia Commons, picked at random: Goya's *Saturn Devouring His Son* and *Two Old Men Eating Soup*, Fuseli's *The Nightmare*, and Böcklin's *Self-Portrait with Death Playing the Fiddle*. They're linked from Commons, not copied into the repo. If a picture can't load in time (a school filter, say), a built-in face is used.

## November 18, 2026 — Scarier jumpscare

### Changed
- **The jumpscare builds up first now:** their game goes quiet, the screen slowly fades to dark static with a low drone, and a dim face is barely there in the middle… then it cuts to the face filling the whole screen, warped and grainy with split red/blue edges, shaking hard, with a thump, two red flashes and a much louder distorted scream. About 3 seconds in all. Your own jumpscare pictures get the same treatment.

## November 18, 2026 — Jumpscare

### Added
- **Jumpscare** (Admin Panel → Sessions, next to Find screen), just for fun: a scary face lunges at that session's screen with a loud scream and two red flashes for about 2 seconds, then it's gone. It shows over games too, even in fullscreen, and asks you to confirm first.
  - Three faces of the site's own, picked at random, and a different scream each time.
  - **Jumpscare pictures**: paste your own picture links (one per line) under the session list, and each jumpscare picks one of them at random instead. Kept in your browser only. A link that doesn't load falls back to a built-in face.
  - The flashes are slower than 3 a second, the safe limit for people sensitive to flashing lights.

## November 18, 2026 — Find screen

### Added
- **Find screen** (Admin Panel → Sessions): lights up a session's screen for 30 seconds with a glowing colored border and a big number ("Purple screen 47"), and the same color and number show next to the session, so you can walk around and spot which computer it is. It shows over games too, even in fullscreen, and the game keeps working underneath. The player sees "A mod is finding this computer. Nothing's wrong."

## November 18, 2026 — Boot times

### Changed
- **Booting starts at 5 minutes now** instead of 1 hour. The choices are 5, 10 or 30 minutes, 1 hour, 1 day, 1 week, until you lift it, or **Custom time…**: any number (1–999) of minutes, hours or days.
- The message after booting says how long, and that it takes effect right away.

## November 18, 2026 — Saving after you close a game, More menu icons

### Added
- **The closed game's save, bottom right.** After you close a game (signed in), a box shows it saving: waiting for the game to write its save, each upload step with a progress bar, then "Drive Mad saved · 1.8 MB" (fades after a few seconds). If it didn't make it, it says why and when it tries again, with a "Try now" button. It stacks with the site's other messages, above "Play next".

### Fixed
- Eight items in a game's More menu had no icon (Favorites, Restart, Game info, Fit to screen, Open in new tab, Mark fixed, Copyright takedown, Re-download), and the Favorites home tab had none. They all have one now.

## November 18, 2026 — Save details, no more stuck "Saving…"

### Fixed
- **"Saving…" stuck in the game bar.** When the connection dropped mid-save (school Wi-Fi), Firebase waited for an answer forever. Each step of a save now gives up after a while (30–60 s) and the save is tried again by itself, and the chip says "Still saving…" if a step is slow.
- **Clicking the save chip started a save.** It opened the Account panel, which saved. Now it opens save details instead and only "Save now" saves.
- **The site status panel ran off the top of the screen** on phones and short windows. It fits the screen now and its list scrolls.

### Changed
- **Save details.** Click the save chip for where your save is at: the step it's on ("Uploading part 2 of 3", with a progress bar), when it last reached the cloud, how big it is, what's saved (level, play time, settings, game saves), when the next autosave is, and what went wrong and when it tries again if it didn't work. "Save now" and "Account" buttons are there too.
- The chip shows more: "Saving… 33%", "Not saved: retry in 38 s".

## November 18, 2026 — Sign in with your username everywhere

### Changed
- Accounts that sign in with an email can use their username on any device now, not just ones they've signed in on. The username's record holds the account's sign-in email locked with its password, so only the right password unlocks it and emails stay private. It's set up the next time the account signs in with its email and password (or changes its password).

## November 18, 2026 — Blocked jsDelivr accounts, save status, genres

### Fixed
- **Games from GitHub accounts jsDelivr has blocked.** jsDelivr blocks every repo of some GitHub accounts (genizy, gn-math, tty67hlt6jf6), not just big repos. Games loading files from them failed for players whose jsDelivr works. Their files now always come from GitHub. Found with the new Actions → Check jsDelivr repos.
- **Crowd Drift City** no longer contacts unblockedgamesroblox.weebly.com: its loading-bar pictures came from there. The loading bar is plain now.

### Added
- **Save status in the game's top bar** for signed-in players: "Saving…", "Saved 3 min ago", or a yellow "Not saved yet" / "Not saving" when something's wrong (trying again, or another device saved). Hover for details; click it to open Account.
- **Genres and descriptions for the 133 new games that had none** (the BCHS Flash games and Radon games), so they show up in genre filters and the game finder.

## November 18, 2026 — Accounts with Google linked

### Fixed
- Linking Google replaced the account's username with the Google name (their real first and last name). The site then treated the account as having no username, so its profile stopped updating: it showed as offline in the Admin Panel. The username is now kept when linking, and accounts this already happened to get theirs back the next time they open the site.
- Accounts with an email can sign in with their username again on a device where they've signed in before (the username is matched to the email on that device only). Elsewhere, they sign in with their email or Google.

### Added
- **Check an account** (Actions): shows how an account signs in, whether its email is verified, its username claim and when its profile last updated, for sorting out sign-in problems. Emails are partly hidden in the log.
- Recover a cloud save now finds accounts that sign in with an email too.

## November 18, 2026 — Lock screen password fixed

### Fixed
- The right password on the lock screen could be called wrong for a few minutes after the owner set or changed it, because the page still had the old one (GitHub's copy takes up to ~5 minutes to update). The password and the accounts let in now go out instantly with the site mode, and a password that doesn't match makes the page fetch the newest settings and check once more.
- Spaces before or after the password are ignored, and phones no longer capitalize the first letter.

## November 18, 2026 — Owner Panel: password box and Expected back

### Fixed
- The "Password to get in" box in the Owner Panel was squeezed to almost nothing by its Set and Remove buttons, so you couldn't see what you typed. It's full width now and shows the password as you type, with an eye button to hide it. The "Username to let in" box and the Remove buttons got the same fix.
- The password box on the lock screen has an eye button too.

### Added
- **Quick times for Expected back:** Back in 5, 10, 15, 30 or 45 min, 1, 1½, 2, 3, 4 or 6 h, 1 day, or tomorrow at 8 AM. A custom date and time still works, and a line under the box says when that is in words (like "today 12:45 AM, in 30 min") before you save.

## November 17, 2026 — Games pause when you leave the tab

### Added
- **Pause when you leave the tab.** Switch tabs, windows or close the Chromebook and the game stops: its animation, clock, sound and videos. When you come back, a 3-second countdown plays over the game (in fullscreen too), then it carries on. Leaving again during the countdown keeps it paused. Turn it off in Settings → Games → Your games.
- Partner games (html5games.com, Playgama) play from their own sites, so they can't be paused this way.

## November 17, 2026 — More dependable autosave

### Changed
- **Closing a game lets it save first.** The game is muted and hidden, told to save the way it would if the tab were closing, and only removed once its save is written (3 seconds at most). Games that save on exit, and Unity games that keep saves in memory, used to lose their last few minutes. The same happens when you open another game without closing the first.
- **Cloud saves wait for that**, so what gets uploaded when you close a game includes its last progress. Save backups wait for it too.
- **No more skipped saves.** A cloud save asked for while another one is running now runs right after it, instead of being dropped.
- **Failed cloud saves are tried again**: after 20 s, then 40 s, 80 s… (up to 5 minutes apart), and as soon as the internet comes back.
- **Saves when you leave the tab** (switching tabs, closing the Chromebook), and autosave asks the open game to write its in-memory save first.
- If another device saved to your account, a message now says this device's progress isn't going to the cloud until you choose which to keep.
- The site asks the browser to keep its data permanently, so game saves aren't cleared when the disk fills up.
- When you're booted, the game is closed and saved before the last cloud upload, not after.

## November 17, 2026 — Crazy Cattle 3D fixed

### Fixed
- Crazy Cattle 3D wouldn't start because jsDelivr won't send any files from its repo (genizy/cc3d-mobile, about 73 MB). The game now loads its files from GitHub instead.

## November 17, 2026 — Our own icons instead of emojis

### Changed
- Every emoji on the site is gone. Buttons, tabs, menus, badges and achievement pop-ups now use GN 2.0's own line icons (js/icons.js), which take the color of each style.
- Status labels, filter options and messages are plain words now.
- Emojis in game descriptions from partner sites are taken out when they load.

## November 17, 2026 — Sign in with Google

### Added
- **Sign in with Google** and **Sign up with Google** buttons on the account screen. A first Google sign-in picks a GN 2.0 username; Google emails count as verified.
- **Link Google account** (Account → Google sign-in) for people already signed in, so either way gets them into the same account. Accounts with a password can unlink it again.
- If Google sign-in is off or blocked (network, school or browser), the button just says it couldn't open, and normal sign-in keeps working.

## November 17, 2026 — Emails on accounts and password resets

### Added
- **New accounts need an email.** Sign-up asks for a username, an email and a password, and sends a link to verify the email. Cloud saves, ratings, reports and submissions start once it's verified (the database rules check it too). One email can only be used for one account, so a suspended player can't just make another with the same email.
- **Forgot password?** on the sign-in screen sends a reset link to accounts that have an email.
- **Sign in with your username or email.** Accounts with an email sign in with the email.
- **Older accounts can add an email** (Account → Add an email) to get password resets; they're told once that they can. They keep working as before without one.
- Usernames are now listed in `usernames/` so new accounts can't take an existing name; an admin's device fills in older accounts' names the first time it opens the Admin Panel.
- The Privacy Policy covers emails and the username list.

## November 17, 2026 — Instant boots and site modes

### Changed
- **Boots arrive in a second or two** instead of up to 2 minutes, and lifting a boot lets them back in right away. Each open page listens for its own boot over Firebase's live connection (`js/realtime.js`), which costs one read when the page opens instead of one per heartbeat.
- **Lock, maintenance and shutdown reach everyone at once** instead of waiting up to ~5 minutes for GitHub's copy. When the owner changes the site mode, its message or the "back at" time while signed in to their account, it's also written to `site/mode`, which every open page listens to. Whichever is newer wins, this or the GitHub copy.
- If the live connection can't start, the old ways still work (a boot check every 5 minutes; site modes from GitHub).

## November 17, 2026 — Sessions and booting (admins)

### Added
- **Admin Panel → Sessions**: every browser with the site open in the last 10 minutes, with or without an account. Shows when the visit started, when it was last active, the game open, the account (or "Guest session"), browser, system, device type, screen size, language, time zone and site address.
- **Boot**: remove a session from the site for 10 minutes, 1 hour, 1 day, 1 week or until lifted, with a reason they see. Their progress is saved first (cloud save too, if signed in), their game closes, and every tab in that browser shows a "you've been removed" screen. Takes effect within about 2 minutes. Boots and lifted boots are saved in the Log.
- The Privacy Policy now describes the online heartbeat and session records.

## November 17, 2026 — 208 more games (BCHS and Radon)

### Added
- **194 Flash games from BCHS Unblocked Games** and **14 games from Radon Games** that GN 2.0 didn't have. Among them: the Sift Heads, Tactical Assassin and Strike Force Heroes series, Earn to Die, Motherload, Stick War, Robot Unicorn Attack, Portal (Flash), the Submachine games, Bloons and its player packs, QWOP, Super Mario Flash 1 and 2, Zombotron 1 and 2, Microsoft Flight Simulator and Sans Fight.
- Pick **BCHS games** or **Radon games** under Source.
- Flash games with ads built into the file were left out, and links a Flash game tries to open are blocked.

## November 17, 2026 — 213 more games

### Added
- **66 Selenite games** and **147 55GMS games**, from those two unblocked sites' GitHub repos, that GN 2.0 didn't have yet. Among them: Clicker Heroes, Townscaper, Pandemic 1 and 2, the Gun Mayhem games, three Henry Stickmin games, Super Smash Bros, Metroid: Zero Mission, Balatro, Bee Swarm Simulator, Level Devil, Kick the Buddy, Tiny Towers, Street Fighter II and III, Mortal Kombat, the Blumgi games and six Pokémon games.
- Pick **Selenite games** or **55GMS games** under Source to see just them. Each one's Info panel says where its files come from (and who made it, when 55GMS lists that).
- They're locked to the checked version of each repo, like the UBZone games. Ad SDKs the games bring along (Poki, CrazyGames, GameDistribution) are switched off before they run, and the sites' own trackers and ads are taken out.
- More ad and tracking hosts are blocked inside every game (Poki's ad servers, Amazon ads, GameAnalytics, Clicky, ad4game, arc.io, MochiBot).

### Left out on purpose
- Games that load other ad networks or trackers the site can't switch off, Flash games with ads built into the file, games that need the 55GMS server (Roblox, now.gg), games that didn't start in the test browser, and games GN 2.0 already had.

## November 16, 2026 — Game fixes

### Fixed
- **Blumgi Rocket** and **Nijika's Ahoge** (blank screen): these copies were hand-edited to find their files, but the edit glued two full addresses together ("…/game/https://…/game/scripts/…") and the game's engine still looked for its files on this site. The site now undoes the doubled addresses and points them at the game's real folder.

## November 16, 2026 — Games open from their card

### Changed
- **Opening a game**: the card you clicked grows to fill the screen, then the game fades in over it. The header slides down into place.
- **Closing a game**: it shrinks back into its card (or drops away if that card isn't on screen anymore).

### Fixed
- **Useless scrollbars inside games**: lots of games are a few pixels bigger than the screen, which put a scrollbar next to the game with nothing to scroll to. Now the scrollbar only shows when the game really is bigger than the screen (it's checked again as the game resizes itself).
- **Game cards showing behind a game**: scrolling or swiping fast while a game was open could show the game cards behind it. Once a game has opened, the page behind it is no longer drawn at all, and it comes back the moment you close the game.

## November 16, 2026 — Smoother animations

### Changed
- **Everything moves on one set of curves**: quick start, soft landing, so buttons, cards, popups and tabs all feel the same instead of each doing its own thing.
- **Game cards**: ripple in left-to-right, top-to-bottom instead of popping in at random. Hover lifts the card without stretching it (text stays sharp) and the cover zooms in slower. On touch screens cards no longer stay stuck "up" after a tap.
- **Opening a game**: the viewer rises and fades in instead of sliding the whole screen up from the bottom. **Closing a game** drops it away instead of blinking out (the game still stops right away).
- **Popups** open with a softer scale-in; **buttons** press in fast and spring back on release; **tabs** and settings pages slide in a little smoother.

### Fixed
- **Choppy animations**: several things animated "every property" at once (the page, every game card, the search box, buttons), which made the browser redo layout while moving and stutter on Chromebooks, especially when changing themes with ~2,000 cards on the page. They now only animate what actually moves.

## November 15, 2026 — Fixes

### Fixed
- **Poly Track**: no longer stops with "Oh no! PolyTrack encountered an unexpected error!" on slower computers (Chromebooks). The game could start its helper (Worker) before the helper's code had downloaded.
- **Crowd Drift City**, **Pokey Stick** and **Cyber City Driver**: scripts saved as ".javascript" files are now built into the page, since browsers refuse to run them from jsDelivr (Crowd Drift City stopped with "UnityProgress is not defined"). Also removed a broken script link from Crowd Drift City and a missing one from Cyber City Driver.
- **Angry Birds Chrome**: starts again. The page deleted its own game area whenever it ran inside another site, and on screens wider than 1300px it crashed looking for an ad box that isn't there. Old games that use Google Analytics' "_gaq" no longer crash when it's removed.
- **Horse Master**: two pictures pointed at files that don't exist instead of the pictures built into the game.
- **Game check**: a page that shows its game and is only missing some pictures or sounds now counts as working.

## November 12, 2026 — Fixes

### Fixed
- **Big games that come in pieces** (like FISH): a piece that failed to download used to be joined in as its error message, so the game stopped with "Invalid binary data file size". Failed pieces are now downloaded again from GitHub or githack. The same goes for any game file jsDelivr refuses or fails to send (Garten of Banban: "Could not load … clay-windows.ucas.10 (HTTP 403)").
- **Game check**: no longer flags working games as "Blank page". WASM-4 games (their screen is inside a hidden sub-page) and games drawn without a canvas (like 404ms) now count as working.





## November 7, 2026 — New games

### Added
- **Castle Crashers**, **Minecraft: Story Mode** and **Feed and Grow Fish**, checked and cleaned (no ads or trackers) and locked to the exact versions that were checked.

## November 6, 2026 — New games

### Added
- **Garten of Banban 1** and **The Joy of Creation: Story Mode**, checked and cleaned (no ads or trackers) and locked to the exact versions that were checked.

### Fixed
- Big games that join their download into one huge file before starting (like Feed and Grow Fish) no longer run out of memory at "Launching engine".

## November 6, 2026 — Your progress is safer

### Fixed
- **Games can't wipe your progress anymore.** Games share the site's storage, and some games' "reset progress" or "new game" clears all of it. That also erased your play time, level, favorites and sign-in sync info, and syncing afterwards could copy the wiped progress over your cloud save. Games can still clear their own saves, but never the site's.

### Added
- **Earlier cloud saves** in Account. Whenever your cloud save gets replaced (by another device, "Keep this device's" or Save now), the old one is kept for 7 days and you can go back to it. Loading a cloud save over a device's own progress keeps a 7-day copy of that too.
- Lost progress can be given back: the site owner can restore a player's level and play time, and it's added on top of what they have the next time they open the site signed in.
- Choosing between this device's progress and your cloud save now shows the level and play time of each. "Load my cloud save" is the default, and "Keep this device's" always asks first.

## November 6, 2026 — Fixes for games reported broken

### Added
- **Broken reports come with "What the game said"** from the reporter's device. Staff see them under Admin → Game check → Reported by players, and Mark fixed clears them.
- **⋯ More → What the game said** shows what a game printed while starting, plus this device's details (browser, screen, WebGL, graphics chip). If a game is black on your device, screenshot it and send it over.

### Fixed
- **No more useless scrollbar next to the game.** The page behind the game kept its scrollbar while you played; it's hidden now until you close the game.
- **17 games that can't load anymore are switched off** (Clothing Shop 3D, Telekinesis Attack, Supermarket 3D, High Heels, Rich Run 3D and 12 more). Their files were in a GitHub repo that's been deleted, and there's no other copy, so they were only ever a black screen.
- **Angry Birds and Slope aren't black anymore.** Their files are in a GitHub repo jsDelivr refuses to serve (it's too big for it), so they never loaded for anyone whose jsDelivr works. Those files now always come from GitHub.
- **Angry Birds and other older Unity games start on phones.** They stopped at a hidden "Unity WebGL is not currently supported on mobiles, press OK" box and stayed black. The site now skips that check.
- **Angry Birds: the slingshot works again.** Unity games work out where you click from the game's normal size, so when "Fit game to screen" drew one bigger, clicks and drags landed in the wrong spot and the bird couldn't be pulled back. Unity games are now made bigger for real (like Flash games) instead of being stretched, so they draw sharp and clicks line up.
- **-3 no longer shrinks to a dot.** It changes its own resolution, and with nothing holding its size it shrank every time it was fitted until it was a few pixels wide (a black screen with a dot in the corner). Its size is now held while it's fitted, and if a game keeps resizing itself or shrinks to almost nothing, Fit game to screen backs off and leaves it alone.
- **Big games stop failing with "out of memory".** About 120 games download in pieces and join them into one file. For the biggest ones the browser sometimes couldn't read that joined file back (Getting Over It, 692 MB, stopped at the Unity logo about half the time, and I Have No Mouth, and I Must Scream, 945 MB, never started). The site now hands the game the pieces it already downloaded straight from memory, then lets them go.
- The nightly game check now includes every game players reported broken, and can be run for just those (Actions → Nightly game check → "Only the games players reported broken").

## November 6, 2026 — Save backups, mute, game sizes and game links

### Added
- **Save backups.** Every time you close a game, a copy of its progress is kept in your browser (the last 3 that are different), and one is always made right before "Clear this game's data" or a restore. Open ⋯ More → **Save backups** to restore one, back up now, or save a backup as a file and load it again later (even on another computer). So a cleared or broken save can be undone. Restoring also backs up what you had first.
- **Mute button** (🔊) in the game's top bar, or **Alt+M** while playing. It silences the game without closing it and stays on for every game until you turn it off or reload. Partner games come from another site, so those still need the browser's tab mute.
- **Download sizes.** Games over 5 MB show how much they download on their card ("⬇ 75 MB"), and Sort & filter → Show → **⚡ Quick to load** lists games under 10 MB, for slow Wi-Fi. Sizes are measured by the nightly game check, so they fill in over the next week or so as it gets to each game.
- **Copy link to this game** in ⋯ More. Whoever opens the link goes straight to that game.

### Changed
- Save backups stay on the device: they're left out of cloud saves and Export Data, so those don't get bigger.

## November 4, 2026 — Let people in while the site is closed

### Added
- **Choose who still gets in** when the site is locked, in maintenance or shut down. In the Owner Panel under Website Status → "Who can still get in", add accounts by username (or use "Let in while site is closed" on an account in the Admin Panel). Those accounts skip the closed screen as soon as they sign in; everyone else still sees it.
- **A password to get in.** Set one in the same place, and the closed screen gets a "Have the password?" box. Whoever enters it gets in on that browser until the password changes, so changing or removing it locks out everyone who used the old one. Wrong guesses are slowed down, and only a salted hash of the password is saved in config/owner-settings.json, never the password itself.
- The closed screen also has "Have an account with access? Sign in", and people who get in are told the site is still closed for everyone else.
- The modes themselves (Open, Locked, Maintenance, Shut down) work the same as before.

## November 4, 2026 — More games work on more computers

### Fixed
- **Games no longer depend on outside library sites.** About 40 games load common libraries (jQuery, JSZip, Phaser, p5, Font Awesome and others) from code.jquery.com, cdnjs, Google's library site, jsDelivr or unpkg, and stopped at a black screen or "$ is not defined" wherever a filter blocks one of those. The site now keeps its own copies of all 29 (`vendor/libs/`, made by `tools/vendor_libs.py`) and games use those. They're the exact published files: jQuery straight from jQuery's own CDN repo, the rest from npm, checked against npm's hash. Among them: all four Five Nights at Freddy's games, DOOM, Doom 2, Fallout, The Oregon Trail, Sandtris, Idle Shark, Eel Slap! and Ballistic Chickens.
- **Games keep going when browser storage is full or off.** 25 games save their download with the browser's cache and waited for that to finish before starting, so in a private window, with storage turned off by a school, or with a full disk they never started (Slendytubbies 2 stopped at "LOADING... 298 MB / 298 MB"). A failed save is now skipped and the game starts; it just downloads again next time. A game whose save hits a full browser storage no longer crashes either, and the player is told saving isn't working.
- **A message instead of a black screen without 3D graphics.** When a game needs WebGL and the browser has it turned off or blocked, players now get a message saying to turn on "Use graphics acceleration when available".
- **Slendytubbies 1 starts again.** Its game files were replaced in their repo by a different build, so the page couldn't find them (HTTP 404). Both Slendytubbies games are now locked to the last version that has the files their pages use (web-ports/SLENDYTUBBIES `98de1c0`).

## November 3, 2026 — Smaller covers

### Changed
- **Covers download 74% less.** Many covers were far bigger than the card they're shown on: the library's covers added up to 341 MB (half were over 200 KB, 97 were over 1 MB and one was 12 MB), and UBZone's to 85 MB, for cards about 250 px wide. The site now shows a small copy of each one: 856 covers, 416.9 MB → 108.6 MB in all.
- **Same picture, only smaller.** Each copy is the original scaled down to fit 640 px (never cropped, enlarged or filtered; colors and transparency kept). It's only compressed where that can't be told apart from the original (otherwise it's saved lossless), and animated covers are left alone.
- **Covers show on more networks.** The copies come from the site itself (`covers-small/`), so they show even where GitHub and jsDelivr are blocked. If a copy is missing, the original loads like before.
- New covers get a copy the next day: `.github/workflows/small-covers.yml` runs `tools/build_small_covers.py` daily and redoes any cover the library changes.

## November 3, 2026 — Games load when jsDelivr is blocked

### Fixed
- **Games no longer break on networks that block all of jsDelivr.** When cdn.jsdelivr.net was down, games were switched to jsDelivr's backup addresses (fastly, gcore, testingcf) without checking them, but school filters usually block every jsdelivr.net address, so any game whose files come from jsDelivr failed even though GitHub was reachable. Now the backups, githack and GitHub are checked first (all at once, at most a few seconds, once per visit) and games use one that answered.
- **Files a game asks for while it runs follow along.** Unity data, Godot packs, split game parts and anything else a game downloads by itself used to go straight to the blocked address. Those requests are now moved to the working source too, and if one still fails it's tried on the others and the site stops using that source.
- **GitHub works as a last resort.** Browsers won't run scripts or stylesheets straight from GitHub (it labels every file as plain text), so when GitHub is the only source left those are downloaded from it and given to the game as local copies.
- Checking whether a source is up now downloads half a KB (manifest.json) instead of the game list (about 30 KB).

### Checked
- **16 random library games with every jsDelivr address and githack blocked: 7 started before, 14 now.** The other two work too: one was still downloading (part 23 of 50) and the other waits on its own Play screen. Slope, Minecraft 1.8.8 and Geometry Dash were also checked by hand.
- Nothing changes when jsDelivr works: game pages are left exactly as they were.
- Games whose GitHub repo was deleted (jsDelivr still has a copy, GitHub doesn't), like Hollow Knight, and games built from JavaScript modules, like Celeste, still can't load from GitHub alone.

## November 2, 2026 — ROAM0120.EXE updated

### Changed
- **ROAM0120.EXE (875) is on its newest version.** The library re-uploaded it as `875-f3.html`, pointing at a newer build where its porter fixed a game data file. Washed again (nothing to remove, the 5 code files checked clean), locked to web-ports/roam0120 `22de8d3`, and it loads fine in the test browser.

## November 2, 2026 — New games checked

### Fixed
- **Washed games no longer crash the ad stand-in.** In 67 washed games the page already has its own stand-in for Google's `adsbygoogle`, and the site's H5 ads stand-in crashed on it ("queued.forEach is not a function"), so `adBreak` was never set up and rewarded "watch an ad" buttons could hang. It now only reads `adsbygoogle` when it's a real list.
- **The game check sees SVG games.** Games drawn with SVG (like Konnekt) were called "blank page"; the check now counts an SVG the same as a canvas.

### Checked
- All 181 games added since October 17 were opened in the test browser. None are broken for players. Connect 3 and Horse Master were flagged but work when opened by hand (Connect 3 is all colored boxes, Horse Master is a text game). Ballistic Chickens, Eel Slap! and Idle Shark only failed because the test machine couldn't download jQuery/kaboom from their CDNs.

## November 1, 2026 — Halloween is over 🎃

### Changed
- **Halloween week ended.** The Halloween decorations, banner and 🎃 Spooky tab are gone and everyone's own theme is back. Halloween week now runs Oct 24 – Oct 31 and comes back by itself next year. Badges people earned (Trick or Treat, Spooky Season) stay on their profiles.

## October 30, 2026 — Flagged games checked by hand

### Fixed
- **The nightly game check waits for big games.** Slime Rancher (54 MB) and Buster Jam were flagged "still loading" after 45 seconds but work fine. On its second try the check now keeps waiting, up to 2 more minutes, while a game's loading text keeps changing ("34 MB / 54 MB", "part 14/23"). A game whose loading is stuck still fails.

### Changed
- **Turned off 2 games that don't work for anyone:** Angry Birds Chrome (316), an old Chrome Web Store app that needs Google sign-in and Chrome-only features, and Nijika's Ahoge (447), whose library copy was hand-edited for a different way of loading games and can't find its own files here. Both are in `disabledZones` in config/owner-settings.json and can be turned back on from the Owner Panel.

### Checked
- Quake III Arena and BlockPost (flagged "froze the test browser") and Fallout (flagged "couldn't download") were opened by hand and all work. Quake III and BlockPost are just heavy for a test browser without a graphics card, and Fallout is about 440 MB.

## October 30, 2026 — Admin Panel loads only when opened

### Changed
- **Players no longer download the Admin Panel** (about 55 KB) on every visit. It's now split in two: js/admin-core.js (11 KB: role checks, the signed-in profile heartbeat, the action log and the new-library-games notice), which every page loads, and js/admin.js (the panel itself), which is downloaded the first time someone opens the Admin or Mod Panel.
- tools/stamp_versions.py also stamps `data-src` links, so the panel always loads in its newest version.

## October 30, 2026 — Game list backups out of localStorage

### Changed
- **Frees up to about 1.3 MB of browser storage.** The site keeps a copy of the last game lists that loaded (the library, GN Originals, UBZone and partner lists) to show when a source is down. They were kept in localStorage, which holds only about 5 MB for the whole site and is shared with settings and game data. They now go in Cache Storage, which has its own, much larger space (`gnBackup` in js/ui.js). Copies already saved move over on the next visit.
- The backups are only rewritten when a list changed. The service worker (sw.js) leaves them alone when it clears out old caches.
- Browsers without Cache Storage keep using localStorage, like before.

## October 30, 2026 — Smaller game info at startup

### Changed
- **The page downloads about 160 KB less at startup** (about 48 KB less after compression). config/game-info.json (220 KB) was loaded on every visit, but the filters only need each game's genres and 2-player flag. Those now come from config/game-genres.json (61 KB), and the descriptions and keywords load the first time the game finder opens. Filter results are exactly the same.
- Keep editing config/game-info.json as usual: a new workflow (`.github/workflows/game-genres.yml`, `tools/build_game_genres.py`) rebuilds game-genres.json whenever it changes. If the small file is ever missing, the page loads the full one like before.

## October 30, 2026 — Faster loading and a nightly check fix

### Changed
- **Return visits download about 630 KB less.** The partner game lists (Playgama is over 500 KB) were downloaded on every visit, even on networks where those sites are blocked and the games are hidden anyway. Now a platform found blocked isn't downloaded at all on the next visit (it's checked again in the background each visit, and comes back by itself if it gets unblocked). Nothing is downloaded while partner games are switched off; turning them on or choosing "show them anyway" downloads them right then.
- **The partner and UBZone lists are only downloaded again when they change.** They used a new web address every 10 minutes, so the browser fetched the whole file again; now the browser just asks "changed?" and gets an empty reply when it hasn't.
- The saved backup copy of a partner list is only rewritten when the list changed, and is removed on networks where that platform is blocked (it took up about 600 KB of browser storage, which settings and saves share).

### Fixed
- **The nightly game check no longer skips games when it runs out of time.** It moved its "start here tomorrow" spot forward by the whole batch before checking anything, so the rest of a cut-off batch waited a full cycle. It now moves only past games it actually checked. The batch is now 275 games a night, so all 1,899 games get checked in a week.

### Removed
- `tools/__pycache__` (Python's cache files) and two unused screenshots (`filters-desk.png`, `filters-phone.png`). Python cache files are now ignored.

## October 30, 2026 — Username in the search box

### Fixed
- **Your username no longer shows up in the search box** after a refresh or signing in. Chrome's password manager was filling it in: "Focus search on load" puts the cursor in the box, and the old guard unlocked the box on any focus, so Chrome treated it as a username field. Now only a real click, tap or key press unlocks it, and text that appears without you typing it is put back to what you had, any time it happens (the old guard only watched the first 5 seconds).

## October 29, 2026 — Minecraft 1.8.8 and the nightly check

### Fixed
- **Minecraft 1.8.8 starts again** (it was a black screen for everyone). The site removes accidental second copies of a game page by cutting at the first `</html>`, but Eaglercraft has `</html>` inside its own code (text for a popup window), so half the game was thrown away. Only a real end of page counts now. Checked every library and washed game page: Minecraft was the only one affected.
- **The nightly game check can't lose a night anymore.** On Oct 28 a game froze the test browser, the run hit GitHub's 3-hour limit and nothing was saved. Every game now has a time limit (a frozen game goes under "Couldn't tell"), results are saved after each game, and the save step always runs.
- **8 more authors for the added games:** Chess (Stefano Gioffré), 2048 Cupcakes (0x0800), Flappy 2048 (hczhcz), Sleeping Beauty (Ondřej Žára), Space Invaders (Tóth Róbert), Stack (BMQB), Horse Master (Tom McHenry), Bomb It 2 (Zlong Games). Found in the games' own license files and pages, or confirmed online.
- **Flappy Plane is off the site.** It looks like a 9/11 joke game. It's marked `"hidden"` in config/library-washed.json, so it stays off.
- **osu! no longer shows as "not starting".** Its menu is a normal web page, not a game canvas; a page with a full menu on screen now counts as working.

## October 28, 2026 — Authors for the new games

### Fixed
- **The 82 added games (ids 990000+) said just "by" with no name.** Games with no known author now show nothing there instead of an empty "by".
- **Game info works for them.** It used to look them up in the main library's repo, where they don't exist, and got stuck on "Loading...". It now shows the name, author (or "Unknown"), where the files came from and a description.
- Filled in the authors we know for sure: Paper Minecraft and Appel (griffpatch), Edge Surf (Microsoft), Interactive Buddy (Shock Value), Kitten Cannon (Dan Fessler), MineKhan (Willard Pierce), Space Company (sparksp), Weave Silk (Yuri Vishnevsky), WebGL Fluid Simulation (Pavel Dobryakov), You Are Jeff Bezos (Kris Lorischild), Papa Louie: When Pizzas Attack (Flipline Studios), Sugar, Sugar (Bart Bonte), Fireboy and Watergirl (Oslo Albet). The rest can be added in config/library-washed.json ("author").

## October 28, 2026 — Mark games fixed

### Added
- **Admins can mark a game fixed** from the Game check list, the in-game ⋯ menu ("Mark fixed (clear reports)") and the owner panel's Broken Reports ("Fixed"). It clears every broken report on the game, so its ⚠ warning goes away for everyone, and moves it to "Marked fixed" in Game check until a later nightly check finds it failing again. Reports sent after that count as usual. Each one is saved in the Log.
- Database rules: players can still rate and report a game after it's marked fixed; only admins can change the fixed time.

## October 28, 2026 — Game sound fix

### Fixed
- **Games that stayed silent now get their sound.** Browsers keep sound off until you tap or press a key, and Safari (iPads, iPhones, Macs) only counts taps inside the game itself, so games that set up their sound too early never played any. Every game page now turns sound on with your first tap, click or key press in the game (`gameAudioUnlockHook` in js/app.js): it wakes sound the browser put to sleep and restarts music the browser refused. Sound a game paused or muted itself is left alone.
- The game frame now allows autoplay, fullscreen and controllers.
- **Game check no longer flags games that work.** jsDelivr often turns away the test server (HTTP 403 or a dropped connection) for files players download fine; the check now gets those files from GitHub instead. Games that show something with no errors (like Coreball) count as working, and games whose files the test server still can't download go under "Couldn't tell" instead of "Not starting". Rechecked the 11 flagged games: 8 now pass.
- **Admin Panel tabs no longer hide off the edge on phones.** Admins have 8 tabs, so Game check and New games were scrolled out of sight (mods only have 4, so they could see it). The tabs now go onto a second row.

## October 26, 2026 — Nightly game check

### Added
- **Every night (about 3 AM) GitHub opens about 250 games in a real browser** (`tools/check_games.mjs`, `.github/workflows/game-check.yml`), plus every game that failed last time, so each game is checked about once a week and fixed games clear themselves.
  - Games where nothing appears within 20 seconds are checked again with 45 seconds and a fresh browser before they count as "not starting".
  - The test never touches the site's database (online count, error reports, accounts).
- **Admin Panel → Game check** lists the games that didn't start, with the reason (the script error or missing file), since when, and the full error list. Open plays the game; on the owner's browser, Turn off hides it. A count on the tab shows how many are failing.
- Run it any time from the repo's Actions tab ("Nightly game check" → Run workflow), optionally for just some game ids.

## October 26, 2026 — Play next

### Added
- **"Play next" suggestions** (js/play-next.js). Close a game you played for at least 30 seconds and a small panel offers six more. Up to 3 are from the same series, the next one first (Vex 7 after Vex 6); the rest share its genres, most played first. Games you've already played, turned-off games, games reported broken and partner games are skipped.
- The panel goes away after 25 seconds, when you open something, or with × / Esc. "Don't suggest games" turns it off in that browser.

## October 26, 2026 — Halloween week 🎃

### Added
- **Halloween week, Oct 24 – Nov 1** (js/halloween.js), with everything going back to normal on Nov 2:
  - **Decorations:** the site wears the Halloween scene (orange moon, bats, graveyard) for everyone. "Turn off decorations" in the banner, or picking any theme in Settings, switches it off for that visitor; their own theme is never changed.
  - **A 🎃 Spooky tab** first on the home page, with horror and Halloween games, most played first.
  - **A banner** counting down to Halloween (once a day).
  - **Two limited-time badges:** 🎃 Trick or Treat (play any game on Oct 31) and 👻 Spooky Season (play 5 spooky games during the week).

## October 26, 2026 — Library games' outside files are locked to one version

### Security
- **662 library games load scripts, SDKs or game files from other people's repos by branch name** (…@main, …@master, @latest or no version), from 207 repos in all. Whatever got pushed there would run on GN 2.0 the next time someone opened the game, so one bad change or hacked account could break or take over those games overnight. Each of those links is now fixed to the commit that's there today:
  - `config/library-pins.json`, made by `tools/build_library_pins.py`.
  - The site swaps the links in the page (`pinLibraryLinks`) and the ones a game builds while it runs (`pinLinksHook`).
  - Pins never move by themselves. New branch links are pinned when they first appear (with the daily update). To move them forward on purpose: `python3 tools/build_library_pins.py --refresh [owner/repo]`.
  - 11 repos are gone or private and stay as they were (jsDelivr may still have copies).
- The split-file sizes and big-file list now use the pinned commits too.

## October 26, 2026 — Admin Panel: who's online, levels and visitors

### Added
- **Accounts tab: online status for every account.** A green dot shows "Online" or "Playing <game>"; otherwise "Seen 3 h ago" and so on. Online accounts are listed first, the summary says how many are online, and there's a new "Online now" filter.
- **Each account shows its level** (Lv 14), plus games tried, time played and badges.
  - Signed-in players' profiles now carry these, updated every 5 minutes while the site is open and soon after they open or close a game (one small write each time).
- **Visitors, including people without accounts**, at the top of the Accounts tab:
  - online now, signed in, and without an account
  - visitors today, this week and all time (different browsers)
  - what's being played right now; click a game to open it.

### Changed
- `config/firestore.rules`: profiles may include level, xp, badges, played, tried and playing.
- Home tabs stop switching on their own a few seconds after the page loads, and the Top 10 shows up sooner.

## October 26, 2026 — Simpler home page

### Changed
- **The home page shows one row at a time instead of six stacked sections.** Top 10, Featured, New, Recent, Favorites and GN Originals are now tabs above a single row (js/home-tabs.js). Your choice is remembered; first-time visitors see Top 10. Tabs only appear when they have games (no Recent tab until you've played something). Arrow keys switch tabs.
- **Game of the Day is a small chip at the end of the tab bar** (cover, name, Play, ×) instead of a big banner.
- **The "Game jam games" and "Partner games" switches moved into Sort & filter**, so All games starts right away.
- While searching or filtering, the tabs step aside so results come first.

## October 26, 2026 — Top 10, "playing now" and levels & badges

### Added
- **Top 10 this week** at the top of the home page, with big rank numbers beside the covers. It's the games played most on GN 2.0 this week; early in the week, when there isn't enough yet, it fills in with what's popular across the game library.
- **"N playing" badges on game cards**, with a pulsing dot, showing how many people have that game open right now.
  - How it stays cheap (js/live.js): each browser's online heartbeat now also says which game is open (just the game id). Every 5 minutes one browser adds them up and saves the counts in `live/now`, and adds them to the week's total in `live/w<year><week>`. Everyone else reads one small document every 5 minutes, which replaces the old per-browser online count, so Firebase use stays about the same. The database rules only let those documents change every 2 minutes.
- **Levels and badges** (js/achievements.js). A level ring in the header shows your level and progress to the next one; click it for your rank, XP and all 30 badges with progress bars.
  - XP comes from trying new games, play time, visiting on different days, favorites, ratings, reports and the Game of the Day, plus a bonus for each badge.
  - Badges include Explorer (try 10/50/150/400 games), Marathon (play time), On a Roll (visit streaks), Night Owl, Early Bird, Genre Hopper, Daily Pick, Fresh Finds, Feeling Lucky, Bug Hunter, Homegrown (GN Originals) and Jam Session (js13k).
  - Unlocking a badge or reaching a new level shows a short celebration with confetti. Existing players start at the level their history already earns, with one hello instead of a pile of popups.
  - Everything is kept in this browser and goes with your cloud save.

### Changed
- `config/firestore.rules`: presence heartbeats may include `g` (the open game's id); new `live/now` and `live/w…` documents.

## October 26, 2026 — "Watch an ad for a reward" no longer breaks games

### Fixed
- **About 50 Yandex games (mostly Unity ports) froze or crashed when you picked "watch an ad" for a perk.** They load Yandex's real SDK, which can't reach Yandex from here, so it never finished starting and nothing that waited on it ever answered. The site now gives them a stand-in instead (`yandexSdkStub` in js/app.js): rewarded ads give the reward right away, ad breaks end at once, saves are kept in your browser, and account-only things (leaderboards, purchases, sign-in) politely say no.
- **Games that use Google's game ads (`adBreak` / `adsbygoogle`)**: the ad script is removed, so rewarded ads never gave the reward or handed control back. Those ad breaks now end right away, and rewarded ones count as watched.

## October 26, 2026 — More games that never started now work

Found by opening every library and UBZone game in a test browser and checking which ones never showed a game.

### Fixed
- **Games that use a helper worker now start**, e.g. Look Outside and Saihate Station (RPG Maker's music decoder). Browsers only start a worker from the page's own site, and game files come from jsDelivr, so these failed with "Failed to construct 'Worker'". The worker is now started from a tiny same-site file that loads the real one (`crossOriginWorkerHook` in js/app.js).
- Games copied from Google Sites (Coreball, Big Tower Tiny Square 2, Pac-Man World 2, 64 in 1 NES…) no longer throw "maeExportApis_ is not a function" when they start, which also kept that error out of the error log.
- **Ace Attorney Investigations: Miles Edgeworth** had two typos in its library copy (`response.rrayBuffer()` and a stray `a`) and stopped at "Error loading game". The site fixes them when it loads the game.

## October 26, 2026 — Stand-in for game portal SDKs

### Fixed
- Games that call the Poki, CrazyGames or GameDistribution SDK, but whose SDK file is removed (ads) or missing, get a stand-in where every call succeeds right away (ad breaks end at once, rewarded ads give the reward). Games that bring their own stand-in, or load the real SDK, use theirs.

## October 26, 2026 — 12 UBZone games that showed a blank page now load

### Fixed
- **12 UBZone games opened to a blank white page**: -3 Remastered, Bendy, Minecraft P.E., GDWEB+, Lobotomy Dash, Snowball.IO, Flying Gorilla, FNAE Last Breath, three, Antidisestablishmentarianism, Pneumonoultramicroscopicsilicovolcanoconiosis and The Ultimate Baldi's Basics Decompile. Their files start with an empty page and have the real game after it, and the site's fix for library files that contain their page twice kept the empty one. Now it keeps the copy that has the game in it.

## October 26, 2026 — Press / to search

### Added
- **Press `/` anywhere on the home page to jump to the search box** (not while a game is open or you're typing somewhere else).

## October 26, 2026 — New games row on the home page

### Added
- **A "New games" row under Featured**: everything added in the last 2 weeks, newest first, with a "See all" tile at the end that opens the full list (Sort & filter → New in the last 2 weeks). It hides itself when nothing is new, and closes like the other rows when you search.

## October 26, 2026 — Construct 3 games start again; Among Us added

### Fixed
- **Construct 3 games that never started now work**, e.g. Draw the Hill, Dreadhead Parkour, Teen Titans GO!: Jump Jousts 2 and Cat Gunner. They looked for their files on GN 2.0 instead of in their own folder (game pages are written into the game window, so they saw GN 2.0's address). The site now tells them their real folder and runs them without helper workers (`construct3Hook` in js/app.js). Copies already hand-patched for this are left alone.

### Added
- **Among Us (Fan Game)** from Strongdog, skipped before because of the problem above. It's in Featured.

## October 26, 2026 — Flash games no longer depend on jsDelivr

### Fixed
- **139 Flash games (Papa's games, Bloons, Riddle School…) now load the Flash player (Ruffle) from GN 2.0 itself** (`vendor/ruffle`, the same version they used before) instead of from jsDelivr. It works wherever the site works, even on networks that block jsDelivr and its backups, and it's downloaded once for all Flash games.
- When jsDelivr is blocked and games fall back to unpkg, `ruffle.min.js` links are changed to `ruffle.js` (unpkg doesn't have the .min file, so those games failed to start).
- Flash games that load "the newest Ruffle" from unpkg or jsDelivr (no version: Road of Fury, Bloxorz, the Strongdog Flash games) use the site's copy too. Those links change every night and unpkg is often blocked; Road of Fury and Bloxorz didn't start because of it.

## October 26, 2026 — Games fit the screen

### Fixed
- **The game window now uses the whole screen under the top bar.** It was 90% wide and stuck to the left, leaving an empty strip on the right of every game.
- **Games made for one fixed size now fit the screen** (new `js/game-fit.js`, runs inside every game). Games that sat small in the top-left corner are made bigger and centered; games whose bottom or right side was cut off (common on phones and short laptop screens) are made smaller to fit. They keep their shape, and turning a phone re-fits them right away. Games that already fill the screen aren't touched.
  - Games from engines that handle being resized (Unity, Construct, GameMaker, Phaser, Godot, Clickteam and others) are scaled; games we can't identify are only centered, unless they don't fit at all, so clicks still land in the right place.
  - On a sample of 64 games, the ones that didn't fit dropped from 9 to 2 on a computer screen and from 13 to 4 on a phone held sideways.
- **Flash games show black bars at the sides** instead of white or grey ones (or half-drawn art from outside the game's stage), and no longer have a white border around them.

### Added
- **⋯ More → Fit game to screen: on/off.** If fitting ever causes trouble in a game, turn it off for that game; it's remembered.

## October 26, 2026 — Real thumbnails for new games

### Changed
- **17 Strongdog games that only had their name on a colored card now have real thumbnails.** Most are the game's own title screen (Bomb It 2 & 3, 3 Pandas, Sugar Sugar, Papa Louie, Comic Book Cody, Hot Dog Bush, Boxing Physics, There Is No Game, Veloce, ASCII Space). Games with no usable title screen got drawn artwork (100ng, CS:GO Clicker, Space Company, You Are Jeff Bezos, Konnekt, Avalanche).

## October 26, 2026 — Find new games

### Added
- **Type "new" in the search box** (or "new games", "latest", "recently added") to see every game added in the last 2 weeks, newest first.
- **Sort & filter → Show → 🆕 New this week / 🆕 New in the last 2 weeks.** Newest first unless you pick another sort.
- `config/added-dates.json`: the day each game was added to the site (library, GN Originals, UBZone and washed games), built from the game lists' history by `tools/build_added_dates.py`. It updates every day with the split-file sizes. Partner catalogs aren't included.

### Changed
- **"Newest" sort is now "Recently added"** and uses the real day each game was added, so washed and Strongdog games show up first.
- **NEW badges** now go on every game added in the last week (washed and UBZone games too, not just the library's 12 highest ids). Hovering the badge says when it was added.

## October 26, 2026 — New games in Featured

### Changed
- **The Featured row starts with 20 of the newly added games**: Drive Mad, Subway Surfers (San Francisco, Beijing, Monaco), Paper Minecraft, Funny Shooter 2, Boxing Physics, Crowd Drift City, Cyber City Driver, Fireboy and Watergirl, Papa Louie: When Pizzas Attack!, Kitten Cannon, Bomb It, Idle Shark, MineKhan, Flip Hero, Dunkers Fight 2P, The Ninja, Appel and Scratch Brawl 2. Washed library games the library features (Into The Pit, Sally Face) come next, then the library's usual picks.
- Washed games can be featured with `"featured": true` in `config/library-washed.json` (`featuredOrder` sets their place).

## October 25, 2026 — 81 games from Strongdog

### New
- **81 games** from the [Strongdog](https://github.com/Avioso/strongdog) collection that GN 2.0 didn't have, each washed, locked to the checked version and tested in a browser before being added: 100ng: 100-Player Pong, 2048 Cupcakes, 2048 Multitasking, 3 Pandas, 9007199254740992, ASCII Space, Amidst the Clouds, Appel, Avalanche, Ball Hop, Ball Platformer, Ballistic Chickens, Big Tower Holiday Special, Biters.io, Black Hole Square, Bomb It, Bomb It 2, Bomb It 3, Boxing Physics, Bubble Scratch, CS:GO Clicker, Captain Callisto, Chess, Comic Book Cody, Connect 3, Crowd Drift City, Cyber City Driver, Dunkers Fight 2P, Eat.io, Edge Surf, Eel Slap!, Endless War 3, Fireboy and Watergirl, Flappy 2048, Flappy Plane, Flip Hero, Floyd, Funny Shooter 2, Goodnight, Horse Master, Hot Dog Bush, Idle Shark, Interactive Buddy, Kitchen Gun Game, Kitten Cannon, Konnekt, Mario (Scratch), MineKhan, Minhero: Tower of Sages, Papa Louie: When Pizzas Attack!, Paper Minecraft, Picky Package, Pokey Stick, Pushback, Retrohaunt, Roadblocks, Sand and Water, Scratch Brawl 2, Shape Switcher, Shuttledeck, Sleeping Beauty, Space Company, Space Invaders, Stack, Steal This Election, Sugar, Sugar, Terrain Generator, The Ninja, The Ninja 2, The Ninja 3, The Ninja 4, The Ninja 5, The Ninja 5 (Hacked), There Is No Game, Tower Master, Veloce, Wall Smash, Weave Silk, WebGL Fluid Simulation, Whac-a-Mole, You Are Jeff Bezos.
- Washing removed ads and trackers (Google AdSense and Analytics, Yandex Metrica, GameMonetize, CrazyGames, AdinPlay and others), replaced ad SDKs the games call with a stand-in that skips ads, removed links to that site's own scripts and security rules tied to it, and moved libraries from Google's and unpkg's CDNs to jsDelivr. Flash games use their own copy of Ruffle.
- **100ng (100-player Pong)** is online-only and needs its maker's server, which is sometimes down.
- Left out after checking: games GN 2.0 already has (FNAF 1–4, 1v1, Getting Over It, Slither.io, Run, Paper.io, Fancy Pants, Bad Time Simulator, Pong), pages that just frame another website (Krunker, Zombs Royale, BrowserQuest, 1v1 Space, Disc Us and 22 Construct Arcade links), online games that can't work from here (Shell Shockers: an outdated copy of a game that updates constantly; Ferge.io), Construct 3 games that need to run code in background workers (Among Us, Algae's Escapade, Yoshi's Fabrication Station), games that depend on outside services (Rodeo Stampede, Restaurant Rush), three single-file games of 77–97 MB, a broken demo, and non-games (a pirated-video site, a TV static page).

### Changed
- **Game files over 20 MB load from GitHub or githack automatically.** jsDelivr won't serve them, which used to make such games fail. The daily size-list job now also lists those files.
- **Trackers and ad networks are blocked inside every game**, not just their scripts: fetch, XHR, beacons, images and websockets to those hosts go nowhere. Added Yandex, Unity's analytics, id.net/Playtomic, GameMonetize, GameDistribution, CrazyGames, AdinPlay, CPMStar, Poki's tracker and others to the list.
- Washed entries can also point straight at a page in a repo (locked to a commit), for single-file games too big to copy.

## October 25, 2026 — Subway Surfers is back (3 cities)

### New
- **Subway Surfers: San Francisco, Beijing and Monaco** are playable again. The game library removed every Subway Surfers version in December 2025; these come from the same GitHub collection as Drive Mad ([Avioso/strongdog](https://github.com/Avioso/strongdog)), washed and locked to the checked version:
  - removed Google AdSense, Google Analytics, an ad SDK loaded from a Russian ad site, another ad network, and a lock to the 4399 game site;
  - Poki's ad SDK is replaced with a stand-in that skips ads, and the loading screen can't fetch Poki's font or thumbnail;
  - the two biggest files of each city are over jsDelivr's 20 MB limit, so they come from GitHub directly (or githack if GitHub is blocked for that player).
- Houston was in that collection too, but its game files are gone from the internet, so it can't be added.
- New covers for San Francisco and Monaco.

## October 25, 2026 — Drive Mad is back

### New
- **Drive Mad** (by Martin Magni) is playable again. The game library removed it in December 2025, so this copy comes from another collection on GitHub ([Avioso/strongdog](https://github.com/Avioso/strongdog)) and loads through jsDelivr like the rest of the games. It was washed first: an obfuscated GameMonetize "Jump" ad/redirect script and a link to that site's own script were removed, and the game files are locked to the exact version that was checked.
- The washed list (`config/library-washed.json`) can now hold games that aren't in the library's list at all (`"extra": true`).

## October 25, 2026 — Automatic error reports

### New
- **Things that go wrong for players are reported automatically**, for admins to look over in **Admin Panel → Errors**:
  - the site itself crashing,
  - a game crashing while it runs (including Unity "abort" popups),
  - a game that couldn't load from any source while the player was online,
  - a game piece that kept arriving cut off,
  - a cloud save failing.
- The same error from many players is **one entry with a count**, plus the details of the latest time: the error and where in the code, the game, browser and device, screen, whether they were online, which game sources were blocked, how long they'd been on the page, the site version, and the account name if they were signed in.
- Admins can search, copy the details, open the game, mark an error resolved (it reopens if it happens again) or delete it. The tab shows how many open errors happened in the last day.
- Each browser sends at most 15 reports a day and never the same one twice in a visit, and none when the site is near its daily Firebase limit. Reports made while offline are sent on the next visit. Known noise (browser extensions, being offline) is skipped.

## October 25, 2026 — Big games protected from broken downloads

### New
- **Every game that loads in pieces is now protected from cut-off downloads**, not just Into The Pit. Big games come split into pieces that they download, join and often save in the browser. If a piece arrived cut off, the joined file was broken, and games that saved it failed on every load after that. Now, inside every game:
  - each piece is checked against its exact size, and a short one is downloaded again (up to 3 times);
  - a joined file that's too small is never saved, and one saved before is thrown out and downloaded again;
  - for games locked to an exact version, a piece that keeps arriving short gives a clear error instead of a broken game.
- The sizes come from `config/part-sizes.json`, which a GitHub Action rebuilds every day and whenever the game lists change (`tools/build_part_sizes.py`), since games that load from a branch can change.
- **Re-download game files** in a game's ⋯ More menu deletes the game files it saved in your browser (not your progress), so they're downloaded fresh.

## October 25, 2026 — Into The Pit uses far less memory

### Fixed
- **Five Nights at Freddy's: Into The Pit** crashed with an `abort({})` popup at the end of loading on phones. The game is 645 MB, and its page kept copying it in memory (2–3 copies at once), more than a phone's browser allows. It now keeps the downloaded parts as files the browser can store on disk, 3 at a time, so only the game's own copy has to fit in memory. It's still very big, so phones and tablets get a heads-up before the download, and a plain message instead of a popup if they run out of memory anyway.
- The loading bar no longer counts a game's own joined files a second time.
- **Into The Pit no longer gets stuck on a broken download.** If one of its pieces was cut off mid-download, the page used to save the broken copy and fail on every load after that ("section extends past end of the module"). It now checks every piece's exact size, downloads short ones again, never saves or reuses an incomplete copy, and ignores copies saved by the old page.

## October 25, 2026 — 10 new library games, washed

### New
- **10 games the library added after its clean version are now playable:** Friday Night Funkin Vs. Dave and Bambi v3, Five Nights at Freddy's: Into The Pit, Sally Face, Gamble With Friends, The One Fish, Chain-Chillas, Wolfenstein 3D, ROAM0120.EXE, Sugary Spire Exhibition Night: Pizzano's Awesome Night Mod, and Pet The Cat.
- Each was **washed** before going live: its page was checked and cleaned, the code of every outside repo it loads its game from was scanned, and those repos were locked to the exact version that was checked, so they can't be swapped for something else later. The cleaned pages live in `washed/` and are listed in `config/library-washed.json`.
  - Dave and Bambi v3 still had the malicious ad script in a new disguise (it loads `cdn.r9x.in`), plus three trackers. All removed. The other nine pages were clean.
- `tools/wash_library_games.py` does all of this for future new games, and stops on anything suspicious instead of saving it. The new-games checker no longer lists washed games.

## October 25, 2026 — SpiderDoll works again

### Fixed
- **SpiderDoll** never got past loading. It had two problems, both in the game library's copy (so it was broken everywhere, not just here):
  - Its game files are split in two halves. The page downloaded and joined them, then told the game to load files with the unsplit names, which don't exist. The site now points the game at the joined files. This fix applies to any game with the same mistake.
  - A Newgrounds plugin inside it reads every stylesheet on the page when it starts, and crashed because the game's stylesheet comes from another site. Games now get an empty list instead of a crash, which helps any other game with that plugin too.
- The loading bar no longer counts those joined files twice.

## October 23, 2026 — A better loading bar

### Changed
- **The percentage no longer jumps backwards.** Games often start a second or third download partway through, which used to make the bar hit 99% and then drop. The site now remembers how big each game was the last time it loaded on this device, so later loads show a steady, real percentage and time left.
- **Every file counts.** Scripts, images, sounds and other files a game loads now count toward the total, not just some of its downloads.
- **It no longer says "ready" too early.** It waits until the game's page has finished loading, and nothing has downloaded for a moment.
- **It says what's happening:** which source the game is coming from, when it switches to a faster one, download speed, time left, when the network has stalled, and how long the game took once it's ready.
- **New look:** the loading screen uses your site style's accent color with the game's cover, and the bar over the game shows the cover, a big percentage and a moving shine.

## October 22, 2026 — Games open faster

### Changed
- **Games no longer wait on a blocked source.** Games load from several sources (jsDelivr, GitHub, githack, and backups). Before, the site tried them one at a time and waited up to 30 seconds on each, so a source that a school filter silently blocks could stall a game for half a minute or more. Now, if a source hasn't answered in 2.5 seconds, the next one starts too, and whichever answers first is used.
- **Blocked or slow sources are remembered for 6 hours**, across visits, instead of only until the tab closes, so later games skip them right away.
- **Resting the mouse on a game starts loading it**, so it often opens almost instantly when clicked.
- The page connects to the game sources early, while it's still loading.

## October 22, 2026 — Action log

### New
- **Log tab** in the Admin Panel: who suspended or unsuspended someone, made or removed a mod or admin, or removed ratings or submissions, and when. Searchable by name. Only admins can see it, and entries can't be changed or deleted from the site.
- Suspensions and role changes **can't skip the log**: Firebase only accepts them when they're saved together with their log entry.
- **Firestore rules publish themselves** when `config/firestore.rules` changes on GitHub (needs the `FIREBASE_SERVICE_ACCOUNT` secret).

## October 22, 2026 — Mods, and the owner can't be removed

### New
- **Mod role.** Mods get a **Mod Panel** with Accounts (view-only), Reports & ideas, and Game submissions. They can't suspend anyone, remove ratings, handle takedowns or change anyone's role. Admins make someone a mod from Admin Panel → Accounts → **Make mod**. Mods show a purple badge, and there's a "Mods" filter.

### Changed
- **The site owner is locked in.** When the owner saves their GitHub token in the Owner Panel while signed in, the site writes that account into `config/firestore.rules` as the owner by itself. Publish the rules in the Firebase console to finish. The owner is always an admin, and nobody can remove or suspend them.
- **Only the owner can add or remove admins.** Admins can still add and remove mods.
- Takedown requests stay admin-only, since they include people's contact info.

## October 21, 2026 — Lighter effects, and only the style you use is loaded

### New
- **Lighter effects** (Settings → Look → Layout): pauses moving backgrounds and other endless animations (scenes, the aquarium's fish, bubbles, blinking lights). One-time animations like cards appearing still play.
  - **Auto** (the default) turns it on by itself if this device seems to struggle. After the page settles it watches how smoothly the screen updates, twice, and only acts if both checks are clearly choppy. A short note says when it does. Devices with very little memory or only two processor cores start with it on, with a one-time note saying why.
  - **On** and **Off** override Auto.

### Changed
- **Each site style's look is now its own file** (css/skins/), and only the one you're using is downloaded. The main stylesheet went from 352 KB to 186 KB, so every page load has less to read, and hovering over cards takes about 20–25% less work. The saved style still loads before the page appears, so it never flashes, and a style's file starts loading as soon as you point at it in the picker, so switching is instant.

## October 21, 2026 — Much lighter on the graphics chip

Having the site open no longer makes the rest of the browser (other tabs too) choppy. The screen was being redrawn 60 times a second even when nothing was happening, and on some scenes it had to redo large blurs every time. Counting screen redraws per second with the page sitting still:

| | Before | After |
|---|---|---|
| Default style | 60 | about 2 |
| Space scene | 54 | 17 |
| Snowfall scene | 60 | 30 |
| Aquarium | 60, plus about 1,260 repaints | 21, no repaints |
| Arcade | 60 | 6 |
| Frutiger Aero | 60 | 17 |

### Changed
- **Background animations run at 15 frames a second** (30 for falling snow, rain, shooting stars and other quick things) instead of 60. They drift slowly, so they look the same.
- **The shimmer on Today's pick and the pulsing status light** play a few times when the page opens, then rest. Looping forever kept the whole screen redrawing.
- **Scenes no longer use large blur filters** on their glowing clouds (Nebula, Aurora, Lava, Pastel dream, Spirit aura). The glows already fade out softly, so they look nearly the same.
- **Fewer frosted-glass effects:** the search box and header buttons no longer blur again on top of the already-frosted header, the dark backdrop behind popups is plain, and Frutiger Aero's cards keep their glassy look without a live blur.
- **Aquarium:** the fish draw at half resolution, 24 times a second. The cards no longer bob (they lift and glow when you point at one instead), and the light rays and water edge hold still.

## October 20, 2026 — Faster site, especially on slower computers

### Changed
- **All games builds cards as you scroll** instead of all ~1,800 at once, so the page holds about 4,400 elements instead of 24,500. Hovering, scrolling and the animated styles are much smoother. The scroll-to-bottom button and the browser's find (Ctrl+F) build the rest first, so they still reach every game.
- **Pop-up book:** cards now spring up once as they come into view, instead of running 1,800 scroll-linked animations all the time. Scrolling no longer freezes for over a second at a time on slow computers.
- **Aquarium:** the game list no longer takes up to a minute to finish loading. The fish draw about 30 times a second instead of 60, hold still while you scroll, and use cheaper glow effects. The light rays are a separate layer that costs almost nothing, and fewer cards bob.
- **Arcade and Aquarium:** the chasing bulbs and the water's edge move without making the browser recheck the page every frame. With either style open and nothing moving, the computer now does a fraction of the work.

## October 20, 2026 — Scene pickers follow the site style

### Changed
- Settings → Look only shows **Scenes** and **Your own background** when the Default or Glass style is on, since the other styles draw their own backgrounds. With any other style, a short note says why they're hidden. They come back as soon as you switch to Default or Glass.

## October 19, 2026 — Aquarium, Arcade and Pop-up book

### New
- **Aquarium** style: fish, glowing jellyfish, light rays, bubbles and swaying seaweed swim live behind the page. Games float in glass cards that bob gently, and bubbles rise from the one you point at. The header is the rippling water surface and the footer is the sandy bottom. The animation stops while a game is open or the tab is hidden, and holds still with reduced motion.
- **Arcade** style: every game is an arcade cabinet with a backlit marquee, a CRT screen with scanlines and a joystick and buttons. Point at one and the screen brightens, INSERT COIN blinks and the joystick tilts. Chasing marquee bulbs line the header over a loud arcade carpet.
- **Pop-up book** style: the page is an open storybook on a desk. Games are paper cut-outs that fold up off the page as you scroll to them, with their names on paper ribbons.

## October 19, 2026 — Vending machine, Art museum, Receipt and Subway map

### New
- **Vending machine** style: games sit on metal coils behind glass in a red machine. Each has a slot code and a price on a green display (more-played games cost more). Point at one and it tips forward off its coil. The search box is the machine's display.
- **Art museum** style: every game hangs in a gold, wood or silver frame under its own little spotlight, with a placard below it.
- **Receipt** style: the page is a long torn store receipt. Games are line items with prices, the rows at the top are clip-out coupons, and there's a barcode at the end.
- **Subway map** style: games are stations on colored train lines, one line per row, with "Mind the gap" in the footer.

## October 19, 2026 — Trading cards, VHS shelf and Patches on denim

### New
- **Trading cards** style: each game is a collectible card on a felt table. Rarity comes from real play counts over the last year (top 2% Legendary, next 8% Epic, next 20% Rare, the rest Common). The holo foil follows your pointer, and cards tilt slightly unless reduced motion is on. Games outside the main library have no play counts, so they show as Common.
- **VHS shelf** style: games stand as tape spines on wooden shelves. Hover or tab to one and it slides out to show the cover.
- **Patches on denim** style: games are sewn-on patches in five colors on denim, with a stitched leather header.

## October 19, 2026 — Minimalist, Semi-Flat, Neumorphism and Cyberpunk

### New
- **Four more site styles** (23 in all), in Settings → Look → Site style:
  - **Minimalist**: lots of space and no boxes or shadows; games are just the cover and the name. Uses your color theme and follows light/dark mode.
  - **Semi-Flat**: friendly flat colors in your theme color with soft shadows and rounded cards. Follows light/dark mode.
  - **Neumorphism**: soft gray buttons and cards that look pressed out of the page, and press in when tapped.
  - **Cyberpunk**: hazard yellow, hot pink and cyan on black, with angled cuts, hazard stripes under the header and a logo glitch when you point at it (off with Reduce motion).
- Glassmorphism and Neo-Brutalism are already here as **Glass** and **Bold**.

## October 18, 2026 — 5 more site styles

### New
- **Five more site styles** in Settings → Look → Site style (19 in all):
  - **Sci-fi HUD**: a spaceship console with dark glass panels, cut corners, cyan outlines and corner brackets.
  - **Candy**: pastel pink with sprinkles, extra-round cards and squishy jelly buttons that bounce.
  - **Fantasy quest**: a stone wall with parchment cards in gold frames and red wax-seal buttons.
  - **Web 1999**: an old-school starry homepage with a rainbow logo, glowing table borders and blue underlined links.
  - **Spreadsheet**: looks like a work spreadsheet, with gridlines, a formula bar and cells.
- Sci-fi HUD and Candy use two fonts that come with the site (Orbitron and Fredoka, both free licenses).

## October 18, 2026 — Dock site style

### New
- **Dock** site style (Settings → Look → Site style): a coral top bar with the GN 2.0 logo, a dark desktop, and a dock along the bottom with Games, Search, Your games, Random, Find a game, Account and Settings, plus the status light and a clock and date. Tap the status light for details. The panic button stays in the top bar. The dock hides while you play a game.

## October 18, 2026 — Readable footer and a scroll button

### New
- **Scroll button** in the bottom-right corner: jumps to the bottom of the page (it keeps up while All games is still filling in), and turns into **back to top** once you're there. It hides while a game is open.

### Fixed
- The footer links (DMCA, Terms, Changelog…) had no background, so they were hard to read on top of scenes and backgrounds like Frutiger Aero's grass. The page was missing the footer's opening tag; now the footer has its own bar in every theme, and its links use the theme's main text color. Checked in all 533 style, theme and scene combinations.

## October 18, 2026 — New Frutiger Aero background

- **Frutiger Aero** has a new, realistic-looking background: a sunny sky with fluffy clouds over a water line, and underwater light rays, bubbles, distant fish and deep grass below. The drifting bubbles stay underwater. It's painted by code that comes with the site (`tools/paint_aero_background.py`), with no outside photos, so it can't get a copyright claim.

## October 18, 2026 — Frutiger Aero

- The **Aero** site style is now a full **Frutiger Aero** look: a bright blue sky with clouds and a sun glare, rolling green hills, sweeping light streaks, bubbles slowly drifting up behind the page, frosted glass cards, and glossy green and aqua orb buttons. The bubbles stay still with Reduce motion and while a game is open.

## October 18, 2026 — 5 new site styles

### New
- **Five more site styles** in **Settings → Look → Site style** (12 in all), each changing fonts, buttons, cards and the header:
  - **Chalkboard**: chalk handwriting on a green classroom board with a wooden frame.
  - **Blueprint**: white lines on blue drafting paper with a grid; cards light up in yellow when you point at them.
  - **Aero**: glossy 2000s sky with shiny bubble buttons.
  - **Neon sign**: glowing pink and cyan tubes on a dark brick wall, with a script logo that flickers on (it stays still with Reduce motion).
  - **Handheld**: a 4-shade green handheld game screen; game covers turn green until you point at them.
- Chalkboard and Neon sign use two fonts that come with the site (Gochi Hand and Yellowtail, both free licenses), so they look the same on Chromebooks and phones and can't be blocked by school filters.

## October 18, 2026 — Readable search text

### Fixed
- Typed text in the search box was nearly invisible with the **Glass** site style (dark see-through text on a see-through box) and invisible with **Notebook** (white on white) while typing. Both now keep readable text in every color, mode and scene. Checked across all 328 style, theme and mode combinations.

## October 18, 2026 — Ro16

- **Ro16 [DEMO]** added to UBZone games (91 now). It's a big game (about 300 MB) that needs browser features the normal player can't give it, so it opens in its own tab. The first load takes a while; after that the browser keeps a copy.
- Like the other UBZone games, it only loads the checked version of its files, and it can't send anything anywhere: every web request except its own game files is blocked.

## October 18, 2026 — UBZone games in the status light

- The **status light** has a **UBZone games** row: whether their list loaded and whether their files can be reached from your network. It turns yellow if they can't.
- The **GN Status** page now tracks the UBZone games list, every repo their files come from (at the checked versions), and the three backup jsDelivr addresses (Fastly, G-Core, Cloudflare) the site switches to when jsDelivr is blocked.

## October 17, 2026 — Takedowns for UBZone games

- **Takedown requests now link UBZone games back to their original repos.** When someone picks a UBZone game on the takedown form, it shows the GitHub repos the game's files come from, with a link to GitHub's DMCA form, so the owner can have the files themselves taken down too. Admins see the same links on the request in Admin Panel → Takedowns.
- Each UBZone game's **Info** panel lists its original files and has a "Send a takedown request" link.
- The DMCA page explains UBZone games and where their files are hosted.

## October 17, 2026 — 48 more UBZone games

- **48 more UBZone games** (90 in all), including Bendy, Undertale, Subway Surfers, Minecraft P.E, Bloodmoney 2, Brotato, C.S. 1.6, GDWEB+, Wave Dash and 15 more FNF mods.
- These load files from other repos too. Each of those repos is now pinned to the exact version that was scanned, so the games can't pick up later changes.
- Game pages with Google Analytics or ad-bidding tags have them removed before the game runs.
- 15 are still left out: ad code built into the game, Yandex redirects, developer site locks, deleted repos, Unity files that load more code from a branch, a broken file, a missing file and the two Epstein games.

## October 17, 2026 — UBZone games

- **42 new games from unblockedzone**, including 13 Eaglercraft versions and clients, 10 FNF mods, Baldi's Creepy Run, Where's Baldi, Infinite Craft and 3 Scratch games. Choose **UBZone games** under Source to see just them.
- Each one was checked first: every game file and the outside folders they load were scanned for the October 11 script, trackers, ads and hidden data calls. The games load only that checked version, so later changes to their site can't reach GN 2.0.
- Of that site's 187 games, 79 were already here. 66 of the other 108 weren't added: they had trackers or ads, loaded code that could change at any time, had a missing file, or (two of them) were kidnapping/abuse joke games.

## October 17, 2026 — Takedown requests and updated Terms

- **Takedown requests go to the admins.** Game owners can send a copyright takedown request from the DMCA page, the Terms, or a game's ⋯ menu ("Copyright takedown…"), with no account needed. Requests show up in Admin Panel → **Takedowns**, where admins can check the proof, reply by email, and **Remove game**, which hides it for every visitor within about 10 minutes (no GitHub token needed). Removed games can be restored.
- **Terms of Use updated:** no-affiliation notice, third-party content, the takedown process, and a clearer "as is" / limitation of liability section. The DMCA page now points to the request form.
- Needs the new `takedowns` and `removals` rules in `config/firestore.rules` published in the Firebase console.

## October 17, 2026

### New
- **3 more backup game sources.** Besides jsDelivr, GitHub and githack, games and pictures can now also load from jsDelivr's backup addresses on other networks (fastly.jsdelivr.net, gcore.jsdelivr.net and testingcf.jsdelivr.net). School filters that block the main jsDelivr address often miss these, and the site switches to them by itself. Games that load their own files from jsDelivr are pointed at a working backup too.


## October 16, 2026

### Fixed
- With a site style like Glass on, the scene previews in Settings lost their pictures and turned into blank gray pills. They now keep their picture and readable labels in every style.

### New
- **Site styles** that change how the whole site looks, not just its colors: fonts, buttons, cards and the header. In **Settings → Look → Site style**: **Glass** (frosted see-through panels, works with any color or scene), **Hacker terminal** (green text on black with scanlines), **Retro desktop** (gray 90s computer windows), **Bold** (thick black outlines and bright blocks), **Notebook** (lined paper, taped photos and sticky notes), **Pixel** (chunky 8-bit game style) and **Comic book** (halftone dots and speech bubbles). Default keeps the normal look.
- **Your own background.** In Settings → Look → Your own background, paste a link to any picture or GIF and it becomes the site's background, with no download needed (handy on school computers that block downloads). You can also pick a picture from your device. A **Darken** slider keeps the text readable. Only you see it; it's saved on your device and in your cloud save.
- **Spirit aura** scene: swirling blue and purple energy with flickering wisps and sparks.
- **Scene themes** with animated backgrounds, in **Settings → Look → Scenes**: 🌌 **Outer space** (twinkling stars, a planet and shooting stars), 🌀 **Andromeda** (a glowing spiral galaxy that slowly turns), **Nebula** (drifting pink and teal clouds), **Aurora** (northern lights swaying), **Retro sunset** (a striped sun over a moving neon grid) and **Deep sea** (light rays and rising bubbles). Cards and panels turn see-through so the scene shows behind them. Then 9 more: ✨ **Starry night** (lots of stars, a crescent moon, shooting stars), 🕳️ **Black hole** (a spinning ring of glowing gas), 🪐 **Saturn** (a floating ringed planet), ❄️ **Snowfall** (snow over mountains), 🌸 **Cherry blossom** (falling petals), **Firefly forest** (blinking fireflies among trees), 🌆 **Neon city** (a glowing skyline in the rain), 💻 **Code rain** (green code pouring down) and 🌋 **Lava** (rising lava-lamp blobs). Plus ☀️ **Sunny sky**, ☀️ **Autumn leaves**, ☀️ **Pastel dream**, ⛈️ **Thunderstorm**, 🎃 **Halloween** and 👾 **Retro arcade**, and pattern scenes that aren't landscapes: 🎊 ☀️ **Confetti**, 🌊 ☀️ **Wavy** (rolling color bands), 🌈 **Prism** (a turning rainbow kaleidoscope), 🐝 **Honeycomb** (glowing gold hexagons) and 🎮 **Game icons** (controllers, trophies and gems floating up). Snowfall and Autumn leaves are just the falling snow and leaves, without hills or trees. The ☀️ scenes are bright with dark text; the rest are dark. The picker is grouped into Space, Sky & weather, Patterns and Fun. Scenes pause while you're playing a game or the tab is hidden, and hold still with Reduce motion. The owner can also pick one as the default for new visitors.
- **Animations.** Switching dark/light mode now spreads out in a circle from where you clicked, and theme colors fade into each other. Each header button has its own little move (the gear turns, the dice rolls, the sparkle twinkles, the panic button shakes). Game covers get a light sweep when you hover them, buttons press in when clicked, the favorite star pops, popups shrink away when closed, tabs fade in, the toggles spring, Today's pick's Play button shimmers, and the All games section slides up as you scroll to it. Turn on **Settings → Look → Reduce motion** (or your device's reduce-motion setting) to switch them all off.


## October 15, 2026

### Changed
- **Nicer scrollbars.** The page's scrollbar (and the ones inside panels and lists) is now slim and rounded, in your theme color, with a track that matches dark or light mode. It gets brighter when you hover or drag it.


## October 14, 2026

### Changed
- **Admins can see what each account did.** Opening an account in Admin Panel → Accounts now lists the games it liked, disliked and reported as broken (with dates), plus the reports and ideas it sent. Each game can be opened, and a single rating or broken report can be removed without wiping all of that person's activity.
- **Settings are reorganized.** They're split into four tabs (🎨 Look, 🎮 Games, 🛡️ Privacy, ⋯ More) with a search box that finds any setting, one tidy row per setting with a short explanation, and on/off switches instead of checkboxes. Settings opens on the tab you used last. Report a problem, ideas, submitting a game and export/import are under More, and the Admin and Owner Panels are tucked into a Staff section there.

### New
- **Report a problem and Suggest a feature.** Signed-in players can report a broken game, a site bug, ads or inappropriate content, or something else, and suggest features. Find them in the footer, in Settings, in the game player's ⋯ More menu (the game is filled in for you) and in the status light. You can see what you sent and what the mods replied, and withdraw anything not reviewed yet.
- **Mod review.** Admins get a **Reports & ideas** tab in the Admin Panel with a count of what's waiting. Reports can be confirmed, marked fixed or rejected; ideas approved, marked done or rejected, each with a note the sender sees.
- **Ideas board.** Approved ideas show on a board where signed-in players can vote, so the most-wanted ones rise to the top.

### Changed
- **Games are saved before the site locks.** If someone is in the middle of a game when the site is locked, put in maintenance or shut down, the game is asked to save first (the same way it would if the tab were closing, including Unity games' saves), then it's closed and the save is uploaded to their account if they're signed in. The lock screen shows "Saving your game…" and then "✓ Your game was saved to your account" (or "on this device" for people without an account).
- **Locking the site no longer locks the owner out.** When the owner switches to Locked, Maintenance or Shut down, they keep using the site with a bar at the top that says what visitors see and whether the change has reached them: *Saving to GitHub…* → *Saved, waiting for visitors to get it* (with a timer) → *Live: visitors are getting this*. The bar has **Preview screen** (see exactly what visitors see), **Reopen site** and **Owner Panel**. The same progress shows under the mode in the Owner Panel. "Owner access" on the lock screen now lets the owner in without reopening the site for everyone.


## October 13, 2026

### Fixed
- **Locking, maintenance and shutdown now reach everyone reliably.** People already on the site used to keep using it until they reloaded; now open pages check for owner changes about once a minute and show the lock, maintenance or shutdown screen by themselves. Switching quickly between Locked, Maintenance and Shut down in the Owner Panel could also fail to save (GitHub rejected the second save), so the site stayed on the old setting. Saves now go one at a time and retry, and an old cached copy of the settings from a backup source can no longer undo a newer change.

### Changed
- **Owner-change checks pace themselves.** Open pages normally check about once a minute, but slow down by themselves when GitHub says it's getting too many requests (or is close to its limit), and when lots of people are online, since a whole school often shares one network and GitHub's limit is per network. They speed back up once things are fine. Tabs in the same browser share one check instead of each making their own.
- **Firebase use paces itself too.** The free Firebase plan has a daily limit for the whole site, and when it runs out, accounts, ratings and the online count stop for everyone until it resets. Now ratings and the online count refresh less often when lots of people are online. If Firebase says the limit was reached, those features pause and try again later (15 min, then 30, 1 h, then every 2 h) instead of retrying over and over. Cloud autosave no longer contacts Firebase when nothing on this device changed, and tabs in the same browser share one online heartbeat and count. A new **"Database use"** row in the status light shows the current pace, or that it's paused and when it'll try again.
- **Firebase usage is counted.** Every browser counts the Firebase reads and writes it makes today and sends that with its online heartbeat; the site adds them up, and the "Database use" row shows about how much of the daily limit is used and when it resets. Background updates now go by that: normal speed while there's plenty left, slowing down just enough for the rest to last until the reset (at most 4 times slower), and pausing only at about 97%. Rating, saving and signing in always go through. Needs the updated `config/firestore.rules` published in the Firebase console; until then it goes by how many people are online instead.
- **"Live updates" in the status light.** It shows how often this page is checking for owner changes right now, and if it's slowed down or paused, why (lots of people online, close to or over GitHub's request limit, or trouble reaching GitHub).


## October 12, 2026

### New
- **Site status light** in the bottom-left corner. Green means everything's working; yellow or red means something isn't, like a game source being blocked or accounts not connecting. Click it to see each part of the site (your connection, game library, GN Originals, accounts and saves, partner games). The owner can also set a status by hand, such as "Maintenance". It hides while you play, and you can turn it off in Settings.
- **People online now.** The status light shows how many people are on GN 2.0 and GN Light right now (anyone with the site open in the last 5 minutes), and the GN Status page has a "People online now" number too. No account needed and nothing personal is stored: each open tab just sends a random id and the time every 2 minutes.
- **Maintenance mode.** Besides Locked and Shut down, the owner can now show a "Down for maintenance" screen, and set an **expected back time** that shows on the lock and maintenance screens with a countdown ("in 42 min").
- **New lock and shutdown screens.** They now say what's going on, can show a message from the owner, and **open by themselves** when the site is back (they check every minute, or tap Check now), so nobody has to keep reloading.

### Fixed
- The status light could say GitHub or githack were unreachable when they were fine. A cover picture that didn't load (often just a missing picture) counted as the whole source being down, and it stayed "down" for the rest of the visit. Now the light checks the source with a tiny file first, and re-checks sources marked down once a minute, so it matches the GN Status page.

### Changed
- **Announcement banner redesigned.** It has an icon and four styles (announcement, good news, heads up, important), links in it can be clicked, and you can close it. A new or changed announcement shows up again.
- **1,976 more partner games from Playgama**, uploaded there by their own developers: 3D, puzzle, racing, shooting, simulation, idle and more. Like the html5games.com games, they play from Playgama's own site, may show Playgama's ads, and are marked **AD**. Only games without in-game purchases are included, and copies of big brands were left out. GN 2.0 has no Playgama account and earns nothing from them. If Playgama is blocked on your network, its games are hidden automatically while the others stay.
- **Duplicate check.** Games with the same name in more than one place were compared one by one (developer, description and the game files). 10 html5games.com games and 11 Playgama games that are the same game as one in the library are hidden, so the ad-free copy is the one you see. Same-name games that turned out to be different (for example two different games called Slope, Snakes, Bottle Flip or Zop) are all kept.

### Changed
- Privacy Policy and Terms updated for Playgama.

### Fixed
- Opening a game while another is still open (for example with the 🎲 button in the player) no longer breaks the new game. Each game now gets a fresh frame, so leftovers from the last game can't clash with it.

### Fixed
- **The site no longer freezes right after it opens on slow computers like school Chromebooks.** In the first few seconds, play counts, ratings and the partner-games check each finished at different times, and each one rebuilt every game card on the page. That froze slower computers 3 to 5 times in a row, often just as you clicked a game. Now:
  - they share one redraw, and nothing is redrawn while a game is open (it catches up when you close the game);
  - All games draws the first screenful right away and the rest in small pieces when the browser is free;
  - favorites, play time and hidden games are read once per redraw instead of several times per card;
  - card pictures share one watcher instead of piling up a new one every redraw.
  On a computer slowed down to Chromebook speed, freezing in the first 15 seconds dropped from 3.7 s to 1.2 s, and the longest single freeze from about 1 s to 0.3 s.

## October 12, 2026

### New
- **3 more Godot games:** Gobot, a big third-person shooter by GDQuest (it takes a while to load), Squash the Creeps and Kenney's Match 3.
- **7 modern 3D games** in GN Originals: Kenney's 3D Platformer, Racing, Blaster Arena (FPS) and City Builder, plus Godot's Robot Platformer 3D, Truck Town and Voxel World. They're open source (MIT, with CC0 or CC BY-SA art) and run straight in the browser.
- **135 new WebAssembly games in GN Originals**: 120 tiny retro games for the WASM-4 fantasy console (under a new **WASM-4 retro games** Source filter), 14 games by raylib's creator (Koala Seasons, Dr. Turtle & Mr. Shark, Skully Escape, Retro Maze 3D and more), and the platformer Inovation 2007. All are open-licensed and credited in the game's Info panel.
- **Alerts for new library games.** When the game library adds a game that isn't in its clean version, admins and the owner get a notice when they open the site, and a new **New library games** tab in the Admin Panel lists them with a "Mark checked" button. A GitHub Action also checks every 6 hours and opens a GitHub issue on this repo (so the owner gets a GitHub notification) listing the games to check.

## October 11, 2026

### Fixed
- **Blocked a malicious script in the game library.** Early on October 11 the outside game library was changed so every game included a hidden ad script that could change your tab title and show a popup asking you to install an "EZ Block" extension (don't install it). GN 2.0 now loads library games from the last clean version of the library (October 10), and refuses to run any game file that contains that script.
- Games the library adds after October 10 are hidden for now, since they only exist in the infected versions. New games will be checked and added one at a time instead.

## October 9, 2026

### New
- **GN Light** link in the footer: a separate, much faster version of the site for slow computers (same games, no accounts or ads).
- **About 320 partner games from html5games.com**, including Temple Blocks, Cut the Rope 2, Om Nom Run, Moto Fury, Defly.io, mahjong, solitaire, sports and puzzle games. html5games.com lets websites share its games for free on the condition that the games keep their ads, so:
  - each partner game has a yellow **AD** badge on its card and a "May contain ads from html5games.com" notice above the game;
  - they play from html5games.com's own servers in a sandboxed frame that can't take you away from GN 2.0;
  - a new **Partner games switch** above All games hides them all, and they're under their own **Source** filter;
  - if html5games.com is blocked on your network, they're hidden automatically (the switch says why);
  - they're never Today's pick. GN 2.0 itself still has no ads and earns nothing from these.

### Changed
- **Privacy Policy and Terms updated** for partner games: what loads from Famobi, that their ads and cookies follow Famobi's own privacy policy, and that GN 2.0 shares nothing about you with them.

### Fixed
- **The site is much less laggy.** With nearly 2,000 games, opening the page was freezing the browser for up to 3 seconds. Cards that are far off screen are now skipped until you scroll to them, only the first screenful animates in, and the scrolling rows measure themselves at most once per frame. Page load work dropped from about 3.2 s to 0.2 s in testing, and typing in search no longer stutters.
- **Color Match** (and any other game whose file has the same problem) no longer crashes with a Unity "null function" error. Its file in the game library contains the whole page twice, which started the game twice; the site now keeps only the first copy.
- Your account name no longer shows up in the search box when the site opens. Some browsers ignored the earlier fix, so the search boxes now stay locked until you click or tap into them, and any text the browser adds before you type is cleared.

### New
- **Two GitHub Game Off games**: Strider (side-scrolling action) and Escape Space (a brick-breaking puzzle game).
- **Admin Panel** (Settings → Admin Panel, or 🛡️ in your Account panel if you're an admin; admins get a blue dot on the account button). It lists every account with when it joined, when it was last seen, and its ratings, reports and submissions, with search and filters. For each account an admin can:
  - make or remove a **game admin**;
  - make or remove a **trusted reporter** (needs the owner's GitHub token on that browser);
  - **suspend** the account with a reason it will see (it can still play and keep its saves, but can't rate, report or submit);
  - remove all of its ratings and reports;
  - delete its submissions.
  The panel also has a Game submissions tab. All of this is enforced by the database rules, not just the page.
- **Submit a game** (in the footer and in Settings). Signed-in players can send in a game they made or that's free to share: name, link, creator, how it can be shared, genre and a short description. They can see its status (waiting, approved, added or not added) and any note from the owner, and can withdraw it while it's waiting. The owner reviews submissions in a new **Game Submissions** section of the Owner Panel.
- **41 more js13k games**: the 3D and VR games that needed shared libraries from the contest's server. GN 2.0 now hosts A-Frame and three.js itself, so these run, bringing the js13k games to 667 and the site to about 1,570 games.
- **Game jam games switch** above All games. Turn it off to hide all the js13k game jam games from the lists, search, the game finder, the random game button and Today's pick. It's saved on your device.

### Changed
- Privacy Policy updated for game submissions. Deleting your account now also deletes your submissions.
- **A much smarter ✨ Find me a game.**
  - Every one of the 1,500+ games now has a short description, genres and theme keywords, so the finder understands what a game actually is, not just its name.
  - It handles **themes** ("zombies", "cats", "space"), **moods** ("chill", "funny", "hard", "cute"), **what you don't want** ("nothing scary", "shooter but no zombies") and **"like <game>"**, which compares genres and themes (for example, "games like Slope" finds Slope 2, Tunnel Rush and Rolling Sky).
  - Opening it shows **picks for you** based on what you play, or popular games if you're new.
  - Each result shows what the game is, why it was picked and a **More like this** button.
  - **Narrow it down** chips (not played yet, 2 player, quick, popular, relaxing, no horror) and **Show more** results.
  - Your recent searches are kept as chips.
- **Genre filters are far more accurate**, because they now use each game's real genres instead of guessing from its name.

## October 8, 2026

### New
- **✨ Find me a game** (new button in the header). Describe what you feel like playing, like "scary game I haven't played", "racing games with friends" or "something like Geometry Dash", and it suggests games with the reasons it picked them. It runs in your browser, and nothing you type is sent anywhere. Typing a long sentence in the search box also offers to send it to the finder.
- **Random game options.** Hold (or right-click) the 🎲 button to choose what it picks: genre, source, only games you haven't played, only favorites, only well-liked games, skip broken games, or use your Sort & filter choices. A normal click then uses those options, and the button gets an outline so you can tell they're on.
- **More filters** in Sort & filter:
  - **Genre**: 17 genres, such as Horror, Racing, Puzzle, Shooter, Sports, Music and 2 player, each showing how many games it has. Genres are matched from game names and tags, so a few games may land in an odd genre or none.
  - **Source**: main library, GN Originals or js13k tiny games.
  - **Show**: not played yet, played before, favorites, hide games flagged broken, or well liked (80%+ 👍).
  - **Type** (formerly Tag) now has proper names, such as "Nintendo DS" and "FNF mods".
  - The menu uses two columns on wider screens, and Reset clears everything.
- **Trusted reporters.** The owner panel can mark accounts as trusted. One broken report from a trusted account flags the game for everyone right away, and the card says "⚠ Reported broken". Reporting the game again removes the flag.
- **626 tiny games from the js13kGames competition**, where each whole game fits in 13 KB. They're under the new **js13k (tiny games)** tag and in All games, and the site now has over 1,500 games. Only entries with an open license that ran in the site's player were added; every game's Info panel credits its creator and license.
- **3 more GN Originals** from the leereilly/games list: Particle Clicker, Pond and Emberwind.
- **No duplicate 2048.** It's in both the main library and GN Originals, so only the library copy shows. The GN Originals copy appears only if the library is down.
- **30 more GN Originals** (63 in all), including Trimps, Bubble Shooter, Match 3, Space Huggers, Drakonas, BitBot, Dental Defender, Drunken Viking, Raging Gardens, Monster Wants Candy, Turkey Cooking Simulator and three LittleJS games. Like the first batch, each one was tested in the site's player and keeps its creator's license and credit.
- **GN Originals**: 33 open-source games in their own row on the home page, including 2048, Hextris, HexGL, A Dark Room, Untrusted, Elevator Saga, Flexbox Froggy, Radius Raid and Clumsy Bird. They're kept with their licenses in a separate repo, [SCHSwork/GN-originals](https://github.com/SCHSwork/GN-originals), and you can also find them with the **GN Originals** tag.
  - Each game's Info panel shows who made it, its license and a link to its source code.
  - They load through the same three backup sources as the rest of the site, and they still show up if the main game library is down.
  - Every game was tested in the site's player. Small fixes keep them working there: buttons that would have taken you off the site open in a new tab, and some outside scripts (a remote script in Hextris, plus the Clay.io and Facebook SDKs in Zop and Parity) were removed.

### Fixed
- Chrome no longer fills your saved username into the search box when the page loads. The box is now marked as a search field, which password managers skip. As a bonus, pressing **Esc** in the search box clears it.

## October 7, 2026

### New
- **Change password** in the Account panel. It asks for your current password first.
- **Keyboard shortcuts list.** Press **?** or use the footer link. `/` jumps to search, the panic key leaves instantly, **Esc** closes panels and dialogs, and **← →** scroll a row of games once you Tab to it.
- **GN 2.0 icon.** The site has its own red "GN" icon for the tab, phone home screens, and when it's installed as an app (named "GN 2.0"). The tab cloak still comes first: when it's on, the tab shows the cloak's title and icon, and the GN icon appears only when the cloak is off.
- **Faster repeat visits and offline backup.** A small background helper saves game covers, so they load instantly next time. If you're offline, the site still opens with your saved game list.
- **Backup game sources.** The game list, cover images and games now load from three places: jsDelivr, then GitHub directly, then githack. If one fails, times out or is blocked by a school filter, the site switches automatically and remembers for the rest of the session. When jsDelivr is down, links inside games are pointed at the backups too. If every source is down, the last game list that loaded is shown with a notice.
- **Game of the Day**: one game is featured at the top of the page each day, the same for everyone.
- **Changelog**: this list. You can open it from the footer.
- **⋯ More menu** in each game's top bar: favorite, restart, game info, open in new tab, download, report broken, and **clear this game's data**. Clearing removes only that game's saves; other games aren't touched.
- **Smarter search**: handles typos ("geomtry dash"), missing spaces, accents and abbreviations ("fnaf"), shows the best matches first, and works together with the tag filter and sort menu.
- **My Stats** (in Settings): total play time, games tried, % of the library explored, and your top 5 most-played games.
- **NEW badges** on the 12 most recently added games, and a **Newest** sort option.
- **Broken reports in the owner panel**, most reported first, with one-click Disable/Enable.

### Changed
- **No more browser pop-ups.** The plain gray "This page says…" boxes are replaced by notices in the site's style that fade on their own, and proper confirmation dialogs with clear button names. Dangerous actions like deleting an account start on Cancel. When you sign in on a new device, the cloud-save question is now two clear buttons, **Keep this device's** or **Load my cloud save**.
- **Accessibility.**
  - Every button and setting has a name screen readers can announce.
  - Keyboard focus is clearly visible, including a full outline on game cards.
  - Panels move focus in and back out, and Esc closes them.
  - Low-contrast text (the red labels and the NEW badge) is now easier to read in every theme.
- **Site code split into files** (`css/styles.css` and `js/`). Nothing changes for players, but updates are safer and load reliably. A leftover setting that pointed parts of the page at the original gn-math site was removed.
- **Tidier header.** Sort and tag filter moved into one **Sort & filter** button, which shows a dot when something other than the default is selected. The search box has a magnifier icon and a `/` hint. On phones the header is two compact rows, and the tag filter is no longer pushed out of view.
- **The tab cloak now applies immediately.** Before, "GN 2.0" flashed in the tab for a moment while the page loaded.
- **Scrolling rows have no scroll bar.** Featured and Your games now show ‹ › arrow buttons when you hover over them, with a soft fade on the side that has more games. Touchscreens and trackpads can still swipe.
- **Cleaner home page.** Recent and Favorites are now one compact **Your games** row with a switch between them. Featured is a single scrolling row instead of a full grid. Game of the Day is a slim **Today's pick** strip. Section headings are simpler, long game names cut off after two lines, and each card shows one short info line (for example "186K plays").
- The site is now called **GN 2.0**.
- **Google Analytics is removed from every game** before it runs, and tracking sites are blocked.
- The Privacy Policy, Terms and DMCA pages were updated for GN 2.0, ratings, reports and the no-tracking change.
- Deleting your account now also removes your ratings and broken reports.
- The README was rewritten to describe the site as it is now.

### Fixed
- Removed a broken background-helper setup that caused an error on every page load.
- **Play counts now work for every game.** Before, games whose files have names like `33-ff.html`, including many of the most popular ones, showed no count, and only the top 100 files were read. Popular and Trending sorts are accurate now too.
- Clicking Close twice on a game no longer causes an error.

## October 6, 2026

### New
- **Accounts with cloud saves**: username and password only, no email. Game progress and settings sync every 2 minutes, when you close a game, and when you sign out. The site asks which copy to keep if another device saved newer progress.
- **Favorites** (☆ on any card) and **Recently Played** rows.
- **Play time** tracking shown on cards, plus a **My Most Played** sort.
- **👍 / 👎 ratings** (one vote per account) and a **Top Rated** sort.
- **Shared broken reports**: games with 3 or more reports in 14 days get a warning flag on their card.
- **Loading bar** with real progress, download size and time left for big games.
- **Panic button** (⚠ in the header or the <kbd>`</kbd> key) that jumps to a safe site. Both can be changed in Settings.
- **Random game** button (from the BETA branch).
- **New-visitor defaults** restored in the owner panel (theme, card size, sort and more).
- **Loading screen** with the game's cover while it starts.
- **`/` key** jumps to the search bar.
- **Privacy Policy** and **Terms of Use** written for this site, plus a **Delete account** option.

### Changed
- **Ads removed from games**: a hidden ad loader that showed a fake "Download VaultSearch" pop-up is stripped from every game, and ad networks are blocked.
- The owner panel now unlocks with a **GitHub token** instead of a password that anyone could read in the page source.
- Owner settings now sync to this repo (SCHSwork/math) instead of the old one.
- **Export / Import Data** now uses the same reliable format as cloud saves (old export files still import).
- The signed-in account button is now easy to see: a white icon with a green dot.
- The loading bar shows the game name and the progress on separate lines, so long names aren't cut off.

### Removed
- Leftovers from the original site: its Google Analytics, link-preview URLs, the "Play more games at gn-math.dev" pop-up, Discord links, the Discord and "[!] COMMENTS" tiles, and the Contact pop-up.

### Fixed
- Lock and shutdown modes no longer break on school networks. They used to stop working once a school's shared connection used up GitHub's hourly limit.
- The game list no longer fails to load for the same reason.
- Your GitHub token and owner settings are never included in exported save files.
- Games no longer open by themselves when you load the site.
