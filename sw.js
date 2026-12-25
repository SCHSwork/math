// GN 2.0 service worker
// - The site page, and its own files without a version: network first so
//   updates show right away, saved copy when offline.
// - The site's own files with a version (?v=…, stamped by tools/stamp_versions.py):
//   that exact URL never changes, so the saved copy is used without asking the
//   network. A new version is a new URL, so updates still show right away.
// - Game cover images (the site's small copies and the originals): served from a
//   local cache for faster repeat visits. The small copies are versioned too, so
//   they're never fetched again once saved.
// - Game files pinned to a commit (jsDelivr, GitHub, the GN 2.0 Server, all
//   with a 40-character commit id in the address): that file can never change,
//   so it's kept on the device and never downloaded again, whichever source
//   asks for it next. Big games start much faster the second time, and the
//   GN 2.0 Server sends less. Kept under a size budget; the least recently
//   played files go first. (Idea from Stellite's lazy file store.)
// - Everything else (accounts, saves, game lists) is not touched.
const VERSION = "gn2-v2";
const PAGE_CACHE = `${VERSION}-page`;
const COVER_CACHE = `${VERSION}-covers`;
const MAX_COVERS = 2000;
// Every address of the GN 2.0 Server (js/servers.js)
try { importScripts("js/servers.js"); } catch (e) {}
const SERVER_HOSTS = (typeof GN_SERVERS !== "undefined" ? GN_SERVERS : ["https://data.learnresearch.org"]).map(a => new URL(a).hostname);
const COVER_HOSTS = ["cdn.jsdelivr.net", "raw.githubusercontent.com", "rawcdn.githack.com", ...SERVER_HOSTS];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      // gn-backups holds the offline copies of the game lists (gnBackup in js/ui.js);
      // gn-recomp-* are the Recompilers page's (recompilers/sw.js): the player's
      // own programs and the engine's files, which that worker looks after;
      // gex-* the engine's own (the parts of Wine a program has read)
      if (!key.startsWith(VERSION) && key !== "gn-backups" && key !== GAME_CACHE && !key.startsWith("gn-recomp-") && !key.startsWith("gex-")) await caches.delete(key);
    }
    await self.clients.claim();
    trimGameFiles();   // the size limit and the 2-week rule, also for files saved before
  })());
});

function isCover(url) {
  // The site's own small copies (covers-small/), or an original from a mirror
  if (url.origin === self.location.origin) return /\/covers-small\/[0-9a-f]+\.webp$/.test(url.pathname);
  return COVER_HOSTS.includes(url.hostname) && /\/covers[@/]/.test(url.pathname) && /\.(png|jpe?g|webp|gif)$/i.test(url.pathname);
}

async function trimCovers() {
  const cache = await caches.open(COVER_CACHE);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_COVERS; i++) await cache.delete(keys[i]);
}

// ---- Game files kept on the device -------------------------------------
// Its own cache name, outside VERSION, so a site update never throws it away.
const GAME_CACHE = "gn-gamefiles-v1";
const GAME_DB = "gn-gamefiles";
// Small on purpose: Chromebooks are small, and each person who signs in to
// one keeps their own copy, so a shared Chromebook holds this once per user.
const GAME_MAX_BYTES = 250 * 1024 ** 2;  // never more than 250 MB per user...
const GAME_MAX_SHARE = 0.05;              // ...or 5% of what the browser allows the site
const GAME_MAX_AGE = 14 * 24 * 3600e3;    // a game not played for 2 weeks is deleted
const GAME_MIN_FREE = 2 * 1024 ** 3;      // nothing new is saved once the device is low on space
const SHA = "[0-9a-f]{40}";
const GAME_URL_RES = [
  // jsDelivr and its mirrors: /gh/owner/repo@sha/path
  new RegExp(`^https://(?:cdn|fastly|gcore|testingcf)\\.jsdelivr\\.net/gh/([\\w.-]+)/([\\w.-]+?)@(${SHA})/(.+)$`),
  // GitHub: /owner/repo/sha/path
  new RegExp(`^https://raw\\.githubusercontent\\.com/([\\w.-]+)/([\\w.-]+)/(${SHA})/(.+)$`),
  // The GN 2.0 Server: /gh/owner/repo@sha/path
  ...SERVER_HOSTS.map(h => new RegExp(`^https://${h.replace(/\./g, "\\.")}/gh/([\\w.-]+)/([\\w.-]+?)@(${SHA})/(.+)$`)),
];
// One name for a file wherever it came from, so a copy saved from jsDelivr
// also answers a later request to GitHub or the GN 2.0 Server
function gameFileKey(url) {
  if (url.search) return null;
  for (const re of GAME_URL_RES) {
    const m = re.exec(url.origin + url.pathname);
    if (m) return `https://gamefiles.invalid/${m[1].toLowerCase()}/${m[2].toLowerCase()}@${m[3]}/${m[4]}`;
  }
  return null;
}
// GitHub labels every file as plain text, which browsers won't run as a script
const TYPES = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html", htm: "text/html",
  json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav",
  mp4: "video/mp4", webm: "video/webm", xml: "text/xml", txt: "text/plain" };
function typeFor(path, fallback) {
  const ext = (/\.([a-z0-9]+)$/i.exec(path) || [])[1];
  return (ext && TYPES[ext.toLowerCase()]) || fallback || "application/octet-stream";
}

// When each file was last used and how big it is (for the size budget)
let gameDbPromise = null;
function gameDb() {
  if (!gameDbPromise) gameDbPromise = new Promise((resolve, reject) => {
    const open = indexedDB.open(GAME_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => { gameDbPromise = null; reject(open.error); };
  });
  return gameDbPromise;
}
async function gameDbDo(mode, fn) {
  const db = await gameDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const result = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(result && "result" in result ? result.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}
// Used-times are written at most once a minute per file
const touchedAt = new Map();
function touchGameFile(key, size) {
  const now = Date.now();
  if (size == null && now - (touchedAt.get(key) || 0) < 60000) return;
  touchedAt.set(key, now);
  gameDbDo("readwrite", s => {
    if (size != null) return s.put({ t: now, size }, key);
    const r = s.get(key);
    r.onsuccess = () => { if (r.result) s.put({ t: now, size: r.result.size }, key); };
  }).catch(() => {});
}
// The Recompilers page's engine and Wine files, not used for 2 weeks: deleted
// (they download again). The player's own programs (gn-recomp-user-*) stay.
async function trimRecompilers() {
  if (!await caches.has("gn-recomp-used")) return;
  const r = await (await caches.open("gn-recomp-used")).match("https://recomp.invalid/last-used");
  if (!r || Number(await r.text()) > Date.now() - GAME_MAX_AGE) return;
  for (const key of await caches.keys()) {
    if (key.startsWith("gn-recomp-files-") || key.startsWith("gex-") || key === "gn-recomp-used") await caches.delete(key);
  }
}
let trimming = null;
function trimGameFiles() {
  if (trimming) return trimming;
  trimming = (async () => {
    await trimRecompilers().catch(() => {});
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => ({})) : {};
    const budget = Math.min(GAME_MAX_BYTES, (est.quota || GAME_MAX_BYTES / GAME_MAX_SHARE) * GAME_MAX_SHARE);
    const entries = [];
    await gameDbDo("readonly", s => {
      const req = s.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { entries.push([c.key, c.value]); c.continue(); } };
    });
    let total = entries.reduce((n, [, v]) => n + (v.size || 0), 0);
    entries.sort((a, b) => a[1].t - b[1].t);   // least recently used first
    const old = Date.now() - GAME_MAX_AGE;
    const cache = await caches.open(GAME_CACHE);
    for (const [key, v] of entries) {
      // Over the budget (with a little room, so this doesn't run on every
      // save), or not played for 2 weeks
      if (v.t >= old && total <= budget * 0.9) break;
      await cache.delete(key);
      await gameDbDo("readwrite", s => s.delete(key));
      touchedAt.delete(key);
      total -= v.size || 0;
    }
  })().catch(() => {}).finally(() => { trimming = null; });
  return trimming;
}

// The browser's quota for the site follows the disk's free space, so a small
// quota left means the Chromebook itself is low: then nothing new is saved.
// Checked at most once a minute.
let roomCheckedAt = 0, roomOk = true;
async function roomToSave() {
  if (Date.now() - roomCheckedAt < 60000) return roomOk;
  roomCheckedAt = Date.now();
  try {
    const est = await navigator.storage.estimate();
    roomOk = !est.quota || est.quota - (est.usage || 0) > GAME_MIN_FREE;
  } catch { roomOk = true; }
  return roomOk;
}

// A part of a saved file, for games that ask for "bytes=a-b"
async function rangeOf(res, rangeHeader) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!m) return null;                           // several ranges: let the network do it
  const blob = await res.blob();
  const size = blob.size;
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const headers = new Headers(res.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

// A source answered with an error for a file pinned to a commit. When a game's repo is
// deleted from GitHub, jsDelivr keeps some of its files and loses others from one hour
// to the next (Antidisestablishmentarianism and FNAE Last Breath, Dec 24 2026: one
// piece 404, the rest fine), while the GN 2.0 Server still has them all. So the server
// is asked, then GitHub, before the game is told the file is missing. Files that aren't
// anywhere (some games look for ones they don't need) are remembered while this
// worker runs, so they're only looked for once.
const nowhere = new Set();
async function gameFileElsewhere(url, key, status) {
  if (nowhere.has(key) || !(status === 403 || status === 404 || status === 429 || status >= 500)) return null;
  const m = /^https:\/\/gamefiles\.invalid\/([^/]+\/[^/]+)@([0-9a-f]{40})\/(.+)$/.exec(key);
  if (!m) return null;
  const asked = new URL(url).hostname, page = /\.html?$/i.test(m[3]);
  const others = [`https://${SERVER_HOSTS[0]}/gh/${m[1]}@${m[2]}/${m[3]}`, `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`];
  let missing = true;
  for (const u of others) {
    if (new URL(u).hostname === asked) continue;
    // 10 seconds to start answering; the download itself can take as long as it needs
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 10000);
    try {
      const res = await fetch(u, { mode: "cors", credentials: "omit", cache: "no-store", signal: stop.signal });
      // A web page in place of a game file is an error or a filter's block page
      if (res.status === 200 && (page || !/text\/html/i.test(res.headers.get("content-type") || ""))) return res;
      if (res.status !== 404) missing = false;
    } catch { missing = false; }
    finally { clearTimeout(t); }
  }
  if (missing) { if (nowhere.size > 2000) nowhere.clear(); nowhere.add(key); }
  return null;
}

async function serveGameFile(req, key) {
  const cache = await caches.open(GAME_CACHE);
  const range = req.headers.get("range");
  const saved = await cache.match(key);
  if (saved) {
    touchGameFile(key);
    if (range) return (await rangeOf(saved, range)) || fetch(req);
    return saved;
  }
  // Not saved yet. A part of a file is fetched as asked (saving it would
  // mean downloading all of it now); a whole file is saved on the way through.
  if (range) return fetch(req);
  if (!(await roomToSave())) return fetch(req);
  let res;
  try {
    // Asked for as readable (CORS): a file the page can't read can't be saved
    // without wasting space, and these sources all allow it
    res = await fetch(req.url, { mode: "cors", credentials: "omit", cache: "no-store" });
  } catch {
    return fetch(req);                           // the page's own way, unsaved
  }
  if (res.status !== 200) {
    const other = await gameFileElsewhere(req.url, key, res.status);
    if (!other) return res;
    res = other;
  }
  const path = key.slice(key.indexOf("@") + 42);
  const headers = new Headers();
  headers.set("Content-Type", typeFor(path, res.headers.get("content-type")));
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Accept-Ranges", "bytes");
  // One copy streams to the game, the other straight to disk (never all held
  // in memory, which matters for 100 MB files on a Chromebook)
  const [forPage, forCache] = res.body.tee();
  (async () => {
    await cache.put(key, new Response(forCache, { headers }));
    // A saved file's blob is read from disk, so its size costs nothing to learn
    const size = (await (await cache.match(key)).blob()).size;
    touchGameFile(key, size);
    trimGameFiles();
  })().catch(() => cache.delete(key).catch(() => {}));
  return new Response(forPage, { status: 200, headers });
}

// Settings asks how much is saved, or to clear it
self.addEventListener("message", event => {
  const msg = event.data || {};
  const reply = data => event.source && event.source.postMessage(Object.assign({ type: "gn-gamefiles" }, data));
  if (msg.type === "gn-gamefiles-stats") {
    event.waitUntil((async () => {
      let bytes = 0, files = 0;
      await gameDbDo("readonly", s => {
        const r = s.openCursor();
        r.onsuccess = () => { const c = r.result; if (c) { bytes += c.value.size || 0; files++; c.continue(); } };
      }).catch(() => {});
      reply({ bytes, files });
    })());
  } else if (msg.type === "gn-gamefiles-clear") {
    event.waitUntil((async () => {
      await caches.delete(GAME_CACHE);
      await gameDbDo("readwrite", s => s.clear()).catch(() => {});
      touchedAt.clear();
      reply({ bytes: 0, files: 0, cleared: true });
    })());
  }
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Game files pinned to a commit: saved copy, or saved on the way through
  const gameKey = !isCover(url) && gameFileKey(url);
  if (gameKey) {
    event.respondWith(serveGameFile(req, gameKey).catch(() => fetch(req)));
    return;
  }

  // The site itself
  if (req.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(PAGE_CACHE);
          cache.put(req, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  // The site's own versioned files: saved copy first. Older versions of the
  // same file are dropped when a new one is saved.
  if (url.origin === self.location.origin && url.searchParams.has("v") && /\.(css|js|png|json|webp)$/.test(url.pathname) &&
      !url.pathname.endsWith("/sw.js") && !isCover(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(PAGE_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh.ok) {
          await cache.put(req, fresh.clone());
          for (const k of await cache.keys()) {
            const u = new URL(k.url);
            if (u.pathname === url.pathname && u.search !== url.search) cache.delete(k);
          }
        }
        return fresh;
      } catch (err) {
        const old = await cache.match(req, { ignoreSearch: true });
        if (old) return old;
        throw err;
      }
    })());
    return;
  }

  // The site's own files (styles, scripts, icons, manifest)
  if (url.origin === self.location.origin && /\.(css|js|png|json)$/.test(url.pathname) && !url.pathname.endsWith("/sw.js")) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) (await caches.open(PAGE_CACHE)).put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const cached = await caches.match(req) || await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  // Cover images: cached copy first, refreshed in the background
  if (isCover(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(COVER_CACHE);
      const cached = await cache.match(req);
      // A small copy's URL has its version in it, so a saved one never needs checking
      if (cached && url.origin === self.location.origin && url.searchParams.has("v")) return cached;
      const network = fetch(req).then(res => {
        // Only keep readable (CORS) responses; opaque ones waste storage
        if (res.ok && (res.type === "cors" || res.type === "basic")) {
          cache.put(req, res.clone()).then(trimCovers);
        }
        return res;
      });
      if (cached) { network.catch(() => {}); return cached; }
      return network;
    })());
  }
});
