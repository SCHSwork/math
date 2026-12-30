// GN 2.0 Recompilers: the service worker for /recompilers/ only.
//
// The engine (Stellite's open-source gex, BrowserPorts/stellite-gex, AGPL-3.0)
// runs Windows programs in the page through 64-bit Wine. Its files are built by
// SCHSwork/GN-originals' "Build Recompilers engine" workflow onto two branches,
// and this worker serves them as if they were on this site:
//
//   /recompilers/engine/...  and the engine's own /gex/ /fs/ /rootfs/ /assets/
//                            -> the recompilers-page branch (the engine's page)
//   /recompilers/wine/...    -> the recompilers-wine branch (64-bit Wine, laid
//                            out by .github/recompilers/publish-wine.py)
//   /recompilers/games/...   -> the recompilers-games branch (the ready-to-play
//                            open-source games in games.json)
//   /recompilers/user/...    -> programs the player chose, kept on this device
//
// Each file comes from the first source that answers (jsDelivr's mirrors,
// GitHub, the GN 2.0 Server), pinned to a commit so it can never change, and
// is kept on the device after its first use. Files too big for jsDelivr were
// split into NAME.part000, NAME.part001, ... (parts.json): they are joined
// here, and part-of-file requests (the engine reads big files in 1 MiB
// ranges) are answered from just the piece they need.
//
// The engine needs SharedArrayBuffer, so every response here carries the
// cross-origin isolation headers. Only pages under /recompilers/ get them:
// the rest of GN 2.0 (and its embedded games) is not affected.
const REPO = "SCHSwork/GN-originals";
// Commits of the two branches. Updated when the engine or Wine is rebuilt.
const ENGINE_SHA = "5f42aec273793411fb69ed00ff8ce1a55ee2a532";
const WINE_SHA = "7ed1cca76838bea28aa604045b5a8a8a6abb7db0";
// The ready-to-play games (recompilers-games, .github/recompilers/build-games.py)
const GAMES_SHA = "e739a991608acce1228e7d48b2e363978be26ba5";
// Big games have a branch each (recompilers-game-<id>): jsDelivr turns away a
// commit over 150 MB
const OWN_SHA = { quake: "0a52c798a406440e31742848e01b473484cb9406" };
// Later games share a branch per set, recompilers-<set> (SETS in build-games.py),
// each under that same size
const SET_SHA = {
  "games-2": "ae1663fc8b9534f5d921fccedec6537ea18c4eac",
  "games-3": "aab1d35c643a39ddac53bcf59a2519d0184c2b4b",
  "games-4": "fba25f9d36409ade61815a1299d593b23b65445f",
};
const SET_GAMES = {
  "games-2": ["sopwith", "tyrian", "lbreakout"],
  // scummvm: the program the adventure games share ("uses" in games.json)
  "games-3": ["scummvm", "steelsky", "amazonqueen", "lure", "nippon", "soltys", "bugdom", "opensurge"],
  "games-4": ["abagames", "armagetron", "mightymike", "nanosaur", "crawl"],
};
for (const [set, ids] of Object.entries(SET_GAMES)) for (const id of ids) OWN_SHA[id] = SET_SHA[set];
const GAME_SHAS = new Set([GAMES_SHA, ...Object.values(OWN_SHA)]);
const FILES_CACHE = "gn-recomp-files-v1";
const USER_CACHE = "gn-recomp-user-v1";
const SCOPE = new URL("./", self.location).pathname; // "/recompilers/"
const ENGINE_TOP = ["/gex/", "/fs/", "/rootfs/", "/assets/"];

const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css",
  json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png",
  ttf: "font/ttf", woff2: "font/woff2", tar: "application/x-tar", txt: "text/plain" };
const typeOf = (p) => TYPES[(/\.([a-z0-9]+)$/i.exec(p) || [])[1]?.toLowerCase()] || "application/octet-stream";

function sources(branchSha, path) {
  const p = path.split("/").map(encodeURIComponent).join("/");
  return [
    `https://cdn.jsdelivr.net/gh/${REPO}@${branchSha}/${p}`,
    `https://fastly.jsdelivr.net/gh/${REPO}@${branchSha}/${p}`,
    `https://raw.githubusercontent.com/${REPO}/${branchSha}/${p}`,
    `https://data.learnresearch.org/gh/${REPO}@${branchSha}/${p}`,
  ];
}

// Wine's big files are not kept on the device by this worker: the engine
// keeps the pieces a program actually reads (its own lazy-file cache), so a
// copy here would take the space twice. The last few parts fetched stay in
// memory, since the engine reads a file 1 MiB at a time.
const recentParts = new Map();
const RECENT_MAX = 3;

// One file (or one part of one) from the first source that has it; `keep`:
// kept on the device after its first use
async function fetchPinned(sha, path, keep = true) {
  const key = `https://recomp.invalid/${sha}/${path}`;
  const cache = keep ? await caches.open(FILES_CACHE) : null;
  const hit = cache ? await cache.match(key) : recentParts.get(key)?.clone();
  if (hit) return hit;
  let last = null;
  for (const url of sources(sha, path)) {
    try {
      const r = await fetch(url, { mode: "cors", credentials: "omit" });
      if (r.ok) {
        const body = await r.arrayBuffer();
        const res = new Response(body, { headers: { "Content-Type": typeOf(path), "Content-Length": String(body.byteLength) } });
        if (cache) cache.put(key, res.clone()).catch(() => {});
        else {
          recentParts.set(key, res.clone());
          while (recentParts.size > RECENT_MAX) recentParts.delete(recentParts.keys().next().value);
        }
        return res;
      }
      last = `${r.status} from ${new URL(url).host}`;
      if (r.status === 404 && url.includes("raw.githubusercontent")) break; // GitHub is the source of truth
    } catch (e) { last = String(e); }
  }
  return new Response(`Not found: ${path} (${last})`, { status: 404 });
}

// The engine's sound player, with a cushion. As built, it tells Wine a slice of
// sound has been played only once it has, so a program that hands over 10 ms at
// a time is always one slice behind: 10 ms of sound, 10 ms of silence (measured
// with a steady tone: half of it missing). Here the player starts with CUSHION
// seconds queued and reports sound as played that much early, so the next slice
// arrives in time. It costs that much delay. If a rebuilt engine words this
// differently, its file is served as it is.
const CUSHION = 0.06;
const PLAYER_FILE = /^lib\/runtime-[^/]+\.js$/;
// The engine's drawing worker sends a frame at every screen refresh and never
// waits for the graphics chip. On a slow one the frames pile up: the picture
// falls behind the keys, and a 3D game that gets no answer from the chip in 30
// seconds closes (Armagetron did, on a computer that draws in software). Here
// the next frame waits while two are still being drawn. A chip that keeps up
// never has two waiting, so nothing changes there.
const DRAW_FILE = /^lib\/assets\/compositor-worker[^/]*\.js$/;
const PACING = `(() => {
  if (!self.GPUQueue || !self.requestAnimationFrame) return;
  const raf = self.requestAnimationFrame.bind(self), submit = GPUQueue.prototype.submit;
  let queue = null, drawing = 0, held = [];
  GPUQueue.prototype.submit = function (...a) { queue = this; return submit.apply(this, a); };
  const done = () => {
    drawing--;
    if (drawing >= 2 || !held.length) return;
    const go = held; held = [];
    for (const cb of go) cb(performance.now());
  };
  self.requestAnimationFrame = (cb) => raf((t) => {
    const q = queue; queue = null;
    if (q) { drawing++; q.onSubmittedWorkDone().then(done, done); }
    if (drawing < 2) cb(t); else held.push(cb);
  });
})();
`;
async function enginePart(path) {
  const res = await fetchPinned(ENGINE_SHA, path);
  if (res.ok && DRAW_FILE.test(path)) {
    return new Response(PACING + await res.text(), { headers: { "Content-Type": typeOf(path) } });
  }
  if (!res.ok || !PLAYER_FILE.test(path)) return res;
  const was = await res.text();
  const start = "this.clock ? 0.006 : 0.04";
  const played = "Atomics.store(W, b + 4, sl.ri)";
  const known = was.includes(start) && was.includes(played);
  if (!known) console.warn("[recompilers] the engine's sound player has changed: no cushion added");
  const now = !known ? was : was.replace(start, String(CUSHION))
    .replaceAll(played, `Atomics.store(W, b + 4, (sl.ri + Math.min((w - sl.ri) >>> 0, Math.floor(${CUSHION} * rate))) >>> 0)`);
  return new Response(now, { headers: { "Content-Type": typeOf(path) } });
}

const partsOf = new Map(); // branch commit -> its parts.json
function splitParts(sha) {
  if (!partsOf.has(sha)) partsOf.set(sha, fetchPinned(sha, "parts.json")
    .then((r) => { if (r.ok) return r.json(); partsOf.delete(sha); return {}; })
    .catch(() => { partsOf.delete(sha); return {}; }));
  return partsOf.get(sha);
}

const PART = 19 * 1024 * 1024; // publish-wine.py's piece size

// A Wine file, joined from its parts when it was split, or a range of it
async function splitFile(sha, path, rangeHeader) {
  const parts = (await splitParts(sha))[path];
  const keep = GAME_SHAS.has(sha) || path === "wine64.tar" || path.endsWith(".json");
  if (!parts) {
    const whole = await fetchPinned(sha, path, keep);
    return rangeHeader && whole.ok ? sliceRange(await whole.arrayBuffer(), rangeHeader, path) : whole;
  }
  const [size, n] = parts;
  let start = 0, end = size - 1;
  const m = rangeHeader && /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (m) {
    if (m[1] === "") { start = Math.max(0, size - Number(m[2])); }
    else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const out = new Uint8Array(end - start + 1);
  for (let i = Math.floor(start / PART); i <= Math.min(n - 1, Math.floor(end / PART)); i++) {
    const r = await fetchPinned(sha, `${path}.part${String(i).padStart(3, "0")}`, keep);
    if (!r.ok) return r;
    const piece = new Uint8Array(await r.arrayBuffer());
    const from = Math.max(start, i * PART), to = Math.min(end, i * PART + piece.length - 1);
    out.set(piece.subarray(from - i * PART, to - i * PART + 1), from - start);
  }
  const headers = { "Content-Type": typeOf(path), "Content-Length": String(out.length), "Accept-Ranges": "bytes" };
  if (m) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(out, { status: m ? 206 : 200, headers });
}

// A ready-to-play game's NAME.tar, kept as NAME.tar.gz and unpacked here
async function gameFile(path, range) {
  if (!path.endsWith(".tar")) return splitFile(GAMES_SHA, path, range);
  const r = await splitFile(OWN_SHA[path.slice(0, -4)] || GAMES_SHA, `${path}.gz`, null);
  if (!r.ok) return r;
  return new Response(r.body.pipeThrough(new DecompressionStream("gzip")), { headers: { "Content-Type": typeOf(path) } });
}

function sliceRange(buf, rangeHeader, path) {
  const size = buf.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!m) return new Response(buf, { headers: { "Content-Type": typeOf(path) } });
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    "Content-Type": typeOf(path), "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
}

// The page's own files (index.html, this worker) come from the site as usual,
// with the isolation headers added
async function isolated(resPromise) {
  const res = await resPromise;
  // A host that drops ".html" from addresses (Cloudflare does) answers with a
  // redirect. It can't be copied with new headers, so the browser gets it as it
  // is and asks again for the new address, which comes back through here.
  if (res.type === "opaqueredirect") return res;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(ISOLATION)) h.set(k, v);
  return new Response(res.status === 204 || res.status === 304 ? null : res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) {
    if (k.startsWith("gn-recomp-files-") && k !== FILES_CACHE) await caches.delete(k);
  }
  await self.clients.claim();
})()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // Other sites' files: the page's own requests only; nothing to add
    return;
  }
  const p = url.pathname;
  if (req.method !== "GET") return;
  const range = req.headers.get("range");
  if (p.startsWith(SCOPE + "engine/")) {
    event.respondWith(isolated(enginePart(decodeURIComponent(p.slice((SCOPE + "engine/").length)) || "index.html")));
  } else if (ENGINE_TOP.some((t) => p.startsWith(t))) {
    // The engine names some of its files from the site's root
    event.respondWith(isolated(fetchPinned(ENGINE_SHA, decodeURIComponent(p.slice(1)))));
  } else if (p.startsWith(SCOPE + "wine/")) {
    event.respondWith(isolated(splitFile(WINE_SHA, decodeURIComponent(p.slice((SCOPE + "wine/").length)), range)));
  } else if (p.startsWith(SCOPE + "games/")) {
    event.respondWith(isolated(gameFile(decodeURIComponent(p.slice((SCOPE + "games/").length)), range)));
  } else if (p.startsWith(SCOPE + "user/")) {
    event.respondWith(isolated(caches.open(USER_CACHE).then((c) => c.match(url.pathname))
      .then((r) => r || new Response("That program is no longer on this device", { status: 404 }))));
  } else if (p.startsWith(SCOPE)) {
    event.respondWith(isolated(fetch(req)));
  }
});

// The page asks how much is kept here, or to clear it
self.addEventListener("message", (event) => {
  const msg = event.data || {};
  const reply = (d) => event.source && event.source.postMessage({ type: "gn-recomp", ...d });
  if (msg.type === "gn-recomp-clear-files") {
    event.waitUntil(caches.delete(FILES_CACHE).then(() => reply({ cleared: true })));
  }
});
