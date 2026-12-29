const container = document.getElementById('container');
const zoneViewer = document.getElementById('zoneViewer');
let zoneFrame = document.getElementById('zoneFrame');
const searchBar = document.getElementById('searchBar');
const sortOptions = document.getElementById('sortOptions');
const filterOptions = document.getElementById('filterOptions');

// ── Speed helpers for the game grid ─────────────────────────────────────────
// Building ~2,000 cards used to re-read and re-parse favorites, play time and
// hidden games from localStorage several times per card (10,000+ parses per
// redraw). While cards are being built, each of those is read once and reused.
let cardCache = null;
function withCardCache(fn) {
    if (cardCache) return fn();
    cardCache = {};
    try { return fn(); } finally { cardCache = null; }
}
function cardCached(key, read) {
    if (!cardCache) return read();
    if (!(key in cardCache)) cardCache[key] = read();
    return cardCache[key];
}
const compactNumber = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

// Ratings, play counts and the partner-games check all finish at different times
// in the first few seconds. Each one used to redraw every card, so slow
// computers froze 3-5 times in a row, often right as a game was starting.
// Now they share one redraw, and nothing is redrawn while a game is open.
let refreshTimer = null, refreshWaitingForGame = false;
function scheduleFullRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
        if (zoneViewer.style.display === "flex") { refreshWaitingForGame = true; return; }
        refreshWaitingForGame = false;
        if (typeof refreshVisibleZones === "function" && typeof ZONES_ALL !== "undefined" && ZONES_ALL) refreshVisibleZones();
        else { featuredContainer.innerHTML = ""; sortZones(); }
    }, 400);
}
// https://www.jsdelivr.com/tools/purge
const zonesurls = [
    "https://cdn.jsdelivr.net/gh/freebuisness/assets@main/zones.json",
    "https://cdn.jsdelivr.net/gh/freebuisness/assets@latest/zones.json",
    "https://cdn.jsdelivr.net/gh/freebuisness/assets@master/zones.json",
    "https://cdn.jsdelivr.net/gh/freebuisness/assets/zones.json"
];
let zonesURL = zonesurls[Math.floor(Math.random() * zonesurls.length)];
const coverURL = "https://cdn.jsdelivr.net/gh/freebuisness/covers@main";
// The game library is pinned to a checked version. On Oct 11, 2026 every game
// file in the library's newest version had a malicious ad script added
// (commit ee1a41a), so games load from the last clean version instead.
// Before moving this to a newer version, check it doesn't contain that script.
const LIBRARY_REF = "48c0631289237dd2e9e202fde532edfae4ed2acf";
const htmlURL = `https://cdn.jsdelivr.net/gh/freebuisness/html@${LIBRARY_REF}`;
// The game files that exist in that clean version (config/library-pinned.json).
// Games the library adds later aren't in it, so they're hidden instead of failing.
const pinnedFilesPromise = fetch("config/library-pinned.json")
    .then(r => r.ok ? r.json() : null)
    .then(j => j && j.ref === LIBRARY_REF && Array.isArray(j.files) ? new Set(j.files) : null)
    .catch(() => null);
// Library games added after the clean version that were checked and cleaned by
// hand ("washed"): the bad script removed and their game files locked to a
// checked commit. They load from this site's washed/ folder instead
// (config/library-washed.json, made with tools/wash_library_games.py).
const washedGamesPromise = fetch("config/library-washed.json")
    .then(r => r.ok ? r.json() : null)
    .then(j => (j && j.games && typeof j.games === "object") ? j.games : {})
    .catch(() => ({}));
// Pinned library files that are broken as published, and the repaired copy in
// washed/ to load instead. (A newer file from the library isn't affected.)
const FIXED_LIBRARY_PAGES = {
    // Spacebar Clicker: saved after the game had run, so the blank item its
    // script copies was missing and it never started
    "473-fix.html": "washed/473.html"
};
// Library games swapped for a newer copy kept in GN Originals. Same id, so
// favorites, play counts and ratings carry over.
const REPLACED_LIBRARY_GAMES = {
    // Poly Track: the library has 0.5.2, whose leaderboard server Kodub is
    // shutting down; GN Originals has Kodub's own 0.6.3
    "123": "gh:SCHSwork/GN-originals@c3f8843f0c989ad153c28dbb1f3a5ca220ab3d5f/games/polytrack/index.html",   // pinned to the commit that uses the GN 2.0 Server lobby (server.js "Poly Track multiplayer"), so players get it now, not when the CDN cache of "main" runs out
    // That's Not My Neighbor: the library's page points at a commit that no longer
    // exists (its repo's history was rewritten); this one points at the current one
    "216": "washed:washed/216.html",
    // Parking Fury 3D: the library's copy is an old 2018 build that crashes while
    // starting (abort(184)); this is the game's newer WebAssembly build (1.2.5)
    "367": "washed:washed/367.html",
    // A Small World Cup: the library's page loads its data.js from a Weebly preview
    // site that now sends an empty file; another repo keeps the full export
    "435": "washed:washed/435.html",
    // Blumgi Rocket: its source renamed the project script Construct 3 asks for
    "353": "washed:washed/353.html",
    // Rolling Sky: the library's page only ran through Cloudflare's Rocket Loader and
    // also asked for files the source doesn't have
    "553": "washed:washed/553.html",
    // Ice Dodo: its ads.js stopped the game when the ad library wasn't on the page
    "5": "washed:washed/5.html",
    // Doom 3: its source's branch was renamed from master to main
    "626": "washed:washed/626.html",
    // Ultrapool: its source was deleted; the same build is kept in another repo
    "757": "washed:washed/757.html",
    // Fear & Hunger 2: its source renamed every file to lowercase
    "794": "washed:washed/794.html",
    // Slendytubbies 2: the library's page started Unity before its loader had loaded
    "806": "washed:washed/806.html",
    // Trombone Champion: its source was deleted; the same build is kept in another repo
    "855": "washed:washed/855.html",
    // Human Expenditure Program: jsDelivr refuses its library source, and GitHub won't
    // run the scripts RPG Maker adds; the port's own repo works on jsDelivr
    "482": "washed:washed/482.html",
    // Doge Miner: a one-line site script in its source stopped the page
    "511": "washed:washed/511.html",
    // Love Letters: its source keeps the game files split in parts
    "538": "washed:washed/538.html",
    // Rio Rex: jsDelivr won't serve its 20 MB data file; the game files come from GitHub
    "643": "washed:washed/643.html",
    // Papery Planes: its library source isn't served any more; the same build is kept in
    // another repo, and its loader's stray last word is gone
    "280": "washed:washed/280.html",
    // n-gon: the library's copy was from October 8; its maker updates it every few days
    "180": "washed:washed/180.html",
    // Sandboxels: the library has 1.11.2; this is 1.13.2 from R74n's own repo. R74n's
    // own "you may be on a website that has embedded our simulator" notice is left in.
    "309": "washed:washed/309.html",
    // Smash Karts: the library's copy was an old 2021 build with its StreamingAssets
    // folder missing and its web requests cut off by whoever packed it, so it never
    // got past "Loading...". This is Tall Team's own GitHub Pages copy of smashkarts.io
    // (the same page, byte for byte), played at its own address in the player, so it's
    // always the version their servers expect. It shows Tall Team's own ads.
    "370": "https://ghp1tallteam.github.io/",
    // Dumb Ways to Die: the moose level ("bullet holes") only counted a hole while a
    // finger stayed on it, so with one mouse it couldn't be won. GN Originals has the
    // same .swf with clicked holes staying plugged (only MooseScene changed).
    "738": "washed:washed/738.html",
    // OMORI: its resize script threw every 100 ms until the game's canvas existed
    // (all through the 78 MB download), which looked like a crash
    "427": "washed:washed/427.html"
};
// Small repairs to a game's page, made as it's opened (the game itself isn't changed).
// "library page or repo path": [[text in the page, what it becomes], ...]
const GAME_PAGE_FIXES = {
    // osu!: opening another tab while the lists load leaves them nowhere to go, and it
    // looks for the "liked" list before the page has one. The game works, but the site
    // saw the error and said it couldn't start.
    "130-fix2.html": [
        ['let listhistory = document.getElementById("beatmap-list-history");', 'let listhistory = document.getElementById("beatmap-list-history") || document.createElement("div");'],
        ['document.getElementById("beatmap-list-liked")', '(document.getElementById("beatmap-list-liked") || document.createElement("div"))']
    ],
    // Steal A Brainrot: the Yandex stand-in is ready before the game's split files are
    // joined, so Unity was started without its settings. Now it waits for them.
    "479-fix.html": [
        ["createUnityInstance(canvas, config, (progress) => {", "new Promise(function (go) { (function wait() { config ? go() : setTimeout(wait, 100); })(); }).then(() => createUnityInstance(canvas, config, (progress) => {"],
        [/(progressBarFull\.style\.width = `\$\{100 \* adjustedProgress\}%`;\s*\})\)/, "$1))"]
    ],
    // Squidward's Sizzlin' Scare: asks for assets/..., but its source keeps those
    // folders next to the page
    "528-fix.html": [[/<head>/i, "<head><script>(" + dropAssetsFolderHook.toString() + ")();<\/script>"]],
    // Cat Connection: its source keeps the 42 MB game file in 3 parts, and nothing joined them
    "536-fix.html": [[/<head>/i, "<head><script>(" + joinPartsHook.toString() + ')("index.wasm", 3, "application/wasm");<\/script>']],
    // Pew Pew: calls exit() at game over, which browsers don't have. Start again instead.
    "games/js13k/pew-pew/index.html": [[',t.lives<1&&(window.cancelAnimationFrame(this._render.bind(this)),alert("gameover"),exit()),t.playerMovement()', ';if(t.lives<1){alert("gameover");return main()}t.playerMovement()']],
    // SpongeBob: The Kah-Rah-Tay Squid: left over from its Flash version, which isn't in its
    // source any more ("swfobject is not defined"). The game it plays is the one after it.
    "531-fix.html": [[/<script\b[^>]*swfobject\.js[^>]*>\s*<\/script>/i, ""], [/swfobject\.embedSWF\([^\n]*\);/, ""]],
    // Soccer Random: its files are on a Weebly preview site that turns requests away at
    // random (HTTP 403), and one refused script is enough for it not to start. The same game
    // comes from the 55GMS collection, which GN 2.0 already uses. Also, a "//" note in its page had lost its
    // line break and swallowed the rest of that script ("Unexpected end of input").
    "739-fix2.html": [
        [/https:\/\/[\w-]+\.preview\.editmysite\.com\/uploads\/b\/[\w-]+\/files\//g, "https://cdn.jsdelivr.net/gh/55gms/assets@eb183d0b4debf8874e74b80385c5cb1beeed91ee/misc/soccer-random/"],
        [/<head>/i, '<head> <base href="https://cdn.jsdelivr.net/gh/55gms/assets@eb183d0b4debf8874e74b80385c5cb1beeed91ee/misc/soccer-random/">'],
        ["// space and arrow keys if(", "if("],
        [/ type="module"/g, ""]   // this build's scripts aren't modules
    ],
    // Escape Road 2: the script that starts its Firebase is taken out with its trackers,
    // and later calls crashed it ("No Firebase App '[DEFAULT]' has been created"). It
    // gets an empty app and a stand-in for its statistics, so nothing is sent anywhere.
    "265-fix4.html": [[/(<script src="[^"]*\/firebase-app-compat\.js"[^>]*><\/script>)/i, '$1<script>try{firebase.initializeApp({apiKey:"none",projectId:"none",appId:"none"})}catch(e){}<\/script>'],
        [/(<script src="[^"]*\/firebase-analytics-compat\.js"[^>]*><\/script>)/i, "$1<script>try{firebase.analytics=function(){return{logEvent:function(){},setUserId:function(){},setUserProperties:function(){},setCurrentScreen:function(){},setAnalyticsCollectionEnabled:function(){}}}}catch(e){}<\/script>"]],
    // Aquatic Beast Force: its logo sat on top of the game once the game was sized to the window
    "games/js13k/aquatic-beast-force/index.html": [["img{height:150px;image-rendering:pixelated;margin-left:-173px;margin-top:-450px;padding-bottom:250px}", "img{position:fixed;left:12px;top:12px;height:60px;image-rendering:pixelated}"]],
    // Sandtrix: works out where its files are from the page's address, which here is
    // GN 2.0's, not its own folder
    "sandtrix/index.html": [[/<head>/i, "<head><script>(" + filesFromBaseHook.toString() + ")();<\/script>"]]
};
function filesFromBaseHook() {
    var here = location.href.split(/[?#]/)[0].replace(/[^\/]*$/, "");
    var fix = function (u) { u = u instanceof URL ? u.href : u; return typeof u === "string" && u.indexOf(here) === 0 ? document.baseURI.replace(/[^\/]*$/, "") + u.slice(here.length).replace(/^\?[^\/]*\/?/, "") : u; };
    var xo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) { arguments[1] = fix(u); return xo.apply(this, arguments); };
    var of = window.fetch;
    window.fetch = function (u, o) { return of.call(this, fix(u), o); };
    [HTMLImageElement, HTMLMediaElement, HTMLScriptElement].forEach(function (C) {
        var d = Object.getOwnPropertyDescriptor(C.prototype, "src");
        Object.defineProperty(C.prototype, "src", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, fix(v)); } });
    });
}
function dropAssetsFolderHook() {
    var fix = function (u) { return typeof u === "string" ? u.replace(/(^|\/spongebob-sizzle\/)assets\//, "$1") : u; };
    var xo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) { arguments[1] = fix(u); return xo.apply(this, arguments); };
    [HTMLImageElement, HTMLMediaElement].forEach(function (C) {
        var d = Object.getOwnPropertyDescriptor(C.prototype, "src");
        Object.defineProperty(C.prototype, "src", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, fix(v)); } });
    });
}
function joinPartsHook(name, count, type) {
    var of = window.fetch;
    window.fetch = function (u, o) {
        var s = typeof u === "string" ? u : (u && u.url) || String(u), self = this;
        if (s.split(/[?#]/)[0].split("/").pop() !== name) return of.call(this, u, o);
        var parts = [];
        for (var i = 1; i <= count; i++) parts.push(of.call(self, s + ".part" + i).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status + " for part of " + name); return r.arrayBuffer(); }));
        return Promise.all(parts).then(function (b) { return new Response(new Blob(b, { type: type }), { headers: { "Content-Type": type } }); });
    };
}
function fixGamePage(html, key) {
    for (const [from, to] of (Object.hasOwn(GAME_PAGE_FIXES, key) ? GAME_PAGE_FIXES[key] : [])) html = typeof from === "string" ? html.split(from).join(to) : html.replace(from, to);
    return html;
}
// Replacements above that play at their own address (an https:// page, not a file GN 2.0 writes in)
const REPLACED_IN_PLAYER = new Set(["370"]);
// Games the library added after the clean version. They're hidden, and admins
// and the owner are told about them so each one can be checked (admin.js).
let newLibraryGames = [];
// Washed games waiting for a staff play-test ("testing" in library-washed.json).
// Hidden from players; staff open them from Admin Panel → New games, and once
// someone presses "Works, add it" a GitHub job adds them for everyone
// (tools/apply_game_tests.py).
let testingGames = [];
function pinnedFileForId(files, id) {
    const re = new RegExp("^" + String(id).replace(/\D/g, "") + "(?:[-.]|$)");
    const fix = n => Number((n.match(/-fix(\d*)/) || [0, -1])[1] || (/-fix/.test(n) ? 1 : 0));
    const list = [...files].filter(n => re.test(n) && String(id).replace(/\D/g, "")).sort((a, b) => fix(b) - fix(a));
    return list[0] || null;
}
const htmlURLFallbacks = [
    `https://raw.githubusercontent.com/freebuisness/html/${LIBRARY_REF}`
];
// ── Redundancy: every game-library file can come from several places ───────
// jsDelivr (fast CDN) → GitHub directly → jsDelivr's backup networks → the GN
// 2.0 Server. githack isn't used anymore (too unreliable): links games have to
// it are moved to the others, as if it were always down. A source that
// fails, times out, or gets redirected (e.g. to a school filter's block page)
// is skipped for the rest of the session.
// The spare PC at home, reached through a Cloudflare tunnel (js/home-server.js)
// Its addresses are listed in js/servers.js; this is whichever answered last, and
// changes (gnPickServer) if that one stops answering.
let HOME_SERVER = typeof gnServerBase === "function" ? gnServerBase() : "https://data.learnresearch.org";
async function useBestHomeServer() {
    if (typeof gnPickServer !== "function") return HOME_SERVER;
    const best = await gnPickServer();
    if (best && best !== HOME_SERVER) { HOME_SERVER = best; window.gnHomeDownUntil = 0; }
    return HOME_SERVER;
}
useBestHomeServer();
const MIRRORS = {
    jsdelivr: (o, r, ref, p) => `https://cdn.jsdelivr.net/gh/${o}/${r}@${ref === "HEAD" ? "latest" : ref}/${p}`,
    github:   (o, r, ref, p) => `https://raw.githubusercontent.com/${o}/${r}/${ref === "latest" ? "HEAD" : ref}/${p}`,
    // Backup addresses for jsDelivr itself, run on other networks (Fastly, G-Core,
    // Cloudflare). A school filter that blocks cdn.jsdelivr.net often misses these.
    fastly:   (o, r, ref, p) => `https://fastly.jsdelivr.net/gh/${o}/${r}@${ref === "HEAD" ? "latest" : ref}/${p}`,
    gcore:    (o, r, ref, p) => `https://gcore.jsdelivr.net/gh/${o}/${r}@${ref === "HEAD" ? "latest" : ref}/${p}`,
    testingcf:(o, r, ref, p) => `https://testingcf.jsdelivr.net/gh/${o}/${r}@${ref === "HEAD" ? "latest" : ref}/${p}`,
    // The owner's home server (js/home-server.js), last resort: home upload is only ~20 Mbps
    home:     (o, r, ref, p) => `${HOME_SERVER}/gh/${o}/${r}@${ref === "HEAD" ? "latest" : ref}/${p}`
};
const PRIMARY_MIRRORS = ["jsdelivr", "github"];
const BACKUP_MIRRORS = ["fastly", "gcore", "testingcf", "home"];
const MIRROR_HOSTS = { "cdn.jsdelivr.net": "jsdelivr", "raw.githubusercontent.com": "github", "rawcdn.githack.com": "githack",
    "fastly.jsdelivr.net": "fastly", "gcore.jsdelivr.net": "gcore", "testingcf.jsdelivr.net": "testingcf", "data.learnresearch.org": "home" };
if (typeof GN_SERVERS !== "undefined") GN_SERVERS.forEach(a => { try { MIRROR_HOSTS[new URL(a).hostname] = "home"; } catch {} });
// Sources that failed recently, remembered across visits for a few hours so a
// school filter that blocks one isn't waited on again every time the site opens.
const MIRROR_DOWN_KEY = "gnmath-mirror-down-at", MIRROR_DOWN_MS = 6 * 3600000;
const mirrorDownAt = (() => {
    try {
        const all = JSON.parse(localStorage.getItem(MIRROR_DOWN_KEY) || "{}"), now = Date.now(), out = {};
        for (const [k, t] of Object.entries(all)) if (MIRRORS[k] && now - t < MIRROR_DOWN_MS) out[k] = t;
        return out;
    } catch { return {}; }
})();
const mirrorDown = new Set(Object.keys(mirrorDownAt));
// githack: never used, so its links always move elsewhere (see above)
const RETIRED_MIRRORS = ["githack"];
for (const m of RETIRED_MIRRORS) mirrorDown.add(m);
window.mirrorDown = mirrorDown;   // game pages read it (partGuardHook: where to get files too big for jsDelivr)
const mirrorOkAt = {};   // sources that answered during this visit
function markMirror(name, ok) {
    if (!name || RETIRED_MIRRORS.includes(name)) return;
    const before = mirrorDown.has(name);
    if (ok) { mirrorDown.delete(name); delete mirrorDownAt[name]; mirrorOkAt[name] = Date.now(); }
    else { mirrorDown.add(name); mirrorDownAt[name] = Date.now(); delete mirrorOkAt[name]; }
    if (before !== mirrorDown.has(name)) {
        try { localStorage.setItem(MIRROR_DOWN_KEY, JSON.stringify(mirrorDownAt)); } catch {}
        console.info(`Game source ${name} is ${ok ? "back up" : "unavailable"}`);
    }
}
// A picture that won't load may just be missing (a 404), not a source that's
// down, so instead of marking the source down, check it with a tiny file.
// Also used to re-check sources marked down earlier, so one short blip
// doesn't count as "down" for the rest of the visit.
const mirrorProbeAt = {};
async function probeMirror(name) {
    if (!MIRRORS[name]) return null;
    mirrorProbeAt[name] = Date.now();
    // manifest.json is about half a KB, so checking several sources at once is cheap
    const url = MIRRORS[name]("SCHSwork", "math", "main", "manifest.json") + "?probe=" + Date.now();
    try {
        await fetchFirst([url], { timeoutMs: 8000, track: false, validate: async r => { await r.json(); return true; } });
        markMirror(name, true);
        return true;
    } catch (err) {
        if (!/^HTTP 404/.test(err.message)) markMirror(name, false);
        return false;
    }
}
function suspectMirror(name) {
    if (!name || Date.now() - (mirrorProbeAt[name] || 0) < 60000) return;
    probeMirror(name);
}
// Once Cloudflare caches the GN 2.0 Server's game files (home-server.js checks),
// it's fast for everyone and can't overload the PC, so it moves up to second
// place, right after jsDelivr: its address is new, so school filters that
// block jsDelivr often don't block it yet.
function promoteHomeMirror() {
    if (GH_MIRROR_ORDER[1] === "home") return;
    GH_MIRROR_ORDER.splice(GH_MIRROR_ORDER.indexOf("home"), 1);
    GH_MIRROR_ORDER.splice(1, 0, "home");
}
function mirrorUrls(owner, repo, ref, path) {
    // The three main sources first, then the jsDelivr backups; working ones first.
    // The GN 2.0 Server goes second once Cloudflare caches it (promoteHomeMirror).
    const order = [...PRIMARY_MIRRORS, ...BACKUP_MIRRORS];
    if (window.gnHomeCached) { order.splice(order.indexOf("home"), 1); order.splice(1, 0, "home"); }
    order.sort((a, b) => mirrorDown.has(a) - mirrorDown.has(b));
    return order.map(k => MIRRORS[k](owner, repo, ref, path));
}
function mirrorOf(url) { try { return MIRROR_HOSTS[new URL(url).hostname]; } catch { return null; } }
// jsDelivr sometimes keeps GitHub's "429: Too Many Requests" note as if it were the file,
// and then hands it out as a good answer (HTTP 200, "never changes") on all of its
// addresses. Fruit Ninja's code was 199 bytes of that. Its etag starts with the size, so
// only tiny answers are read to check.
const KEPT_ERROR_RE = /^429: Too Many Requests/;
async function isKeptError(res) {
    const size = parseInt((/^(?:W\/)?"([0-9a-f]+)-/.exec(res.headers.get("etag") || "") || [])[1], 16);
    return size <= 600 && KEPT_ERROR_RE.test(await res.clone().text());
}
// Try each URL until one returns a usable response. With `stagger`, the next
// source also starts if the current one hasn't answered within that many ms
// (or right away if it fails), and the first good answer wins. That way a
// source a filter silently blocks costs a couple of seconds, not the timeout.
function fetchFirst(urls, opts = {}) {
    return opts.stagger && urls.length > 1 ? fetchFirstStaggered(urls, opts) : fetchFirstInOrder(urls, opts);
}
function fetchFirstStaggered(urls, { timeoutMs = 15000, validate, track = true, cache, stagger, onTry }) {
    return new Promise((resolve, reject) => {
        let next = 0, running = 0, done = false, lastError = new Error("No sources"), staggerTimer = null;
        const ctrls = [], waiting = new Set();  // names of sources still loading
        const launch = () => {
            clearTimeout(staggerTimer);
            if (done || next >= urls.length) return;
            const url = urls[next++], name = mirrorOf(url);
            if (onTry) try { onTry(name, next - 1); } catch {}
            const ctrl = new AbortController();
            ctrls.push(ctrl);
            if (name) waiting.add(name);
            const timer = setTimeout(() => ctrl.abort(), timeoutMs);
            running++;
            staggerTimer = setTimeout(launch, stagger);
            (async () => {
                try {
                    const res = await fetch(url, cache ? { signal: ctrl.signal, cache } : { signal: ctrl.signal });
                    if (res.redirected && new URL(res.url).hostname !== new URL(url).hostname) throw Object.assign(new Error("redirected"), { down: true });
                    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { down: res.status >= 500 || res.status === 403 });
                    if (await isKeptError(res)) throw Object.assign(new Error("HTTP 429 (kept by the source)"), { down: false });
                    const out = validate ? await validate(res) : res;
                    if (done) return;
                    done = true;
                    clearTimeout(staggerTimer);
                    ctrls.forEach(c => { if (c !== ctrl) c.abort(); });
                    if (track) {
                        // Sources that started earlier and still hadn't answered: skip them next time
                        for (const w of waiting) if (w !== name && urls.findIndex(u => mirrorOf(u) === w) < urls.indexOf(url)) markMirror(w, false);
                        markMirror(name, true);
                    }
                    resolve(out);
                } catch (err) {
                    if (done) return;  // stopped because another source won
                    if (track && err.down !== false && !/^HTTP 404/.test(err.message)) markMirror(name, false);
                    lastError = err;
                    launch();          // failed: try the next source now
                } finally {
                    clearTimeout(timer);
                    if (name && !done) waiting.delete(name);
                    running--;
                    if (!done && running === 0 && next >= urls.length) { clearTimeout(staggerTimer); reject(lastError); }
                }
            })();
        };
        launch();
    });
}
async function fetchFirstInOrder(urls, { timeoutMs = 15000, validate, track = true, cache } = {}) {
    let lastError = new Error("No sources");
    for (const url of urls) {
        const name = mirrorOf(url);
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
        try {
            const opts = {};
            if (ctrl) opts.signal = ctrl.signal;
            if (cache) opts.cache = cache;
            const res = await fetch(url, opts);
            // Redirected to some other site = blocked by a filter
            if (res.redirected && new URL(res.url).hostname !== new URL(url).hostname) throw Object.assign(new Error("redirected"), { down: true });
            if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { down: res.status >= 500 || res.status === 403 });
            if (await isKeptError(res)) throw Object.assign(new Error("HTTP 429 (kept by the source)"), { down: false });
            const out = validate ? await validate(res) : res;
            if (track) markMirror(name, true);
            return out;
        } catch (err) {
            // Network errors, timeouts, filter redirects and bad data count against the source
            if (track && err.down !== false && !/^HTTP 404/.test(err.message)) markMirror(name, false);
            lastError = err;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }
    throw lastError;
}
// Flash games: 139 library games load this exact Ruffle (the Flash player) from
// jsDelivr. The site keeps its own copy (vendor/ruffle), which loads from
// wherever the site itself loads, is shared by every Flash game, and still works
// when jsDelivr and its backups are blocked.
const LOCAL_RUFFLE_VERSION = "0.2.0-nightly.2025.10.2";
function useLocalRuffle(html) {
    if (typeof html !== "string" || !/ruffle/i.test(html)) return html;
    const local = new URL("vendor/ruffle/ruffle.js", location.href).href;
    const v = LOCAL_RUFFLE_VERSION.replace(/\./g, "\\.");
    return html.replace(new RegExp(`https?://(?:cdn|fastly|gcore|testingcf)\\.jsdelivr\\.net/npm/@ruffle-rs/ruffle@${v}/ruffle(?:\\.min)?\\.js`, "g"), local)
        .replace(new RegExp(`https?://unpkg\\.com/@ruffle-rs/ruffle@${v}(?:/ruffle(?:\\.min)?\\.js)?(?=["'\\s>])`, "g"), local)
        // "Newest Ruffle" links (no version, or @latest) change every night and unpkg is
        // often blocked or slow: use the site's copy for those too
        .replace(/https?:\/\/(?:unpkg\.com|(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/npm)\/@ruffle-rs\/ruffle(?:@latest)?(?:\/ruffle(?:\.min)?\.js)?(?=["'\s>])/g, local);
}
// Common libraries (jQuery, JSZip, Phaser, p5…): games that load them from
// code.jquery.com, cdnjs, ajax.googleapis.com, jsDelivr or unpkg get the site's
// own copy (vendor/libs/, made by tools/vendor_libs.py: the exact published
// files). A filter that blocks one of those CDNs used to leave the game at a
// black screen or "$ is not defined".
let localLibs = {};   // CDN address (no https://) → copy in vendor/libs/
const LIB_CDN_RE = /(?:https?:)?\/\/(code\.jquery\.com|ajax\.googleapis\.com|cdnjs\.cloudflare\.com|(?:maxcdn|stackpath)\.bootstrapcdn\.com|(?:cdn|fastly|gcore|testingcf|quantil)\.jsdelivr\.net\/npm|unpkg\.com)\/([^\s"'`<>()\\?#]+)/gi;
function localLibUrl(host, path) {
    host = host.toLowerCase();
    const key = /jsdelivr\.net\/npm$|^unpkg\.com$/.test(host) ? "npm/" + path : host + "/" + path;
    const copy = localLibs[key];
    return copy ? new URL("vendor/libs/" + copy, location.href).href : null;
}
function useLocalLibs(html) {
    if (typeof html !== "string" || !localLibs || !Object.keys(localLibs).length) return html;
    return html.replace(LIB_CDN_RE, (m, host, path) => localLibUrl(host, path) || m);
}
// ── Game files from a source that works ─────────────────────────────────────
// Games link to their files on jsDelivr (sometimes githack or GitHub). When the
// source a game uses is down or blocked (githack: always), its links are moved to
// one that works: jsDelivr's backup addresses first, then the GN 2.0 Server, then
// GitHub itself. Sources
// nobody has checked yet are checked first (all at once, a few seconds at most),
// because a school filter that blocks cdn.jsdelivr.net often blocks every
// jsdelivr.net address, and switching to a blocked backup broke every game.
// The same switch is made inside the game while it runs (gameMirrorHook), for
// files the game asks for itself (Unity data, Godot packs, split parts).
const GH_MIRROR_ORDER = ["jsdelivr", "fastly", "gcore", "testingcf", "home", "github"];
const GAME_MIRROR_URL_RE = /https?:\/\/(?:(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|raw(?:cdn)?\.githack\.com)\/[^\s"'`<>()\\]*/g;
// Moves one link to source T if its own source is in DOWN. Self-contained:
// it's also copied into each game page for gameMirrorHook.
function gnMirrorUrl(u, T, DOWN) {
    if (typeof u !== "string" || u.indexOf("://") < 0) return u;
    var m, name, o, r, ref, path, J = ["jsdelivr", "fastly", "gcore", "testingcf"];
    var jname = function (h) { return h === "cdn" ? "jsdelivr" : h; };
    if ((m = /^https?:\/\/(cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/npm\/(.*)$/.exec(u))) {
        if (DOWN.indexOf(jname(m[1])) < 0) return u;
        var up = J.filter(function (x) { return DOWN.indexOf(x) < 0; })[0];
        if (up) return "https://" + (up === "jsdelivr" ? "cdn" : up) + ".jsdelivr.net/npm/" + m[2];
        // unpkg only has the files in the package (jsDelivr makes .min.js ones on request)
        return ("https://unpkg.com/" + m[2]).replace(/(\/@ruffle-rs\/ruffle@[^\/]+\/ruffle)\.min\.js/, "$1.js");
    }
    if ((m = /^https?:\/\/(cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+?)(?:@([^\/]+))?(?:\/(.*))?$/.exec(u))) { name = jname(m[1]); o = m[2]; r = m[3]; ref = m[4] || "latest"; path = m[5] || ""; }
    else if ((m = /^https?:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/(?:refs\/heads\/)?([^\/]+)\/(.*)$/.exec(u))) { name = "github"; o = m[1]; r = m[2]; ref = m[3]; path = m[4]; }
    else if ((m = /^https?:\/\/raw(?:cdn)?\.githack\.com\/([\w.-]+)\/([\w.-]+)\/([^\/]+)\/(.*)$/.exec(u))) { name = "githack"; o = m[1]; r = m[2]; ref = m[3]; path = m[4]; }
    else if ((m = /^https?:\/\/data\.learnresearch\.org\/gh\/([\w.-]+)\/([\w.-]+?)@([^\/]+)\/(.*)$/.exec(u))) { name = "home"; o = m[1]; r = m[2]; ref = m[3]; path = m[4]; }
    else return u;
    if (name === T || DOWN.indexOf(name) < 0) return u;
    var branch = ref === "latest" ? "HEAD" : ref;
    if (T === "github") return "https://raw.githubusercontent.com/" + o + "/" + r + "/" + branch + "/" + path;
    if (T === "githack") return "https://rawcdn.githack.com/" + o + "/" + r + "/" + branch + "/" + path;
    if (T === "home") return "https://data.learnresearch.org/gh/" + o + "/" + r + "@" + (ref === "HEAD" ? "latest" : ref) + "/" + path;
    return "https://" + (T === "jsdelivr" ? "cdn" : T) + ".jsdelivr.net/gh/" + o + "/" + r + "@" + (ref === "HEAD" ? "latest" : ref) + "/" + path;
}
const mirrorProbing = {};
function probeMirrorOnce(name) {
    if (!mirrorProbing[name]) mirrorProbing[name] = probeMirror(name).finally(() => { setTimeout(() => { delete mirrorProbing[name]; }, 60000); });
    return mirrorProbing[name];
}
// The source game links should use right now
async function bestGameMirror() {
    const usable = () => GH_MIRROR_ORDER.filter(m => !mirrorDown.has(m));
    if (usable()[0] === "jsdelivr") return "jsdelivr";   // the usual case: nothing to check
    const unknown = usable().filter(m => !mirrorOkAt[m]);
    if (unknown.length) await Promise.race([Promise.all(unknown.map(probeMirrorOnce)), new Promise(r => setTimeout(r, 5000))]);
    return usable().find(m => mirrorOkAt[m]) || usable()[0] || "github";
}
// Browsers won't run scripts or stylesheets straight from GitHub (it labels every
// file as plain text). When GitHub is the only source left, those are downloaded
// from it and handed to the game as local copies.
async function loadGithubScriptsAndStyles(html) {
    const baseHref = (html.match(/<base\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    const base = baseHref ? (() => { try { return new URL(baseHref, location.href).href; } catch { return location.href; } })() : location.href;
    const abs = u => { try { return new URL(u.replace(/&amp;/g, "&"), base).href; } catch { return ""; } };
    const isGh = u => /^https:\/\/raw\.githubusercontent\.com\//.test(u);
    const jobs = [];
    // Modules are left alone: they load their other files by relative path, which a copy can't do
    html.replace(/<script\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)[^>]*>/gi, (tag, src) => { if (isGh(abs(src)) && !/\btype\s*=\s*["']?module/i.test(tag)) jobs.push({ src, url: abs(src), css: false }); return tag; });
    html.replace(/<link\b[^>]*>/gi, tag => {
        const href = (tag.match(/\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
        if (href && /\brel\s*=\s*["']?stylesheet/i.test(tag) && isGh(abs(href))) jobs.push({ src: href, url: abs(href), css: true });
        return tag;
    });
    if (!jobs.length) return html;
    const blobs = {};
    await Promise.all([...new Map(jobs.map(j => [j.url, j])).values()].map(async j => {
        try {
            const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30000);
            const res = await fetch(j.url, { signal: ctrl.signal }).finally(() => clearTimeout(t));
            if (!res.ok) return;
            let text = await res.text();
            // A stylesheet's own links (fonts, pictures) were relative to where it lived
            if (j.css) text = text.replace(/url\(\s*(["']?)(?!data:|blob:|https?:|\/\/|#)([^"')]+)\1\s*\)/gi, (m, q, u) => { try { return `url("${new URL(u, j.url).href}")`; } catch { return m; } });
            blobs[j.url] = URL.createObjectURL(new Blob([text], { type: j.css ? "text/css" : "text/javascript" }));
        } catch {}
    }));
    const swap = (tag, attr) => tag.replace(new RegExp(`(\\b${attr}\\s*=\\s*["']?)([^"'\\s>]+)`, "i"), (m, pre, u) => blobs[abs(u)] ? pre + blobs[abs(u)] : m);
    return html.replace(/<script\b[^>]*\bsrc\s*=[^>]*>/gi, tag => /\btype\s*=\s*["']?module/i.test(tag) ? tag : swap(tag, "src"))
        .replace(/<link\b[^>]*>/gi, tag => /\brel\s*=\s*["']?stylesheet/i.test(tag) ? swap(tag, "href") : tag);
}
// GitHub repos jsDelivr won't serve (too big for it: every file answers with an
// error, on all of its addresses). Links to them always go to GitHub instead.
// gn-math/assets broke Angry Birds, Slope and one more for anyone whose
// jsDelivr works; the game check and test machines quietly used GitHub, so it
// only showed up on players' devices.
// jsDelivr also blocks whole GitHub accounts ("User genizy is blocked"): every
// repo of theirs gets an error. Found with Actions → Check jsDelivr repos.
const JSD_REFUSED_OWNERS = ["genizy", "gn-math", "tty67hlt6jf6", "AndreajnRcm4"];
// giorgirick2-gif/game-webports-onawebsite (Bendy and the Ink Machine, #215):
// jsDelivr answers with its "User genizy is blocked" text, which Unity then runs
// as code ("Unexpected identifier 'genizy'"). Plays fine from GitHub.
const JSD_REFUSED_REPOS = ["giorgirick2-gif/game-webports-onawebsite", "Nailington/3kh0-assets", "web-ports/SLENDYTUBBIES", "thirstygithub/castlecrashers", "AlexBoops/Feed-and-Grow-Port", "jargdev/openWheels"];
const JSD_REFUSED_RE = new RegExp(`https?:\\/\\/(?:cdn|fastly|gcore|testingcf)\\.jsdelivr\\.net\\/gh\\/(?:${[...JSD_REFUSED_REPOS.map(r => r.replace(/[.\/]/g, "\\$&")), ...JSD_REFUSED_OWNERS.map(o => o.replace(/[.]/g, "\\$&") + "\\/[\\w.-]+")].join("|")})[@\\/][^\\s"'\`<>()\\\\]*`, "gi");
async function avoidRefusedRepos(html) {
    JSD_REFUSED_RE.lastIndex = 0;
    if (!JSD_REFUSED_RE.test(html)) return html;
    JSD_REFUSED_RE.lastIndex = 0;
    // GitHub, or the GN 2.0 Server when GitHub is blocked
    // (a module script can't be copied in, so a page with one uses the server too)
    const target = !mirrorDown.has("home") && (mirrorDown.has("github") || /<script\b[^>]*\btype\s*=\s*["']?module/i.test(html)) ? "home" : "github";
    html = html.replace(JSD_REFUSED_RE, u => gnMirrorUrl(u, target, ["jsdelivr", "fastly", "gcore", "testingcf"]));
    // GitHub labels every file as plain text, so scripts and stylesheets are copied in
    return target === "github" ? loadGithubScriptsAndStyles(html) : html;
}
// A <script src> written in the game page itself loads before anything can move
// it, so when its source fails (a school filter blocking githack, say) the game
// breaks: Crazy Cattle 3D showed "Engine is not defined". Each one now gets a
// backup: if it fails, the script right after it downloads the same file from
// the other sources and runs that copy before the page goes on.
function scriptFallbackHook(MAP, REFUSED_SRC) {
    try {
        var ORDER = ["jsdelivr", "fastly", "gcore", "testingcf", "home", "github"];
        var REFUSED = new RegExp(REFUSED_SRC, "i");
        var tell = function (u) {
            var m = /^https?:\/\/([^\/]+)\//.exec(u || ""), h = m ? m[1] : "", n = "";
            if (/^(cdn|fastly|gcore|testingcf)\.jsdelivr\.net$/.test(h)) n = h.split(".")[0] === "cdn" ? "jsdelivr" : h.split(".")[0];
            else n = h === "raw.githubusercontent.com" ? "github" : /githack\.com$/.test(h) ? "githack" : h === "data.learnresearch.org" ? "home" : "";
            try { if (n && parent && parent.gnMirrorFailed) parent.gnMirrorFailed(n); } catch (e) {}
        };
        window.__gnSF = function (el) { (window.__gnSFq = window.__gnSFq || []).push(el.src); };
        window.__gnSFgo = function () {
            var q = window.__gnSFq || []; window.__gnSFq = [];
            // The script just before this one: an error note instead of the file? (sourceBackupHook)
            try { var pr = document.currentScript.previousElementSibling; if (!q.length && pr && (window.__gnNotScripts || {})[pr.src]) q = [pr.src]; } catch (e) {}
            q.forEach(function (u) {
                var tried = {};
                for (var i = 0; i < ORDER.length; i++) {
                    var v; try { v = MAP(u, ORDER[i], ORDER); } catch (e) { v = u; }
                    if (!v || v === u || tried[v] || REFUSED.test(v)) continue;
                    tried[v] = 1;
                    try {
                        var x = new XMLHttpRequest();
                        x.open("GET", v, false);   // has to finish before the page's next script
                        x.send();
                        var t = x.responseText || "";
                        if (x.status !== 200 || /^\s*</.test(t) || /^(User|Package|Couldn't|Failed|429:)/.test(t)) continue;
                        tell(u);
                        var b = URL.createObjectURL(new Blob([t], { type: "text/javascript" }));
                        document.write('<script src="' + b + '"><\/script>');
                        return;
                    } catch (e) {}
                }
            });
        };
    } catch (e) {}
}
function addScriptFallbacks(html) {
    let n = 0;
    const baseHref = (html.match(/<base\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    html = html.replace(/<script\b([^>]*)>(\s*)<\/script>/gi, (tag, attrs, gap) => {
        if (!/\bsrc\s*=/i.test(attrs) || /\b(async|defer|onerror)\b|\btype\s*=\s*["']?module|\bsrc\s*=\s*["']?(?:blob:|data:)/i.test(attrs)) return tag;
        n++;
        // Readable, so a filter's block page (200, but no permission to read it) counts as
        // a failure and gets the backup, and errors say what they are (sourceBackupHook)
        const src = (attrs.match(/\bsrc\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
        let from = ""; try { from = new URL(src, baseHref || undefined).href; } catch {}
        const cors = !/\bcrossorigin\b/i.test(attrs) && (GAME_FILE_HOST_RE.test(from) || /^https:\/\/raw(cdn)?\.githack\.com\//.test(from)) ? ' crossorigin="anonymous"' : "";
        return `<script${attrs}${cors} onerror="window.__gnSF&&__gnSF(this)">${gap}<\/script><script>window.__gnSFgo&&__gnSFgo()<\/script>`;
    });
    if (!n) return html;
    JSD_REFUSED_RE.lastIndex = 0;
    const hook = `<script>(${scriptFallbackHook.toString()})(${gnMirrorUrl.toString()},${JSON.stringify(JSD_REFUSED_RE.source)});<\/script>`;
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, m => m + hook);
    if (/<!doctype[^>]*>/i.test(html)) return html.replace(/<!doctype[^>]*>/i, m => m + hook);
    return hook + html;
}
// Addresses a game builds while it runs aren't in the page, so avoidRefusedRepos
// can't change them: Bendy and the Ink Machine's UnityLoader.js has
// "https://cdn.jsdelivr.net/gh/genizy/web-port@main/bendy/Build/" written into it,
// got "User genizy is blocked" back as its game code and stopped with
// "Unexpected identifier 'genizy'". Inside the game, downloads from those
// repos go to GitHub (or the GN 2.0 Server) instead.
// Also game files that are gone from where a game looks for them, but the same
// files are somewhere else (GAME_FILES_MOVED).
const GAME_FILES_MOVED = [
    // UBZone's Bendy (#300044): its UnityLoader.js asks UNBL0CKEDZ0NE/ubassets for the
    // game code, which isn't there (404, "Invalid or unexpected token"). Same Unity
    // build as Bendy and the Ink Machine (#215), so it uses that copy's files.
    ["https://cdn.jsdelivr.net/gh/UNBL0CKEDZ0NE/ubassets@main/bendy/Build/", "https://raw.githubusercontent.com/giorgirick2-gif/game-webports-onawebsite/b3042ae7a56b2ede39ea4b4371b1d0ab3af8828a/bendy/Build/"],
    // Happy Sheepies: every copy of its runner.data on GitHub lost its Windows line
    // endings, so it was 512 bytes short and the game crashed reading its fonts
    ["https://cdn.jsdelivr.net/gh/freebuisness/assets@0723b1b0d9f3baf5c277ad1e1f9b369889f7f66e/351/runner.data", "https://cdn.jsdelivr.net/gh/SCHSwork/GN-originals@e2abc0d5f4cad2ed965eb93934098cdf11e9d8e5/fixes/happy-sheepies/runner.data"]
];
function refusedRepoHook(MAP, SRC, T, MOVED) {
    try {
        var RE = new RegExp(SRC, "i"), J = ["jsdelivr", "fastly", "gcore", "testingcf"];
        var fix = function (u) {
            try {
                if (typeof u !== "string") return u;
                var full = u; try { full = new URL(u, document.baseURI).href; } catch (e) {}
                for (var i = 0; i < MOVED.length; i++) if (full.indexOf(MOVED[i][0]) === 0) return MOVED[i][1] + full.slice(MOVED[i][0].length);
                if (RE.test(u)) return MAP(u, T, J) || u;
            } catch (e) {}
            return u;
        };
        var of = window.fetch;
        if (of) window.fetch = function (u, o) {
            if (typeof u === "string") u = fix(u);
            else if (u && u.url && typeof Request !== "undefined" && u instanceof Request) { var p = fix(u.url); if (p !== u.url) u = new Request(p, u); }
            return of.call(this, u, o);
        };
        var xo = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (m, u) { if (typeof u === "string") arguments[1] = fix(u); return xo.apply(this, arguments); };
        // Scripts the game adds while it runs (Pizza Tower and Andy's Apple Farm add
        // index.js and runner.js once their files are joined): browsers won't run them
        // straight from GitHub, so they run from a local copy
        var d = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
        Object.defineProperty(HTMLScriptElement.prototype, "src", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) {
            var el = this, a = v;
            try { a = fix(new URL(v, document.baseURI).href); } catch (e) {}
            if (!/^https:\/\/raw\.githubusercontent\.com\//.test(a) || el.type === "module") return d.set.call(el, v);
            of(a).then(function (r) { if (!r.ok) throw 0; return r.text(); })
                .then(function (t) { d.set.call(el, URL.createObjectURL(new Blob([t], { type: "text/javascript" }))); })
                .catch(function () { d.set.call(el, v); });
        } });
    } catch (e) {}
}
// ── A game file refused or cut off: get it from the next source ─────────────
// A source can work and still turn one file away: GitHub and jsDelivr limit how
// much one address may download (HTTP 429, "Too Many Requests"), and a whole school
// is one address; a filter can answer with its own block page. Only fetch() of split
// games was tried again, so other games read the error message as if it were their
// file: "Script error." (AdVenture Capitalist), "reading 'buffer'", "Unexpected token
// ':'" (the text "429: Too Many Requests" run as a script). Now downloads and scripts a
// game asks for while it runs are asked again from the other sources, and the game only
// sees the answer that worked. A 404 is left alone (games look for optional files).
// Goes first in the page, so it sees the address the site's other hooks settled on.
// Its scripts are asked for as readable (crossOrigin), so a block page counts as a
// failure instead of being run, and errors say what they are instead of "Script error."
function sourceBackupHook(MAP, REFUSED_SRC, HOST_SRC) {
    try {
        var ALL = ["jsdelivr", "fastly", "gcore", "testingcf", "github", "home"];
        var REFUSED = new RegExp(REFUSED_SRC, "i"), HOST = new RegExp(HOST_SRC), GH = /^https:\/\/raw\.githubusercontent\.com\//;
        var abs = function (u) { try { return new URL(String(u), document.baseURI).href; } catch (e) { return ""; } };
        var bad = function (s) { return s === 403 || s === 429 || s >= 500; };
        // jsDelivr's kept copy of GitHub's "429: Too Many Requests" note (see isKeptError)
        var KEPT = /^429: Too Many Requests/, KEPT_TAG = /"c7-cb5f129f2c99a9e2"/;
        var tiny = function (tag) { var m = /^(?:W\/)?"([0-9a-f]+)-/.exec(tag || ""); return !!m && parseInt(m[1], 16) <= 600; };
        var isDown = function (n) { try { return !!(parent.mirrorDown && parent.mirrorDown.has(n)); } catch (e) { return false; } };
        // The other addresses of a file; sources known to be down go last
        var others = function (u, order) {
            var out = [];
            order.filter(function (n) { return !isDown(n); }).concat(order.filter(isDown)).forEach(function (n) {
                var v = MAP(u, n, ALL);
                if (v && v !== u && out.indexOf(v) < 0 && !REFUSED.test(v)) out.push(v);
            });
            return out;
        };
        // All jsDelivr addresses give the same answer about a file it won't serve
        var skipJ = function (list, from, why) { return /kept|403|not a script/.test(why) && /\.jsdelivr\.net\//.test(from) ? list.filter(function (v) { return !/\.jsdelivr\.net\//.test(v); }) : list; };
        var note = function (u, why, v) { try { console.warn("[GN 2.0] " + u.split("/").pop() + " from " + u.split("/")[2] + " failed (" + why + "), trying " + v.split("/")[2]); } catch (e) {} };

        var of = window.fetch;
        if (of) window.fetch = function (input, init) {
            var self = this, args = arguments, isReq = typeof Request !== "undefined" && input instanceof Request;
            var u = abs(isReq ? input.url : input), method = String((init && init.method) || (isReq && input.method) || "GET").toUpperCase();
            if (method !== "GET" || !HOST.test(u)) return of.apply(self, args);
            var list = null, first = null, at = u;
            var next = function (why, res, err) {
                if (!list) { list = others(u, ALL); first = { res: res, err: err }; }
                list = skipJ(list, at, why);
                var v = window.__gnRetired ? null : list.shift();
                // Nobody has it: the game gets the first answer
                if (!v) { if (first.res) return first.res; throw first.err; }
                note(at, why, v);
                at = v;
                return of.call(self, isReq ? new Request(v, input) : v, init).then(check, failed);
            };
            var check = function (res) {
                if (bad(res.status)) return next("HTTP " + res.status, res);
                if (!tiny(res.headers.get("etag"))) return res;
                return res.clone().text().then(function (t) { return KEPT.test(t) ? next("HTTP 429, kept", res) : res; }, function () { return res; });
            };
            var failed = function (err) { if (err && err.name === "AbortError") throw err; return next("no answer", null, err); };
            return of.apply(self, args).then(check, failed);
        };

        // XMLHttpRequest: the events of a failed try are kept from the game, then the same
        // request is sent again to the next address
        var XP = XMLHttpRequest.prototype, xopen = XP.open, xsend = XP.send, xhead = XP.setRequestHeader, xabort = XP.abort, jobs = new WeakMap();
        XP.open = function (method, url, async) {
            var u = abs(url), again = String(method).toUpperCase() === "GET" && async !== false && HOST.test(u);
            jobs.set(this, again ? { u: u, args: [].slice.call(arguments), heads: [], list: null } : null);
            return xopen.apply(this, arguments);
        };
        XP.setRequestHeader = function (k, v) { var j = jobs.get(this); if (j) j.heads.push([k, v]); return xhead.apply(this, arguments); };
        XP.send = function () { var j = jobs.get(this); if (j) j.sent = true; return xsend.apply(this, arguments); };
        XP.abort = function () { jobs.set(this, null); return xabort.apply(this, arguments); };
        var again = function (x, j) {
            if (jobs.get(x) !== j) return;
            var v = j.list.shift();
            note(j.at || j.u, j.why, v);
            j.args[1] = j.at = v;
            xopen.apply(x, j.args);
            j.heads.forEach(function (h) { xhead.call(x, h[0], h[1]); });
            j.hold = false; j.resent = true;
            xsend.call(x);
        };
        var guard = function (e) {
            var x = this, j = jobs.get(x);
            if (!j || !j.sent) return;
            var t = e.type;
            // The second try's own start isn't news to the game
            if (j.resent && (t === "loadstart" || (t === "readystatechange" && x.readyState === 1))) return e.stopImmediatePropagation();
            if (!j.hold) {
                var why = t === "error" || (t === "readystatechange" && x.readyState === 4 && x.status === 0) ? "no answer" : x.readyState >= 2 && bad(x.status) ? "HTTP " + x.status :
                    x.readyState >= 2 && /\.jsdelivr\.net\//.test(x.responseURL) && KEPT_TAG.test(x.getResponseHeader("etag") || "") ? "HTTP 429, kept" : "";
                if (!why || window.__gnRetired) return;
                j.list = skipJ(j.list || others(j.u, ALL), j.at || j.u, why);
                if (!j.list.length) return;
                j.hold = true; j.why = why;
            }
            e.stopImmediatePropagation();
            if (t === "loadend") setTimeout(function () { again(x, j); }, 0);
        };
        var OX = window.XMLHttpRequest;
        window.XMLHttpRequest = new Proxy(OX, { construct: function (C, a, N) {
            var x = Reflect.construct(C, a, N);
            // First on the list, so they run before anything the game adds. "timeout" and
            // "abort" are the game's own choice: they reach it and end the tries.
            x.addEventListener("timeout", function () { jobs.set(x, null); });
            ["loadstart", "readystatechange", "progress", "error", "load", "loadend"].forEach(function (t) { x.addEventListener(t, guard); });
            return x;
        } });

        // Scripts the game adds while it runs
        var S = HTMLScriptElement.prototype, sd = Object.getOwnPropertyDescriptor(S, "src"), sa = Element.prototype.setAttribute;
        var readable = function (el, v) { try { if (el.crossOrigin === null && el.type !== "module" && HOST.test(abs(v))) el.crossOrigin = "anonymous"; } catch (e) {} };
        Object.defineProperty(S, "src", { configurable: true, enumerable: sd.enumerable, get: sd.get, set: function (v) { readable(this, v); sd.set.call(this, v); } });
        Element.prototype.setAttribute = function (n, v) { if (this instanceof HTMLScriptElement && /^src$/i.test(n)) readable(this, v); return sa.apply(this, arguments); };
        // A script that ran and made no sense may be that kept note, or a filter's block page.
        // Then the game doesn't hear about the error, and the script counts as failed.
        var notes = window.__gnNotScripts = {};
        window.addEventListener("error", function (e) {
            var u = e.filename;
            if (!(e instanceof ErrorEvent) || !/SyntaxError/.test(e.message) || !HOST.test(u)) return;
            if (!(u in notes)) try { var x = new OX(); xopen.call(x, "GET", u, false); xsend.call(x); notes[u] = KEPT.test(x.responseText) || /^\s*<(!doctype|html)/i.test(x.responseText); } catch (err) { notes[u] = true; }
            if (notes[u]) { e.stopImmediatePropagation(); e.preventDefault(); }
        }, true);
        document.addEventListener("load", function (e) {
            var el = e.target;
            if (!(el instanceof HTMLScriptElement) || !notes[el.src] || el.__gnTried || /__gnSF/.test(el.getAttribute("onerror") || "")) return;
            e.stopImmediatePropagation();
            el.dispatchEvent(new Event("error"));
        }, true);
        window.addEventListener("error", function (e) {
            var el = e.target;
            if (!(el instanceof HTMLScriptElement) || el.__gnTried || el.type === "module" || !el.isConnected || window.__gnRetired) return;
            // Scripts written in the page have their own backup (scriptFallbackHook)
            if (/__gnSF/.test(el.getAttribute("onerror") || "")) return;
            var u = el.src;
            if (!HOST.test(u)) return;
            var list = others(u, ["jsdelivr", "fastly", "gcore", "testingcf", "home", "github"]);
            if (!list.length) return;
            el.__gnTried = true;
            e.stopImmediatePropagation();
            // A stand-in runs the copy; the game hears about it on its own script tag
            var at = u, next = function (why) {
                list = skipJ(list, at, why);
                var v = list.shift();
                if (!v) return el.dispatchEvent(new Event("error"));
                note(at, why, v);
                at = v;
                var run = function (src, local) {
                    var s = document.createElement("script");
                    s.__gnTried = true; s.crossOrigin = "anonymous";
                    s.onload = function () { if (notes[src]) { s.remove(); return next("not a script"); } if (local) URL.revokeObjectURL(src); s.remove(); el.dispatchEvent(new Event("load")); };
                    s.onerror = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); s.remove(); next("no answer"); };
                    sd.set.call(s, src);
                    (document.head || document.documentElement).appendChild(s);
                };
                // Browsers won't run scripts straight from GitHub (labeled as plain text)
                if (!GH.test(v)) return run(v);
                of(v).then(function (r) { if (!r.ok) throw 0; return r.blob(); })
                    .then(function (b) { run(URL.createObjectURL(new Blob([b], { type: "text/javascript" })), true); }, function () { next("no answer"); });
            };
            // Really missing (404), or really not a script (ad scripts sent to "null.json"): no
            // use asking everyone
            of(u, { method: "HEAD" }).then(function (r) { if (r.status === 404 || (r.ok && /json/i.test(r.headers.get("content-type") || ""))) { list = []; next(""); } else next("didn't load"); }, function () { next("didn't load"); });
        }, true);
    } catch (e) {}
}
// Where game files come from. All of them allow reading from other sites.
const GAME_FILE_HOST_RE = /^https:\/\/(?:(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/(?:gh|npm)|raw\.githubusercontent\.com|data\.learnresearch\.org\/gh)\//;
function addSourceBackup(html) {
    if (typeof html !== "string") return html;
    const hook = `<script>(${sourceBackupHook.toString()})(${gnMirrorUrl.toString()},${JSON.stringify(JSD_REFUSED_RE.source)},${JSON.stringify(GAME_FILE_HOST_RE.source)});<\/script>`;
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, m => m + hook);
    if (/<!doctype[^>]*>/i.test(html)) return html.replace(/<!doctype[^>]*>/i, m => m + hook);
    return hook + html;
}
// Called on every game page before it's written into the frame
async function adaptGameToMirrors(html) {
    return addSourceBackup(await moveGameToWorkingSource(html));
}
async function moveGameToWorkingSource(html) {
    if (typeof html !== "string") return html;
    html = await avoidRefusedRepos(html);
    html = fixUnityStreamingAssets(html);
    html = fixUnityStarter(html);
    // Links to githack (Smash Karts, AdVenture Capitalist: every file is relative to a
    // githack <base>) are always moved below, since githack isn't used anymore
    const hasRetired = /https?:\/\/raw(?:cdn)?\.githack\.com\//i.test(html);
    html = addScriptFallbacks(html);
    {
        const t = mirrorDown.has("github") && !mirrorDown.has("home") ? "home" : "github";
        const rh = `<script>(${refusedRepoHook.toString()})(${gnMirrorUrl.toString()},${JSON.stringify(JSD_REFUSED_RE.source)},${JSON.stringify(t)},${JSON.stringify(GAME_FILES_MOVED)});<\/script>`;
        if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, m => m + rh);
        else if (/<!doctype[^>]*>/i.test(html)) html = html.replace(/<!doctype[^>]*>/i, m => m + rh);
        else html = rh + html;
    }
    GAME_MIRROR_URL_RE.lastIndex = 0;
    if (!hasRetired && !GH_MIRROR_ORDER.some(m => mirrorDown.has(m))) return html;   // every source works (as far as we know)
    const target = await bestGameMirror();
    const down = [...GH_MIRROR_ORDER.filter(m => mirrorDown.has(m)), ...RETIRED_MIRRORS];
    html = html.replace(GAME_MIRROR_URL_RE, u => gnMirrorUrl(u, target, down));
    // Links just moved to jsDelivr from githack can be to a repo jsDelivr
    // refuses (Make a SuperBoat: genizy/brainrot, "User genizy is blocked"). Those go
    // to the GN 2.0 Server (it sends scripts with the right type, so a loader the game
    // adds later still runs; GitHub's plain-text scripts don't), or GitHub when it's down.
    if (/^(jsdelivr|fastly|gcore|testingcf)$/.test(target)) {
        const t2 = !mirrorDown.has("home") ? "home" : !mirrorDown.has("github") ? "github" : null;
        JSD_REFUSED_RE.lastIndex = 0;
        if (t2) html = html.replace(JSD_REFUSED_RE, u => gnMirrorUrl(u, t2, ["jsdelivr", "fastly", "gcore", "testingcf"]));
    }
    if (target === "github" || /<script\b[^>]*raw\.githubusercontent\.com/i.test(html)) html = await loadGithubScriptsAndStyles(html);
    const hook = `<script>(${gameMirrorHook.toString()})(${gnMirrorUrl.toString()},${JSON.stringify(target)},${JSON.stringify(down)});<\/script>`;
    // Before the site's other hooks, so the link-pinning hook (pinLinksHook) runs first
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, m => m + hook);
    if (/<!doctype[^>]*>/i.test(html)) return html.replace(/<!doctype[^>]*>/i, m => m + hook);
    return hook + html;
}
// Unity games made with the Yandex plugin (PluginYG: Build a Big Army, Camouflage
// and Sniper, Mega Car Jumps, Robot Invasion and about 30 more) start the game from
// two places: when their loader script arrives, and when the Yandex SDK is ready
// (and some after 5 seconds). StartUnityInstance only exists once the loader has
// arrived, but GN 2.0's Yandex stand-in is ready at once, so the SDK side called it
// first: "StartUnityInstance is not a function". In the newer pages (the YG2
// plugin) the loader side leaves the start to the SDK side, so those games never
// started at all. If both sides call it before the first progress update, Unity
// starts twice on one canvas and crashes. Now an early call waits for the loader
// and then starts the game, and the game starts only once.
function fixUnityStarter(html) {
    if (typeof html !== "string" || html.indexOf("StartUnityInstance") < 0) return html;
    return html
        .replace(/\bStartUnityInstance(\s*=\s*function\s*\(\s*\)\s*\{)/g, "StartUnityInstance$1 if (window.__gnUnityStarted) return; window.__gnUnityStarted = true;")
        .replace(/\blet StartUnityInstance;/, "let StartUnityInstance = function __gnWaitForLoader() { if (__gnWaitForLoader.w) return; __gnWaitForLoader.w = setInterval(function () { if (StartUnityInstance !== __gnWaitForLoader) { clearInterval(__gnWaitForLoader.w); StartUnityInstance(); } }, 100); };");
}
// Unity works out its StreamingAssets folder from the page's own address
// (new URL(config.streamingAssetsUrl, document.URL)), not from its <base>. Inside
// GN 2.0's player the page's address is the site's, so a relative "StreamingAssets"
// pointed at learnresearch.org/StreamingAssets/... (404): Fork n Sausage's levels
// never loaded. Made absolute from the page's <base>, where the game's files are.
function fixUnityStreamingAssets(html) {
    const baseHref = (html.match(/<base\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (!baseHref || !/^https?:\/\//i.test(baseHref)) return html;
    return html.replace(/(\bstreamingAssetsUrl\s*[:=]\s*)(["'`])((?![a-z][\w+.-]*:|\/\/)[^"'`$]*)\2/gi, (all, pre, q, val) => {
        try { return pre + q + new URL(val || ".", baseHref).href + q; } catch (e) { return all; }
    });
}
// Runs inside the game page: moves the links the game asks for while it runs,
// and if a source still fails, tries the others and tells the site.
function gameMirrorHook(MAP, T, DOWN) {
    try {
        var ORDER = ["jsdelivr", "fastly", "gcore", "testingcf", "home", "github"];
        var GH = /^https:\/\/raw\.githubusercontent\.com\//;
        var nameOf = function (u) {
            var m = /^https?:\/\/([^\/]+)\//.exec(u || ""); if (!m) return "";
            var h = m[1];
            if (/^(cdn|fastly|gcore|testingcf)\.jsdelivr\.net$/.test(h)) return h.split(".")[0] === "cdn" ? "jsdelivr" : h.split(".")[0];
            return h === "raw.githubusercontent.com" ? "github" : /githack\.com$/.test(h) ? "githack" : h === "data.learnresearch.org" ? "home" : "";
        };
        var map = function (u) { try { return MAP(String(u), T, DOWN); } catch (e) { return u; } };
        var abs = function (u) { try { return new URL(String(u), document.baseURI).href; } catch (e) { return String(u); } };
        var tell = function (n) { try { if (parent && parent.gnMirrorFailed) parent.gnMirrorFailed(n); } catch (e) {} };
        var of = window.fetch;
        if (of) window.fetch = function (u, o) {
            var self = this, s = typeof u === "string" ? u : u instanceof URL ? String(u) : (u && u.url) || "";
            var m = map(s);
            if (m !== s) { if (typeof u === "string" || u instanceof URL) u = m; else { try { u = new Request(m, u); } catch (e) {} } }
            return of.call(self, u, o).catch(function (err) {
                var cur = abs(typeof u === "string" ? u : u instanceof URL ? String(u) : (u && u.url) || ""), n = nameOf(cur);
                if (!n) throw err;
                tell(n);
                var down = DOWN.concat([n]), alts = ORDER.filter(function (t) { return down.indexOf(t) < 0; });
                var next = function (i) {
                    if (i >= alts.length) return Promise.reject(err);
                    var u2 = MAP(cur, alts[i], down);
                    if (u2 === cur) return next(i + 1);
                    return of.call(self, u2, o).catch(function () { tell(alts[i]); down.push(alts[i]); return next(i + 1); });
                };
                return next(0);
            });
        };
        var xo = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (meth, u) { if (typeof u === "string" || u instanceof URL) arguments[1] = map(abs(u)) === abs(u) ? u : map(abs(u)); return xo.apply(this, arguments); };
        // A script from GitHub only runs as a local copy (see loadGithubScriptsAndStyles)
        var viaCopy = function (u, done) {
            of(u).then(function (r) { if (!r.ok) throw 0; return r.text(); })
                .then(function (t) { done(URL.createObjectURL(new Blob([t], { type: "text/javascript" }))); })
                .catch(function () { done(u); });
        };
        var setLink = function (el, v, set) {
            var a = abs(v), m = map(a);
            if (m === a && !GH.test(a)) return set(v);
            if (el instanceof HTMLScriptElement && GH.test(m) && el.type !== "module") return viaCopy(m, set);
            set(m);
        };
        [[window.HTMLScriptElement, "src"], [window.HTMLImageElement, "src"], [window.HTMLMediaElement, "src"], [window.HTMLSourceElement, "src"], [window.HTMLLinkElement, "href"]].forEach(function (x) {
            var C = x[0], k = x[1]; if (!C) return;
            var d = Object.getOwnPropertyDescriptor(C.prototype, k);
            if (!d || !d.set) return;
            Object.defineProperty(C.prototype, k, { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { var el = this; setLink(el, v, function (w) { d.set.call(el, w); }); } });
        });
        var sa = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (n, v) {
            var el = this;
            if (/^(src|href)$/i.test(n) && typeof v === "string" && v.indexOf("data:") !== 0 && v.indexOf("blob:") !== 0) return setLink(el, v, function (w) { sa.call(el, n, w); });
            return sa.apply(el, arguments);
        };
    } catch (e) {}
}
// A game page found a source down while running
window.gnMirrorFailed = function (name) { if (MIRRORS[name]) markMirror(name, false); };
// Small copies of the covers (covers-small/, made by tools/build_small_covers.py).
// Many covers are far bigger than the card they're shown on (some are over
// 10 MB); the copy is the same picture, only scaled down to fit (400 px at
// most). It comes from the site itself, so it also shows on networks that
// block GitHub and jsDelivr. The original stays as the fallback.
let smallCovers = null;
fetch("config/small-covers.json").then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.covers) smallCovers = j.covers; }).catch(() => {});
// Same hash as key_hash() in tools/build_small_covers.py
function smallCoverHash(key) {
    const fnv = (str, h) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, "0"); };
    return fnv(key, 2166136261) + fnv("gn2-cover:" + key, 2166136261);
}
function smallCoverUrl(key) {
    if (!smallCovers) return null;
    const h = smallCoverHash(key), v = smallCovers[h];
    return v ? new URL(`covers-small/${h}.webp?v=${v}`, location.href).href : null;
}
// Cover image URL from the best working source, with the rest kept as fallbacks
function coverSources(cover) {
    if (!cover) return [];
    const gh = typeof parseGhUrl === "function" && parseGhUrl(cover);
    if (gh) {
        const small = smallCoverUrl(`${gh.owner}/${gh.repo}@${gh.ref}/${gh.path}`);
        const list = mirrorUrls(gh.owner, gh.repo, gh.ref, gh.path);
        return small ? [small, ...list] : list;
    }
    if (!cover.includes("{COVER_URL}")) return [cover.replace("{HTML_URL}", htmlURL)];
    const path = cover.replace("{COVER_URL}/", "").replace("{COVER_URL}", "");
    const small = smallCoverUrl("freebuisness/covers@main/" + path);
    const list = mirrorUrls("freebuisness", "covers", "main", path);
    return small ? [small, ...list] : list;
}
function setCoverImage(img, cover, lazy) {
    const list = coverSources(cover);
    // No cover at all (SAS: Zombie Assault 3 from BCHS): the name picture, if the card
    // has one, instead of asking for "undefined"
    if (!list.length) { if (img.dataset.placeholder) { if (lazy) img.dataset.src = img.dataset.placeholder; else img.src = img.dataset.placeholder; } return; }
    // Partner game covers come from Famobi, which doesn't allow CORS image loads
    if (!/^https:\/\/(img\.cdn\.famobi\.com|static\.playgama\.com)\//.test(list[0])) img.crossOrigin = "anonymous";
    img.dataset.fallbacks = JSON.stringify(list.slice(1));
    img.onerror = () => {
        let rest = [];
        try { rest = JSON.parse(img.dataset.fallbacks || "[]"); } catch {}
        suspectMirror(mirrorOf(img.currentSrc || img.src));
        if (!rest.length) {
            img.onerror = null;
            if (img.dataset.placeholder) img.src = img.dataset.placeholder;
            return;
        }
        img.dataset.fallbacks = JSON.stringify(rest.slice(1));
        img.src = rest[0];
    };
    if (lazy) { img.dataset.src = list[0]; img.dataset.cover = cover; } else img.src = list[0];
}
// Simple picture with the game's name, for covers that couldn't be loaded
function coverPlaceholder(name) {
    const esc = String(name || "").replace(/[&<>"']/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="#1f2937"/><text x="150" y="150" fill="#e5e7eb" font-family="sans-serif" font-size="26" font-weight="700" text-anchor="middle" dominant-baseline="middle">${esc.length > 18 ? esc.slice(0, 17) + "…" : esc}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
// The game list: newest copy from any source, or the last one that loaded
const ZONES_CACHE_KEY = "gnmath-cache-zones";
let libraryListState = "loading"; // live | cache | failed (read by the status indicator)
async function loadZoneList(sha) {
    const urls = [];
    if (sha) urls.push(`https://cdn.jsdelivr.net/gh/freebuisness/assets@${sha}/zones.json`);
    for (const u of mirrorUrls("freebuisness", "assets", "main", "zones.json")) urls.push(u + "?t=" + Date.now());
    try {
        const data = await fetchFirst(urls, {
            timeoutMs: 12000,
            validate: async res => {
                const j = await res.json();
                if (!Array.isArray(j) || j.length === 0) throw new Error("bad game list");
                return j;
            }
        });
        gnBackup.put(ZONES_CACHE_KEY, data);
        libraryListState = "live";
        return data;
    } catch (err) {
        let cached = null;
        try { cached = await gnBackup.get(ZONES_CACHE_KEY); } catch {}
        if (cached && Array.isArray(cached.data)) {
            libraryListState = "cache";
            showSourceNotice(`Couldn't reach the game library, so this is the list saved on ${new Date(cached.t).toLocaleDateString()}. Some games may not load until it's back.`);
            return cached.data;
        }
        libraryListState = "failed";
        throw err;
    }
}
function showSourceNotice(text) {
    let el = document.getElementById("sourceNotice");
    if (!el) {
        el = document.createElement("div");
        el.id = "sourceNotice";
        el.setAttribute("role", "status");
        el.style.cssText = "margin:0 0 1.5rem;padding:0.75rem 1rem;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text-muted);font-size:14px;";
        const main = document.querySelector("main");
        if (main) main.prepend(el);
    }
    el.textContent = text;
}

let zones = [];
let popularityData = {};
const popularitySource = {};   // period -> "gn2" (GN 2.0 Server) or "jsdelivr"
const featuredContainer = document.getElementById('featuredZones');
function toTitleCase(str) {
  return str.replace(
    /\w\S*/g,
    text => text.charAt(0).toUpperCase() + text.substring(1).toLowerCase()
  );
}
// Names for the library's own tags in the "Type" filter
const TYPE_LABELS = { port: "Ports", flash: "Flash", emulator: "Emulator", fnf: "FNF mods", nds: "Nintendo DS", dos: "DOS", tools: "Tools", psx: "PlayStation", gba: "Game Boy Advance", nes: "NES", n64: "Nintendo 64", gameboy: "Game Boy", ...GAME_PACKS };
async function listZones() {
    const originalsPromise = typeof loadOriginals === "function" ? loadOriginals() : Promise.resolve([]);
    const partnersPromise = typeof loadPartners === "function" ? loadPartners().catch(() => []) : Promise.resolve([]);
    const ubzonePromise = typeof loadUbzone === "function" ? loadUbzone().catch(() => []) : Promise.resolve([]);
    try {
      // Look up the latest commit SHA so jsDelivr serves a fresh zones.json.
      // sha.txt on raw.githubusercontent.com has no per-IP rate limit, so try it
      // first; the GitHub API allows only 60 calls/hour per IP (a whole school
      // network shares one IP), so it is only a fallback.
      let sha;
      try {
        const shaRes = await fetch("https://raw.githubusercontent.com/freebuisness/xml/refs/heads/main/sha.txt?t="+Date.now());
        if (shaRes.ok) sha = (await shaRes.text()).trim();
      } catch (error) {}
      if (!sha) {
        try {
          const apiRes = await fetch("https://api.github.com/repos/freebuisness/assets/commits?per_page=1");
          if (apiRes.ok) sha = (await apiRes.json())[0]?.sha;
        } catch (error) {}
      }
      if (!(sha && /^[0-9a-f]{7,40}$/i.test(sha))) sha = null;
        const json = await loadZoneList(sha);
        // Drop upstream promo tiles: "[!] ..." entries (Discord, comments, etc.),
        // anything named comments, and anything linking to Discord.
        const pinnedFiles = await pinnedFilesPromise;
        const washedGames = await washedGamesPromise;
        zones = json.filter(z => {
            const name = (z.name || "").trim();
            if (/^\[!\]/.test(name) || /comment|discord/i.test(name) || /discord\.(gg|com)/i.test(z.url || "")) return false;
            // Library games must have a file in the clean pinned version. If the newest
            // list renamed a game's file (e.g. 320-fix2.html → 320-fix3.html), use that
            // game's file from the clean version; games added after it are hidden.
            const file = String(z.url || "").match(/^\{HTML_URL\}\/?(.+)$/);
            if (REPLACED_LIBRARY_GAMES[String(z.id)]) { z.url = REPLACED_LIBRARY_GAMES[String(z.id)]; if (REPLACED_IN_PLAYER.has(String(z.id))) { z.inPlayer = true; z.noSaves = true; } return true; }
            if (file && FIXED_LIBRARY_PAGES[file[1]]) { z.url = "washed:" + FIXED_LIBRARY_PAGES[file[1]]; return true; }
            if (!pinnedFiles || !file || pinnedFiles.has(file[1])) return true;
            // Washed copy of this exact file: use it
            const w = washedGames[String(z.id)];
            if (w && w.file === file[1] && /^washed\/[\w.-]+\.html$/.test(w.path || "")) {
                z.url = "washed:" + w.path; z.washed = true;
                if (w.testing) { z.testing = true; z.testBroken = w.broken || null; testingGames.push(z); return false; }
                return true;
            }
            const alt = pinnedFileForId(pinnedFiles, z.id);
            if (alt) { z.url = "{HTML_URL}/" + alt; return true; }
            newLibraryGames.push({ id: z.id, name, file: file[1], author: z.author || "" });
            return false;
        });
        // Extra washed games that aren't in the library's list (e.g. Drive Mad, from
        // another collection), added like library games
        for (const [id, w] of Object.entries(washedGames)) {
            // "hidden": taken off the site (e.g. inappropriate), kept in the list so it isn't re-added
            if (!w || !w.extra || w.hidden || zones.some(z => String(z.id) === id)) continue;
            // A washed page in washed/, or a page used straight from a repo, locked to a commit
            const url = /^washed\/[\w.-]+\.html$/.test(w.path || "") ? "washed:" + w.path
                : /^gh:[\w.-]+\/[\w.-]+@[0-9a-f]{40}\/[^\s?#]+$/.test(w.url || "") ? w.url : "";
            if (!url) continue;
            zones.push({ id: Number(id), name: String(w.name || "").slice(0, 80), author: String(w.author || ""), authorLink: /^https:\/\//.test(w.source || "") ? w.source : "",
                cover: w.cover || "", url, description: w.description || "", washed: true, featured: w.featured === true, featuredOrder: w.featured === true ? Number(w.featuredOrder) || 0 : null });
        }
        if (typeof notifyNewLibraryGames === "function") notifyNewLibraryGames();
        // Add the GN Originals (open-source games) after the main library. An original
        // marked "libraryDuplicate" in games.json is the same game as one the library
        // already has (checked by hand, not by name), so it's only shown if the library is down.
        const originals = await originalsPromise;
        const libraryIds = new Set(zones.map(z => String(z.id)));
        zones = zones.concat(originals.filter(z => !libraryIds.has(String(z.id)) && !z.libraryDuplicate));
        // Partner games (html5games.com, may have ads) go last; ones the library or
        // GN Originals already have are marked "libraryDuplicate" in their list.
        const partners = await partnersPromise;
        zones = zones.concat(partners.filter(z => !libraryIds.has(String(z.id)) && !z.libraryDuplicate));
        // UBZone games (checked games from the unblockedzone site that weren't here yet)
        zones = zones.concat((await ubzonePromise).filter(z => !libraryIds.has(String(z.id))));
        if (typeof applyJamPreference === "function") zones = applyJamPreference(zones);
        // Show games right away using cached play counts, then refresh them
        const popularityFresh = loadCachedPopularity();
        sortZones();
        // New play counts only change the page when sorting by them or showing them
        if (!popularityFresh) refreshPopularity().then(() => {
            if (/^(popular|trending)/.test(sortOptions.value) || getShowPlayCount()) scheduleFullRefresh();
        });
        try {
        const search = new URLSearchParams(window.location.search);
        const id = search.get('id');
        const embed = window.location.hash.includes("embed");
        if (id) {
            const zone = zones.find(zone => zone.id + '' == id + '');
            if (zone) {
                if (embed) {
                    if (typeof isPartnerZone === "function" && isPartnerZone(zone)) {
                        window.location.replace(partnerPlayUrl(zone));
                    } else if (zone.inPlayer) {
                        window.location.replace(zone.url);
                    } else if (zone.url.startsWith("http")) {
                        window.open(zone.url, "_blank");
                    } else {
                        fetchWithFallback(zone.url).then(html => {
                            document.documentElement.innerHTML = html;
                            document.documentElement.querySelectorAll('script').forEach(oldScript => {
                                const newScript = document.createElement('script');
                                if (oldScript.src) {
                                    newScript.src = oldScript.src;
                                } else {
                                    newScript.textContent = oldScript.textContent;
                                }
                                document.body.appendChild(newScript);
                            });
                        }).catch(() => notify("Couldn't load that game. Try again in a few minutes.", { type: "error" }));
                    }
                }
            }
        }
        // Links from "Copy link to this game" (?play=<id>): open that game once
        let playId = search.get('play');
        if (playId && sameGameMain(playId)) playId = sameGameMain(playId);
        if (playId && !embed) {
            const zone = zones.find(z => String(z.id) === String(playId));
            if (zone && (zone.inPlayer || !String(zone.url || "").startsWith("http"))) setTimeout(() => openZone(zone), 0);
            else if (!zone) notify("That game link is for a game that isn't on the site anymore.");
        }
        // WASM-4 netplay invite links (?netplay=<join code>): open the join page. The code
        // stays in the address while it plays, because the game reads it from there
        // (GN 2.0 writes games into its player, so they see the site's address)
        const netplayCode = search.get('netplay');
        const netplayZone = !embed && !playId && netplayCode && /^[a-z0-9]{4,16}$/i.test(netplayCode) ? zones.find(z => String(z.id) === "100999") : null;
        if (netplayZone) setTimeout(() => openZone(netplayZone), 0);
        if (!embed && !id && !playId && !netplayZone) reopenGameAfterRefresh();
        if (!embed) clearZoneIdFromUrl();
        } catch(error){}
        let alltags = [];
        for (const obj of json) {
            if (Array.isArray(obj.special)) {
                alltags.push(...obj.special);
            }
        }

        alltags = [...new Set(alltags)].filter(t => t !== "originals" && t !== "js13k");
        let filteroption = document.getElementById("filterOptions");
        if (filteroption && filteroption.children.length > 1) {
            while (filteroption.children.length > 1) {
                filteroption.removeChild(filteroption.lastElementChild);
            }
        }
        for (const tag of alltags) {
            const opt = document.createElement("option");
            opt.value = tag;
            opt.textContent = TYPE_LABELS[tag] || toTitleCase(tag);
            filteroption.appendChild(opt);
        }
    } catch (error) {
        console.error(error);
        // The main library is down, but the GN Originals may still work
        const originals = (await originalsPromise).concat(await partnersPromise, await ubzonePromise);
        if (originals.length) {
            zones = typeof applyJamPreference === "function" ? applyJamPreference(originals) : originals;
            sortZones();
            showSourceNotice("Couldn't reach the main game library right now, so only GN Originals are showing. Refresh in a few minutes to try again.");
            reopenGameAfterRefresh();
            return;
        }
        container.textContent = "Couldn't reach the game library from any source. Check your internet connection and refresh the page in a few minutes.";
    }
}
// Play counts come from jsDelivr's download stats for the game library.
// Game files are named like "70.html", "33-ff.html" or "253-update2.html";
// every file for the same game number is added together. Stats are paged
// (100 files per page), so all pages are read, and the result is cached.
const POPULARITY_CACHE_KEY = "gnmath-cache-popularity";
const POPULARITY_CACHE_MS = 3 * 60 * 60 * 1000;
function loadCachedPopularity() {
    try {
        const c = JSON.parse(localStorage.getItem(POPULARITY_CACHE_KEY));
        if (c && c.data) {
            for (const [period, map] of Object.entries(c.data)) popularityData[period] = map;
            if (c.src) Object.assign(popularitySource, c.src);
            return !!c.src && Date.now() - c.t < POPULARITY_CACHE_MS;   // older caches didn't save where the counts came from
        }
    } catch {}
    return false;
}
// Play counts: GN 2.0's own, counted by the GN 2.0 Server (one count per
// person per game per half hour), once it has enough for that period.
// Until then (it started counting in November 2026), or if it can't be
// reached, jsDelivr's numbers, which count every site using the game library.
const OWN_PLAYS_MIN = { day: 100, week: 300, month: 1000, year: 3000 };
async function fetchOwnPopularity(duration) {
    if (typeof HOME_SERVER === "undefined" || (window.gnHomeDownUntil || 0) > Date.now()) return null;
    try {
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(`${HOME_SERVER}/api/plays?period=${duration}`, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
        if (!res.ok) return null;
        const map = await res.json();
        const total = Object.values(map).reduce((a, b) => a + (Number(b) || 0), 0);
        return total >= (OWN_PLAYS_MIN[duration] || 300) ? map : null;
    } catch { return null; }
}
async function fetchPopularity(duration) {
    const own = await fetchOwnPopularity(duration);
    if (own) { popularityData[duration] = own; popularitySource[duration] = "gn2"; return true; }
    popularitySource[duration] = "jsdelivr";
    const map = {};
    const url = p => `https://data.jsdelivr.com/v1/stats/packages/gh/freebuisness/html@main/files?period=${duration}&limit=100&page=${p}`;
    let page = 1, done = false, ok = false;
    while (!done && page <= 20) {
        const batch = [page, page + 1, page + 2, page + 3];
        const results = await Promise.all(batch.map(p => fetch(url(p)).then(r => (r.ok ? r.json() : null)).catch(() => null)));
        for (const data of results) {
            if (!Array.isArray(data) || data.length === 0) { done = true; break; }
            ok = true;
            for (const file of data) {
                const m = typeof file.name === "string" && file.name.match(/^\/(\d+)(?:[-_.][^/]*)?\.html$/);
                if (!m) continue;
                map[m[1]] = (map[m[1]] || 0) + (file.hits?.total ?? 0);
            }
            if (data.length < 100) { done = true; break; }
        }
        page += batch.length;
    }
    if (ok) popularityData[duration] = map;
    else if (!popularityData[duration]) popularityData[duration] = {};
    return ok;
}
async function refreshPopularity() {
    const results = await Promise.all(["year", "month", "week", "day"].map(fetchPopularity));
    tagCardRarity();   // cards drawn before the play counts arrived
    if (typeof renderTop10 === "function") renderTop10();
    if (results.some(Boolean)) {
        try { localStorage.setItem(POPULARITY_CACHE_KEY, JSON.stringify({ t: Date.now(), data: popularityData, src: popularitySource })); } catch {}
    }
}

function sortZones() {
    const sortBy = sortOptions.value;
    if (sortBy === 'name') {
        zones.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'id') {
        zones.sort((a, b) => a.id - b.id);
    } else if (sortBy === 'popular') {
        zones.sort((a, b) => ((popularityData['year']?.[b.id]) ?? 0) - ((popularityData['year']?.[a.id]) ?? 0));
    } else if (sortBy === 'trendingMonth') {
        zones.sort((a, b) => ((popularityData['month']?.[b.id]) ?? 0) - ((popularityData['month']?.[a.id]) ?? 0));
    } else if (sortBy === 'trendingWeek') {
        zones.sort((a, b) => ((popularityData['week']?.[b.id]) ?? 0) - ((popularityData['week']?.[a.id]) ?? 0));
    } else if (sortBy === 'trendingDay') {
        zones.sort((a, b) => ((popularityData['day']?.[b.id]) ?? 0) - ((popularityData['day']?.[a.id]) ?? 0));
    } else if (sortBy === 'newest') {
        // The day each game was added (config/added-dates.json), newest first
        if (typeof compareAdded === "function") zones.sort(compareAdded);
        else zones.sort((a, b) => Number(b.id) - Number(a.id));
    } else if (sortBy === 'topRated') {
        // library.js (ratings, play time) loads after this file; until it has,
        // these sorts fall back to A to Z and library.js sorts again when it loads
        const score = typeof ratingScore === "function" ? ratingScore : () => 0;
        zones.sort((a, b) => score(b.id) - score(a.id) || a.name.localeCompare(b.name));
    } else if (sortBy === 'myPlaytime') {
        const time = typeof getPlaytime === "function" ? getPlaytime : () => 0;
        zones.sort((a, b) => time(b.id) - time(a.id) || a.name.localeCompare(b.name));
    }
    zones.sort((a, b) => (a.id === -1 ? -1 : b.id === -1 ? 1 : 0));
    if (featuredContainer.innerHTML === "") {
        // Newly added games marked featured (washed list) go first
        // Picked new games first (in their set order), then other newly added ones, then the library's
        const rank = z => z.washed && z.featuredOrder != null ? z.featuredOrder : z.washed ? 1000 : 2000;
        const featured = zones.filter(z => z.featured).sort((a, b) => rank(a) - rank(b));
        displayFeaturedZones(featured);
    }
    applyFilters();
    // A saved "Sort games by" choice runs this before library.js has loaded; calling
    // renderPersonalRows then threw, which stopped the rest of this file and left
    // the home page empty. library.js draws these rows itself when it loads.
    if (typeof renderPersonalRows === "function") renderPersonalRows();
    if (typeof updateFilterCounts === "function") updateFilterCounts();
}

// Rarity from real play counts (this year), used by the Trading cards style:
// top 2% of played games are legendary, next 8% epic, next 20% rare, the rest common.
let rarityCache = null, raritySource = null;
function zoneRarity(id) {
    const plays = popularityData["year"];
    if (!plays) return "common";
    if (raritySource !== plays) {
        raritySource = plays;
        const counts = Object.values(plays).filter(n => n > 0).sort((a, b) => b - a);
        const at = f => counts[Math.max(0, Math.floor(counts.length * f) - 1)] ?? Infinity;
        rarityCache = counts.length ? { legendary: at(.02), epic: at(.10), rare: at(.30) } : null;
    }
    const n = plays[id] || 0;
    if (!rarityCache || n <= 0) return "common";
    return n >= rarityCache.legendary ? "legendary" : n >= rarityCache.epic ? "epic" : n >= rarityCache.rare ? "rare" : "common";
}
function tagCardRarity() {
    document.querySelectorAll(".zone-item[data-id]").forEach(c => { c.dataset.rarity = zoneRarity(c.dataset.id); });
}

function createZoneCard(file) {
    const zoneItem = document.createElement("div");
    zoneItem.className = "zone-item";
    zoneItem.dataset.id = file.id;
    zoneItem.dataset.rarity = zoneRarity(file.id);
    // short vending-machine code (row letter + number) for the Vending machine style
    { const n = Math.abs(parseInt(file.id, 10) || 0); zoneItem.dataset.slot = "ABCDEFGH"[n % 8] + (10 + (Math.floor(n / 8) % 90)); }
    zoneItem.onclick = () => openZone(file);
    // Mouse resting on a card: start loading that game so it opens faster
    let hoverTimer = null;
    zoneItem.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") hoverTimer = setTimeout(() => prefetchZone(file), 150); });
    zoneItem.addEventListener("pointerleave", () => clearTimeout(hoverTimer));

    const img = document.createElement("img");
    if ((typeof isPartnerZone === "function" && isPartnerZone(file)) || !file.cover) img.dataset.placeholder = coverPlaceholder(file.name);
    setCoverImage(img, file.cover, true);
    img.alt = file.name;
    img.loading = "lazy";
    img.className = "lazy-zone-img";
    zoneItem.appendChild(img);

    const button = document.createElement("button");
    button.textContent = file.name;
    button.onclick = (event) => {
        event.stopPropagation();
        openZone(file);
    };
    zoneItem.appendChild(button);

    // Favorite star
    const fav = document.createElement("button");
    // library.js (favorites) can load after the first cards are made (the Featured
    // row on a fast load threw "isFavorite is not defined" and stayed empty)
    const favOn = typeof isFavorite === "function" && isFavorite(file.id);
    fav.className = "card-fav" + (favOn ? " on" : "");
    fav.textContent = favOn ? "★" : "☆";
    fav.title = favOn ? "Remove from favorites" : "Add to favorites";
    fav.setAttribute("aria-label", fav.title);
    fav.onclick = (event) => { event.stopPropagation(); toggleFavorite(file.id); };
    zoneItem.prepend(fav);

    // Badges: NEW for recently added games, warning for games many people reported broken
    // Like isFavorite above: cards made before library.js loads get their badges
    // when library.js redraws them
    const libReady = typeof getZoneStats === "function";
    const stats = libReady ? getZoneStats(file.id) : { up: 0, down: 0, reports: 0, v: {}, r: {} };
    const badges = document.createElement("div");
    badges.className = "card-badges";
    if (libReady && isNewZone(file.id)) {
        const nb = document.createElement("div");
        nb.className = "card-new";
        nb.textContent = "NEW";
        const when = typeof addedDayLabel === "function" ? addedDayLabel(file) : "";
        nb.title = when ? `Added ${when}` : "Recently added";
        badges.appendChild(nb);
    }
    if (libReady && isFlaggedBroken(stats)) {
        const flag = document.createElement("div");
        flag.className = "card-flag";
        if (stats.reports >= BROKEN_FLAG_THRESHOLD) {
            flag.innerHTML = `${gnIcon("warning")} ${stats.reports} broken reports`;
            flag.title = `${stats.reports} people reported this game as broken in the last ${BROKEN_REPORT_DAYS} days. It may not load.`;
        } else {
            flag.innerHTML = `${gnIcon("warning")} Reported broken`;
            flag.title = "A site moderator reported this game as broken. It may not load.";
        }
        badges.appendChild(flag);
    } else if (typeof autoBrokenBadge === "function") {
        // The GN 2.0 Server saw this game fail for many players (home-server.js)
        const auto = autoBrokenBadge(file.id);
        if (auto) badges.appendChild(auto);
    }
    // Partner games (html5games.com) may show their publisher's ads, so say so up front
    if (typeof isPartnerZone === "function" && isPartnerZone(file)) {
        zoneItem.classList.add("is-partner");
        badges.classList.add("has-ad");
        badges.prepend(makeAdBadge());
    }
    // People playing it right now (live.js)
    const liveN = typeof liveCount === "function" ? liveCount(file.id) : 0;
    if (liveN) {
        const lb = document.createElement("div");
        lb.className = "card-live";
        lb.textContent = liveBadgeText(liveN);
        lb.title = `${liveN} ${liveN === 1 ? "person is" : "people are"} playing this right now`;
        badges.prepend(lb);
    }
    // Multiplayer games (Multiplayer tab): a small green players icon at the top
    if (typeof isMultiplayerZone === "function" && isMultiplayerZone(file)) {
        const mp = document.createElement("div");
        mp.className = "card-mp";
        mp.title = "Multiplayer: play online with friends";
        mp.setAttribute("aria-label", "Multiplayer");
        mp.innerHTML = typeof gnIcon === "function" ? gnIcon("players") : "";
        badges.prepend(mp);
    }
    if (badges.childElementCount) zoneItem.appendChild(badges);

    // Your play time + community rating
    const metaParts = [];
    const played = libReady ? getPlaytime(file.id) : 0;
    if (played >= 60) metaParts.push(["timer", formatPlaytime(played)]);
    const votes = stats.up + stats.down;
    // (library.js, which sets it, can still be on its way when the game list is already here)
    if (votes >= (typeof MIN_VOTES_TO_SHOW !== "undefined" ? MIN_VOTES_TO_SHOW : 3)) metaParts.push(["thumbUp", `${Math.round(stats.up / votes * 100)}%`]);
    // Download size, for big games (game-extras.js)
    const sizeText = typeof gameSizeCardText === "function" ? gameSizeCardText(file) : "";
    if (sizeText) metaParts.push(["download", sizeText]);
    if (cardCached("showPlays", getShowPlayCount)) {
        const plays = (popularityData['year']?.[file.id]) ?? 0;
        if (plays > 0) metaParts.push(`${compactNumber.format(plays)} plays`);
    }
    if (metaParts.length) {
        const meta = document.createElement("div");
        meta.className = "card-meta";
        metaParts.forEach(t => { const span = document.createElement("span"); if (Array.isArray(t)) span.append(gnIconEl(t[0]), " " + t[1]); else span.textContent = t; meta.appendChild(span); });
        zoneItem.appendChild(meta);
    }

    return zoneItem;
}

// One shared watcher for every card picture. Each redraw used to make a new one
// and never stop the old ones, so they piled up and kept every old card in memory.
let lazyImageObserver = null;
function getLazyImageObserver() {
    if (!lazyImageObserver) {
        lazyImageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting && !zoneViewer.hidden) {
                    const img = entry.target;
                    // Worked out again now, in case the small-cover list arrived after the card was made
                    if (img.dataset.cover) setCoverImage(img, img.dataset.cover, false); else img.src = img.dataset.src;
                    img.classList.remove("lazy-zone-img");
                    observer.unobserve(img);
                }
            });
        }, { rootMargin: "100px", threshold: 0.1 });
    }
    return lazyImageObserver;
}
function observeLazyImages(imgs) {
    const observer = getLazyImageObserver();
    imgs.forEach(img => observer.observe(img));
}
function observeLazyZoneImages(selector) {
    observeLazyImages(document.querySelectorAll(selector));
}
// Empty a card area, letting go of the pictures it was watching
function clearCards(el) {
    if (!el) return;
    if (lazyImageObserver) el.querySelectorAll("img.lazy-zone-img").forEach(img => lazyImageObserver.unobserve(img));
    el.innerHTML = "";
}

function setSectionTitle(el, title, count) {
    if (!el) return;
    el.textContent = title;
    if (typeof count === "number") {
        const c = document.createElement("span");
        c.className = "section-count";
        c.textContent = count;
        el.appendChild(c);
    }
}

function displayFeaturedZones(featuredZones) {
    clearCards(featuredContainer);
    const visibleFeaturedZones = featuredZones.filter(file => !isZoneDisabled(file.id));
    visibleFeaturedZones.forEach((file, i) => {
        const card = createZoneCard(file);
        card.style.setProperty("--i", i);   // stagger for the ripple-in animation
        featuredContainer.appendChild(card);
    });
    if (featuredContainer.innerHTML === "") {
        featuredContainer.textContent = "No featured games right now.";
    } else {
        setSectionTitle(document.getElementById("allZonesSummary"), "Featured", visibleFeaturedZones.length);
    }

    observeLazyZoneImages('#featuredZones img.lazy-zone-img');
    if (typeof renderOriginalsShelf === "function") renderOriginalsShelf();
    if (typeof renderMultiplayerShelf === "function") renderMultiplayerShelf();
}
// All games is drawn in pieces: the first screenful right away, then more only as
// you scroll toward the end of the list. Keeping the page small (instead of all
// ~2,000 cards at once) makes hovering, scrolling and animated styles much
// smoother on slow computers. renderAllZones() builds the rest at once, for the
// scroll-to-bottom button and the browser's find (Ctrl+F). A newer draw cancels an older one.
const FIRST_CARD_BATCH = 48;
const MORE_CARD_BATCH = 40;
let zonesDrawId = 0;
let zonesRest = null;          // the cards not built yet: { list, next, add }
let zonesSentinel = null, zonesSentinelObserver = null;
function zonesSentinelEl() {
    if (zonesSentinel) return zonesSentinel;
    zonesSentinel = document.createElement("div");
    zonesSentinel.id = "zonesMore";
    zonesSentinel.setAttribute("aria-hidden", "true");
    container.after(zonesSentinel);
    if ("IntersectionObserver" in window) {
        // start building the next batch well before you reach the end
        zonesSentinelObserver = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) renderMoreZones();
        }, { rootMargin: "0px 0px 1600px 0px" });
        zonesSentinelObserver.observe(zonesSentinel);
    }
    return zonesSentinel;
}
function renderMoreZones(count = MORE_CARD_BATCH) {
    const rest = zonesRest;
    if (!rest || rest.next >= rest.list.length) return;
    rest.add(count);
    if (rest.next >= rest.list.length) { zonesRest = null; zonesSentinelEl().hidden = true; }
    else {
        // still on screen after this batch (tall window or a fast scroll): keep going
        requestAnimationFrame(() => {
            if (zonesRest !== rest || !zonesSentinel) return;
            const r = zonesSentinel.getBoundingClientRect();
            if (r.top < innerHeight + 1600 && r.bottom > -1600) renderMoreZones();
        });
    }
}
function renderAllZones() { if (zonesRest) renderMoreZones(Infinity); }
window.renderAllZones = renderAllZones;
function displayZones(zones) {
    const drawId = ++zonesDrawId;
    zonesRest = null;
    clearCards(container);
    const sentinel = zonesSentinelEl();
    sentinel.hidden = true;
    const visibleZones = zones.filter(file => !isZoneDisabled(file.id));
    if (!visibleZones.length) {
        container.textContent = "No games found.";
        return;
    }
    setSectionTitle(document.getElementById("allSummary"), "All games", visibleZones.length);

    const rest = { list: visibleZones, next: 0 };
    rest.add = count => withCardCache(() => {
        if (drawId !== zonesDrawId) return;
        const frag = document.createDocumentFragment();
        const imgs = [];
        const stop = Math.min(visibleZones.length, rest.next + count);
        while (rest.next < stop) {
            const card = createZoneCard(visibleZones[rest.next]);
            card.style.setProperty("--i", rest.next++);   // stagger for the ripple-in animation
            const img = card.querySelector("img.lazy-zone-img");
            if (img) imgs.push(img);
            frag.appendChild(card);
        }
        container.appendChild(frag);
        observeLazyImages(imgs);
    });
    rest.add(FIRST_CARD_BATCH);
    if (rest.next < visibleZones.length) {
        zonesRest = rest;
        sentinel.hidden = false;
        // if the first batch doesn't fill the window, the observer fires right away
        if (!zonesSentinelObserver) renderAllZones();
    }
}
// The browser's find (Ctrl+F / Cmd+F) can only find games that are on the page
document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "f" || e.key === "F")) renderAllZones();
}, true);

// ── Search ──────────────────────────────────────────────────────────────────
// Search and the tag filter work together. Matching ignores case, accents and
// punctuation, and tolerates small typos ("geomtry dash", "minecarft").
function normText(t) {
    return String(t ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, " ").trim();
}
// Levenshtein distance, giving up early once it exceeds max
function editDistanceWithin(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let rowMin = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            // swapped neighbours count as one typo ("geomtery" -> "geometry")
            if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
            cur.push(v);
            rowMin = Math.min(rowMin, v);
        }
        if (rowMin > max) return max + 1;
        prev2 = prev;
        prev = cur;
    }
    return prev[b.length];
}
function tokenScore(token, words, extraWords) {
    let best = 0;
    const allowed = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;
    for (const w of words) {
        if (w === token) return 12;
        if (w.startsWith(token)) best = Math.max(best, 10);
        else if (token.length >= 2 && w.includes(token)) best = Math.max(best, 7);
        else if (allowed) {
            if (editDistanceWithin(token, w, allowed) <= allowed) best = Math.max(best, 6);
            else if (w.length > token.length && editDistanceWithin(token, w.slice(0, token.length), allowed) <= allowed) best = Math.max(best, 5);
        }
    }
    if (!best) for (const w of extraWords) {
        if (w === token || (token.length >= 3 && w.startsWith(token))) best = Math.max(best, 4);
    }
    return best;
}
// Each game's name and tags, ready to compare: worked out once, not on every key
// (with 3,000+ games that was most of the wait on a Chromebook)
const searchWords = new WeakMap();
function zoneSearchWords(zone) {
    let w = searchWords.get(zone);
    if (!w || w.from !== zone.name) {
        const name = normText(String(zone.name ?? "").replace(/['’]/g, "")), words = name.split(" ");
        w = { from: zone.name, name, words, joined: name.replace(/ /g, ""), initials: words.map(x => x[0] || "").join(""),
            extra: normText([zone.author, ...(zone.special || [])].join(" ")).split(" ").filter(Boolean) };
        searchWords.set(zone, w);
    }
    return w;
}
function searchScore(zone, query, tokens) {
    const { name, words, initials, extra, joined } = zoneSearchWords(zone);
    let score = 0;
    if (name === query) score += 100;
    else if (name.startsWith(query)) score += 60;
    else if (name.includes(query)) score += 40;
    else if (joined.includes(query.replace(/ /g, ""))) score += 35;
    let tokenTotal = 0;
    for (const t of tokens) {
        let ts = tokenScore(t, words, extra);
        // Abbreviations: "fnaf" -> Five Nights At Freddys, "botw", "gta"
        if (!ts && t.length >= 2 && /[a-z]/.test(t) && initials.startsWith(t)) ts = 8;
        if (!ts && score < 35) return 0;   // every word you typed has to match something
        tokenTotal += ts;
    }
    return score + tokenTotal;
}
const NEW_GAME_QUERIES = new Set(["new", "new games", "new game", "newest", "latest", "latest games", "recent", "recently added", "whats new", "what s new", "new stuff"]);
function applyFilters() {
    if (!Array.isArray(zones)) return;
    const query = normText(searchBar.value);
    const tag = typeof filterOptions !== "undefined" ? filterOptions.value : "none";
    let list = zones;
    if (tag && tag !== "none") list = list.filter(zone => zone.special?.includes(tag));
    const extra = typeof gameMatchesExtraFilters === "function" && typeof extraFiltersActive === "function" && extraFiltersActive();
    if (extra) list = list.filter(gameMatchesExtraFilters);
    // Typing "new" (or "new games", "recently added", "latest"…) lists the newest games
    const newSearch = NEW_GAME_QUERIES.has(query) && typeof isAddedWithinDays === "function";
    const show = document.getElementById("showOptions")?.value;
    if (newSearch) {
        const tokens = query.split(" ");
        const recent = list.filter(z => isAddedWithinDays(z, 14)).sort(compareAdded);
        const recentIds = new Set(recent.map(z => z.id));
        // …then games that really have "new" in their name
        list = recent.concat(list.filter(z => !recentIds.has(z.id) && searchScore(z, query, tokens) > 0));
    } else if (!query && (show === "new7" || show === "new14") && sortOptions.value === "name" && typeof compareAdded === "function") {
        list = list.slice().sort(compareAdded);   // New filter: newest first unless another sort was picked
    } else if (query) {
        const tokens = query.split(" ");
        list = list.map(zone => [zone, searchScore(zone, query, tokens)])
            .filter(([, sc]) => sc > 0)
            .sort((a, b) => b[1] - a[1])          // stable: equal scores keep the chosen sort order
            .map(([zone]) => zone);
    }
    // Searching or filtering: the home rows step aside so the results come first
    const homeTabs = document.getElementById("homeTabs");
    if (homeTabs) homeTabs.hidden = !!(query || (tag && tag !== "none") || extra);
    displayZones(list);
    const summary = document.getElementById("allSummary");
    if (newSearch && summary) setSectionTitle(summary, "New games (last 2 weeks)", list.filter(z => !isZoneDisabled(z.id)).length);
    else if (query && summary) setSectionTitle(summary, `Results for "${searchBar.value.trim()}"`, list.filter(z => !isZoneDisabled(z.id)).length);
    if (!query && extra && summary) setSectionTitle(summary, "Filtered games", list.filter(z => !isZoneDisabled(z.id)).length);
    // Nothing to show: close matches and "Ask for this game" (js/browse.js)
    if (query && !newSearch && !list.some(z => !isZoneDisabled(z.id))) {
        if (typeof gnEmptySearch === "function") gnEmptySearch(container, searchBar.value.trim().slice(0, 60), query, !!(extra || (tag && tag !== "none")));
        else container.textContent = `No games match "${searchBar.value.trim()}".`;
    }
    else if (!list.length && (extra || (tag && tag !== "none"))) container.textContent = "No games match these filters. Try Reset in the Sort & filter menu.";
    if (typeof updateFilterDot === "function") updateFilterDot();
    if (typeof drawGenreChips === "function") drawGenreChips();
}
// Kept for the existing oninput/onchange handlers
function filterZones2() { applyFilters(); }
function filterZones() { applyFilters(); }

// ── Ad removal for game files ───────────────────────────────────────────────
// The upstream game files carry a scrambled ad loader (cdn.r9x.in) that pops up
// a fake "Download" ad pushing a browser-hijacker extension, plus an anti-adblock
// trap that wipes the page if its ad box is removed. We strip the loader before
// the game runs (so the trap never starts) and block known ad hosts as a backup.
const AD_HOST_PATTERN = "(^|\\.)(googletagmanager\\.com|google-analytics\\.com|analytics\\.google\\.com|r9x\\.in|googlesyndication\\.com|doubleclick\\.net|adnxs\\.com|adsterra\\.com|highperformanceformat\\.com|effectivegatecpm\\.com|profitableratecpm\\.com|propellerads\\.com|popads\\.net|a-ads\\.com|mc\\.yandex\\.ru|yandex\\.ru|yandex\\.net|igroutka\\.ru|id\\.net|playtomic\\.com|stats\\.unity3d\\.com|cloud\\.unity3d\\.com|unblockedgamesroblox\\.weebly\\.com|gamemonetize\\.com|gamedistribution\\.com|cpmstar\\.com|adinplay\\.com|api\\.adinplay\\.com|imasdk\\.googleapis\\.com|poki\\.io|poki-gdn\\.com|crazygames\\.com|improvedigital\\.com|prebid\\.org|clarity\\.ms|hotjar\\.com|statcounter\\.com|histats\\.com|cloudflareinsights\\.com|a\\.poki\\.com|poki-cdn\\.com|amazon-adsystem\\.com|gameanalytics\\.com|ad4game\\.com|getclicky\\.com|arc\\.io|mochibot\\.com|mochiads\\.com|cpmstar\\.com|ngads\\.com|gamemonkey\\.org|azerioncircle\\.com|improvedigital\\.com|headerlift\\.com)$";

function isObfuscatedAdScript(code) {
    if (/r9x\.in/i.test(code)) return true;
    // javascript-obfuscator output: huge runs of parseInt(0x..) arithmetic plus
    // its anti-debug/self-defend markers. Real game code here never looks like this.
    const hexCalls = (code.match(/parseInt\(0x/g) || []).length;
    const markers = /\(\(\(\.\+\)\+\)\+\)\+\$|randomUUID|new TextDecoder|\.constructor\("return this"\)/.test(code);
    return hexCalls >= 25 && markers;
}

// Markers of the malicious script found in the game library on Oct 11, 2026.
// A game file containing them is never run.
const BAD_GAME_MARKERS = [/data-r=["']c7a94e["']/i, /xa0f20fba9693cbb2c66516f1/, /__gnGameAd/];
function isKnownBadGame(html) { return typeof html === "string" && BAD_GAME_MARKERS.some(re => re.test(html)); }
// Some Unity games are split into parts (Build.data.part1, .part2…) that the
// page downloads and joins with mergeFiles(). A few pages (e.g. SpiderDoll)
// join them and then ignore the result, telling Unity to load "Build.data",
// which doesn't exist, so the game never starts. Point Unity at the joined
// files instead.
// ── Split-file guard (runs inside game pages) ───────────────────────────────
// Big games come in pieces (Build.data.part1, .part2…) that they download, join
// and often save in the browser. A piece cut off mid-download used to make a
// broken joined file, and games that saved it failed on every load after.
// config/part-sizes.json (tools/build_part_sizes.py) has every piece's size;
// the pieces for one page are passed in as SIZES. This re-downloads short
// pieces, and stops a short joined file from being saved or used.
function partGuardHook(SIZES, BIG) {
    BIG = BIG || {};
    var ALIASES = ["latest", "HEAD", "main", "master"];
    function where(url) {
        var u; try { u = new URL(url, document.baseURI); } catch (e) { return null; }
        var m = null, h = u.hostname;
        if (/(^|\.)jsdelivr\.net$/.test(h)) m = u.pathname.match(/^\/gh\/([^\/]+)\/([^\/@]+)(?:@([^\/]+))?\/(.*)$/);
        else if (/githubusercontent\.com$|githack\.com$/.test(h)) m = u.pathname.match(/^\/([^\/]+)\/([^\/]+)\/([^\/]+)\/(.*)$/);
        if (!m) return null;
        var path; try { path = decodeURIComponent(m[4]); } catch (e) { path = m[4]; }
        return { repo: m[1] + "/" + m[2], ref: m[3] || "latest", path: path };
    }
    // Locked to an exact commit: the file can never change, so a wrong size is always a bad download
    function locked(url) { var w = where(url); return !!(w && /^[0-9a-f]{40}$/i.test(w.ref)); }
    function sizeOf(url) {
        var w = where(url); if (!w) return null;
        var refs = [w.ref].concat(ALIASES.indexOf(w.ref) >= 0 ? ALIASES : []);
        for (var i = 0; i < refs.length; i++) {
            var list = SIZES[w.repo + "@" + refs[i]];
            if (list && list[w.path] != null) return list[w.path];
        }
        return null;
    }
    // Joined files: "Build/X.data" = all of its pieces added up
    var joined = {};
    for (var k in SIZES) for (var p in SIZES[k]) {
        var base = p.replace(/\.part\d+$/, "");
        joined[base] = (joined[base] || 0) + SIZES[k][p];
    }
    function joinedSize(key) {
        var s = typeof key === "string" ? key : (key && key.url) || String(key);
        s = s.split("?")[0]; try { s = decodeURIComponent(s); } catch (e) {}
        var name = s.split("/").pop(), found = null;
        for (var b in joined) {
            if (b === s || b.split("/").pop() === name) {
                if (found !== null && found !== joined[b]) return null;  // same name, different sizes: can't tell
                found = joined[b];
            }
        }
        return found;
    }
    var note = function (m) { try { console.warn("[GN 2.0] " + m); } catch (e) {} };

    // All pieces of the file this piece belongs to (X.data.part3 → X.data.part1…N),
    // added up, sent once per file to the loading bar (loading-bar.js)
    var toldPieces = {};
    function tellPieceTotal(url) {
        try {
            var w = where(url); if (!w) return;
            var base = w.path.replace(/\.part\d+$/, "");
            var refs = [w.ref].concat(ALIASES.indexOf(w.ref) >= 0 ? ALIASES : []), list = null;
            for (var i = 0; i < refs.length && !list; i++) list = SIZES[w.repo + "@" + refs[i]] || null;
            if (!list) return;
            var total = 0, count = 0;
            for (var p in list) if (p.replace(/\.part\d+$/, "") === base && /\.part\d+$/.test(p)) { total += list[p]; count++; }
            var key = base.split("/").pop().toLowerCase();
            if (!total || toldPieces[key]) return;
            toldPieces[key] = true;
            if (window.parent && window.parent !== window && window.parent.__gnmathLoadProgress) window.parent.__gnmathLoadProgress({ t: "pieces", key: key, bytes: total, count: count });
        } catch (e) {}
    }

    // Files over jsDelivr's 20 MB limit (it won't serve them): get them from GitHub,
    // or the GN 2.0 Server (which also serves scripts with the right type)
    function bigAlt(url, forScript) {
        var w = where(url);
        if (!w || !/jsdelivr\.net$/.test(new URL(url, document.baseURI).hostname)) return null;
        var refs = [w.ref].concat(ALIASES.indexOf(w.ref) >= 0 ? ALIASES : []), hit = false;
        for (var i = 0; i < refs.length && !hit; i++) { var l = BIG[w.repo + "@" + refs[i]]; if (l && l.indexOf(w.path) >= 0) hit = true; }
        if (!hit) return null;
        var ref = ALIASES.indexOf(w.ref) >= 0 ? "HEAD" : w.ref, path = w.path.split("/").map(encodeURIComponent).join("/");
        var down = function (n) { try { return !!(window.parent.mirrorDown && window.parent.mirrorDown.has(n)); } catch (e) { return false; } };
        // The GN 2.0 Server copies big files from GitHub too, with the right type for
        // scripts (AdVenture Capitalist's 32 MB webgl.js); GitHub labels them as text
        var home = "https://data.learnresearch.org/gh/" + w.repo + "@" + (ref === "HEAD" ? "latest" : ref) + "/" + path;
        if (forScript) return forScript === "github" ? (down("home") && !down("github") ? "https://raw.githubusercontent.com/" + w.repo + "/" + ref + "/" + path : null) : home;
        return !down("github") ? "https://raw.githubusercontent.com/" + w.repo + "/" + ref + "/" + path : home;
    }
    // A big script where the GN 2.0 Server is blocked too: downloaded from GitHub and run
    // from a local copy (AdVenture Capitalist crashed there: jsDelivr's backups answer
    // "File size exceeded" as if it were the script)
    function bigCopy(v, set) {
        var gh = bigAlt(String(v), "github"); if (!gh) return false;
        fetch(gh).then(function (r) { if (!r.ok) throw 0; return r.text(); })
            .then(function (t) { set(URL.createObjectURL(new Blob([t], { type: "text/javascript" }))); })
            .catch(function () { set(bigAlt(String(v), true)); });
        return true;
    }
    try {
        var xo = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (m, url) {
            var alt = bigAlt(String(url));
            if (alt) { arguments[1] = alt; note("Big file from GitHub: " + String(url).split("/").pop()); }
            return xo.apply(this, arguments);
        };
        var SD = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
        if (SD && SD.set) Object.defineProperty(HTMLScriptElement.prototype, "src", { configurable: true, enumerable: SD.enumerable, get: SD.get,
            set: function (v) { var el = this; if (bigCopy(v, function (u) { SD.set.call(el, u); })) return; var alt = bigAlt(String(v), true); SD.set.call(this, alt || v); } });
        var sa = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (n, v) {
            if (this instanceof HTMLScriptElement && /^src$/i.test(n)) { var el = this; if (bigCopy(v, function (u) { sa.call(el, n, u); })) return; var alt = bigAlt(String(v), true); if (alt) v = alt; }
            return sa.call(this, n, v);
        };
    } catch (e) {}

    var origFetch = window.fetch;
    if (origFetch) window.fetch = function (input, init) {
        var url = typeof input === "string" ? input : (input && input.url) || String(input);
        var alt = bigAlt(url);
        if (alt) {
            note("Big file from GitHub: " + url.split("/").pop());
            arguments[0] = typeof input === "string" || !(input instanceof Request) ? alt : new Request(alt, input);
            input = arguments[0]; url = alt;
        }
        var method = (init && init.method) || (input && input.method) || "GET";
        if (String(method).toUpperCase() !== "GET") return origFetch.apply(this, arguments);
        // Pieces (.part1…) get their size checked too. Any other game file from jsDelivr/GitHub
        // is only downloaded again when the server refused it or broke (jsDelivr now and then
        // answers 403 on big repos: Garten of Banban's clay-windows.ucas.10)
        var isPart = /\.part\d+(\?|#|$)/.test(url);
        // Tell the loading bar how big the whole joined file is (every piece added
        // up), so its % covers all pieces from the start instead of one at a time
        if (isPart) tellPieceTotal(url);
        if (!isPart && !where(url)) return origFetch.apply(this, arguments);
        var want = sizeOf(url), fixed = locked(url), self = this, first = arguments, seen = {};
        // Where to get the piece on each try: where the game asked, then GitHub, then the
        // GN 2.0 Server. Schools share one IP, so GitHub can refuse them (403/429):
        // Fleeing the Complex and Isaac then never loaded without another source.
        var w = where(url), tries = [url];
        if (w) {
            var ghRef = ALIASES.indexOf(w.ref) >= 0 ? "HEAD" : w.ref, enc = w.path.split("/").map(encodeURIComponent).join("/");
            var isDown = function (n) { try { return !!(window.parent.mirrorDown && window.parent.mirrorDown.has(n)); } catch (e) { return false; } };
            [["github", "https://raw.githubusercontent.com/" + w.repo + "/" + ghRef + "/" + enc],
             ["home", "https://data.learnresearch.org/gh/" + w.repo + "@" + (ghRef === "HEAD" ? "latest" : ghRef) + "/" + enc]]
                .forEach(function (m) { if (!isDown(m[0]) && new URL(m[1]).hostname !== new URL(url, document.baseURI).hostname) tries.push(m[1]); });
        }
        // A binary game file (.swf, .data, .wasm…) that arrives as a web page is an error
        // page: jsDelivr keeps GitHub's "Unicorn!" page as Isaac's .swf, and school
        // filters answer with block pages. Try the next source instead.
        var textual = /\.(html?|php|js|mjs|css|json|txt|xml|svg|md|csv)$/i.test(((w && w.path) || "").split("?")[0]);
        var looksLikePage = function (res) {
            if (textual || !res.body || !res.clone) return Promise.resolve(false);
            if (/text\/html/i.test(res.headers.get("content-type") || "")) return Promise.resolve(true);
            var rd; try { rd = res.clone().body.getReader(); } catch (e) { return Promise.resolve(false); }
            return rd.read().then(function (c) {
                try { rd.cancel(); } catch (e) {}
                var b = c && c.value, s = "";
                for (var i = 0; b && i < Math.min(b.length, 40); i++) s += String.fromCharCode(b[i]);
                return /^\s*<(!doctype html|html)/i.test(s);
            }, function () { return false; });
        };
        var from = function (n) { return tries[(n - 1) % tries.length]; };
        // A failed download (an error page, or no answer at all) used to go straight to the
        // game, which then joined the error message in as if it were the piece (FISH: 167
        // bytes instead of 20 MB, "Invalid binary data file size"). Try the other mirrors.
        var failed = function (n, why, res) {
            note(from(n) + " failed (" + why + ")" + (n < 4 ? ", trying " + from(n + 1).split("/")[2] : ""));
            if (n >= 4) {
                try { window.parent.__gnmathGameError({ kind: "download", message: "Piece failed to download after 4 tries", stack: url + " (" + why + ")" }); } catch (e) {}
                if (res) return res;
                throw new TypeError("Failed to download: " + url);
            }
            return new Promise(function (r) { setTimeout(r, 800 * n); }).then(function () { return tryOnce(n + 1); });
        };
        var tryOnce = function (n) {
            var args = n === 1 ? first : [from(n), Object.assign({}, init || {}, { cache: "reload" })];
            return origFetch.apply(self, args).then(function (res) {
                if (!res.ok) {
                    if (!isPart && !(res.status === 403 || res.status === 429 || res.status >= 500)) return res;   // e.g. 404: really missing
                    return failed(n, "HTTP " + res.status, res);
                }
                if (!isPart) return looksLikePage(res).then(function (page) { return page && n < 4 ? failed(n, "got a web page", null) : res; });
                var cl = Number(res.headers.get("content-length")) || 0;
                return res.arrayBuffer().then(function (buf) {
                    var got = buf.byteLength;
                    var expect = want != null ? want : (cl && got < cl ? cl : null);
                    // Right size or no size known. A file on a branch (e.g. @main) may really
                    // have changed since the size list was made: the same size twice means that.
                    if (expect == null || got === expect || (seen[got] && !fixed)) {
                        return new Response(buf, { status: res.status, statusText: res.statusText, headers: res.headers });
                    }
                    seen[got] = true;
                    note(url + " arrived incomplete (" + got + " of " + expect + " bytes)" + (n < 4 ? ", downloading it again" : ""));
                    if (n >= 4) {
                        try { window.parent.__gnmathGameError({ kind: "download", message: "Piece kept arriving incomplete after 4 tries", stack: url + " (" + got + " of " + expect + " bytes)" }); } catch (e) {}
                        throw new TypeError("Incomplete download: " + url);
                    }
                    return new Promise(function (r) { setTimeout(r, 800 * n); }).then(function () { return tryOnce(n + 1); });
                }, function (err) { return failed(n, "cut off: " + ((err && err.message) || "stream error")); });
            }, function (err) { return failed(n, (err && err.message) || "no answer"); });
        };
        return tryOnce(1);
    };

    var isShort = function (key, res) {
        var want = joinedSize(key);
        if (want == null || !res) return Promise.resolve(false);
        // Only "too small" counts: a game may save a bigger, unpacked version
        return res.clone().blob().then(function (b) { return b.size < want; }, function () { return false; });
    };
    try {
        var CP = window.Cache && Cache.prototype;
        if (CP) {
            var put = CP.put, match = CP.match;
            CP.put = function (key, res) {
                var self = this, args = arguments;
                return isShort(key, res).then(function (short) {
                    if (short) { note("Not saving " + key + ": it's incomplete"); return undefined; }
                    return put.apply(self, args);
                });
            };
            CP.match = function (key) {
                var self = this;
                return match.apply(this, arguments).then(function (res) {
                    return isShort(key, res).then(function (short) {
                        if (!short) return res;
                        note("Saved copy of " + key + " is incomplete; downloading it again");
                        try { self.delete(key); } catch (e) {}
                        return undefined;
                    });
                });
            };
        }
        var SP = window.CacheStorage && CacheStorage.prototype;
        if (SP && SP.match) {
            var smatch = SP.match;
            SP.match = function (key) {
                return smatch.apply(this, arguments).then(function (res) {
                    return isShort(key, res).then(function (short) { return short ? undefined : res; });
                });
            };
        }
    } catch (e) {}
}

// Big games split into pieces (about 120 of them) download every piece, join
// them with new Blob([...]) and hand the game a blob: link to the joined file.
// For a file of hundreds of MB the browser keeps that copy in its blob storage,
// and reading it back can fail with ERR_BLOB_OUT_OF_MEMORY on computers short on
// memory (Getting Over It, 692 MB, stopped at the Unity logo about half the time).
// This keeps the pieces the page joined, and when the game fetches that blob:
// link it gets them straight from memory instead, as one download. The pieces
// are let go once the game has read them. Anything else the page does with the
// blob (save it, read it another way) still uses the real blob.
function bigBlobHook() {
    var OB = window.Blob, BIG = 64 * 1024 * 1024;
    if (!OB || !window.WeakMap || !window.ReadableStream) return;
    var pieces = new WeakMap(), byUrl = {};
    var isBytes = function (x) { return x instanceof ArrayBuffer || ArrayBuffer.isView(x); };
    try {
        var B = function Blob(parts, opts) {
            var b = new OB(parts, opts);
            try {
                // Pieces, or one big buffer a page already joined them into (Feed and Grow Fish)
                if (Array.isArray(parts) && parts.length >= 1 && parts.every(isBytes)) {
                    var n = 0;
                    for (var i = 0; i < parts.length; i++) n += parts[i].byteLength;
                    if (n >= BIG && n === b.size) pieces.set(b, { parts: parts.slice(), size: n });
                }
            } catch (e) {}
            return b;
        };
        B.prototype = OB.prototype;
        try { Object.setPrototypeOf(B, OB); } catch (e) {}
        window.Blob = B;
        var cou = URL.createObjectURL, rou = URL.revokeObjectURL;
        URL.createObjectURL = function (obj) {
            var url = cou.apply(URL, arguments);
            try { var p = obj && pieces.get(obj); if (p) byUrl[url] = { parts: p.parts, size: p.size, type: obj.type || "" }; } catch (e) {}
            return url;
        };
        URL.revokeObjectURL = function (url) { delete byUrl[url]; return rou.apply(URL, arguments); };
    } catch (e) { return; }
    // XMLHttpRequest (DOSBox and older loaders): the same, as one ArrayBuffer
    try {
        var XP = XMLHttpRequest.prototype, xopen = XP.open, xsend = XP.send;
        XP.open = function (method, url) {
            this.__gnJoined = String(method).toUpperCase() === "GET" && byUrl[String(url)] ? String(url) : null;
            return xopen.apply(this, arguments);
        };
        XP.send = function () {
            var url = this.__gnJoined, p = url && byUrl[url], xhr = this;
            if (!p || (xhr.responseType && xhr.responseType !== "arraybuffer")) return xsend.apply(this, arguments);
            delete byUrl[url];
            try { console.info("[GN 2.0] Joined file (" + Math.round(p.size / 1048576) + " MB) handed to the game from memory"); } catch (e) {}
            var out;
            try {
                out = new Uint8Array(p.size);
                for (var i = 0, at = 0; i < p.parts.length; i++) {
                    var part = p.parts[i];
                    out.set(part instanceof ArrayBuffer ? new Uint8Array(part) : new Uint8Array(part.buffer, part.byteOffset, part.byteLength), at);
                    at += part.byteLength; p.parts[i] = null;
                }
            } catch (e) { return xsend.apply(this, arguments); }   // not enough memory for that: try the real blob
            var state = 1;
            var def = function (k, get) { try { Object.defineProperty(xhr, k, { configurable: true, get: get }); } catch (e) {} };
            def("readyState", function () { return state; });
            def("status", function () { return state === 4 ? 200 : 0; });
            def("statusText", function () { return state === 4 ? "OK" : ""; });
            def("response", function () { return state === 4 ? out.buffer : null; });
            def("responseURL", function () { return url; });
            xhr.getResponseHeader = function (h) { return /^content-length$/i.test(h) ? String(p.size) : /^content-type$/i.test(h) ? (p.type || "application/octet-stream") : null; };
            xhr.getAllResponseHeaders = function () { return "content-length: " + p.size + "\r\ncontent-type: " + (p.type || "application/octet-stream") + "\r\n"; };
            var fire = function (type, progress) {
                try { xhr.dispatchEvent(progress ? new ProgressEvent(type, { lengthComputable: true, loaded: p.size, total: p.size }) : new Event(type)); } catch (e) {}
            };
            setTimeout(function () {
                fire("loadstart", true);
                state = 2; fire("readystatechange");
                state = 3; fire("readystatechange"); fire("progress", true);
                state = 4; fire("readystatechange");
                fire("load", true); fire("loadend", true);
            }, 0);
        };
    } catch (e) {}
    var of = window.fetch;
    if (!of) return;
    window.fetch = function (input, init) {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        var p = byUrl[url];
        var method = (init && init.method) || (input && input.method) || "GET";
        if (!p || String(method).toUpperCase() !== "GET") return of.apply(this, arguments);
        delete byUrl[url];   // once: if the game asks again, it gets the real blob
        try { console.info("[GN 2.0] Joined file (" + Math.round(p.size / 1048576) + " MB) handed to the game from memory"); } catch (e) {}
        var i = 0, CH = 4 * 1024 * 1024, at = 0;
        var body = new ReadableStream({
            pull: function (c) {
                while (i < p.parts.length) {
                    var part = p.parts[i];
                    var bytes = part instanceof ArrayBuffer ? new Uint8Array(part) : new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
                    if (at < bytes.byteLength) {
                        // Copies of 4 MB at a time, so each piece can be let go once it's sent
                        var end = Math.min(at + CH, bytes.byteLength);
                        c.enqueue(bytes.slice(at, end));
                        at = end;
                        if (at >= bytes.byteLength) { p.parts[i] = null; i++; at = 0; }
                        return;
                    }
                    p.parts[i] = null; i++; at = 0;
                }
                c.close();
            }
        });
        var type = p.type || (/\.wasm/i.test(url) ? "application/wasm" : "application/octet-stream");
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": type, "Content-Length": String(p.size) } }));
    };
}
// Older Unity games (UnityLoader, 2017-2019) won't start on phones and tablets
// until you press OK on "Unity WebGL is not currently supported on mobiles",
// and that box often ends up hidden, so the game just stays black (Angry
// Birds). Most of these run fine on phones, so the check is skipped; a phone
// without WebGL still gets Unity's own error.
// Runs inside Unity game pages. Unity finds its StreamingAssets folder from the page's
// address, not its <base>, and inside GN 2.0's player that address is the site's. A
// loader that sets it at runtime (Smash Karts: config.streamingAssetsUrl = "StreamingAssets")
// got the site's folder (404, "Unable to find any catalog locations"). Such an assignment
// is made absolute from <base>, where the game's files are. (Written straight into the
// page instead, it's fixed before the page loads: fixUnityStreamingAssets.)
function unityStreamingAssetsHook() {
    try {
        Object.defineProperty(Object.prototype, "streamingAssetsUrl", {
            configurable: true, enumerable: false,
            get: function () { return undefined; },
            set: function (v) {
                if (typeof v === "string" && !/^([a-z][\w+.-]*:|\/\/)/i.test(v)) { try { v = new URL(v || ".", document.baseURI).href; } catch (e) {} }
                Object.defineProperty(this, "streamingAssetsUrl", { value: v, writable: true, enumerable: true, configurable: true });
            }
        });
    } catch (e) {}
}
function unityMobileHook() {
    var skip = function (L) {
        try {
            if (!L || L.__gnSkip) return;
            L.__gnSkip = true;
            var orig = L.compatibilityCheck;
            L.compatibilityCheck = function (inst, ok, fail) {
                try { if (L.SystemInfo && L.SystemInfo.hasWebGL) return ok(); } catch (e) {}
                return orig ? orig.apply(this, arguments) : ok();
            };
        } catch (e) {}
    };
    try {
        var cur = window.UnityLoader;
        if (cur) { skip(cur); return; }
        Object.defineProperty(window, "UnityLoader", {
            configurable: true, enumerable: true,
            get: function () { return cur; },
            set: function (v) { cur = v; skip(v); }
        });
    } catch (e) {}
}
// GameMaker games come as two scripts: a small one that sets the page up (index.js or
// setup.js, which makes "Module" with the game's canvas) and the engine, runner.js.
// About a dozen pages start both at once, and whichever arrived first ran first: when it
// was runner.js, it made a Module of its own without a canvas and crashed after the whole
// download ("Cannot read properties of undefined (reading 'kk')", "'Yj'", "'ck'": Pizza
// Tower: Scoutdigo, Spelunky Classic HD and more). Now runner.js always goes second.
function fixGameMakerOrder(html) {
    if (typeof html !== "string" || !/\brunner\.js/.test(html)) return html;
    // Written in the page: <script src="setup.js" defer> and <script async src="runner.js">
    if (!/<script\b[^>]*\bsetup\.js[^>]*\bdefer\b/i.test(html)) return html;
    return html.replace(/<script\b[^>]*\brunner\.js[^>]*>/gi, tag => tag.replace(/\sasync\b(=(["'])[^"']*\2)?/i, " defer"));
}
function gameMakerOrderHook() {
    try {
        var d = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
        Object.defineProperty(HTMLScriptElement.prototype, "src", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) {
            var el = this, until = Date.now() + 20000;
            if (!/(^|\/)runner\.js([?#]|$)/.test(String(v))) return d.set.call(el, v);
            (function go() {
                if (typeof Module !== "undefined" || Date.now() > until) d.set.call(el, v); else setTimeout(go, 50);
            })();
        } });
    } catch (e) {}
}
// Sizes of split game files (config/part-sizes.json), loaded when the first game opens
let gamePartSizes = null, gameBigFiles = {}, partSizesPromise = null;
let libraryPins = {};   // "owner/repo@branch" → commit (config/library-pins.json)
function loadPartSizes() {
    if (!partSizesPromise) partSizesPromise = Promise.all([
        fetch("config/part-sizes.json")
            .then(r => r.ok ? r.json() : null)
            .then(j => { gamePartSizes = (j && j.repos) || {}; gameBigFiles = (j && j.big) || {}; })
            .catch(() => { gamePartSizes = {}; }),
        fetch("config/library-pins.json")
            .then(r => r.ok ? r.json() : null)
            .then(j => { libraryPins = (j && j.pins) || {}; })
            .catch(() => {}),
        fetch("config/local-libs.json")
            .then(r => r.ok ? r.json() : null)
            .then(j => { localLibs = (j && j.libs) || {}; })
            .catch(() => {})
    ]);
    return partSizesPromise;
}

// ── Pinned dependencies ─────────────────────────────────────────────────────
// Many library games load files from other people's repos by branch name
// (…@main, …@master, @latest or no version). Whatever gets pushed there would
// run here the next time someone plays, so a change or a hacked account could
// break or take over those games overnight. config/library-pins.json fixes each
// of those to one commit (tools/build_library_pins.py), and these swap the links.
const PIN_RX_JSD = /(https?:\/\/(?:cdn|fastly|gcore|testingcf|quantil)\.jsdelivr\.net\/gh\/)([\w.-]+)\/([\w.-]+?)(?:@([\w.-]+))?\//g;
const PIN_RX_RAW = /(https?:\/\/(?:raw\.githubusercontent\.com|rawcdn\.githack\.com|raw\.githack\.com)\/)([\w.-]+)\/([\w.-]+)\/(?:refs\/heads\/)?([\w.-]+)\//g;
function pinLibraryLinks(html, pins = libraryPins) {
    if (typeof html !== "string" || !pins || !Object.keys(pins).length) return html;
    return html
        .replace(PIN_RX_JSD, (m, host, o, r, ref) => { const sha = pins[`${o}/${r}@${ref || "latest"}`]; return sha ? `${host}${o}/${r}@${sha}/` : m; })
        .replace(PIN_RX_RAW, (m, host, o, r, ref) => { const sha = pins[`${o}/${r}@${ref}`]; return sha ? `${host}${o}/${r}/${sha}/` : m; });
}
// Inside game pages: links the game builds while it runs (scripts, files, images)
function pinLinksHook(PINS) {
    var JSD = /(https?:\/\/(?:cdn|fastly|gcore|testingcf|quantil)\.jsdelivr\.net\/gh\/)([\w.-]+)\/([\w.-]+?)(?:@([\w.-]+))?\//;
    var RAW = /(https?:\/\/(?:raw\.githubusercontent\.com|rawcdn\.githack\.com|raw\.githack\.com)\/)([\w.-]+)\/([\w.-]+)\/(?:refs\/heads\/)?([\w.-]+)\//;
    var pin = function (u) {
        if (typeof u !== "string" || u.indexOf("://") < 0) return u;
        return u.replace(JSD, function (m, h, o, r, ref) { var s = PINS[o + "/" + r + "@" + (ref || "latest")]; return s ? h + o + "/" + r + "@" + s + "/" : m; })
            .replace(RAW, function (m, h, o, r, ref) { var s = PINS[o + "/" + r + "@" + ref]; return s ? h + o + "/" + r + "/" + s + "/" : m; });
    };
    try {
        var of = window.fetch;
        if (of) window.fetch = function (u, o) { if (typeof u === "string") u = pin(u); else if (u && u.url && typeof Request !== "undefined" && u instanceof Request) { var p = pin(u.url); if (p !== u.url) u = new Request(p, u); } return of.call(this, u, o); };
        var xo = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (m, u) { if (typeof u === "string") arguments[1] = pin(u); return xo.apply(this, arguments); };
        [[window.HTMLScriptElement, "src"], [window.HTMLImageElement, "src"], [window.HTMLMediaElement, "src"], [window.HTMLSourceElement, "src"], [window.HTMLLinkElement, "href"], [window.HTMLIFrameElement, "src"]].forEach(function (x) {
            var C = x[0], k = x[1]; if (!C) return;
            var d = Object.getOwnPropertyDescriptor(C.prototype, k);
            if (!d || !d.set) return;
            Object.defineProperty(C.prototype, k, { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, pin(String(v))); } });
        });
        var sa = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (n, v) { if (/^(src|href)$/i.test(n)) v = pin(String(v)); return sa.call(this, n, v); };
        var W = window.Worker;
        if (W) { var PW = function (u, o) { return new W(typeof u === "string" ? pin(u) : u, o); }; PW.prototype = W.prototype; window.Worker = PW; }
    } catch (e) {}
}
// The pins for repos this page mentions (keeps the page small)
function pinsForPage(html) {
    const out = {};
    for (const [k, v] of Object.entries(libraryPins || {})) {
        const repo = k.slice(0, k.lastIndexOf("@"));
        if (html.includes(repo)) out[k] = v;
    }
    return out;
}
// The pieces one game page can load: repos (and folders) it links to
function partSizesForPage(html) {
    if (!gamePartSizes) return null;
    const split = /\.part\d|getParts|mergeFiles/i.test(html);
    const rxs = [
        /https?:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+)(?:@([\w./-]+?))?\/([^"'\s)<>`]*)/g,
        /https?:\/\/(?:raw\.githubusercontent\.com|rawcdn\.githack\.com|raw\.githack\.com)\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/([^"'\s)<>`]*)/g
    ];
    const dirs = new Map();  // "repo@ref" → folders used
    for (const rx of rxs) for (const m of html.matchAll(rx)) {
        const key = `${m[1]}/${m[2]}@${m[3] || "latest"}`;
        const dir = m[4].includes("/") ? m[4].slice(0, m[4].lastIndexOf("/") + 1) : "";
        if (!dirs.has(key)) dirs.set(key, new Set());
        dirs.get(key).add(dir);
    }
    const out = {}, big = {};
    for (const [key, set] of dirs) {
        const [repo, ref] = key.split("@");
        // A pinned link (commit) also matches lists made for the branch it was pinned from
        const pinnedFrom = Object.entries(libraryPins || {}).filter(([k, v]) => v === ref && k.startsWith(repo + "@")).map(([k]) => k.slice(repo.length + 1));
        const refs = [ref, ...pinnedFrom, ...(["latest", "HEAD", "main", "master", ...pinnedFrom].some(r => ["latest", "HEAD", "main", "master"].includes(r)) ? ["latest", "HEAD", "main", "master"] : [])];
        const bigKey = refs.map(r => `${repo}@${r}`).find(k => gameBigFiles[k]);
        if (bigKey) big[`${repo}@${ref}`] = gameBigFiles[bigKey];
        const listKey = split && refs.map(r => `${repo}@${r}`).find(k => gamePartSizes[k]);
        if (!listKey) continue;
        // Use the specific folders; a link at the repo's top level (e.g. a shared script) doesn't count
        const folders = [...set].filter(Boolean);
        const pick = {};
        for (const [path, size] of Object.entries(gamePartSizes[listKey])) {
            if (!folders.length || folders.some(f => path.startsWith(f))) pick[path] = size;
        }
        if (Object.keys(pick).length) out[`${repo}@${ref}`] = pick;
    }
    return Object.keys(out).length || Object.keys(big).length ? { sizes: out, big } : null;
}
// <script src> written in the game page itself: point big ones (over jsDelivr's
// 20 MB limit) at the GN 2.0 Server, which sends scripts with the right type
function rewriteBigScripts(html, big) {
    if (!big || !Object.keys(big).length) return html;
    const base = (html.match(/<base\s[^>]*href=["']([^"']+)/i) || [])[1] || "";
    return html.replace(/(<script\b[^>]*\bsrc=["'])([^"']+)(["'])/gi, (all, a, src, b) => {
        let u; try { u = new URL(src, base || undefined); } catch { return all; }
        // githack links end up on jsDelivr too (Fruit Ninja's 22 MB vendors.bundle.js)
        const m = u.hostname.endsWith("jsdelivr.net") ? u.pathname.match(/^\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.*)$/)
            : /^raw(cdn)?\.githack\.com$/.test(u.hostname) && u.pathname.match(/^\/([^/]+)\/([^/]+)\/([^/]+)\/(.*)$/);
        if (!m) return all;
        const ref = m[3] || "latest", path = decodeURIComponent(m[4]);
        const list = big[`${m[1]}/${m[2]}@${ref}`];
        if (!list || !list.includes(path)) return all;
        // Server blocked: GitHub (loadGithubScriptsAndStyles makes it a local copy)
        if (mirrorDown.has("home") && !mirrorDown.has("github")) return a + `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${ref === "latest" ? "HEAD" : ref}/${m[4]}` + b;
        return a + `${HOME_SERVER}/gh/${m[1]}/${m[2]}@${ref === "HEAD" ? "latest" : ref}/${m[4]}` + b;
    });
}

function fixMergedUnityParts(html) {
    const re = /Promise\.all\(\[\s*(?:window\.)?mergeFiles\((?:window\.)?getParts\(\s*"([^"]+)"\s*,\s*\d+\s*,\s*\d+\s*\)\)\s*,\s*(?:window\.)?mergeFiles\((?:window\.)?getParts\(\s*"([^"]+)"\s*,\s*\d+\s*,\s*\d+\s*\)\)\s*,?\s*\]\)\s*\.then\(\s*\(\s*\[\s*(\w+)\s*,\s*(\w+)\s*\]\s*\)\s*=>\s*\{/;
    const m = html.match(re);
    if (!m) return html;
    const [whole, file0, file1] = m;
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let fixed = html.replace(whole, whole.replace(/\(\s*\[\s*\w+\s*,\s*\w+\s*\]\s*\)/, "([__gnMerged0, __gnMerged1])"));
    let changed = 0;
    [[file0, "__gnMerged0"], [file1, "__gnMerged1"]].forEach(([file, v]) => {
        fixed = fixed.replace(new RegExp(`((?:dataUrl|codeUrl|frameworkUrl)\\s*:\\s*)(["'])(?:[^"']*\\/)?${esc(file.replace(/^.*\//, ""))}\\2`, "g"), (all, key) => { changed++; return key + v; });
    });
    if (!changed) return html;
    console.info("Pointed Unity at the joined game files");
    return fixed;
}

// Yandex Games SDK stand-in. About 50 library games (mostly Unity ports) load
// Yandex's real SDK, which can't reach Yandex from here: YaGames.init() never
// finished, so anything that waited for it (watch an ad for a reward, saves,
// leaderboards) froze or crashed the game. This stand-in answers every call at
// once: ads "finish" and give the reward, saves go to this browser, and things
// that need a Yandex account politely say no.
function yandexSdkStub() {
    var resolved = function (v) { return Promise.resolve(v); };
    var later = function (fn) { setTimeout(function () { try { fn(); } catch (e) {} }, 0); };
    var cb = function (o) { return (o && o.callbacks) || {}; };
    var saveKey = "yasdk:" + String(document.baseURI || location.href).replace(/[?#].*$/, "");
    var readSave = function () { try { return JSON.parse(localStorage.getItem(saveKey) || "{}") || {}; } catch (e) { return {}; } };
    var writeSave = function (d) { try { localStorage.setItem(saveKey, JSON.stringify(d || {})); } catch (e) {} };
    var statsKey = saveKey + ":stats";
    var pick = function (obj, keys) { if (!keys || !keys.length) return obj; var o = {}; keys.forEach(function (k) { if (k in obj) o[k] = obj[k]; }); return o; };
    var player = {
        getUniqueID: function () { return "gn-local-player"; }, getID: function () { return "gn-local-player"; },
        getName: function () { return ""; }, getPhoto: function () { return ""; }, getAvatarSrc: function () { return ""; },
        getMode: function () { return "lite"; }, isAuthorized: function () { return false; }, getPayingStatus: function () { return "not_paying"; },
        getIDsPerGame: function () { return resolved([]); },
        getData: function (keys) { return resolved(pick(readSave(), keys)); },
        setData: function (d) { writeSave(Object.assign(readSave(), d || {})); return resolved(true); },
        getStats: function (keys) { var s; try { s = JSON.parse(localStorage.getItem(statsKey) || "{}"); } catch (e) { s = {}; } return resolved(pick(s, keys)); },
        setStats: function (d) { try { localStorage.setItem(statsKey, JSON.stringify(d || {})); } catch (e) {} return resolved(true); },
        incrementStats: function (d) { var s; try { s = JSON.parse(localStorage.getItem(statsKey) || "{}"); } catch (e) { s = {}; } for (var k in d) s[k] = (Number(s[k]) || 0) + Number(d[k]); try { localStorage.setItem(statsKey, JSON.stringify(s)); } catch (e) {} return resolved(s); }
    };
    var lb = {
        getLeaderboardDescription: function (n) { return resolved({ name: n, title: { en: n }, description: { invert_sort_order: false, score_format: { options: { decimal_offset: 0 } } } }); },
        setLeaderboardScore: function () { return resolved(); },
        getLeaderboardPlayerEntry: function () { return Promise.reject({ code: "LEADERBOARD_PLAYER_NOT_PRESENT" }); },
        getLeaderboardEntries: function (n) { return resolved({ leaderboard: { name: n }, ranges: [], userRank: 0, entries: [] }); }
    };
    var device = { type: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : "desktop" };
    device.isMobile = function () { return device.type === "mobile"; };
    device.isDesktop = function () { return device.type === "desktop"; };
    device.isTablet = function () { return false; };
    device.isTV = function () { return false; };
    var lang = (navigator.language || "en").slice(0, 2);
    var ysdk = {
        environment: { app: { id: "0" }, browser: { lang: lang }, i18n: { lang: lang, tld: "com" }, payload: null },
        deviceInfo: device,
        adv: {
            showFullscreenAdv: function (o) { var c = cb(o); later(function () { if (c.onOpen) c.onOpen(); if (c.onClose) c.onClose(false); }); },
            showRewardedVideo: function (o) { var c = cb(o); later(function () { if (c.onOpen) c.onOpen(); if (c.onRewarded) c.onRewarded(); if (c.onClose) c.onClose(); }); },
            showBannerAdv: function () { return resolved({ stickyAdvIsShowing: false }); },
            hideBannerAdv: function () { return resolved({ stickyAdvIsShowing: false }); },
            getBannerAdvStatus: function () { return resolved({ stickyAdvIsShowing: false, reason: "UNKNOWN" }); }
        },
        features: {
            LoadingAPI: { ready: function () {} },
            GameplayAPI: { start: function () {}, stop: function () {} },
            GamesAPI: { getAllGames: function () { return resolved({ games: [], developerURL: "" }); }, getGameByID: function () { return resolved({ isAvailable: false }); } },
            PluginEngineDataReporterAPI: { report: function () {} }
        },
        auth: { openAuthDialog: function () { return Promise.reject(new Error("Not available here")); } },
        feedback: { canReview: function () { return resolved({ value: false, reason: "UNKNOWN" }); }, requestReview: function () { return resolved({ feedbackSent: false }); } },
        shortcut: { canShowPrompt: function () { return resolved({ canShow: false }); }, showPrompt: function () { return resolved({ outcome: "rejected" }); } },
        clipboard: { writeText: function (t) { try { return navigator.clipboard.writeText(t); } catch (e) { return resolved(); } } },
        screen: { fullscreen: { STATUS_ON: "on", STATUS_OFF: "off", status: "off", request: function () { return resolved(); }, exit: function () { return resolved(); } } },
        leaderboards: { setScore: lb.setLeaderboardScore, getEntries: lb.getLeaderboardEntries, getPlayerEntry: lb.getLeaderboardPlayerEntry, getDescription: lb.getLeaderboardDescription },
        getPlayer: function () { return resolved(player); },
        getLeaderboards: function () { return resolved(lb); },
        getPayments: function () { return resolved({ getCatalog: function () { return resolved([]); }, getPurchases: function () { var a = []; a.signature = ""; return resolved(a); }, purchase: function () { return Promise.reject(new Error("Purchases aren't available here")); }, consumePurchase: function () { return resolved(); } }); },
        getStorage: function () { return resolved(localStorage); },
        getFlags: function () { return resolved({}); },
        isAvailableMethod: function () { return resolved(false); },
        serverTime: function () { return Date.now(); },
        on: function () {}, off: function () {}, onEvent: function () {}, dispatchEvent: function () {},
        EVENTS: { HISTORY_BACK: "HISTORY_BACK", ACCOUNT_SELECTION_DIALOG_OPENED: "ACCOUNT_SELECTION_DIALOG_OPENED", ACCOUNT_SELECTION_DIALOG_CLOSED: "ACCOUNT_SELECTION_DIALOG_CLOSED" }
    };
    // Anything else a game asks for: a harmless function instead of a crash
    var safe = function (obj) {
        return new Proxy(obj, { get: function (t, k) {
            if (k in t || typeof k === "symbol" || k === "then") return t[k];
            return function () { return resolved(undefined); };
        } });
    };
    var sdk = safe(ysdk);
    window.YaGames = { init: function () { return resolved(sdk); } };
}
// H5 Games Ads (Google's adBreak / adConfig, through window.adsbygoogle). Its
// script is removed, so ad breaks never ended: rewarded ads ("watch an ad for a
// bonus") never gave the reward or handed control back. Answer them right away.
function h5AdsStub() {
    var handle = function (o) {
        if (!o || typeof o !== "object" || Array.isArray(o)) return;
        var run = function (fn, arg) { if (typeof fn === "function") setTimeout(function () { try { fn(arg); } catch (e) {} }, 0); };
        if (o.onReady || o.preloadAdBreaks || o.sound) { run(o.onReady); return; }     // adConfig
        if (!o.type) return;
        if (o.type === "reward") {
            if (typeof o.beforeReward === "function") {
                setTimeout(function () {
                    try { o.beforeReward(function () { run(o.adViewed); run(o.adBreakDone, { breakType: "reward", breakName: o.name || "", breakFormat: "reward", breakStatus: "viewed" }); }); } catch (e) {}
                }, 0);
            } else run(o.adBreakDone, { breakType: "reward", breakName: o.name || "", breakFormat: "reward", breakStatus: "noAdPreloaded" });
            return;
        }
        run(o.adBreakDone, { breakType: o.type, breakName: o.name || "", breakFormat: o.type === "preroll" ? "preroll" : "interstitial", breakStatus: "notReady" });
    };
    var q = window.adsbygoogle = window.adsbygoogle || [];
    // Washed games may already have a stand-in adsbygoogle that isn't a real list
    var queued = Array.isArray(q) ? q.slice() : [];
    try { Object.defineProperty(q, "push", { configurable: true, value: function () { for (var i = 0; i < arguments.length; i++) handle(arguments[i]); return q.length; } }); } catch (e) {}
    queued.forEach(handle);
    if (typeof window.adBreak !== "function") window.adBreak = function (o) { handle(o); };
    if (typeof window.adConfig !== "function") window.adConfig = function (o) { handle(o); };
}
// Game sound. Browsers keep sound off until the player taps or presses a key,
// and Safari (iPad, iPhone, Mac) only counts taps inside the game page itself,
// not the click on the game's card. Games that set up their sound before that
// and never try again stayed silent for the whole session. This turns the
// sound on with the player's first tap, click or key press inside the game:
// it wakes sound engines the browser put to sleep and replays music the
// browser refused to start. Sound a game turned off itself (pause, mute) is
// left alone.
function gameAudioUnlockHook() {
    var contexts = [], blocked = [];
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
        var proto = AC.prototype;
        var origSuspend = proto.suspend;
        if (origSuspend) proto.suspend = function () { this.__gnGameSuspended = true; return origSuspend.apply(this, arguments); };
        var origResume = proto.resume;
        if (origResume) proto.resume = function () { this.__gnGameSuspended = false; return origResume.apply(this, arguments); };
        var Wrapped = function () {
            var ctx = Reflect.construct(AC, arguments);
            contexts.push(ctx);
            return ctx;
        };
        Wrapped.prototype = proto;
        try { Object.setPrototypeOf(Wrapped, AC); } catch (e) {}
        if (window.AudioContext) window.AudioContext = Wrapped;
        if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
    }
    // Some Unity versions trip over their own sound list when the browser puts sound to
    // sleep (another tab, no click yet): it's a plain object, and they go through it like an
    // array ("WEBAudio.audioInstances.forEach is not a function", Aquapark.io). What they
    // meant to do there (pause each sound, note its place) isn't needed, because the
    // browser stops and continues them by itself, and has a second mistake in it. So while
    // that one handler runs, going through a plain object does nothing.
    try {
        var BP = window.BaseAudioContext.prototype, sc = Object.getOwnPropertyDescriptor(BP, "onstatechange");
        Object.defineProperty(BP, "onstatechange", { configurable: true, enumerable: sc.enumerable, get: sc.get, set: function (h) {
            var fixed = h;
            if (typeof h === "function" && /audioInstances\.forEach/.test(Function.prototype.toString.call(h))) fixed = function () {
                if ({}.forEach) return h.apply(this, arguments);
                Object.defineProperty(Object.prototype, "forEach", { configurable: true, enumerable: false, writable: true, value: function () {} });
                try { return h.apply(this, arguments); } finally { delete Object.prototype.forEach; }
            };
            sc.set.call(this, fixed);
        } });
    } catch (e) {}
    if (window.HTMLMediaElement) {
        var origPlay = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
            var el = this, r = origPlay.apply(el, arguments);
            if (r && r.catch) r.catch(function (e) { if (e && e.name === "NotAllowedError" && blocked.indexOf(el) < 0) blocked.push(el); });
            return r;
        };
        // The game stopped it itself: don't start it again
        var origPause = HTMLMediaElement.prototype.pause;
        HTMLMediaElement.prototype.pause = function () {
            var i = blocked.indexOf(this);
            if (i >= 0) blocked.splice(i, 1);
            return origPause.apply(this, arguments);
        };
    }
    var unlock = function () {
        contexts.forEach(function (ctx) {
            if (ctx.state !== "suspended" || ctx.__gnGameSuspended) return;
            try {
                // Safari: a tiny silent sound started during the tap unlocks the context
                var src = ctx.createBufferSource();
                src.buffer = ctx.createBuffer(1, 1, 22050);
                src.connect(ctx.destination);
                src.start(0);
            } catch (e) {}
            try { var p = origResume ? origResume.call(ctx) : ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        });
        // Music the browser refused earlier (only if the game still wants it playing)
        blocked.splice(0).forEach(function (el) {
            if (!el.paused || el.ended) return;
            try { var p = origPlay.call(el); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        });
    };
    ["pointerdown", "mousedown", "touchstart", "touchend", "keydown", "click"].forEach(function (t) {
        window.addEventListener(t, unlock, { capture: true, passive: true });
    });
}
// Helper workers from the game's own folder. Browsers only start a worker from
// the page's own site, and game files come from jsDelivr, so games that use one
// (e.g. RPG Maker's music decoder) failed with "Failed to construct 'Worker'".
// Start those workers from a tiny same-site file that loads the real one, and
// make the worker's own relative links point at the game's folder.
// Runs inside every game page. Things that used to stop games for some players:
// - Browser storage full, turned off, or in a private window: games that save
//   their download with the Cache API ("await cache.put(…)") stopped before
//   starting, and games whose save hit a full localStorage crashed. Now a
//   failed save is skipped (the game runs, it just can't keep that copy) and
//   the player is told once that saving isn't working.
// - No 3D graphics (WebGL off or blocked): the game showed a black screen with
//   no explanation; now the player is told what to turn on.
function gameStorageHook() {
    var tell = function (kind) { try { if (parent && parent.gnGameNotice) parent.gnGameNotice(kind); } catch (e) {} };
    try {
        var noopCache = {
            match: function () { return Promise.resolve(undefined); }, matchAll: function () { return Promise.resolve([]); },
            put: function () { return Promise.resolve(); }, add: function () { return Promise.resolve(); }, addAll: function () { return Promise.resolve(); },
            delete: function () { return Promise.resolve(false); }, keys: function () { return Promise.resolve([]); }
        };
        if (window.CacheStorage && CacheStorage.prototype.open) {
            var co = CacheStorage.prototype.open;
            CacheStorage.prototype.open = function () {
                try { return co.apply(this, arguments).catch(function () { tell("cache"); return noopCache; }); }
                catch (e) { tell("cache"); return Promise.resolve(noopCache); }
            };
            var cm = CacheStorage.prototype.match;
            if (cm) CacheStorage.prototype.match = function () { try { return cm.apply(this, arguments).catch(function () { return undefined; }); } catch (e) { return Promise.resolve(undefined); } };
        }
        if (window.Cache) ["put", "add", "addAll"].forEach(function (k) {
            var o = Cache.prototype[k];
            if (o) Cache.prototype[k] = function () {
                try { return o.apply(this, arguments).catch(function (e) { tell("cache"); console.warn("[gn] Couldn't save to the browser's cache:", e && e.message); }); }
                catch (e) { tell("cache"); return Promise.resolve(); }
            };
        });
        // No Cache API at all (some private windows and older browsers)
        if (!("caches" in window)) Object.defineProperty(window, "caches", { configurable: true, value: {
            open: function () { return Promise.resolve(noopCache); }, match: function () { return Promise.resolve(undefined); },
            has: function () { return Promise.resolve(false); }, delete: function () { return Promise.resolve(false); }, keys: function () { return Promise.resolve([]); } } });
    } catch (e) {}
    // Games that keep the Esc key for themselves in fullscreen: browsers only allow that
    // outside a frame, and refusing isn't a problem, but it counted as the game crashing
    // (Spelunky Classic HD)
    try {
        var kl = Keyboard.prototype.lock;
        Keyboard.prototype.lock = function () { return kl.apply(this, arguments).catch(function () {}); };
    } catch (e) {}
    try {
        var si = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
            try { return si.call(this, k, v); }
            catch (e) {
                if (e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014)) {
                    tell("full"); console.warn("[gn] Browser storage is full; this save was skipped");
                    return;
                }
                throw e;
            }
        };
    } catch (e) {}
    try {
        var gc = HTMLCanvasElement.prototype.getContext, told = false;
        HTMLCanvasElement.prototype.getContext = function (type) {
            var r = gc.apply(this, arguments);
            if (!r && !told && /^(webgl2?|experimental-webgl)$/i.test(type)) {
                // Null can just mean this canvas already has a 2D context; check a fresh one
                var t = document.createElement("canvas");
                if (!(gc.call(t, "webgl") || gc.call(t, "experimental-webgl"))) { told = true; tell("webgl"); }
            }
            return r;
        };
    } catch (e) {}
}
// A game page ran into one of the problems above: tell the player once per game
const gameNoticesShown = new Set();
window.gnGameNotice = function (kind) {
    const id = typeof currentGameId !== "undefined" ? currentGameId : "";
    const key = kind + "|" + id;
    if (gameNoticesShown.has(key)) return;
    gameNoticesShown.add(key);
    const name = (document.getElementById("zoneName") || {}).textContent || "This game";
    if (kind === "cache") console.info(`${name} couldn't save its download in the browser's storage, so it will download again next time`);
    else if (kind === "full") notify(`Your browser's storage is full, so ${name} can't save your progress. Deleting other sites' data in your browser settings frees space.`, { type: "error", duration: 9000 });
    else if (kind === "webgl") notify(`${name} needs 3D graphics (WebGL), which is off or not available in this browser. Turning on "Use graphics acceleration when available" in your browser's settings usually fixes it.`, { type: "error", duration: 10000 });
};
// Audio worklets only run files labeled as JavaScript, and GitHub labels every
// file as plain text: Buckshot Roulette's sound engine (buckshot-roulette.audio.
// worklet.js from raw.githubusercontent.com) failed with "MIME type mismatch".
// When adding one fails, it's downloaded and added again with the right label.
function audioWorkletHook() {
    try {
        var W = window.AudioWorklet;
        if (!W || !W.prototype.addModule) return;
        var add = W.prototype.addModule;
        W.prototype.addModule = function (url, opts) {
            var self = this;
            return add.apply(self, arguments).catch(function (err) {
                var abs; try { abs = new URL(url, document.baseURI).href; } catch (e) { throw err; }
                if (/^(blob|data):/.test(abs)) throw err;
                return fetch(abs).then(function (r) { if (!r.ok) throw err; return r.text(); }).then(function (t) {
                    return add.call(self, URL.createObjectURL(new Blob([t], { type: "text/javascript" })), opts);
                });
            });
        };
    } catch (e) {}
}
// Pictures a game draws with WebGL have to be asked for "anonymously" when they come
// from another site, or the browser refuses them ("The image element contains
// cross-origin data": EvoWars.io, RigBMX 1 and 2, PacMan (Horror)). Only for the
// places game files come from, which all allow it.
function gameImageHook() {
    try {
        var OK = /^https:\/\/((cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|data\.learnresearch\.org\/gh|[\w-]+\.[\w-]+\.ts\.net\/gh)\//;
        var d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
        Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) {
            try { if (this.crossOrigin === null && OK.test(new URL(v, document.baseURI).href)) this.crossOrigin = "anonymous"; } catch (e) {}
            d.set.call(this, v);
        } });
    } catch (e) {}
}
function crossOriginWorkerHook() {
    var W = window.Worker;
    // Hand-patched Construct 3 copies glue the <base> address in front of an
    // address that's already complete ("https://cdn…/447/https://cdn…/x.js", or
    // "…/447/https://this-site/x.js"). Use the inner address, moved into the
    // game's folder if it pointed at this site.
    // Supreme Duelist's Unity loader takes the page's folder out of every address it's
    // given. On a site at the top of its domain that also cut "https://learnresearch.org/"
    // out of the "blob:https://learnresearch.org/…" address of its unpacked game file, so
    // the game never got it ("reading 'buffer'"). Put it back.
    var unwrap = function (u) {
        if (typeof u === "string" && /^blob:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(u)) return "blob:" + location.origin + "/" + u.slice(5);
        var m = typeof u === "string" && u.match(/^https?:\/\/\S*?\/(https?:\/\/\S+)$/);
        if (!m) return u;
        try {
            var inner = new URL(m[1]);
            if (inner.origin !== location.origin) return inner.href;
            var dir = location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
            return new URL(inner.href.indexOf(dir) === 0 ? inner.href.slice(dir.length) : inner.pathname.replace(/^\//, ""), document.baseURI).href;
        } catch (e) { return u; }
    };
    try {
        var of = window.fetch;
        if (of) window.fetch = function (u, o) {
            if (typeof u === "string" || u instanceof URL) { var f = unwrap(String(u)); if (f !== String(u)) u = f; }
            else if (u && typeof Request !== "undefined" && u instanceof Request) { var r = unwrap(u.url); if (r !== u.url) u = new Request(r, u); }
            return of.call(this, u, o);
        };
        var xo = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (m, u) { if (typeof u === "string" || u instanceof URL) arguments[1] = unwrap(String(u)); return xo.apply(this, arguments); };
    } catch (e) {}
    if (!W) return;
    var Shim = function (url, opts) {
        try {
            if (typeof url === "string" || url instanceof URL) {
                url = unwrap(String(url));
                var abs = new URL(String(url), document.baseURI);
                // Construct 3 works out its helpers' address from the page's, which here is
                // GN 2.0's (404); they're in the game's folder (Jump Only)
                if (abs.origin === location.origin && /\/(dispatchworker|jobworker)\.js$/.test(abs.pathname) && new URL(document.baseURI).origin !== location.origin) {
                    var here = location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
                    abs = new URL(abs.href.indexOf(here) === 0 ? abs.href.slice(here.length) : abs.pathname.slice(1), document.baseURI);
                }
                if (abs.origin !== location.origin && abs.protocol !== "blob:" && abs.protocol !== "data:") {
                    var a = JSON.stringify(abs.href);
                    var pre = "var __gnBase=" + a + ";(function(){var fix=function(u){try{return new URL(u,__gnBase).href}catch(e){return u}};" +
                        "if(self.importScripts){var oi=self.importScripts;self.importScripts=function(){return oi.apply(self,Array.prototype.map.call(arguments,fix))}}" +
                        "var of=self.fetch;if(of)self.fetch=function(u,o){if(typeof u==='string')u=fix(u);return of.call(self,u,o)};" +
                        "if(self.XMLHttpRequest){var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fix(u);return xo.apply(this,arguments)}}})();";
                    var code = opts && opts.type === "module" ? pre + "import(" + a + ");" : pre + "importScripts(" + a + ");";
                    return new W(URL.createObjectURL(new Blob([code], { type: "application/javascript" })), opts);
                }
            }
        } catch (e) {}
        return new W(url, opts);
    };
    Shim.prototype = W.prototype;
    window.Worker = Shim;
}
// Game portal SDKs (Poki, CrazyGames, GameDistribution). The site removes their
// scripts (ads and tracking), and some copies point at files that don't exist,
// so games that call them stopped at a black screen. This stand-in has every
// call succeed at once: ad breaks end right away and rewarded ads give the reward.
// A game's own stand-in or the real SDK, if it loads, replaces it.
// GameDistribution games load GD's ad SDK (often from a copy on jsDelivr, which
// gets past the ad-host list) and then wait for its events. Its loader is
// blocked in the guard above (script id "gamedistribution-jssdk"), and this
// answers like the SDK would: ready at once, and every "ad" finishes straight
// away (paused → started again; rewarded ads count as watched).
function gdSdkStub() {
    var emit = function (name) { try { var o = window.GD_OPTIONS; if (o && typeof o.onEvent === "function") o.onEvent({ name: name, message: "", status: "success" }); } catch (e) {} };
    var sdk = {
        AdType: { Rewarded: "rewarded", Interstitial: "interstitial", Display: "display", Midroll: "midroll" },
        showAd: function (type) {
            emit("SDK_GAME_PAUSE");
            return new Promise(function (res) { setTimeout(function () { if (type === "rewarded") emit("SDK_REWARDED_WATCH_COMPLETE"); emit("SDK_GAME_START"); res(); }, 60); });
        },
        preloadAd: function () { return Promise.resolve(); },
        cancelAd: function () { return Promise.resolve(); },
        showBanner: function () {}, openConsole: function () {}
    };
    try { Object.defineProperty(window, "gdsdk", { configurable: true, get: function () { return sdk; }, set: function () {} }); } catch (e) { window.gdsdk = sdk; }
    var ready = function () { emit("SDK_READY"); emit("SDK_GAME_START"); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(ready, 0); }); else setTimeout(ready, 0);
}
function portalSdkStub() {
    var make = function () {
        var fn = function () {
            for (var i = 0; i < arguments.length; i++) {
                var a = arguments[i];
                if (a && typeof a === "object") {
                    var cb = a.callbacks || a;
                    ["adFinished", "onClose", "onRewarded", "onComplete", "afterAd", "adComplete", "onAdFinished", "onFinish"].forEach(function (k) {
                        if (typeof cb[k] === "function") setTimeout(function () { try { cb[k](true); } catch (e) {} }, 0);
                    });
                }
            }
            return Promise.resolve(true);
        };
        return new Proxy(fn, {
            get: function (t, k) {
                if (k === "then") return undefined;
                if (k === Symbol.toPrimitive) return function () { return ""; };
                if (/^(isAdBlocked|adblockDetected|isAdblock)/.test(String(k))) return function () { return false; };
                if (!(k in t)) t[k] = make();
                return t[k];
            }
        });
    };
    ["PokiSDK", "CrazyGames", "gdsdk"].forEach(function (n) { try { if (!(n in window)) window[n] = make(); } catch (e) {} });
}
// Construct 3 games work out where their files are from the page's address. Game
// pages here are written into the game window, so that address is GN 2.0's and
// they looked for their files on this site (scripts/c3runtime.js → 404) and never
// started. Tell them the real folder (the page's <base>), and run them without
// helper workers, which can't start from another site.
function construct3Hook() {
    try {
        var RI;
        var wrap = function (C) {
            // Some library copies were hand-patched to find their worker through <base>,
            // but their engine scripts still load from the page's address (this site),
            // so they stopped at a blank screen (Nijika's Ahoge). They get the same
            // treatment; the worker shim below undoes their patch's doubled addresses.
            var W = function (opts) {
                opts = opts || {};
                try {
                    var base = document.baseURI;
                    if (!opts.baseUrl && !opts.runtimeBaseUrl && new URL(base).origin !== location.origin) { opts.baseUrl = base; opts.runtimeBaseUrl = base; opts.useWorker = false; }
                } catch (e) {}
                return new C(opts);
            };
            W.prototype = C.prototype;
            Object.setPrototypeOf(W, C);
            return W;
        };
        Object.defineProperty(window, "RuntimeInterface", { configurable: true, enumerable: true,
            get: function () { return RI; }, set: function (C) { RI = typeof C === "function" ? wrap(C) : C; } });
    } catch (e) {}
}
// Some engines' pages (Defold: Dan The Man) pin <body> in place with no size of
// its own and let the game hang out of it. Real graphics chips draw that fine,
// but when the browser draws 3D in software (no graphics driver: "Microsoft
// Basic Render Driver", many Chromebooks, blocked or old graphics chips) it
// clips the game to that empty box and the screen stays white. Give any such
// pinned box around a game canvas the whole window; it looks the same either way.
// A pinned box that's only a little bigger (a coin counter's size) gets clipped the
// same way on any computer once overflow is hidden, so that counts too.
function softwareDrawHook() {
    function fix() {
        try {
            var list = document.getElementsByTagName("canvas");
            for (var i = 0; i < list.length; i++) {
                var c = list[i];
                if (c.offsetWidth < 100 || c.offsetHeight < 100) continue;
                for (var el = c.parentElement; el && el !== document.documentElement; el = el.parentElement) {
                    if (getComputedStyle(el).position !== "fixed") continue;
                    var r = el.getBoundingClientRect();
                    // Empty, or much smaller than the game inside it (Royal Towers: a 124x55
                    // <body> around a full-size game, cut off when the page hides overflow)
                    if (r.width >= c.offsetWidth * 0.9 && r.height >= c.offsetHeight * 0.9) continue;
                    el.style.top = el.style.left = el.style.right = el.style.bottom = "0";
                }
            }
        } catch (e) {}
    }
    document.addEventListener("DOMContentLoaded", fix);
    window.addEventListener("load", fix);
    window.addEventListener("resize", fix);
    [1000, 3000, 8000, 20000].forEach(function (t) { setTimeout(fix, t); });
}
function unityStreamingAssetsFix(html) {
    if (typeof html !== "string" || !/streamingAssetsUrl/.test(html)) return html;
    const base = (/<base\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i.exec(html) || [])[1];
    if (!base || !/^https?:/i.test(base)) return html;
    return html.replace(/(streamingAssetsUrl\s*:\s*)(["'])([^"':?#]+)\2/g, (m, pre, q, path) => {
        try { return pre + q + new URL(path, base).href + q; } catch (e) { return m; }
    });
}
function cleanGameHtml(html) {
    if (typeof html !== "string") return html;
    if (isKnownBadGame(html)) { const e = new Error("This game file contains a known malicious script"); e.blocked = true; throw e; }
    // Some library files contain the whole page twice, one after the other. The
    // game then starts twice on the same canvas and crashes (Unity: "null function"),
    // so keep only the first copy. But some UBZone files start with an empty page
    // (just a title and styles) and the real game after it; there, keep the game.
    // Only a real end of page counts: one followed by more HTML (or nothing).
    // Eaglercraft (Minecraft 1.8.8) has "</html>" inside its own code, as text
    // for a popup window; cutting there threw away half the game (black screen).
    const endRe = /<\/html\s*>/gi;
    let firstEnd = -1, em;
    while ((em = endRe.exec(html))) {
        if (/^\s*(<|$)/.test(html.slice(em.index + em[0].length, em.index + em[0].length + 200))) { firstEnd = em.index; break; }
    }
    if (firstEnd !== -1 && /<html\b/i.test(html.slice(firstEnd))) {
        const first = html.slice(0, firstEnd);
        if (/<(script|canvas|iframe|embed|object)\b/i.test(first)) {
            html = first + "</html>";
            console.info("Removed a duplicated copy of the game page");
        } else {
            html = html.slice(firstEnd).replace(/^<\/html\s*>/i, "");
            console.info("Skipped an empty page in front of the game");
        }
    }
    const pagePins = pinsForPage(html);
    html = pinLibraryLinks(html, pagePins);
    html = fixMergedUnityParts(html);
    html = fixGameMakerOrder(html);
    html = useLocalRuffle(html);
    // Unity looks for StreamingAssets from the page's own address and ignores its
    // <base>, so games that load level files from there (Fork n Sausage) asked GN 2.0
    // for them and got "Unable to load asset bundle". Give it the full address.
    html = unityStreamingAssetsFix(html);
    html = useLocalLibs(html);
    // A typo in one library copy (Ace Attorney Investigations): the "a" of
    // response.arrayBuffer() ended up after EJS_color = "…";
    html = html.replace(/\.rrayBuffer\(/g, ".arrayBuffer(").replace(/(EJS_color\s*=\s*"[^"\n]*";)a(\s)/g, "$1$2");
    // Some copies (Poly Track) download their worker's code with fetch() and
    // turn it into a blob: URL, but the game can ask for the Worker before that
    // download finishes, on slow connections or Chromebooks. It then starts a
    // Worker at ".../undefined" and shows "unexpected error". Get the code
    // right away instead (synchronously), so it's ready before the game starts.
    html = html.replace(/\bfetch\(\s*(["'])([^"'\s]*worker[^"'\s]*\.js)\1\s*\)\s*\.then\(\s*(\w+)\s*=>\s*\3\.text\(\)\s*\)/gi,
        (m, q, file) => `Promise.resolve((function(){try{var x=new XMLHttpRequest();x.open("GET",${JSON.stringify(file)},false);x.send();if(x.status>=200&&x.status<300)return x.responseText}catch(e){}return null})()).then(t=>t!==null?t:fetch(${JSON.stringify(file)}).then(r=>r.text()))`);
    // Escape Road 3 (and other GMSoft Unity games): the page makes `config` inside a
    // function, but the game's engine file uses a global `config` as soon as it loads,
    // so after the whole download it stopped with "config is not defined". Make it global.
    if (/GMSOFT_SDKTYPE/.test(html)) html = html.replace(/\bvar config = \{/, "var config = window.config = {");
    // Leftovers from games copied off Google Sites (Tiny Fishing): Google Sites' own
    // start-up calls, which threw "gadgets is not defined" here
    html = html.replace(/<script>\s*gadgets\.[^<]{0,400}<\/script>/g, "")
        .replace(/<script>\s*window\.google\.csi\.tick\w*\(\);?\s*<\/script>/g, "");
    // YouTube Playables ports (Bridge Race, Color Match...): the game asks for its saved
    // progress while starting, and the answer is passed to unityGameInstance, which is
    // only set once Unity has started, so it threw "Cannot read properties of null
    // (reading 'SendMessage')" and the save never loaded. Messages wait until it's ready.
    if (/var unityGameInstance = null;/.test(html) && /ytgame/.test(html)) {
        html = html.replace("var unityGameInstance = null;", "var __gnYtQueue = [], unityGameInstance = { SendMessage: function () { __gnYtQueue.push(arguments); } };")
            .replace(/unityGameInstance = unityInstance;/, "unityGameInstance = unityInstance; __gnYtQueue.forEach(function (a) { try { unityInstance.SendMessage.apply(unityInstance, a); } catch (e) {} }); __gnYtQueue = [];");
    }
    // "Only run on our own site" checks: when framed by any other site, Angry
    // Birds Chrome deleted its game area every half second (black page).
    html = html.replace(/\bwindow\.self\s*!==?\s*window\.top\s*&&\s*window\.top\.location\.host\.match\(/g, m => "false && " + m);
    // Angry Birds Chrome: on screens wider than 1300px the game puts an ad into
    // #rightBannerContainer, and its cutscenes use #ytPlayerContainer. This copy
    // of the page has neither, so the game crashed before its menu on most
    // computers. Give it empty, hidden ones.
    if (/fowl\/fowl\.nocache\.js/.test(html)) {
        // Google's old payments library, over plain http (browsers block that on an
        // https site), then google.load('payments') threw "google is not defined"
        html = html.replace(/<script\b[^>]*\bsrc=["']https?:\/\/www\.google\.com\/jsapi["'][^>]*>\s*<\/script>/gi, "")
            .replace(/<script\b[^>]*>\s*google\.load\(\s*['"]payments['"](?:(?!<\/script>)[\s\S])*<\/script>/gi, "");
        const missing = ["rightBannerContainer", "ytPlayerContainer"].filter(id => !new RegExp(`id=["']${id}["']`).test(html));
        if (missing.length) {
            const divs = missing.map(id => `<div id="${id}" style="${id === "rightBannerContainer" ? "display:none" : "position:absolute;width:0;height:0;overflow:hidden"}"></div>`).join("");
            html = /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, m => divs + m) : html + divs;
        }
    }
    // Moto X3M (1 and 2) pages have no <!DOCTYPE>, so they run in quirks mode, where
    // the page's height grows with the game. The game sizes itself from that height,
    // so it kept growing past the bottom of the window and looked zoomed in (only
    // the top of it showed). With a doctype it fits the window like it should.
    if (!/^\s*(<!--[\s\S]*?-->\s*)*<!doctype/i.test(html) && /motox3m|\/m3m\/m3m\.min\.js|\/moto\d*\//i.test(html)) html = "<!DOCTYPE html>" + html;
    let removed = 0;
    // The real Yandex SDK replaces the stand-in above and then never finishes starting
    if (/YaGames/.test(html)) html = html.replace(/<script\b[^>]*\bsrc\s*=\s*["']?[^"'\s>]*(?:yandex-sdk\.js|yandex\.ru\/games\/sdk|\/sdk\.js|^sdk\.js)[^>]*>\s*<\/script\s*>/gi, () => { removed++; return ""; });
    let out = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (whole, attrs, code) => {
        const src = (attrs.match(/\bsrc\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
        if (src && new RegExp(AD_HOST_PATTERN, "i").test((() => { try { return new URL(src, "https://x/").hostname; } catch { return ""; } })())) {
            removed++; return "";
        }
        if (!src && isObfuscatedAdScript(code)) { removed++; return ""; }
        // Inline Google Analytics setup: window.dataLayer / gtag('config', 'G-…')
        if (!src && code.length < 3000 && /gtag\(\s*['"](config|js)['"]|googletagmanager|google-analytics/.test(code)) { removed++; return ""; }
        return whole;
    });
    // Empty side-banner ad slots
    out = out.replace(/<div id="sidebarad[12]">\s*<div class="sidebar-close"[^>]*>[\s\S]*?<\/div>\s*<\/div>/gi, "");
    // Backup: if any ad script survives, stop it from loading anything from ad hosts.
    const guard = `<script>window.dataLayer=[];window.gtag=function(){};window.ga=function(){};window._gaq=window._gaq||[];(function(){var bad=new RegExp(${JSON.stringify(AD_HOST_PATTERN)},"i");` +
        `function blocked(u){try{return bad.test(new URL(u,location.href).hostname)}catch(e){return false}}` +
        `[window.HTMLScriptElement,window.HTMLIFrameElement].forEach(function(C){if(!C)return;var d=Object.getOwnPropertyDescriptor(C.prototype,"src");` +
        `if(!d||!d.set)return;Object.defineProperty(C.prototype,"src",{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){if(blocked(v)||this.id==="gamedistribution-jssdk")return;d.set.call(this,v)}})});` +
        `var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if(/^src$/i.test(n)&&(this instanceof HTMLScriptElement||this instanceof HTMLIFrameElement)&&blocked(v))return;return sa.apply(this,arguments)};` +
        `try{var of=window.fetch;if(of)window.fetch=function(u){try{if(blocked(typeof u==="string"?u:u&&u.url))return Promise.resolve(new Response("",{status:204}))}catch(e){}return of.apply(this,arguments)};` +
        `var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){if(blocked(u)){arguments[1]="data:,";}return xo.apply(this,arguments)};` +
        `if(navigator.sendBeacon){var sb=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u){return blocked(u)?true:sb.apply(null,arguments)}}` +
        `var ID=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");if(ID&&ID.set)Object.defineProperty(HTMLImageElement.prototype,"src",{configurable:true,enumerable:ID.enumerable,get:ID.get,set:function(v){if(blocked(v))return;ID.set.call(this,v)}});` +
        `var WS=window.WebSocket;if(WS){window.WebSocket=function(u,p){if(blocked(u))throw new DOMException("Blocked","SecurityError");return p===undefined?new WS(u):new WS(u,p)};window.WebSocket.prototype=WS.prototype;["CONNECTING","OPEN","CLOSING","CLOSED"].forEach(function(k){window.WebSocket[k]=WS[k]})}}catch(e){}` +
        `})();<\/script><style>#sidebarad1,#sidebarad2{display:none!important}</style>` +
        // Game files load from other sites, so their stylesheets can't be read from
        // here. Some game plugins (e.g. Newgrounds.io in Unity games) read every
        // stylesheet when they start and crash on that; give them an empty list.
        `<script>(function(){try{var P=CSSStyleSheet.prototype;["cssRules","rules"].forEach(function(k){var d=Object.getOwnPropertyDescriptor(P,k);` +
        `if(!d||!d.get)return;Object.defineProperty(P,k,{configurable:true,enumerable:d.enumerable,get:function(){try{return d.get.call(this)}catch(e){return []}}})})}catch(e){}})();<\/script>` +
        (typeof gameProgressHook === "function" ? `<script>(${gameProgressHook.toString()})();<\/script>` : "") +
        (typeof gameDataHook === "function" ? `<script>(${gameDataHook.toString()})();<\/script>` : "") +
        (typeof gameErrorHook === "function" ? `<script>(${gameErrorHook.toString()})();<\/script>` : "") +
        (typeof gameFitHook === "function" ? `<script>(${gameFitHook.toString()})();<\/script>` : "") +
        (/RuntimeInterface|c3runtime|supportcheck\.js/.test(html) ? `<script>(${construct3Hook.toString()})();<\/script>` : "") +
        (/GD_OPTIONS|gamedistribution-jssdk/.test(html) ? `<script>(${gdSdkStub.toString()})();<\/script>` : "") +
        (/PokiSDK|poki-sdk|CrazyGames|crazygames-sdk|gdsdk/.test(html) ? `<script>(${portalSdkStub.toString()})();<\/script>` : "") +
        (/YaGames/.test(html) ? `<script>(${yandexSdkStub.toString()})();<\/script>` : "") +
        (/adBreak|adConfig|adsbygoogle/.test(html) ? `<script>(${h5AdsStub.toString()})();<\/script>` : "") +
        // GameAnalytics (gameanalytics.com is blocked as tracking): games built with
        // its Unity plugin call it and crash when it's missing (BoxRob). A stand-in
        // that accepts any call; a game that brings its own copy just replaces it.
// (Not under its second name in Construct 3 games: to them that name means "running as
        // a phone app", and Jump Only crashed asking which phone, "reading 'platform'".)
        `<script>if(!window.gameanalytics){(function(){var p=new Proxy(function(){},{get:function(t,k){return k===Symbol.toPrimitive?function(){return 0}:k==="then"?undefined:p},apply:function(){return p}});window.gameanalytics=p;${/RuntimeInterface|c3runtime|supportcheck\.js/.test(html) ? "" : "window.GameAnalytics=window.GameAnalytics||p"}})()}<\/script>` +
        `<script>(${gameImageHook.toString()})();<\/script>` +
        `<script>(${crossOriginWorkerHook.toString()})();<\/script>` +
        (/audioWorklet|AudioWorklet|\.worklet/.test(html) || /godot|\.pck\b/i.test(html) ? `<script>(${audioWorkletHook.toString()})();<\/script>` : "") +
        `<script>(${softwareDrawHook.toString()})();<\/script>` +
        `<script>(${gameStorageHook.toString()})();<\/script>` +
        (typeof gameMuteHook === "function" ? `<script>(${gameMuteHook.toString()})();<\/script>` : "") +
        (typeof gamePauseHook === "function" ? `<script>(${gamePauseHook.toString()})();<\/script>` : "") +
        `<script>(${gameAudioUnlockHook.toString()})();<\/script>` +
        (Object.keys(pagePins).length ? `<script>(${pinLinksHook.toString()})(${JSON.stringify(pagePins)});<\/script>` : "") +
        (/UnityLoader/.test(html) ? `<script>(${unityMobileHook.toString()})();<\/script>` : "") +
        (/unity/i.test(html) && /<base\b/i.test(html) ? `<script>(${unityStreamingAssetsHook.toString()})();<\/script>` : "") +
        (/["']runner\.js["']/.test(html) && /["']index\.js["']/.test(html) ? `<script>(${gameMakerOrderHook.toString()})();<\/script>` : "") +
        (/new Blob\(/.test(html) && /\.part/i.test(html) ? `<script>(${bigBlobHook.toString()})();<\/script>` : "") +
        // Last, so it wraps the loading bar's fetch hook and sees what the game sees
        ((g => g ? `<script>(${partGuardHook.toString()})(${JSON.stringify(g.sizes).replace(/</g, "\\u003c")}, ${JSON.stringify(g.big).replace(/</g, "\\u003c")});<\/script>` : "")(partSizesForPage(html)));
    out = rewriteBigScripts(out, (partSizesForPage(html) || {}).big);
    if (/<head\b[^>]*>/i.test(out)) out = out.replace(/<head\b[^>]*>/i, m => m + guard);
    else if (/<!doctype[^>]*>/i.test(out)) out = out.replace(/<!doctype[^>]*>/i, m => m + guard);
    else out = guard + out;
    if (removed) console.info(`Removed ${removed} ad/tracker script(s) from game`);
    return out;
}

async function fetchWithFallback(rawUrl, onTry) {
    // Sizes of split game files, for the split-file guard (don't wait long for them)
    if (!gamePartSizes) await Promise.race([loadPartSizes(), new Promise(r => setTimeout(r, 3000))]);
    // Washed library games: from this site first, then its GitHub mirrors
    if (rawUrl.startsWith("washed:")) {
        const path = rawUrl.slice(7);
        const urls = [new URL(path, location.href).href, ...mirrorUrls("SCHSwork", "math", "main", path)];
        // "no-cache": always ask whether the page changed (cheap when it hasn't), so a
        // fixed game reaches players right away instead of after the 10-minute cache
        const html = await fetchFirst(urls, { timeoutMs: 30000, stagger: 2500, onTry, cache: "no-cache", validate: res => res.text() });
        return adaptGameToMirrors(cleanGameHtml(html));
    }
    // GN Originals: "gh:owner/repo@sha/path"
    if (typeof parseGhUrl === "function" && parseGhUrl(rawUrl)) {
        // Flash games listed as a .swf (checked collections): the page is made here
        const swfPage = typeof isUbzoneGhUrl === "function" && isUbzoneGhUrl(rawUrl) && typeof mirrorSwfPage === "function" ? mirrorSwfPage(rawUrl) : null;
        let html = swfPage || await fetchOriginalHtml(rawUrl, onTry);
        html = fixGamePage(html, parseGhUrl(rawUrl).path);
        // Checked collections (UBZone, Selenite, 55GMS): keep their own links on the
        // checked version (ubzone.js); Selenite and 55GMS pages also get the ad cleaner
        if (typeof isUbzoneGhUrl === "function" && isUbzoneGhUrl(rawUrl)) {
            html = pinUbzoneRefs(html, rawUrl);
            if (typeof fixMirrorRuffle === "function") html = fixMirrorRuffle(html);
            if (typeof fixMirrorPageBugs === "function") html = fixMirrorPageBugs(html);
            if (typeof mirrorNeedsClean === "function" && mirrorNeedsClean(rawUrl)) html = cleanGameHtml(html);
        }
        return adaptGameToMirrors(html);
    }
    // Game pages: try every source (jsDelivr, GitHub, the backups), working ones first
    const suffix = rawUrl.replace("{HTML_URL}", "").replace("{COVER_URL}", "").replace(/^\//, "");
    const isHtml = rawUrl.includes("{HTML_URL}");
    const candidates = isHtml
        ? mirrorUrls("freebuisness", "html", LIBRARY_REF, suffix)
        : [rawUrl.replace("{COVER_URL}", coverURL).replace("{HTML_URL}", htmlURL)];
    const html = await fetchFirst(candidates, { timeoutMs: 30000, stagger: 2500, onTry, validate: res => res.text() });
    return adaptGameToMirrors(cleanGameHtml(isHtml ? fixGamePage(html, suffix) : html));
}

// Game pages started early (card hover). Kept briefly, at most a few.
const zonePrefetch = new Map();
function prefetchZone(file) {
    if (!file || !file.url || file.url.startsWith("http") || isZoneDisabled(file.id)) return;
    if (typeof isPartnerZone === "function" && isPartnerZone(file)) return;
    if (zonePrefetch.has(file.url)) return;
    const p = fetchWithFallback(file.url);
    p.catch(() => zonePrefetch.delete(file.url));
    zonePrefetch.set(file.url, p);
    setTimeout(() => zonePrefetch.delete(file.url), 120000);
    while (zonePrefetch.size > 4) zonePrefetch.delete(zonePrefetch.keys().next().value);
}
function loadZoneHtml(url) {
    const p = zonePrefetch.get(url);
    zonePrefetch.delete(url);
    const onTry = typeof noteGameSource === "function" ? noteGameSource : null;
    return p ? p.catch(() => fetchWithFallback(url, onTry)) : fetchWithFallback(url, onTry);
}

function openRandomZone() {
    // Skip external links and owner-disabled games
    // If a game is open, don't pick that same game again
    const currentId = zoneViewer.style.display === "flex" ? document.getElementById('zoneId').textContent : null;
    const playable = zones.filter(zone => zone.url && !zone.url.startsWith("http") && !isZoneDisabled(zone.id) && zone.id + '' !== currentId);
    if (playable.length === 0) {
        notify("Games are still loading. Try again in a second.");
        return;
    }
    openZone(playable[Math.floor(Math.random() * playable.length)]);
}

function openZone(file, ramOk) {
    if (isZoneDisabled(file.id)) {
        notify(takedownRemovedIds.has(String(file.id)) ? "This game was removed after a request from its owner." : "This game has been turned off by the site owner.");
        return;
    }

    // Too heavy for this device's memory: ask first, once per game (js/library.js)
    const ramNote = !ramOk && typeof lowRamWarning === "function" ? lowRamWarning(file) : "";
    if (ramNote) {
        askConfirm(ramNote, { title: "This game may be too much for this device", confirmText: "Play anyway", cancelText: "Go back" })
            .then(yes => { if (yes) { rememberLowRamOk(file.id); openZone(file, true); } });
        return;
    }

    // Games that keep their progress on their own server (GN Craft): no site saves
    window.gnNoSaveGame = !!file.noSaves;
    if (typeof renderSaveChip === "function") renderSaveChip();
    if (file.url.startsWith("http") && !file.inPlayer) {
        window.open(file.url, "_blank");
    } else if (typeof isPartnerZone === "function" && isPartnerZone(file)) {
        // Partner game (html5games.com): plays from Famobi's own site and may show their ads
        document.getElementById('zoneName').textContent = file.name;
        document.getElementById('zoneId').textContent = file.id;
        document.getElementById('zoneAuthor').textContent = file.author ? "by " + file.author : "";
        document.getElementById('zoneAuthor').href = file.authorLink;
        setPartnerNotice(file);
        zoneViewer.style.display = "flex";
        zoneViewer.hidden = false;
        addRecentZone(file.id);
        if (typeof sendHomePlay === "function") sendHomePlay(file.id);
        startPlaytime(file.id);
        currentGameId = String(file.id);
        rememberOpenGame(file.id);
        updateRatingBar(file.id);
        if (typeof endGameLoad === "function") endGameLoad(true);
        zoneOpenToken++;
        try { openPartnerFrame(file); }
        catch (error) {
            closeZone();
            notify(`Couldn't open ${file.name}.`, { type: "error" });
        }
    } else {
        if (typeof setPartnerNotice === "function") setPartnerNotice(null);
        if (typeof resetFrameAfterPartner === "function") resetFrameAfterPartner();
        // Show viewer immediately with a loading indicator
        document.getElementById('zoneName').textContent = file.name;
        document.getElementById('zoneId').textContent = file.id;
        document.getElementById('zoneAuthor').textContent = file.author ? "by " + file.author : "";
        if (file.authorLink) {
            document.getElementById('zoneAuthor').href = file.authorLink;
        } else {
            document.getElementById('zoneAuthor').removeAttribute('href');
        }
        zoneViewer.style.display = "flex";
        zoneViewer.hidden = false;
        addRecentZone(file.id);
        if (typeof sendHomePlay === "function") sendHomePlay(file.id);
        startPlaytime(file.id);
        currentGameId = String(file.id);
        rememberOpenGame(file.id);
        updateRatingBar(file.id);
        gnEarnOnOpen(file);
        // Staff play-testing a held-back game: the "Works, add it" bar (admin.js)
        if (typeof startGameTestBar === "function") startGameTestBar(file);
        beginGameLoad(file);
        // Every game gets a brand-new frame. Writing a game into the frame the last
        // game used keeps that game's variables around, which breaks the next one
        // (e.g. "Identifier 'GODOT_CONFIG' has already been declared").
        replaceZoneFrame();
        const token = ++zoneOpenToken;
        // A page of GN 2.0's own that plays in the normal player (play/<name>/,
        // e.g. GN Craft): load it at its own address so its links and sign-in work
        if (file.inPlayer) {
            markGamePageWritten();
            zoneFrame.addEventListener("load", () => { if (token === zoneOpenToken) endGameLoad(); }, { once: true });
            zoneFrame.src = file.url;
            startGameScrollTidy();
            return;
        }
        zoneFrame.contentDocument.open();
        zoneFrame.contentDocument.write(gameLoadingScreenHtml(file));
        zoneFrame.contentDocument.close();
        // A big game's own loader replaces the loading screen (and its note) quickly, so
        // say it once more on top, once per game per visit
        try {
            const note = typeof bigGameNote === "function" ? bigGameNote(file) : "";
            if (note && !(openZone.bigNoted ||= new Set()).has(String(file.id))) {
                openZone.bigNoted.add(String(file.id));
                setTimeout(() => { if (typeof currentGameId !== "undefined" && currentGameId === String(file.id) && zoneViewer.style.display === "flex") notify(note, { type: "info", duration: 9000 }); }, 4000);
            }
        } catch {}
        // Off the card behind the game now, so Space or Enter can't open it again
        if (typeof gnGameKeysAfterWrite === "function") gnGameKeysAfterWrite();
        startGameScrollTidy();
        loadZoneHtml(file.url).then(html => {
            if (token !== zoneOpenToken) return; // another game was opened meanwhile
            if (zoneFrame.contentDocument === null) replaceZoneFrame();
            markGamePageWritten();
            zoneFrame.contentDocument.open();
            zoneFrame.contentDocument.write(html);
            zoneFrame.contentDocument.close();
            startGameScrollTidy();
            // Keys go to the game, not the card that opened it (js/game-keys.js)
            if (typeof gnGameKeysAfterWrite === "function") gnGameKeysAfterWrite();
        }).catch(error => {
            endGameLoad(true);
            closeZone();
            if (error && error.blocked) notify(`${file.name} was blocked to keep you safe. Its game files were found to contain malicious code (added to the outside game library on October 11), so it can't be played right now.`, { type: "error", duration: 9000 });
            else notify(`Couldn't load ${file.name} from any of the game sources. Check your internet connection, or try again in a few minutes.`, { type: "error" });
            // Every source failed while online: worth a look (a game file may be missing)
            if (typeof reportError === "function" && navigator.onLine !== false && !(error && error.blocked)) {
                reportError("game-load", "Couldn't load the game from any source: " + ((error && error.message) || error), {
                    keep: true, stack: error && error.stack, gameId: file.id, gameName: file.name, detail: String(file.url || "").slice(0, 200) });
            }
        });
    }
}

// ── No scrollbar inside a game unless there's really somewhere to scroll ──
// Lots of games are a few pixels taller/wider than the screen (the page's default
// margin, a canvas set to 100vh, an "overflow: scroll" left on), which puts a
// useless scrollbar next to the game. If the game fits (within a little slack),
// its scrollbars are hidden; if it's really bigger than the screen, they stay.
// Checked about once a second, since games resize themselves after they load.
const GAME_SCROLL_SLACK = 24;   // px of overflow that still counts as "fits"
let gameScrollTimer = null;
function tidyGameScrollbars() {
    if (zoneViewer.style.display !== "flex" || !zoneFrame) return;
    let doc;
    try { doc = zoneFrame.contentDocument; } catch (_) { return; }   // other site's page: can't touch it
    if (!doc || !doc.documentElement || !doc.body) return;
    try {
        const sc = doc.scrollingElement || doc.documentElement;
        const fits = sc.scrollWidth - sc.clientWidth <= GAME_SCROLL_SLACK
                  && sc.scrollHeight - sc.clientHeight <= GAME_SCROLL_SLACK;
        let tag = doc.getElementById("gn-no-scrollbar");
        if (fits && !tag) {
            tag = doc.createElement("style");
            tag.id = "gn-no-scrollbar";
            tag.textContent = "html, body { overflow: hidden !important; }";
            (doc.head || doc.documentElement).appendChild(tag);
            sc.scrollTop = 0; sc.scrollLeft = 0;
        } else if (!fits && tag) {
            tag.remove();   // the game grew past the screen: let it scroll again
        }
    } catch (_) {}
}
function startGameScrollTidy() {
    clearInterval(gameScrollTimer);
    gameScrollTimer = setInterval(() => {
        if (zoneViewer.style.display !== "flex") { clearInterval(gameScrollTimer); gameScrollTimer = null; return; }
        tidyGameScrollbars();
    }, 1000);
    setTimeout(tidyGameScrollbars, 50);
}
addEventListener("resize", () => { if (gameScrollTimer) setTimeout(tidyGameScrollbars, 150); });

let zoneOpenToken = 0;
// A closed game isn't thrown away at once: it's muted and hidden, told to save
// (the way it would if the tab were closing), and removed once its save is
// written (3 s at most). Games that save on exit, and Unity games that keep
// saves in memory until they sync, used to lose the last few minutes.
// gnGameFlush is the newest closed game's save finishing; the cloud save and
// the save backups wait for it.
window.gnGameFlush = Promise.resolve();
function retireGameFrame(frame) {
    if (!frame || frame.__retiring) return;
    // Partner games are on their own sites: nothing here can ask them to save
    if (frame.dataset && frame.dataset.partner) { if (frame.parentNode) frame.parentNode.removeChild(frame); return; }
    frame.__retiring = true;
    frame.removeAttribute("id");
    let win = null;
    try { win = frame.contentWindow; } catch {}
    try { if (win && win.__gnSetMuted) win.__gnSetMuted(true); } catch {}
    // A closed game stops reporting errors: its unfinished downloads fail as it goes
    // (FNF reported every chart file it was still preloading, 10 at once, under the
    // name of the game opened next)
    try { if (win) win.__gnRetired = true; } catch {}
    try { win && win.document.querySelectorAll("audio,video").forEach(m => { try { m.pause(); } catch {} }); } catch {}
    // Out of sight at the size it had, so the game doesn't see a resize
    try {
        const r = frame.getBoundingClientRect();
        if (r.width && r.height) { frame.style.width = r.width + "px"; frame.style.height = r.height + "px"; }
    } catch {}
    frame.style.position = "fixed";
    frame.style.left = "-20000px";
    frame.style.top = "0";
    frame.style.visibility = "hidden";
    frame.style.pointerEvents = "none";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    const remove = () => { try { if (frame.parentNode) frame.parentNode.removeChild(frame); } catch {} };
    window.gnGameFlush = flushGameWindow(win, 3000).then(remove, remove);
}
function replaceZoneFrame() {
    // Another game was open: let it save first, like closing it
    if (zoneFrame && zoneFrame.parentNode && !zoneFrame.__retiring) retireGameFrame(zoneFrame);
    zoneFrame = document.createElement("iframe");
    zoneFrame.id = "zoneFrame";
    // Let the game play sound and use fullscreen/controllers like a normal page
    zoneFrame.setAttribute("allow", "autoplay; fullscreen; gamepad");
    zoneViewer.appendChild(zoneFrame);
    if (typeof attachPanicKeyToFrame === "function") zoneFrame.addEventListener("load", attachPanicKeyToFrame);
}

function aboutBlank() {
    const newWindow = window.open("about:blank", "_blank");
    let zone = zones.find(zone => zone.id + '' === document.getElementById('zoneId').textContent);
    if (zone && typeof isPartnerZone === "function" && isPartnerZone(zone)) {
        if (newWindow) newWindow.location.href = partnerPlayUrl(zone);
        return;
    }
    fetchWithFallback(zone.url).then(html => {
        if (newWindow) {
            newWindow.document.open();
            newWindow.document.write(html);
            newWindow.document.close();
        }
    }).catch(() => notify("Couldn't open the game in a new tab. Try again in a few minutes.", { type: "error" }));
}

// Refreshing the page reopens the game you were in (this tab only, and only
// for a refresh: a new visit or a typed address still starts on the home page)
const OPEN_GAME_KEY = "gnmath-open-game";
const REOPEN_GAME_SETTING = "gnmath-reopen-game";   // Settings → Games: on unless turned off
function getReopenGameOnRefresh() { try { return localStorage.getItem(REOPEN_GAME_SETTING) !== "false"; } catch { return true; } }
function setReopenGameOnRefresh(on) { try { localStorage.setItem(REOPEN_GAME_SETTING, on ? "true" : "false"); } catch {} }
function rememberOpenGame(id) { try { sessionStorage.setItem(OPEN_GAME_KEY, String(id)); } catch {} }
let reopenChecked = false;
function reopenGameAfterRefresh() {
    if (reopenChecked) return;
    reopenChecked = true;
    let id = null;
    try { id = sessionStorage.getItem(OPEN_GAME_KEY); } catch {}
    if (!id) return;
    const nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
    if (!nav || nav.type !== "reload" || !getReopenGameOnRefresh()) { try { sessionStorage.removeItem(OPEN_GAME_KEY); } catch {} return; }
    const zone = zones.find(z => String(z.id) === id);
    if (zone && !isZoneDisabled(zone.id) && (zone.inPlayer || !String(zone.url || "").startsWith("http"))) setTimeout(() => openZone(zone), 0);
}
// Gamble Zone tokens: trying a new game pays once (the server checks it's new);
// Poly Track links this browser's racer to the account (for leaderboard prizes),
// now and again when it's closed (a first-time racer only gets a key once playing)
function gnEarnOnOpen(file) {
    try {
        if (typeof gzEarnTried === "function" && typeof isAddedWithinDays === "function" && isAddedWithinDays(file, 14)) gzEarnTried(file.id, file.name);
        if (String(file.id) === "123" && typeof gzLinkPolyTrack === "function") { gzLinkPolyTrack(); setTimeout(gzLinkPolyTrack, 60000); }
    } catch (e) {}
}
function closeZone() {
    if (String(currentGameId) === "123" && typeof gzLinkPolyTrack === "function") gzLinkPolyTrack();
    try { sessionStorage.removeItem(OPEN_GAME_KEY); } catch {}
    if (typeof closeGameFatal === "function") closeGameFatal();
    if (typeof stopGameTestBar === "function") stopGameTestBar();
    setTimeout(() => { window.gnNoSaveGame = false; }, 0);   // after the close-save hook has looked
    zoneOpenToken++;
    stopPlaytime();
    if (typeof closeGameMenu === "function") closeGameMenu();
    if (typeof currentGameId !== "undefined") currentGameId = null;
    if (typeof endGameLoad === "function") endGameLoad(true);
    clearInterval(gameScrollTimer); gameScrollTimer = null;
    zoneViewer.hidden = false;
    zoneViewer.style.display = "none";
    if (zoneFrame && zoneFrame.parentNode === zoneViewer) retireGameFrame(zoneFrame);
    clearZoneIdFromUrl(true);
    // Catch up on a redraw that was held back while the game was open
    if (refreshWaitingForGame) scheduleFullRefresh();
}

// Old links/history entries may still carry ?id=… — strip it so the address bar
// (and Chrome's autocomplete) doesn't keep reopening that game.
function clearZoneIdFromUrl(alsoNetplay) {
    try {
        const url = new URL(window.location);
        if (!url.searchParams.has('id') && !url.searchParams.has('play') && !(alsoNetplay && url.searchParams.has('netplay'))) return;
        url.searchParams.delete('id');
        url.searchParams.delete('play');
        // A WASM-4 join code is only for the game it opened (see "netplay" above)
        if (alsoNetplay) url.searchParams.delete('netplay');
        history.replaceState(null, '', url.toString());
    } catch (error) {}
}

function downloadZone() {
    let zone = zones.find(zone => zone.id + '' === document.getElementById('zoneId').textContent);
    if (zone && typeof isPartnerZone === "function" && isPartnerZone(zone)) {
        notify("Partner games play from html5games.com or Playgama, so they can't be downloaded.");
        return;
    }
    fetchWithFallback(zone.url).then(text => {
        const blob = new Blob([text], {
            type: "text/plain;charset=utf-8"
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = zone.name + ".html";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });
}

// Entering or leaving fullscreen gives the keyboard back to the game: js/game-keys.js
function fullscreenZone() {
    if (zoneFrame.requestFullscreen) {
        const p = zoneFrame.requestFullscreen();
        // Minecraft (GN Craft) sprints with Ctrl, and Ctrl+W closes the tab ("Leave
        // site?"). In fullscreen, Chrome lets a page keep keys like that for itself
        // (hold Esc to leave fullscreen instead)
        if (window.gnNoSaveGame && p && p.then) {
            p.then(() => {
                if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {});
                // Keys go to the game, not the page around it
                try { zoneFrame.focus(); zoneFrame.contentWindow.focus(); } catch {}
            }).catch(() => {});
        }
    } else if (zoneFrame.mozRequestFullScreen) {
        zoneFrame.mozRequestFullScreen();
    } else if (zoneFrame.webkitRequestFullscreen) {
        zoneFrame.webkitRequestFullscreen();
    } else if (zoneFrame.msRequestFullscreen) {
        zoneFrame.msRequestFullscreen();
    }
}

function sanitizeData(obj, maxStringLen = 1000, maxArrayLen = 10000) {
    if (typeof obj === 'string') {
      return obj.length > maxStringLen ? obj.slice(0, maxStringLen) + '...[truncated]' : obj;
    }
    
    if (obj instanceof Uint8Array) {
      if (obj.length > maxArrayLen) {
        return `[Uint8Array too large (${obj.length} bytes), truncated]`;
      }
      return obj;
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => sanitizeData(item, maxStringLen, maxArrayLen));
    }
    
    if (obj && typeof obj === 'object') {
      const newObj = {};
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          newObj[key] = sanitizeData(obj[key], maxStringLen, maxArrayLen);
        }
      }
      return newObj;
    }
    
    return obj;
  }

// Owner keys (GitHub token, owner password, site mode, etc.) must never be
// exported to, or imported from, a save file.
function isProtectedStorageKey(key) {
    return key.startsWith("gnmath-owner-");
}

async function saveData() {
    // Same format as cloud saves: keeps binary game data, keys and indexes intact.
    try {
        const bundle = await collectCloudBundle();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([JSON.stringify({ gnmathExport: 2, exportedAt: new Date().toISOString(), bundle })], {
            type: "application/octet-stream"
        }));
        link.download = `gn-math-save-${new Date().toISOString().slice(0, 10)}.data`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (e) {
        console.error(e);
        notify("Couldn't export your data: " + (e.message || e), { type: "error" });
    }
  }

  async function loadData(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function (e) {
        let data;
        try { data = JSON.parse(e.target.result); } catch { notify("That isn't a valid save file.", { type: "error" }); return; }
        if (data && data.gnmathExport === 2 && data.bundle) {
            if (!(await askConfirm("Your game progress and settings on this device will be replaced with the ones in this file.", { title: "Import this save?", confirmText: "Import" }))) return;
            try {
                if (zoneViewer.style.display === "flex") closeZone();
                await applyCloudBundle(data.bundle);
                window.removeEventListener("beforeunload", gnmathBeforeUnloadHandler);
                location.reload();
            } catch (err) {
                notify("Couldn't import that file: " + (err.message || err), { type: "error" });
            }
            return;
        }
        if (data.cookies) {
            data.cookies.split(';').forEach(cookie => {
              document.cookie = cookie.trim();
            });
          }
        
          if (data.localStorage) {
            for (const key in data.localStorage) {
              if (isProtectedStorageKey(key)) continue; // a save file can't change owner settings or the token
              localStorage.setItem(key, data.localStorage[key]);
            }
          }
        
          if (data.sessionStorage) {
            for (const key in data.sessionStorage) {
              sessionStorage.setItem(key, data.sessionStorage[key]);
            }
          }
        
          if (data.indexedDB) {
            for (const dbName in data.indexedDB) {
              const stores = data.indexedDB[dbName];
              await new Promise((resolve, reject) => {
                const request = indexedDB.open(dbName, 1);
                request.onupgradeneeded = e => {
                  const db = e.target.result;
                  for (const storeName in stores) {
                    if (!db.objectStoreNames.contains(storeName)) {
                      db.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
                    }
                  }
                };
                request.onsuccess = e => {
                  const db = e.target.result;
                  const transaction = db.transaction(Object.keys(stores), 'readwrite');
                  transaction.onerror = () => reject(transaction.error);
                  let pendingStores = Object.keys(stores).length;
        
                  for (const storeName in stores) {
                    const objectStore = transaction.objectStore(storeName);
                    objectStore.clear().onsuccess = () => {
                      for (const item of stores[storeName]) {
                        objectStore.put(item);
                      }
                      pendingStores--;
                      if (pendingStores === 0) resolve();
                    };
                  }
                };
                request.onerror = () => reject(request.error);
              });
            }
          }
        
          if (data.caches) {
            for (const cacheName in data.caches) {
              const cache = await caches.open(cacheName);
              await cache.keys().then(keys => Promise.all(keys.map(k => cache.delete(k)))); // clear existing
        
              for (const entry of data.caches[cacheName]) {
                let responseBody;
                if (entry.contentType.includes('application/json')) {
                  responseBody = JSON.stringify(entry.body);
                } else if (entry.contentType.includes('text') || entry.contentType.includes('javascript')) {
                  responseBody = entry.body;
                } else {
                  const binaryStr = atob(entry.body);
                  const len = binaryStr.length;
                  const bytes = new Uint8Array(len);
                  for (let i = 0; i < len; i++) {
                    bytes[i] = binaryStr.charCodeAt(i);
                  }
                  responseBody = bytes.buffer;
                }
                const headers = new Headers({ 'content-type': entry.contentType });
                const response = new Response(responseBody, { headers });
                await cache.put(entry.url, response);
              }
            }
          }
        notify("Save file imported.", { type: "success" });
    };
    reader.readAsText(file);
  }

function getJsonStorage(key, fallback) {
    try {
        const storedValue = localStorage.getItem(key);
        return storedValue ? JSON.parse(storedValue) : fallback;
    } catch (error) {
        return fallback;
    }
}

function setJsonStorage(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

function getDisabledZoneIds() {
    return new Set(getJsonStorage(OWNER_STORAGE_KEYS.disabledZones, []));
}

function setDisabledZoneIds(disabledIds) {
    setJsonStorage(OWNER_STORAGE_KEYS.disabledZones, Array.from(disabledIds));
}

// Games removed after a copyright takedown (takedown.js keeps this up to date)
let takedownRemovedIds = (() => { try { return new Set((JSON.parse(localStorage.getItem("gnmath-takedown-removed") || "{}").ids || []).map(String)); } catch { return new Set(); } })();

// Games hidden in the code itself, with why (separate from the Owner Panel's
// list, which is synced from Firebase). Remove a line to bring a game back.
const HIDDEN_GAMES = {
    "469": "sandstone is a web proxy, not a game, and no longer starts",
    "838": "Vena: the library has only its page, not its game files (it's on itch.io only)",
    // Ubzone games whose source repos (s0n-1m-cr1n3/sc13nc3, matheveryday25/math)
    // were deleted from GitHub, and whose files aren't on any mirror any more
    "300031": "Nebula Client 1.5.2: page gone everywhere",
    "300033": "Odd Future Client 1.5.2: page gone everywhere",
    "300034": "Pi Client 1.8.8: page gone everywhere",
    "300035": "Pneumonoultramicroscopicsilicovolcanoconiosis: page gone everywhere",
    "300036": "PreCCM Client 1.5.2: page gone everywhere",
    "300041": "Where's Baldi: game files gone everywhere",
    // Library games from waycrosspublicmedia/whatver: the repo was deleted, it was
    // too big for jsDelivr to have kept a copy, and the copies found elsewhere only
    // have the page, pointing back at it (checked Dec 17, 2026)
    "530": "SpongeBob SquarePants: Tasty Pastry Party: game files gone everywhere",
    "533": "SpongeBob SquarePants: Krabby Katch: game files gone everywhere",
    // Checked Dec 22, 2026
    "523": "Touhou Mother: its source (aukak/gameports) was deleted and its files are gone everywhere",
    "300059": "Flying Gorilla: half its game data is gone everywhere (Flying Gorilla 3D still works)",
    "276": "Drift Boss: only runs on the sites its maker allows, blank everywhere else",
    "990185": "You Are Jeff Bezos: itch.io doesn't let it play on other sites",
    "370": "Smash Karts: only runs on Tall Team's own servers, which are too unreliable (stuck on Loading...)"
};

// The same game listed twice (from two collections, or twice in the library),
// checked by hand: the same game files, not just the same name. The extra copy is
// hidden while the main one is on the site and turned on, and its links and
// favorites go to the main one. UBZone's Bendy was a broken second copy of Bendy
// and the Ink Machine. Add a line to merge another pair: "extra id": "main id".
const SAME_GAMES = {
    "212": "85",        // Cut the Rope: the same page
    "500100": "887",    // Pokemon Crystal (55GMS): the same ROM as the library's
    "300044": "215"     // Bendy (UBZone): the same Unity build as Bendy and the Ink Machine
};
// The main copy to use instead of this one, or null if this one should show
function sameGameMain(zoneId) {
    const main = SAME_GAMES[String(zoneId)];
    if (!main || typeof zones === "undefined" || !zones.some(z => String(z.id) === main)) return null;
    if (HIDDEN_GAMES[main] || takedownRemovedIds.has(main) || cardCached("disabled", getDisabledZoneIds).has(main)) return null;
    return main;
}

function isZoneDisabled(zoneId) {
    if (HIDDEN_GAMES[String(zoneId)]) return true;
    if (sameGameMain(zoneId)) return true;
    return takedownRemovedIds.has(String(zoneId)) || cardCached("disabled", getDisabledZoneIds).has(String(zoneId));
}

function setZoneDisabled(zoneId, isDisabled) {
    const disabledIds = getDisabledZoneIds();
    if (isDisabled) {
        disabledIds.add(String(zoneId));
    } else {
        disabledIds.delete(String(zoneId));
    }
    setDisabledZoneIds(disabledIds);
    featuredContainer.innerHTML = "";
    sortZones();
    githubAutoSync();
}

function getBrokenReports() {
    return getJsonStorage(OWNER_STORAGE_KEYS.brokenReports, {});
}

function setBrokenReports(reports) {
    setJsonStorage(OWNER_STORAGE_KEYS.brokenReports, reports);
}

function buildBrokenReportsFile() {
    const reports = getBrokenReports();
    const games = Object.values(reports).sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name));
    return {
        totalReports: games.reduce((total, game) => total + game.reports, 0),
        games,
        updatedAt: new Date().toISOString()
    };
}

function downloadJsonFile(fileName, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function saveBrokenReportsFile() {
    downloadJsonFile("broken-reports.json", buildBrokenReportsFile());
}

function reportBrokenZone(file) {
    const zoneId = String(file.id);
    const reports = getBrokenReports();
    const currentReport = reports[zoneId] || {
        id: zoneId,
        name: file.name,
        url: file.url,
        reports: 0,
        firstReportedAt: new Date().toISOString()
    };

    currentReport.name = file.name;
    currentReport.url = file.url;
    currentReport.reports += 1;
    currentReport.lastReportedAt = new Date().toISOString();
    reports[zoneId] = currentReport;
    setBrokenReports(reports);
}

function reportCurrentZone() {
    const zone = zones.find(zone => zone.id + '' === document.getElementById('zoneId').textContent);
    if (!zone) {
        notify("No game is open.");
        return;
    }
    reportBrokenZone(zone);       // owner's local tally (owner panel)
    reportBrokenShared(zone);     // shared count that flags cards for everyone
}

function getOwnerSiteMode() {
    const mode = localStorage.getItem(OWNER_STORAGE_KEYS.siteMode) || "open";
    return OWNER_SITE_MODES.includes(mode) ? mode : "open";
}

function setOwnerSiteMode(mode) {
    const safeMode = OWNER_SITE_MODES.includes(mode) ? mode : "open";
    const changed = safeMode !== getOwnerSiteMode();
    localStorage.setItem(OWNER_STORAGE_KEYS.siteMode, safeMode);
    if (changed || siteModeSync.phase === "failed") {
        siteModeSync = { mode: safeMode, phase: getGithubPat() ? "saving" : "local", at: Date.now(), pushedAt: 0 };
        clearTimeout(siteModeVerifyTimer);
    }
    applyOwnerSiteMode();
    githubAutoSync();
}

// ── Owner's view while the site is closed ──────────────────────────────────
// The owner isn't locked out by their own change: instead of the full screen
// they get a bar saying what visitors see and whether the change has reached
// them yet (saving → saved to GitHub → visitors are getting it).
let siteModeSync = { mode: null, phase: "", at: 0, pushedAt: 0 };
let siteModeVerifyTimer = null;
let siteModePreview = false;
const SITE_MODE_NAMES = { open: "open", locked: "locked", maintenance: "in maintenance", shutdown: "shut down" };
function ownerBypassesLock() { return typeof ownerUnlockedThisTab === "function" && ownerUnlockedThisTab(); }

// ── Getting in while the site is closed ─────────────────────────────────────
// The owner can let chosen accounts through the lock, maintenance and shutdown
// screens, and set a password that lets anyone who knows it through. Both are
// saved with the other owner settings (siteAccess in config/owner-settings.json).
// That file is public, so only a salted PBKDF2 hash of the password is kept.
const SITE_ACCESS_KEY = "gnmath-owner-site-access";
const SITE_PASS_OK_KEY = "gnmath-site-pass-ok";   // the hash this browser unlocked with
const SITE_PASS_ITER = 150000;
function getSiteAccess() {
    let a = null;
    try { a = JSON.parse(localStorage.getItem(SITE_ACCESS_KEY) || "null"); } catch {}
    const allowed = a && Array.isArray(a.allowed) ? a.allowed.filter(x => x && typeof x.uid === "string" && /^[A-Za-z0-9_.@-]{6,128}$/.test(x.uid)).map(x => ({ uid: x.uid, name: String(x.name || "").slice(0, 40) })) : [];
    const p = a && a.pass;
    const pass = p && /^[0-9a-f]{32}$/.test(p.salt || "") && /^[0-9a-f]{64}$/.test(p.hash || "") && Number.isInteger(p.iter) && p.iter >= 10000 && p.iter <= 5000000 ? { salt: p.salt, hash: p.hash, iter: p.iter } : null;
    return { allowed, pass };
}
function setSiteAccess(access) {
    try { localStorage.setItem(SITE_ACCESS_KEY, JSON.stringify({ allowed: access.allowed || [], pass: access.pass || null })); } catch {}
}
async function hashSitePassword(password, saltHex, iter) {
    const enc = new TextEncoder();
    const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
    const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
}
// "account", "password" or "" (no way through)
function siteAccessBypass() {
    const a = getSiteAccess();
    const me = typeof cloudUser !== "undefined" && cloudUser ? cloudUser.uid : "";
    if (me && a.allowed.some(x => x.uid === me)) return "account";
    let ok = "";
    try { ok = localStorage.getItem(SITE_PASS_OK_KEY) || ""; } catch {}
    if (a.pass && ok && ok === a.pass.hash) return "password";
    return "";
}
// Spaces typed (or pasted) around the password don't count. If it doesn't
// match, the newest owner settings are fetched and it's checked once more:
// this page may still have the old password (GitHub's copy takes a few
// minutes to update when the owner changes it).
async function trySitePassword(password) {
    const check = async () => {
        const a = getSiteAccess();
        if (!a.pass) return "";
        for (const p of new Set([password, password.trim()])) {
            if (!p) continue;
            let h = "";
            try { h = await hashSitePassword(p, a.pass.salt, a.pass.iter); } catch { continue; }
            if (h === a.pass.hash) return h;
        }
        return "";
    };
    if (!password) return false;
    let h = await check();
    if (!h) {
        const before = JSON.stringify(getSiteAccess().pass);
        try { await githubSyncPull(); } catch {}
        if (JSON.stringify(getSiteAccess().pass) !== before) h = await check();
    }
    if (!h) return false;
    try { localStorage.setItem(SITE_PASS_OK_KEY, h); } catch {}
    return true;
}
let siteAccessToldFor = "";

// Called after each save: did the change go through?
function noteSiteModeSaved(ok) {
    if (!siteModeSync.mode || siteModeSync.phase !== "saving") return;
    if (!ok) { siteModeSync.phase = "failed"; renderOwnerModeBar(); return; }
    siteModeSync.phase = "saved";
    siteModeSync.savedAt = Date.now();
    siteModeSync.pushedAt = Date.parse(_lastPushedAt || "") || Date.now();
    renderOwnerModeBar();
    verifySiteModeLive();
}
// Watch the public copy visitors read until it shows the new mode
async function verifySiteModeLive() {
    clearTimeout(siteModeVerifyTimer);
    const want = siteModeSync;
    if (want.phase !== "saved") return;
    try {
        const res = await fetch(GITHUB_SYNC_CDN + "?v=" + Date.now(), { cache: "no-store" });
        if (res.ok) {
            const pub = await res.json();
            const pubAt = Date.parse(pub.updatedAt || "") || 0;
            if (want === siteModeSync && pub.siteMode === want.mode && pubAt >= want.pushedAt - 1000) {
                siteModeSync.phase = "live";
                siteModeSync.liveAt = Date.now();
                renderOwnerModeBar();
                return;
            }
        }
    } catch {}
    if (want !== siteModeSync) return;
    if (Date.now() - want.savedAt > 15 * 60000) { siteModeSync.phase = "slow"; renderOwnerModeBar(); return; }
    renderOwnerModeBar();
    siteModeVerifyTimer = setTimeout(verifySiteModeLive, 15000);
}
function siteModeSyncText() {
    const t = ms => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const sy = siteModeSync, mode = getOwnerSiteMode();
    if (sy.mode !== mode) return { icon: "", text: "" };
    switch (sy.phase) {
        case "saving": return { icon: "…", cls: "wait", text: "Saving to GitHub…" };
        case "failed": return { icon: "✗", cls: "bad", text: "Didn't save. Check your token in the Owner Panel, then pick the mode again." };
        case "saved": {
            const secs = Math.round((Date.now() - sy.savedAt) / 1000);
            return { icon: "…", cls: "wait", text: `Saved at ${t(sy.savedAt)}. Waiting for visitors to get it (usually 1–5 min)… ${secs >= 60 ? Math.floor(secs / 60) + " min " : ""}${secs % 60}s` };
        }
        case "live": return { icon: "✓", cls: "ok", text: `Live: visitors are getting this since ${t(sy.liveAt)}. Pages already open switch within about a minute.` };
        case "slow": return { icon: "!", cls: "bad", text: "Saved, but GitHub still shows the old setting after 15 minutes. Try picking the mode again." };
        case "local": return { icon: "!", cls: "bad", text: "Only changed on this device: no GitHub token is saved, so visitors won't see it." };
        default: return { icon: "", text: "" };
    }
}
function renderOwnerModeBar() {
    const mode = getOwnerSiteMode();
    let bar = document.getElementById("owner-mode-bar");
    const sync = siteModeSyncText();
    const panelLine = document.getElementById("owner-mode-sync");
    if (panelLine) {
        panelLine.textContent = sync.text ? `${sync.icon} ${sync.text}` : "";
        panelLine.className = "owner-mode-sync " + (sync.cls || "");
    }
    // Show the bar while closed, and briefly after reopening until it's live
    const showOpen = mode === "open" && sync.text && !(siteModeSync.phase === "live" && Date.now() - siteModeSync.liveAt > 20000);
    const show = ownerBypassesLock() && !siteModePreview && (mode !== "open" || showOpen);
    document.documentElement.classList.toggle("owner-mode-bar-on", !!show);
    if (!show) { bar?.remove(); return; }
    if (!bar) {
        bar = document.createElement("div");
        bar.id = "owner-mode-bar";
        bar.setAttribute("role", "status");
        bar.innerHTML = `<div class="omb-main"><b class="omb-title"></b><span class="omb-sync"></span></div>
            <div class="omb-actions"><button type="button" class="omb-preview">Preview screen</button><button type="button" class="omb-open">Reopen site</button><button type="button" class="omb-panel">Owner Panel</button></div>`;
        bar.querySelector(".omb-preview").onclick = () => { siteModePreview = true; applyOwnerSiteMode(); };
        bar.querySelector(".omb-open").onclick = () => setOwnerSiteMode("open");
        bar.querySelector(".omb-panel").onclick = () => showOwnerPanel();
        document.body.appendChild(bar);
    }
    bar.dataset.mode = mode;
    bar.querySelector(".omb-title").textContent = mode === "open"
        ? "Site reopened"
        : `Site is ${SITE_MODE_NAMES[mode]} for visitors. You can still use it because you're the owner.`;
    const syncEl = bar.querySelector(".omb-sync");
    syncEl.textContent = sync.text ? `${sync.icon} ${sync.text}` : "";
    syncEl.className = "omb-sync " + (sync.cls || "");
    bar.querySelector(".omb-preview").hidden = mode === "open";
    bar.querySelector(".omb-open").hidden = mode === "open";
}
setInterval(() => { if (siteModeSync.phase === "saved" || siteModeSync.phase === "live") renderOwnerModeBar(); }, 1000);

// Optional note from the owner shown on the lock and shutdown screens
function escapeOwnerHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Owner-set status for the corner indicator: {level: auto|ok|degraded|down|maintenance, text}
const STATUS_LEVELS = ["auto", "ok", "degraded", "down", "maintenance"];
function getStatusOverride() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.statusOverride) || "null"); } catch {}
    return { level: v && STATUS_LEVELS.includes(v.level) ? v.level : "auto", text: v && typeof v.text === "string" ? v.text.slice(0, 80) : "" };
}
function setStatusOverride(o, { sync = true } = {}) {
    const safe = { level: STATUS_LEVELS.includes(o?.level) ? o.level : "auto", text: String(o?.text || "").slice(0, 80) };
    localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.statusOverride, JSON.stringify(safe));
    if (typeof updateSiteStatus === "function") updateSiteStatus();
    if (sync) githubAutoSync();
}
function getOwnerSiteMessage() {
    try { return localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.siteMessage) || ""; } catch { return ""; }
}
// When the owner expects the site back (ISO time, or "" for not set)
function getSiteBackAt() {
    let v = "";
    try { v = localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.siteBackAt) || ""; } catch {}
    return v && !isNaN(Date.parse(v)) ? v : "";
}
function siteBackAtText() {
    const iso = getSiteBackAt();
    if (!iso) return "";
    const t = new Date(iso), mins = Math.round((t - Date.now()) / 60000);
    const sameDay = t.toDateString() === new Date().toDateString();
    const when = (sameDay ? "" : t.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) + ", ") + t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (mins <= 0) return `Expected back around ${when}. Should be any minute now.`;
    const left = mins < 60 ? `${mins} min` : mins < 48 * 60 ? `${Math.floor(mins / 60)} h ${mins % 60 ? (mins % 60) + " min" : ""}`.trim() : `${Math.round(mins / 1440)} days`;
    return `Expected back around ${when} (in ${left})`;
}

const SITE_MODE_SCREENS = {
    locked: {
        badge: "Temporarily locked",
        title: "We'll be right back",
        text: "The owner has locked GN 2.0 for a little while. Your saves, favorites and settings are safe on this device.",
        icon: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><circle cx="12" cy="16" r="1.3" fill="currentColor" stroke="none"/>'
    },
    maintenance: {
        badge: "Scheduled maintenance",
        title: "Down for maintenance",
        text: "GN 2.0 is getting some updates and fixes. It'll be back soon, and your saves, favorites and settings are safe on this device.",
        icon: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L4 16.7V20h3.3l5.3-5.3a4 4 0 0 0 5.1-5.4l-2.5 2.5-2.3-.5-.5-2.3 2.3-2.7z"/>'
    },
    shutdown: {
        badge: "Service unavailable",
        title: "GN 2.0 is offline",
        text: "The owner has shut this website down. It isn't available right now.",
        icon: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>'
    }
};
let siteModeRecheckTimer = null;
let siteModeLastCheck = 0;

function updateSiteModeCheckedText() {
    const eta = document.getElementById("site-mode-eta");
    if (eta) eta.textContent = siteBackAtText();
    const el = document.getElementById("site-mode-checked");
    if (!el || !siteModeLastCheck) return;
    const secs = Math.round((Date.now() - siteModeLastCheck) / 1000);
    el.textContent = secs < 10 ? "Checked just now" : secs < 60 ? `Checked ${secs}s ago` : `Checked ${Math.round(secs / 60)} min ago`;
}
// While the site is locked, look for the owner reopening it so nobody has to reload
async function recheckSiteMode(manual) {
    const btn = document.getElementById("site-mode-check");
    if (btn) { btn.disabled = true; btn.classList.add("checking"); }
    try { await githubSyncPull(); } catch {}
    siteModeLastCheck = Date.now();
    if (btn) { btn.disabled = false; btn.classList.remove("checking"); }
    updateSiteModeCheckedText();
    if (manual && getOwnerSiteMode() !== "open") notify("Still closed. It'll open by itself as soon as the owner reopens it.");
}

// Ask the open game to save, the way it would if the tab were being closed,
// then close it and upload the save to the player's account.
let kickSaving = null;
function flushGameFrame(timeoutMs = 3000) {
    let win = null;
    try { win = (typeof zoneFrame !== "undefined" && zoneFrame && !zoneFrame.__retiring && zoneFrame.contentWindow) || null; } catch {}
    return flushGameWindow(win, timeoutMs);
}
// Emscripten file systems in a game page (Unity keeps its saves in one)
function gameFileSystems(win) {
    try {
        // Read each one without running a getter: Unity development builds (Gamble
        // With Friends) put a trap on Module.FS when FS isn't exported, and reading it
        // stops the game for good ("'FS' was not exported", Dec 4). Live Save reads
        // these while the game runs, so it crashed the game mid-play.
        const own = (o, k) => {
            try {
                if (!o) return undefined;
                const d = Object.getOwnPropertyDescriptor(o, k);
                return d && "value" in d ? d.value : undefined;
            } catch { return undefined; }
        };
        const mod = name => own(own(win, name), "Module");
        const list = [own(win, "FS"), own(own(win, "Module"), "FS"), own(mod("unityInstance"), "FS"), own(mod("gameInstance"), "FS")];
        return [...new Set(list.filter(f => f && typeof f.syncfs === "function"))];
    } catch { return []; }
}
// While a game keeps running: writes what it keeps in memory to the browser
// database, without the leave-the-page events (those can pause a game)
function syncOpenGameFiles(timeoutMs = 2000) {
    let win = null;
    try { win = (typeof zoneFrame !== "undefined" && zoneFrame && !zoneFrame.__retiring && zoneFrame.contentWindow) || null; } catch {}
    const fsList = win ? gameFileSystems(win) : [];
    if (!fsList.length) return Promise.resolve();
    return new Promise(resolve => {
        let pending = fsList.length;
        const t = setTimeout(resolve, timeoutMs);
        for (const fs of fsList) {
            try { fs.syncfs(false, () => { if (--pending <= 0) { clearTimeout(t); setTimeout(resolve, 200); } }); }
            catch { if (--pending <= 0) { clearTimeout(t); resolve(); } }
        }
    });
}
function flushGameWindow(win, timeoutMs = 3000) {
    return new Promise(resolve => {
        if (!win) return resolve();
        let pending = 0, done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        try {
            // Most web games save on these (tab hidden, page closing)
            for (const type of ["blur", "pagehide", "beforeunload"]) {
                try { win.dispatchEvent(new Event(type)); } catch {}
            }
            try { win.document.dispatchEvent(new Event("visibilitychange")); } catch {}
            // Unity and other Emscripten games keep saves in memory until they sync them
            for (const fs of gameFileSystems(win)) {
                pending++;
                try { fs.syncfs(false, () => { if (--pending <= 0) setTimeout(finish, 300); }); } catch { pending--; }
            }
        } catch {}
        // Give saves that use the browser database a moment to finish writing
        setTimeout(finish, pending ? timeoutMs : 1200);
    });
}
function saveGameBeforeKick(overlay) {
    if (kickSaving) return kickSaving;
    const line = overlay && overlay.querySelector(".site-mode-live");
    const setLine = (text, cls) => { if (line) { line.innerHTML = `<span class="site-mode-pulse" aria-hidden="true"></span><span></span>`; line.lastChild.textContent = text; line.className = "site-mode-live" + (cls ? " " + cls : ""); } };
    const signedIn = typeof cloudUser !== "undefined" && cloudUser && typeof uploadCloudSave === "function";
    setLine(signedIn ? "Saving your game to your account…" : "Saving your game on this device…", "saving");
    kickSaving = (async () => {
        await flushGameFrame();
        try { if (zoneViewer.style.display === "flex") closeZone(); } catch {}
        if (!signedIn) { setLine("✓ Your game was saved on this device. This page opens by itself when the site is back.", "saved"); return true; }
        try { await Promise.race([Promise.resolve(window.gnGameFlush), new Promise(r => setTimeout(r, 4000))]); } catch {}
        // closeZone already started an upload; wait for it, then make sure the latest is up
        const until = Date.now() + 20000;
        while (typeof cloudBusy !== "undefined" && cloudBusy && Date.now() < until) await new Promise(r => setTimeout(r, 250));
        let ok = false;
        try { ok = await uploadCloudSave(); } catch {}
        setLine(ok ? "✓ Your game was saved to your account. This page opens by itself when the site is back."
                   : "Your game is saved on this device. It couldn't be saved to your account right now; it will be next time you play.", ok ? "saved" : "");
        return ok;
    })().finally(() => { kickSaving = null; });
    return kickSaving;
}

function applyOwnerSiteMode() {
    const existingOverlay = document.getElementById("owner-site-overlay");
    const mode = getOwnerSiteMode();
    if (mode === "open") siteModePreview = false;
    renderOwnerModeBar();

    const via = mode === "open" || siteModePreview ? "" : siteAccessBypass();
    if (via && !ownerBypassesLock() && siteAccessToldFor !== mode + via) {
        siteAccessToldFor = mode + via;
        notify(`GN 2.0 is ${SITE_MODE_NAMES[mode] || "closed"} for everyone else. You're in because ${via === "account" ? "your account has access" : "you entered the password"}.`, { duration: 7000 });
    }
    if (mode === "open") siteAccessToldFor = "";
    if (mode === "open" || (ownerBypassesLock() && !siteModePreview) || via) {
        clearInterval(siteModeRecheckTimer);
        siteModeRecheckTimer = null;
        document.documentElement.classList.remove("site-mode-closed");
        if (existingOverlay) {
            existingOverlay.classList.add("site-overlay-leaving");
            setTimeout(() => existingOverlay.remove(), 300);
            if (siteModeLastCheck && mode === "open" && !ownerBypassesLock()) notify("GN 2.0 is open again!", { type: "success" });
        }
        return;
    }

    const note = getOwnerSiteMessage().trim();
    const backAt = mode === "shutdown" ? "" : getSiteBackAt();
    const access = getSiteAccess();
    const signedInAs = typeof cloudUser !== "undefined" && cloudUser && typeof currentUsername === "function" ? currentUsername() : "";
    const key = mode + "|" + note + "|" + backAt + "|" + siteModePreview + "|" + !!access.pass + "|" + access.allowed.length + "|" + signedInAs;
    if (existingOverlay && existingOverlay.dataset.key === key && !existingOverlay.classList.contains("site-overlay-leaving")) return;
    if (existingOverlay) existingOverlay.remove();

    const screen = SITE_MODE_SCREENS[mode];
    const overlay = document.createElement("div");
    overlay.id = "owner-site-overlay";
    overlay.className = "site-mode-" + mode + (mode === "shutdown" ? " shutdown-mode" : "");
    const etaText = backAt ? siteBackAtText() : "";
    overlay.dataset.key = key;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "site-mode-title");
    overlay.innerHTML = `
        <div class="site-mode-bg" aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="owner-site-message site-mode-card">
            <div class="site-mode-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${screen.icon}</svg>
            </div>
            <div class="site-mode-badge"><span class="site-mode-dot"></span>${screen.badge}</div>
            <h1 id="site-mode-title">${screen.title}</h1>
            <p class="site-mode-text">${screen.text}</p>
            ${note ? `<blockquote class="site-mode-note"><span class="site-mode-note-label">Message from the owner</span><span class="site-mode-note-text"></span></blockquote>` : ""}
            ${etaText ? `<div class="site-mode-eta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span id="site-mode-eta">${escapeOwnerHtml(etaText)}</span></div>` : ""}
            <div class="site-mode-live">
                <span class="site-mode-pulse" aria-hidden="true"></span>
                <span>This page opens by itself when the site is back.</span>
            </div>
            <div class="site-mode-actions">
                <button type="button" id="site-mode-check" class="site-mode-check">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>
                    Check now
                </button>
                <span id="site-mode-checked" class="site-mode-checked"></span>
            </div>
            ${access.pass || access.allowed.length ? `<div class="site-mode-access">
                ${access.pass ? `<form class="site-mode-pass" autocomplete="off">
                    <span class="pw-wrap" style="flex:1;min-width:0;display:flex;"><input type="password" class="site-mode-pass-input" placeholder="Have the password?" aria-label="Password to get in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="padding-right:2.4rem;">${gnPwToggle(false)}</span>
                    <button type="submit" class="site-mode-pass-go">Enter</button>
                </form><p class="site-mode-pass-msg" role="alert"></p>` : ""}
                ${access.allowed.length ? (signedInAs
                    ? `<p class="site-mode-signed">Signed in as <b></b>, which doesn't have access. <button type="button" class="site-mode-signin">Switch account</button></p>`
                    : `<button type="button" class="site-mode-signin">Have an account with access? Sign in</button>`) : ""}
            </div>` : ""}
            ${siteModePreview
                ? `<button type="button" class="site-mode-preview-close">Close preview (this is what visitors see)</button>`
                : `<button type="button" class="site-mode-owner">Owner access</button>`}
        </div>`;
    if (note) overlay.querySelector(".site-mode-note-text").textContent = note;
    const signedB = overlay.querySelector(".site-mode-signed b");
    if (signedB) signedB.textContent = signedInAs;
    const signinBtn = overlay.querySelector(".site-mode-signin");
    if (signinBtn) signinBtn.onclick = () => { if (typeof openAccountPanel === "function") openAccountPanel(); };
    const passForm = overlay.querySelector(".site-mode-pass");
    if (passForm) passForm.onsubmit = async e => {
        e.preventDefault();
        const input = passForm.querySelector("input"), go = passForm.querySelector(".site-mode-pass-go"), msg = overlay.querySelector(".site-mode-pass-msg");
        go.disabled = true; msg.textContent = "Checking…"; msg.classList.remove("bad");
        const ok = await trySitePassword(input.value);
        if (ok) { msg.textContent = ""; if (siteModePreview) { notify("That's the right password. (You're previewing, so the screen stays up.)", { type: "success" }); go.disabled = false; return; } applyOwnerSiteMode(); return; }
        await new Promise(r => setTimeout(r, 800));   // slows down guessing
        go.disabled = false; input.value = ""; input.focus();
        msg.textContent = "That's not the password."; msg.classList.add("bad");
    };
    overlay.querySelector("#site-mode-check").onclick = () => recheckSiteMode(true);
    // Owner access lets the owner in (with the owner bar) without reopening the site for everyone
    const ownerBtn = overlay.querySelector(".site-mode-owner");
    if (ownerBtn) ownerBtn.onclick = () => requestOwnerAccess(() => { applyOwnerSiteMode(); notify("You're in. The site is still closed for visitors; use Reopen site in the bar at the top to open it.", { type: "success" }); });
    const closePrev = overlay.querySelector(".site-mode-preview-close");
    if (closePrev) closePrev.onclick = () => { siteModePreview = false; applyOwnerSiteMode(); };
    document.body.appendChild(overlay);
    document.documentElement.classList.add("site-mode-closed");
    // Someone in the middle of a game: save it (to their account if signed in)
    // before closing it, so being locked out doesn't lose progress.
    if (!siteModePreview && typeof zoneViewer !== "undefined" && zoneViewer && zoneViewer.style.display === "flex") {
        saveGameBeforeKick(overlay);
    }

    if (!siteModeRecheckTimer) {
        siteModeRecheckTimer = setInterval(() => {
            updateSiteModeCheckedText();
            if (!document.hidden && syncCheckDue()) {
                setSyncPace({ last: Date.now() });
                _nextSyncDelay = syncCheckDelay();
                recheckSiteMode(false);
            }
        }, 10000);
    }
}

function showOwnerPanel() {
    requestOwnerAccess(renderOwnerPanel);
}

// The Owner Panel's sections sorted into tabs (the last one used opens next
// time), with a search across all of them. Sections are matched by their
// heading; a new section nobody sorted yet lands in Setup so it never vanishes.
const OWNER_TABS = [
    { id: "site",   label: "Site",   icon: "eye",     sections: ["Website Status", "Announcement Banner", "Message of the Day", "Status Indicator", "New Visitor Defaults", "Custom Footer Links"] },
    { id: "games",  label: "Games",  icon: "game",    sections: ["Game Submissions", "Broken Reports", "Trusted Reporters", "Disable Games", "Zone Cache"] },
    { id: "server", label: "Server", icon: "bolt",    sections: ["Server Activity", "GN 2.0 Server Maintenance", "Status Uploads", "Off-PC Save Backup", "Server Addresses", "Code Backups", "Minecraft Server"] },
    { id: "setup",  label: "Setup",  icon: "shield",  sections: ["GitHub Sync", "Danger Zone"] }
];

function timeAgo(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
}

function renderOwnerAccess() {
    const list = document.getElementById("owner-access-list");
    if (!list) return;
    const a = getSiteAccess();
    list.innerHTML = "";
    if (!a.allowed.length) {
        const p = document.createElement("p");
        p.style.cssText = "margin:0.25rem;color:var(--text-muted);font-size:13px;";
        p.textContent = "No accounts yet.";
        list.appendChild(p);
    }
    a.allowed.forEach(t => {
        const row = document.createElement("div");
        row.className = "owner-game-row";
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.4rem 0.25rem;";
        const name = document.createElement("span");
        name.textContent = t.name || t.uid;
        const btn = document.createElement("button");
        btn.type = "button"; btn.className = "settings-button"; btn.style.width = "auto"; btn.textContent = "Remove";
        btn.onclick = () => setAccessAllowed(t.uid, null);
        row.append(name, btn);
        list.appendChild(row);
    });
    const st = document.getElementById("owner-access-pass-state");
    if (st) st.textContent = a.pass ? "(a password is set)" : "(none set)";
    const clr = document.getElementById("owner-access-pass-clear");
    if (clr) clr.disabled = !a.pass;
}
// Add (name given) or remove (name null) an account; used here and in the Admin Panel
function setAccessAllowed(uid, name) {
    const a = getSiteAccess();
    a.allowed = a.allowed.filter(x => x.uid !== uid);
    if (name !== null) a.allowed.push({ uid, name: String(name || "").slice(0, 40) });
    setSiteAccess(a);
    githubAutoSync();
    renderOwnerAccess();
    applyOwnerSiteMode();
    if (!getGithubPat()) notify("Saved in this browser only. Add your GitHub token above so it applies for everyone.", { type: "error" });
}
function isAccessAllowed(uid) { return !!uid && getSiteAccess().allowed.some(x => x.uid === uid); }

async function clearBrokenReports() {
    if (!(await askConfirm('This only clears the reports saved in this browser.', { title: 'Clear all broken-game reports?', confirmText: 'Clear', danger: true }))) {
        return;
    }
    setBrokenReports({});
    renderOwnerPanel();
}

// ── Announcement banner ──────────────────────────────────────────────────────

function getAnnouncement() {
    const type = localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.announcementType);
    return {
        text: localStorage.getItem(OWNER_STORAGE_KEYS.announcement) || "",
        enabled: localStorage.getItem(OWNER_STORAGE_KEYS.announcementEnabled) === "true",
        type: ANNOUNCEMENT_TYPES.includes(type) ? type : "info"
    };
}

// Short fingerprint of a banner, so closing it hides only that message:
// a new or changed announcement shows up again.
function announcementKey({ text, type }) {
    let h = 0;
    const s = type + "|" + text;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return String(h >>> 0);
}

const ANNOUNCEMENT_ICONS = {
    info:    '<path d="M12 8h.01M11 12h1v4h1"/><circle cx="12" cy="12" r="9"/>',
    success: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
    warning: '<path d="M12 4 2.8 19.5h18.4L12 4z"/><path d="M12 10v4M12 17h.01"/>',
    urgent:  '<path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'
};
const ANNOUNCEMENT_LABELS = { info: "Announcement", success: "Good news", warning: "Heads up", urgent: "Important" };

// Writes the text with any web links made clickable (no HTML from the message is used)
function appendLinkedText(el, text) {
    const re = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,!?)]/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
        if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
        const a = document.createElement("a");
        a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; a.textContent = m[0].replace(/^https?:\/\//, "");
        el.appendChild(a);
        last = m.index + m[0].length;
    }
    if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

function applyAnnouncement() {
    const existing = document.getElementById("owner-announcement-bar");
    const ann = getAnnouncement();
    const { text, enabled, type } = ann;
    const key = announcementKey(ann);
    let dismissed = null;
    try { dismissed = localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.announcementDismissed); } catch {}

    if (!enabled || !text.trim() || dismissed === key) {
        if (existing) existing.remove();
        return;
    }
    if (existing && existing.dataset.key === key) return;

    const bar = existing || document.createElement("div");
    bar.id = "owner-announcement-bar";
    bar.className = "announce-" + type;
    bar.dataset.key = key;
    bar.setAttribute("role", type === "urgent" || type === "warning" ? "alert" : "status");
    bar.innerHTML = `
        <div class="announce-inner">
            <span class="announce-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ANNOUNCEMENT_ICONS[type]}</svg></span>
            <span class="announce-label"></span>
            <span class="announce-text"></span>
        </div>
        <button type="button" class="announce-close" aria-label="Hide this announcement" title="Hide this announcement">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>`;
    bar.querySelector(".announce-label").textContent = ANNOUNCEMENT_LABELS[type];
    appendLinkedText(bar.querySelector(".announce-text"), text.trim());
    bar.querySelector(".announce-close").onclick = () => {
        try { localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.announcementDismissed, key); } catch {}
        bar.classList.add("announce-leaving");
        setTimeout(() => bar.remove(), 220);
    };

    if (!existing) {
        const header = document.querySelector("header");
        if (header) header.insertAdjacentElement("afterend", bar);
        else document.body.prepend(bar);
    }
}

// ── Disabled zones export / import ──────────────────────────────────────────

// ── Force zone cache refresh ─────────────────────────────────────────────────

// ── Reset all owner data ─────────────────────────────────────────────────────

const COLOR_THEMES = ["red", "orange", "blue", "green", "purple", "pink", "cyan"];
// Scene themes have their own animated background (scenes.js) and are always dark
const SCENE_THEMES = {
    space: "Outer space", starry: "Starry night", andromeda: "Andromeda", blackhole: "Black hole", saturn: "Saturn", nebula: "Nebula",
    clouds: "Sunny sky", autumn: "Autumn leaves", sakura: "Cherry blossom", snow: "Snowfall", aurora: "Aurora", storm: "Thunderstorm", ocean: "Deep sea",
    confetti: "Confetti", waves: "Wavy", pastel: "Pastel dream", prism: "Prism", honeycomb: "Honeycomb", gameicons: "Game icons",
    arcade: "Retro arcade", synthwave: "Retro sunset", neoncity: "Neon city", coderain: "Code rain", lava: "Lava", halloween: "Halloween",
    aura: "Spirit aura", custom: "Your own picture",
    // Gamble Zone exclusives (js/gz-perks.js): not in the free picker below
    goldrush: "Gold Rush", highroller: "High Roller", diamond: "Diamond Vault", jackpot: "Jackpot", midnight: "Midnight Lounge"
};
// How the scene picker groups them, and which scenes are bright (dark text on light panels)
const SCENE_GROUPS = { "Space": ["space", "starry", "andromeda", "blackhole", "saturn", "nebula"],
    "Sky & weather": ["clouds", "autumn", "sakura", "snow", "aurora", "storm", "ocean"],
    "Patterns": ["confetti", "waves", "pastel", "prism", "honeycomb", "gameicons"],
    "Fun": ["aura", "arcade", "synthwave", "neoncity", "coderain", "lava", "halloween"] };
const LIGHT_SCENES = new Set(["clouds", "autumn", "pastel", "confetti", "waves"]);
// Gamble Zone exclusive colors (js/gz-perks.js)
const GZ_COLOR_THEMES = ["gold", "rainbow", "emerald", "ruby", "ice", "neon"];
const AVAILABLE_THEMES = [...COLOR_THEMES, ...GZ_COLOR_THEMES, ...Object.keys(SCENE_THEMES)];
function themeLabel(t) { return SCENE_THEMES[t] || (t[0].toUpperCase() + t.slice(1)); }
const TAB_CLOAK_STORAGE_KEYS = {
    title: "gnmath-tab-cloak-title",
    icon: "gnmath-tab-cloak-icon",
    initialized: "gnmath-tab-cloak-initialized"
};
const PREVIEW_CLOAK_STORAGE_KEYS = {
    enabled: "gnmath-preview-cloak-enabled",
    sensitivity: "gnmath-preview-cloak-sensitivity"
};
const APP_SETTINGS_STORAGE_KEYS = {
    warnBeforeUnload: "gnmath-warn-before-unload",
    reducedMotion: "gnmath-reduced-motion",
    customPrimaryColor: "gnmath-custom-primary-color",
    cardSize: "gnmath-card-size",
    fontSize: "gnmath-font-size",
    defaultSort: "gnmath-default-sort",
    hideFeatured: "gnmath-hide-featured",
    compactMode: "gnmath-compact-mode",
    gameBar: "gnmath-game-bar",
    autofocusSearch: "gnmath-autofocus-search",
    showPlayCount: "gnmath-show-play-count",
    panicUrl: "gnmath-panic-url",
    panicKey: "gnmath-panic-key",
    panicKeyEnabled: "gnmath-panic-key-enabled"
};
const OWNER_EXTRA_STORAGE_KEYS = {
    visitorDefaults: "gnmath-owner-visitor-defaults",
    motd: "gnmath-owner-motd",
    motdEnabled: "gnmath-owner-motd-enabled",
    motdLastSeen: "gnmath-owner-motd-lastseen",
    footerLinks: "gnmath-owner-footer-links",
    announcementType: "gnmath-owner-announcement-type",
    announcementDismissed: "gnmath-announcement-dismissed",
    siteMessage: "gnmath-owner-site-message",
    siteBackAt: "gnmath-owner-site-back-at",
    statusOverride: "gnmath-owner-status-override"
};
const ANNOUNCEMENT_TYPES = ["info", "success", "warning", "urgent"];
const OWNER_STORAGE_KEYS = {
    siteMode: "gnmath-owner-site-mode",
    disabledZones: "gnmath-owner-disabled-zones",
    brokenReports: "gnmath-broken-zone-reports",
    announcement: "gnmath-owner-announcement",
    announcementEnabled: "gnmath-owner-announcement-enabled",
    githubPat: "gnmath-owner-github-pat"
};
const OWNER_SITE_MODES = ["open", "locked", "maintenance", "shutdown"];
const VISITOR_DEFAULTS = {
    mode: "dark", theme: "red", cardSize: "medium", fontSize: "medium", defaultSort: "popular",
    compactMode: false, hideFeatured: false, autofocusSearch: true, showPlayCount: false,
    warnBeforeUnload: true, reducedMotion: false
};

function getOwnerVisitorDefaults() {
    const stored = getJsonStorage(OWNER_EXTRA_STORAGE_KEYS.visitorDefaults, {});
    return { ...VISITOR_DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
}

function setOwnerVisitorDefaults(defaults, { sync = true } = {}) {
    const safe = {
        mode: defaults.mode === "light" ? "light" : "dark",
        theme: AVAILABLE_THEMES.includes(defaults.theme) ? defaults.theme : "red",
        cardSize: ["small", "medium", "large", "list"].includes(defaults.cardSize) ? defaults.cardSize : "medium",
        fontSize: ["small", "medium", "large"].includes(defaults.fontSize) ? defaults.fontSize : "medium",
        defaultSort: ["name", "id", "popular", "trendingDay", "trendingWeek", "trendingMonth"].includes(defaults.defaultSort) ? defaults.defaultSort : "name",
        compactMode: Boolean(defaults.compactMode), hideFeatured: Boolean(defaults.hideFeatured),
        autofocusSearch: Boolean(defaults.autofocusSearch), showPlayCount: Boolean(defaults.showPlayCount),
        warnBeforeUnload: Boolean(defaults.warnBeforeUnload), reducedMotion: Boolean(defaults.reducedMotion)
    };
    setJsonStorage(OWNER_EXTRA_STORAGE_KEYS.visitorDefaults, safe);
    if (sync) githubAutoSync();
}

function getVisitorSetting(storageKey, defaultKey) {
    const saved = localStorage.getItem(storageKey);
    return saved === null ? getOwnerVisitorDefaults()[defaultKey] : saved;
}

// ── GitHub Sync ──────────────────────────────────────────────────────────────
const GITHUB_SYNC_REPO  = "SCHSwork/math";
const GITHUB_SYNC_FILE  = "config/owner-settings.json";
const GITHUB_SYNC_URL   = `https://api.github.com/repos/${GITHUB_SYNC_REPO}/contents/${GITHUB_SYNC_FILE}`;
// Public CDN URL — readable by ALL visitors (no token needed)
const GITHUB_SYNC_CDN   = `https://raw.githubusercontent.com/${GITHUB_SYNC_REPO}/main/${GITHUB_SYNC_FILE}`;

// ── Site owner account ───────────────────────────────────────────────────────
// The owner's account ID lives in config/firestore.rules (what Firebase
// enforces) and in owner-settings.json (so the site can show it). When the
// owner's GitHub token is saved on a browser that's signed in, the site writes
// that account into both by itself. The rules still have to be published in
// the Firebase console, since a GitHub token can't change Firebase.
const OWNER_UID_KEY = "gnmath-owner-uid";
const OWNER_UID_RE = /^[A-Za-z0-9]{10,128}$/;
const RULES_FILE_URL = `https://api.github.com/repos/${GITHUB_SYNC_REPO}/contents/config/firestore.rules`;
function getSiteOwnerUid() { try { return localStorage.getItem(OWNER_UID_KEY) || ""; } catch { return ""; } }
let _claimingOwner = false;
async function claimOwnerAccount() {
    const pat = getGithubPat();
    if (_claimingOwner || !pat || typeof cloudUser === "undefined" || !cloudUser) return;
    const uid = cloudUser.uid;
    if (!OWNER_UID_RE.test(uid)) return;
    _claimingOwner = true;
    try {
        const headers = { Authorization: `token ${pat}`, Accept: "application/vnd.github+json" };
        const res = await fetch(RULES_FILE_URL + "?t=" + Date.now(), { headers, cache: "no-store" });
        if (!res.ok) return;
        const file = await res.json();
        const rules = new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\n/g, "")), c => c.charCodeAt(0)));
        const m = rules.match(/function ownerUid\(\) \{ return '([^']*)'; \} \/\/ OWNER_UID/);
        if (!m) return;
        if (m[1] === uid) {
            if (getSiteOwnerUid() !== uid) { localStorage.setItem(OWNER_UID_KEY, uid); githubAutoSync(); }
            return;
        }
        if (m[1] && !(await askConfirm(`Another account is set as the site owner. Make this account (${currentUsername()}) the owner instead?`, { title: "Change site owner?", confirmText: "Make owner" }))) return;
        const updated = rules.replace(m[0], `function ownerUid() { return '${uid}'; } // OWNER_UID`);
        const bytes = new TextEncoder().encode(updated);
        let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b));
        const put = await fetch(RULES_FILE_URL, {
            method: "PUT",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ message: `Set site owner to ${currentUsername().slice(0, 40)}`, content: btoa(bin), sha: file.sha }),
            cache: "no-store"
        });
        if (!put.ok) { notify("Couldn't set this account as the site owner on GitHub.", { type: "error" }); return; }
        localStorage.setItem(OWNER_UID_KEY, uid);
        githubAutoSync();
        if (typeof refreshAccountButtonAdmin === "function") refreshAccountButtonAdmin();
        notify(`${currentUsername()} is now the site owner. The updated rules publish to Firebase by themselves in a minute or two.`, { type: "success", duration: 15000 });
    } catch (e) {
        console.error(e);
    } finally {
        _claimingOwner = false;
    }
}

function getGithubPat() {
    return localStorage.getItem(OWNER_STORAGE_KEYS.githubPat) || "";
}
function setGithubPat(pat) {
    localStorage.setItem(OWNER_STORAGE_KEYS.githubPat, pat.trim());
}

/** Collect all current owner settings into one object */
function buildOwnerSettingsObject() {
    return {
        siteMode:      getOwnerSiteMode(),
        disabledZones: Array.from(getDisabledZoneIds()),
        announcement: {
            text:    getAnnouncement().text,
            enabled: getAnnouncement().enabled,
            type:    getAnnouncement().type
        },
        siteMessage: getOwnerSiteMessage(),
        siteBackAt: getSiteBackAt(),
        statusOverride: getStatusOverride(),
        motd: {
            text:    getMotd().text,
            enabled: getMotd().enabled
        },
        footerLinks: getFooterLinks() || [],
        visitorDefaults: getOwnerVisitorDefaults(),
        trustedReporters: getTrustedReporters(),
        siteAccess: getSiteAccess(),
        ownerUid: getSiteOwnerUid(),
        updatedAt: new Date().toISOString()
    };
}

// updatedAt of the newest settings this browser has applied. Backup mirrors can
// serve an old copy, and that must never undo a newer lock or reopen.
const OWNER_SETTINGS_AT_KEY = "gnmath-owner-settings-at";
function getAppliedSettingsAt() {
    try { return Date.parse(localStorage.getItem(OWNER_SETTINGS_AT_KEY) || "") || 0; } catch { return 0; }
}
function setAppliedSettingsAt(iso) {
    try { if (!isNaN(Date.parse(iso))) localStorage.setItem(OWNER_SETTINGS_AT_KEY, iso); } catch {}
}

/** Apply a settings object that was loaded from GitHub */
function applyOwnerSettingsObject(settings, { rerender = false } = {}) {
    // Who the owner is goes first, so nothing below that fails can leave the owner
    // without owner powers on a device (the Abilities editor went missing, Dec 17)
    if (settings && typeof settings.ownerUid === "string" && (!settings.ownerUid || OWNER_UID_RE.test(settings.ownerUid))) {
        try { localStorage.setItem(OWNER_UID_KEY, settings.ownerUid); } catch {}
        if (typeof refreshAccountButtonAdmin === "function") refreshAccountButtonAdmin();
    }
    if (!settings || typeof settings !== "object") return;
    const at = Date.parse(settings.updatedAt || "");
    if (at && at <= getAppliedSettingsAt()) return;  // nothing newer than what we already have
    if (at) setAppliedSettingsAt(settings.updatedAt);
    // A newer site mode already arrived live (realtime.js): keep it over this older copy
    const liveModeNewer = typeof getLiveSiteModeAt === "function" && at && at < getLiveSiteModeAt();
    if (liveModeNewer) { settings = { ...settings }; delete settings.siteMode; delete settings.siteMessage; delete settings.siteBackAt; }

    if (typeof settings.siteBackAt === "string") {
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.siteBackAt, isNaN(Date.parse(settings.siteBackAt)) ? "" : settings.siteBackAt);
    }
    if (typeof settings.siteMessage === "string") {
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.siteMessage, settings.siteMessage.slice(0, 400));
    }
    if (settings.statusOverride && typeof settings.statusOverride === "object") {
        setStatusOverride(settings.statusOverride, { sync: false });
    }
    if (settings.siteAccess && typeof settings.siteAccess === "object") {
        setSiteAccess(settings.siteAccess);   // checked again whenever it's read (getSiteAccess)
        setSiteAccess(getSiteAccess());
    }
    if (typeof settings.siteMode === "string") {
        localStorage.setItem(OWNER_STORAGE_KEYS.siteMode, settings.siteMode);
        applyOwnerSiteMode();
    }
    if (Array.isArray(settings.disabledZones)) {
        setDisabledZoneIds(new Set(settings.disabledZones.map(String)));
        if (rerender) { featuredContainer.innerHTML = ""; sortZones(); }
    }
    if (settings.announcement && typeof settings.announcement === "object") {
        localStorage.setItem(OWNER_STORAGE_KEYS.announcement, settings.announcement.text ?? "");
        localStorage.setItem(OWNER_STORAGE_KEYS.announcementEnabled, settings.announcement.enabled ? "true" : "false");
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.announcementType, ANNOUNCEMENT_TYPES.includes(settings.announcement.type) ? settings.announcement.type : "info");
        applyAnnouncement();
    }
    if (settings.motd && typeof settings.motd === "object") {
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.motd, settings.motd.text ?? "");
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.motdEnabled, settings.motd.enabled ? "true" : "false");
    }
    if (settings.visitorDefaults && typeof settings.visitorDefaults === "object") {
        setOwnerVisitorDefaults(settings.visitorDefaults, { sync: false });
        applySavedSettings();
    }
    if (Array.isArray(settings.trustedReporters)) {
        setTrustedReporters(settings.trustedReporters
            .filter(x => x && typeof x.uid === "string" && /^[A-Za-z0-9_.@-]{6,128}$/.test(x.uid))
            .map(x => ({ uid: x.uid, name: String(x.name || "").slice(0, 40) })));
        if (rerender && typeof refreshCards === "function") refreshCards();
    }
    if (Array.isArray(settings.footerLinks)) {
        localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.footerLinks, JSON.stringify(settings.footerLinks));
        applyFooterLinks();
    }
}

/** Debounced auto-sync — waits 1.5 s after the last change before pushing */
let _autoSyncTimer = null;
function githubAutoSync() {
    // Site mode, message and "back at" also go out live (realtime.js), so open pages switch right away
    if (typeof publishLiveSiteMode === "function") publishLiveSiteMode();
    if (!getGithubPat()) return;          // no token stored → skip silently
    clearTimeout(_autoSyncTimer);
    _autoSyncTimer = setTimeout(async () => {
        _autoSyncTimer = null;
        const ok = await githubSyncPush();
        noteSiteModeSaved(ok);
        const status = document.getElementById("owner-sync-status");
        if (status) {
            status.textContent = ok
                ? "✓ Auto-saved to GitHub — " + new Date().toLocaleTimeString()
                : "✗ Auto-save failed – check your token";
            status.style.color = ok ? "var(--success)" : "#ef4444";
        }
    }, 1500);
}

/** Push current settings to GitHub. Returns true on success. */
// Pushes run one at a time: two at once would both use the same file SHA and
// the second would be rejected, losing that change (e.g. locked → shutdown).
let _syncPushChain = Promise.resolve();
let _lastPushedAt = "";
let _syncPushing = 0;
function githubSyncPush() {
    _syncPushing++;
    const run = _syncPushChain.then(githubSyncPushOnce, githubSyncPushOnce);
    _syncPushChain = run.catch(() => {});
    return run.finally(() => { _syncPushing--; });
}
async function githubSyncPushOnce() {
    const pat = getGithubPat();
    if (!pat) return false;

    const settings = buildOwnerSettingsObject();
    const content = btoa(unescape(encodeURIComponent(JSON.stringify(settings, null, 2))));
    const headers = { Authorization: `token ${pat}`, Accept: "application/vnd.github+json" };

    for (let attempt = 0; attempt < 3; attempt++) {
        // Current SHA (needed for updates). no-store: the browser would otherwise
        // reuse a cached reply for up to a minute and the save would be rejected.
        let sha;
        try {
            const res = await fetch(GITHUB_SYNC_URL + "?t=" + Date.now(), { headers, cache: "no-store" });
            if (res.ok) sha = (await res.json()).sha;
        } catch (_) {}

        const body = { message: "chore: update owner-settings", content };
        if (sha) body.sha = sha;

        const putRes = await fetch(GITHUB_SYNC_URL, {
            method: "PUT",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
            cache: "no-store"
        });
        if (putRes.ok) { setAppliedSettingsAt(settings.updatedAt); _lastPushedAt = settings.updatedAt; return true; }
        // 409/422 = SHA was out of date; fetch it again and retry
        if (putRes.status !== 409 && putRes.status !== 422) return false;
    }
    return false;
}

/** Pull settings from the public CDN (works for all visitors, no token). */
async function githubSyncPull({ rerender = false } = {}) {
    // Don't let a pull undo a change the owner just made that isn't saved yet
    if (_autoSyncTimer || _syncPushing) return;
    try {
        let settings;
        const pat = getGithubPat();
        if (pat) {
            // Owner device: authenticated API is always fresh and has a high rate limit.
            const res = await fetch(GITHUB_SYNC_URL + "?t=" + Date.now(), {
                headers: { Accept: "application/vnd.github+json", Authorization: `token ${pat}` },
                cache: "no-store"
            });
            noteSyncResponse(res);
            if (res.ok) {
                const json = await res.json();
                settings = JSON.parse(decodeURIComponent(escape(atob(json.content.replace(/\n/g, "")))));
            }
        }
        if (!settings) {
            // Visitors: raw.githubusercontent.com has no 60/hour per-IP limit, which
            // the unauthenticated API would hit fast on a shared school network.
            // It can cache for a few minutes, so lock/shutdown changes may take
            // up to ~5 minutes to reach everyone.
            const [owner, repo] = GITHUB_SYNC_REPO.split("/");
            const urls = [GITHUB_SYNC_CDN + "?t=" + Date.now(), MIRRORS.github(owner, repo, "HEAD", GITHUB_SYNC_FILE), MIRRORS.jsdelivr(owner, repo, "main", GITHUB_SYNC_FILE)];
            for (const [i, url] of urls.entries()) {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 10000);
                try {
                    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
                    if (i === 0) noteSyncResponse(res);
                    if (res.ok) { settings = await res.json(); break; }
                } catch (_) {
                    if (i === 0) noteSyncResult("failed");
                } finally { clearTimeout(timer); }
            }
            if (!settings) return; // keep the last settings this browser already has
        }
        if (_autoSyncTimer || _syncPushing) return;
        applyOwnerSettingsObject(settings, { rerender });
    } catch (_) {}
}

// ── Adaptive check speed ────────────────────────────────────────────────────
// How often open pages look for owner changes. It slows down by itself when
// GitHub says "too many requests" (or is close to it), when a lot of people are
// online (a whole school often shares one network address, and the limit is per
// address), and speeds back up once things are fine. Shared by all tabs in this
// browser, so several open tabs don't each make their own checks.
const SYNC_PACE_KEY = "gnmath-sync-pace";
const SYNC_BASE_MS = 60000, SYNC_MAX_MS = 15 * 60000;
function getSyncPace() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(SYNC_PACE_KEY) || "null"); } catch {}
    return {
        slow: Math.min(16, Math.max(1, Number(p?.slow) || 1)), pauseUntil: Number(p?.pauseUntil) || 0,
        last: Number(p?.last) || 0, okAt: Number(p?.okAt) || 0,
        why: ["limited", "near", "network"].includes(p?.why) ? p.why : ""   // why it's slowed down
    };
}
function setSyncPace(changes) {
    try { localStorage.setItem(SYNC_PACE_KEY, JSON.stringify({ ...getSyncPace(), ...changes })); } catch {}
}
function noteSyncResult(kind, pauseUntil = 0) {
    const { slow, why } = getSyncPace();
    if (kind === "ok") {                                                         // ease back up
        const next = Math.max(1, slow / 1.5);
        setSyncPace({ slow: next, okAt: Date.now(), why: next > 1 ? why : "" });
    }
    else if (kind === "limited") setSyncPace({ slow: Math.min(16, slow * 2), pauseUntil: Math.max(pauseUntil, Date.now() + SYNC_BASE_MS * 2), why: "limited" });
    else setSyncPace({ slow: Math.min(4, slow * 1.5), why: why === "limited" ? why : "network" }); // network trouble: back off a little
}
// Reads GitHub's rate-limit headers when the browser is allowed to see them
function noteSyncResponse(res) {
    const h = name => res.headers.get(name);
    const retryAfter = Number(h("retry-after")) || 0;
    const remaining = Number(h("x-ratelimit-remaining")), limit = Number(h("x-ratelimit-limit"));
    const reset = Number(h("x-ratelimit-reset")) * 1000 || 0;
    if (res.status === 429 || (res.status === 403 && (remaining === 0 || retryAfter))) {
        noteSyncResult("limited", retryAfter ? Date.now() + retryAfter * 1000 : reset);
    } else if (res.ok && limit > 0 && remaining / limit < 0.2) {
        // Getting close: slow down in step with how little is left
        setSyncPace({ slow: Math.min(16, Math.max(getSyncPace().slow, 2 * limit / Math.max(1, remaining) / 5)), okAt: Date.now(), why: "near" });
    } else if (res.ok) noteSyncResult("ok");
    else if (res.status >= 500) noteSyncResult("failed");
}
// Time to wait before the next check, with a little randomness so tabs on the
// same network don't all ask at the same second
function syncCrowdFactor() {
    const online = window.gnActiveUsers?.count || 0;
    return Math.min(4, Math.max(1, online / 150));          // 300 online = every 2 min, 600+ = every 4 min
}
function syncNominalDelay() {
    return Math.min(SYNC_MAX_MS, SYNC_BASE_MS * syncCrowdFactor() * getSyncPace().slow);
}
function syncCheckDelay() {
    return syncNominalDelay() * (0.8 + Math.random() * 0.4);
}
// One line for the status light: how fast owner changes reach this page right now
function syncPaceSummary() {
    const pace = getSyncPace();
    const mins = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m === 1 ? "1 min" : m + " min"; };
    const ago = pace.okAt ? ` Last checked ${Date.now() - pace.okAt < 60000 ? "just now" : mins(Date.now() - pace.okAt) + " ago"}.` : "";
    if (Date.now() < pace.pauseUntil) {
        return { level: "info", detail: `Paused for about ${mins(pace.pauseUntil - Date.now())}: GitHub asked for fewer requests from this network. Lock and reopen changes may arrive late.${ago}` };
    }
    const every = `every ${mins(syncNominalDelay())}`;
    const reasons = [];
    if (pace.slow > 1.05 && pace.why === "limited") reasons.push("GitHub recently hit its request limit");
    if (pace.slow > 1.05 && pace.why === "near") reasons.push("close to GitHub's request limit");
    if (pace.slow > 1.05 && pace.why === "network") reasons.push("trouble reaching GitHub");
    if (syncCrowdFactor() > 1.05) reasons.push("lots of people online");
    if (!reasons.length) return { level: "ok", detail: `Checking for owner changes ${every}.${ago}` };
    return { level: "info", detail: `Slowed to ${every} (${reasons.join(", ")}) to stay under GitHub's limits.${ago}` };
}
let _nextSyncDelay = SYNC_BASE_MS;
function syncCheckDue() {
    const pace = getSyncPace();
    if (Date.now() < pace.pauseUntil) return false;
    return Date.now() - pace.last >= _nextSyncDelay;
}
async function adaptiveSyncPull() {
    setSyncPace({ last: Date.now() });
    _nextSyncDelay = syncCheckDelay();
    await githubSyncPull();
}

// Visitors already on the site pick up lock / maintenance / shutdown (and other
// owner changes) without reloading. While closed, the lock screen checks on its own.
function startOwnerSettingsWatch() {
    setSyncPace({ last: Date.now() });
    _nextSyncDelay = syncCheckDelay();
    const check = () => {
        if (document.hidden || getOwnerSiteMode() !== "open" || !syncCheckDue()) return;
        adaptiveSyncPull();
    };
    setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    // Another tab in this browser got new settings: show them here too
    window.addEventListener("storage", e => {
        if (e.key === OWNER_STORAGE_KEYS.siteMode || e.key === OWNER_EXTRA_STORAGE_KEYS.siteMessage || e.key === OWNER_EXTRA_STORAGE_KEYS.siteBackAt) applyOwnerSiteMode();
        if (e.key === OWNER_EXTRA_STORAGE_KEYS.statusOverride && typeof updateSiteStatus === "function") updateSiteStatus();
    });
}

/** Save settings then immediately push to GitHub. Shows status in panel. */

/** (Legacy) Save a PAT typed into an input — the unlock dialog handles this now. */
function ownerSavePat() {
    const input = document.getElementById("owner-pat-input");
    if (!input) return;
    const val = input.value.trim();
    // If it's the masked display value, do nothing
    if (val.includes("•")) return;
    setGithubPat(val);
    const status = document.getElementById("owner-sync-status");
    if (status) {
        status.textContent = val ? "✓ Token saved locally." : "Token cleared.";
        status.style.color = "var(--success)";
    }
}

/** Manual pull — fetch latest settings from GitHub and apply. */
const TAB_CLOAK_PRESETS = {
    canvas: {
        label: "Canvas",
        title: "Dashboard",
        icon: "https://du11hjcvx0uqb.cloudfront.net/dist/images/favicon-e10d657a73.ico"
    },
    googleClassroom: {
        label: "Google Classroom",
        title: "Classes",
        icon: "https://ssl.gstatic.com/classroom/favicon.png"
    },
    googleDrive: {
        label: "Google Drive",
        title: "My Drive - Google Drive",
        icon: "https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_32dp.png"
    }
};

function applySavedSettings() {
    const savedMode = getVisitorSetting("gnmath-mode", "mode");
    if (savedMode === "light") {
        document.body.classList.remove("dark-mode");
    } else {
        document.body.classList.add("dark-mode");
    }

    const savedTheme = getVisitorSetting("gnmath-theme", "theme");
    setTheme(savedTheme, { persist: false });
    applyStoredCustomPrimaryColor();
    initializeDefaultTabCloak();
    applyStoredTabCloak();
    applyBehaviorSettings();
    applyOwnerSiteMode();
    applyAnnouncement();
    setupTabPreviewCloak();
    initializeDefaultTabCloak();
    applyStoredTabCloak();
    applyCardSize();
    applyFontSize();
    applyCompactMode();
    applyGameBar();
    applyHideFeatured();
    applyDefaultSort();
    applyFooterLinks();
}

// ── Card size ────────────────────────────────────────────────────────────────
function getCardSize() { return getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.cardSize, "cardSize"); }
function setCardSize(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.cardSize, val);
    applyCardSize();
}
function applyCardSize() {
    document.body.classList.remove("cards-small", "cards-large", "cards-list");
    const v = getCardSize();
    if (v !== "medium") document.body.classList.add(`cards-${v}`);
}

// ── Font size ────────────────────────────────────────────────────────────────
function getFontSize() { return getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.fontSize, "fontSize"); }
function setFontSize(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.fontSize, val);
    applyFontSize();
}
function applyFontSize() {
    document.body.classList.remove("font-small", "font-large");
    const v = getFontSize();
    if (v !== "medium") document.body.classList.add(`font-${v}`);
}

// ── Compact mode ─────────────────────────────────────────────────────────────
function getCompactMode() { return getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.compactMode, "compactMode") === true || getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.compactMode, "compactMode") === "true"; }
function setCompactMode(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.compactMode, val ? "true" : "false");
    applyCompactMode();
}
function applyCompactMode() {
    document.body.classList.toggle("compact-mode", getCompactMode());
}
// ── Game bar: the new compact one, or the classic one (two-line title, words on buttons) ──
function getGameBar() { try { return localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.gameBar) === "classic" ? "classic" : "new"; } catch { return "new"; } }
function setGameBar(val) {
    try { localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.gameBar, val === "classic" ? "classic" : "new"); } catch {}
    applyGameBar();
}
function applyGameBar() { document.body.classList.toggle("gamebar-classic", getGameBar() === "classic"); }

// ── Hide featured ─────────────────────────────────────────────────────────────
function getHideFeatured() { return getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.hideFeatured, "hideFeatured") === true || getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.hideFeatured, "hideFeatured") === "true"; }
function setHideFeatured(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.hideFeatured, val ? "true" : "false");
    applyHideFeatured();
}
function applyHideFeatured() {
    const wrapper = document.getElementById("featuredZonesWrapper");
    if (wrapper) wrapper.style.display = getHideFeatured() ? "none" : "";
}

// ── Default sort ──────────────────────────────────────────────────────────────
function getDefaultSort() { return getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.defaultSort, "defaultSort"); }
function setDefaultSort(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.defaultSort, val);
}
function applyDefaultSort() {
    const s = getDefaultSort();
    const el = document.getElementById("sortOptions");
    if (el && el.value !== s) { el.value = s; sortZones(); }
}

// ── Autofocus search ──────────────────────────────────────────────────────────
function getAutofocusSearch() { const value = getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.autofocusSearch, "autofocusSearch"); return value === true || value === "true"; }
function setAutofocusSearch(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.autofocusSearch, val ? "true" : "false");
}

// ── Show play count on cards ──────────────────────────────────────────────────
function getShowPlayCount() { const value = getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.showPlayCount, "showPlayCount"); return value === true || value === "true"; }
function setShowPlayCount(val) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.showPlayCount, val ? "true" : "false");
    featuredContainer.innerHTML = "";
    sortZones();
}

// ── MOTD (owner, synced) ──────────────────────────────────────────────────────
function getMotd() {
    return {
        text: localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.motd) || "",
        enabled: localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.motdEnabled) === "true"
    };
}
function maybeShowMotd() {
    const { text, enabled } = getMotd();
    if (!enabled || !text.trim()) return;
    const last = localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.motdLastSeen) || "";
    const today = new Date().toDateString();
    if (last === today) return;
    localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.motdLastSeen, today);
    // show as a popup
    document.getElementById('popupTitle').textContent = "Notice";
    const popupBody = document.getElementById('popupBody');
    popupBody.innerHTML = `<p style="white-space:pre-wrap;">${text.replace(/</g,'&lt;')}</p>
        <button class="settings-button" onclick="closePopup()">Got it</button>`;
    popupBody.contentEditable = false;
    document.getElementById('popupOverlay').style.display = "flex";
}

// ── Owner password change ─────────────────────────────────────────────────────
// Owner access = a GitHub token from an account that can edit the site's repo.
// The token is checked with GitHub and kept only in this browser.
async function verifyOwnerToken(token) {
    const t = (token || "").trim();
    if (!t) return { ok: false, error: "Paste your GitHub token." };
    let res;
    try {
        res = await fetch(`https://api.github.com/repos/${GITHUB_SYNC_REPO}`, {
            headers: { Authorization: `Bearer ${t}`, Accept: "application/vnd.github+json" },
            cache: "no-store"
        });
    } catch (e) {
        return { ok: false, error: "Couldn't reach GitHub. Check your connection." };
    }
    if (res.status === 401) return { ok: false, error: "That token isn't valid or has expired." };
    if (!res.ok) return { ok: false, error: `That token can't access ${GITHUB_SYNC_REPO}.` };
    const repo = await res.json().catch(() => ({}));
    if (!repo.permissions || !repo.permissions.push) {
        return { ok: false, error: `That token's account isn't allowed to edit ${GITHUB_SYNC_REPO}.` };
    }
    return { ok: true };
}

function ownerUnlockedThisTab() {
    try { return !!getGithubPat() && sessionStorage.getItem("gnmath-owner-unlocked") === "1"; } catch { return false; }
}

// Runs onSuccess once the owner is verified; asks for the token if needed.
async function requestOwnerAccess(onSuccess) {
    if (ownerUnlockedThisTab()) { claimOwnerAccount(); return onSuccess(); }
    const saved = getGithubPat();
    if (saved) {
        const check = await verifyOwnerToken(saved);
        if (check.ok) {
            try { sessionStorage.setItem("gnmath-owner-unlocked", "1"); } catch {}
            claimOwnerAccount();
            return onSuccess();
        }
    }
    showOwnerTokenDialog(onSuccess, saved ? "Your saved token stopped working. Paste a new one." : "");
}

function showOwnerTokenDialog(onSuccess, notice) {
    document.getElementById("owner-token-dialog")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "owner-token-dialog";
    wrap.style.cssText = "position:fixed;inset:0;z-index:2000001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.6);padding:16px;";
    wrap.innerHTML = `
        <div style="width:100%;max-width:420px;background:var(--surface,#1e293b);color:var(--text,#f1f5f9);border-radius:16px;padding:1.5rem;box-shadow:0 20px 40px rgba(0,0,0,0.5);font-family:inherit;">
            <h3 style="margin:0 0 0.5rem;">Owner access</h3>
            <p style="margin:0 0 1rem;font-size:14px;color:var(--text-muted,#94a3b8);">Paste your GitHub token for <b></b>. It's checked with GitHub and saved only in this browser.</p>
            <input type="password" id="owner-token-input" placeholder="github_pat_…" autocomplete="off" spellcheck="false"
                style="width:100%;box-sizing:border-box;padding:0.7rem 0.8rem;border-radius:8px;border:1px solid var(--border,#334155);background:var(--bg-secondary,#0f172a);color:inherit;font-family:monospace;font-size:13px;">
            <p id="owner-token-msg" style="margin:0.6rem 0 0;font-size:13px;color:#ef4444;min-height:1.2em;"></p>
            <div style="display:flex;gap:0.5rem;justify-content:flex-end;margin-top:0.75rem;">
                <button type="button" id="owner-token-cancel" class="settings-button" style="background:var(--surface-hover,#334155);">Cancel</button>
                <button type="button" id="owner-token-ok" class="settings-button">Unlock</button>
            </div>
        </div>`;
    wrap.querySelector("b").textContent = GITHUB_SYNC_REPO;
    document.body.appendChild(wrap);
    const input = wrap.querySelector("#owner-token-input");
    const msg = wrap.querySelector("#owner-token-msg");
    const okBtn = wrap.querySelector("#owner-token-ok");
    msg.textContent = notice || "";
    const submit = async () => {
        okBtn.disabled = true;
        msg.style.color = "var(--text-muted,#94a3b8)";
        msg.textContent = "Checking with GitHub…";
        const token = input.value.trim();
        const check = await verifyOwnerToken(token);
        okBtn.disabled = false;
        if (!check.ok) { msg.style.color = "#ef4444"; msg.textContent = check.error; return; }
        setGithubPat(token);
        try { sessionStorage.setItem("gnmath-owner-unlocked", "1"); } catch {}
        wrap.remove();
        claimOwnerAccount();
        onSuccess();
    };
    okBtn.onclick = submit;
    input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); if (e.key === "Escape") wrap.remove(); });
    wrap.querySelector("#owner-token-cancel").onclick = () => wrap.remove();
    setTimeout(() => input.focus(), 0);
}

// ── Custom footer links (owner, synced) ───────────────────────────────────────
function getFooterLinks() {
    try {
        const stored = localStorage.getItem(OWNER_EXTRA_STORAGE_KEYS.footerLinks);
        return stored ? JSON.parse(stored) : null;
    } catch { return null; }
}
function applyFooterLinks() {
    const links = getFooterLinks();
    if (!links || !Array.isArray(links)) return;
    const footer = document.querySelector('.footer-links');
    if (!footer) return;
    // keep the built-in links, append custom ones (avoid duplicates by data attr)
    footer.querySelectorAll('[data-owner-link]').forEach(el => el.remove());
    links.forEach(({ label, url }) => {
        if (!label || !url) return;
        const a = document.createElement('a');
        a.href = url;
        a.textContent = label;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.dataset.ownerLink = '1';
        footer.appendChild(a);
    });
}

function darkMode() {
    // Flip the saved choice; a scene theme keeps its own look until you leave it
    const wasDark = getVisitorSetting("gnmath-mode", "mode") !== "light";
    localStorage.setItem("gnmath-mode", wasDark ? "light" : "dark");
    applyModeForTheme();
    const theme = getVisitorSetting("gnmath-theme", "theme");
    if (SCENE_THEMES[theme] && typeof notify === "function") notify(`Saved: ${wasDark ? "light" : "dark"} mode. Scenes keep their own look, so you'll see it when you switch to a color theme.`);
}
// Scenes set their own brightness (bright scenes light, the rest dark);
// color themes follow the visitor's dark/light choice.
function applyModeForTheme(theme = getVisitorSetting("gnmath-theme", "theme")) {
    const dark = SCENE_THEMES[theme] ? !LIGHT_SCENES.has(theme) : getVisitorSetting("gnmath-mode", "mode") !== "light";
    document.body.classList.toggle("dark-mode", dark);
}

// The page scrollbar is drawn for <html>, which can't see the theme colors set
// on <body>, so copy them up whenever the theme, custom color or mode changes.
function syncScrollbarColors() {
    if (!document.body) return;
    const cs = getComputedStyle(document.body);
    const root = document.documentElement.style;
    root.setProperty("--sb-primary", cs.getPropertyValue("--primary").trim() || "#fc2651");
    root.setProperty("--sb-bg", cs.getPropertyValue("--bg").trim() || cs.backgroundColor);
}
if (typeof MutationObserver !== "undefined") {
    const startSbSync = () => {
        syncScrollbarColors();
        new MutationObserver(syncScrollbarColors).observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
    };
    if (document.body) startSbSync(); else document.addEventListener("DOMContentLoaded", startSbSync);
}

function setTheme(themeName, { persist = true } = {}) {
    const safeTheme = AVAILABLE_THEMES.includes(themeName) ? themeName : "red";
    document.body.classList.remove(...AVAILABLE_THEMES.map(theme => `theme-${theme}`));
    document.body.classList.add(`theme-${safeTheme}`);
    document.body.classList.toggle("scene-theme", !!SCENE_THEMES[safeTheme]);
    document.body.classList.toggle("scene-light", LIGHT_SCENES.has(safeTheme));
    applyModeForTheme(safeTheme);
    if (persist) localStorage.setItem("gnmath-theme", safeTheme);
    if (persist) clearCustomPrimaryColor();
    updateThemeButtons();
}

function updateThemeButtons() {
    const activeTheme = getVisitorSetting("gnmath-theme", "theme");
    const buttons = document.querySelectorAll("[data-theme-option]");
    buttons.forEach(button => {
        const isActive = button.dataset.themeOption === activeTheme;
        button.classList.toggle("active", isActive);
    });
}

function clampColor(value) {
    return Math.max(0, Math.min(255, value));
}

function adjustHexColor(hexColor, adjustment) {
    const normalizedHex = (hexColor || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(normalizedHex)) {
        return "#fc2651";
    }

    const r = clampColor(parseInt(normalizedHex.slice(0, 2), 16) + adjustment);
    const g = clampColor(parseInt(normalizedHex.slice(2, 4), 16) + adjustment);
    const b = clampColor(parseInt(normalizedHex.slice(4, 6), 16) + adjustment);

    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function hexToRgb(hexColor) {
    const normalizedHex = (hexColor || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(normalizedHex)) {
        return { r: 252, g: 38, b: 81 };
    }

    return {
        r: parseInt(normalizedHex.slice(0, 2), 16),
        g: parseInt(normalizedHex.slice(2, 4), 16),
        b: parseInt(normalizedHex.slice(4, 6), 16)
    };
}

function getCustomPrimaryColor() {
    return localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.customPrimaryColor);
}

function clearCustomPrimaryColorStyles() {
    const style = document.body.style;
    style.removeProperty("--primary");
    style.removeProperty("--primary-hover");
    style.removeProperty("--primary-light");
    style.removeProperty("--primary-lighter");
    style.removeProperty("--shadow-glow");
    style.removeProperty("--gradient-primary");
}

function applyCustomPrimaryColor(hexColor) {
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(hexColor || "") ? hexColor : "#fc2651";
    const hoverColor = adjustHexColor(safeColor, -20);
    const rgb = hexToRgb(safeColor);
    const style = document.body.style;

    style.setProperty("--primary", safeColor);
    style.setProperty("--primary-hover", hoverColor);
    style.setProperty("--primary-light", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.15)`);
    style.setProperty("--primary-lighter", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.08)`);
    style.setProperty("--shadow-glow", `0 0 20px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`);
    style.setProperty("--gradient-primary", `linear-gradient(135deg, ${safeColor} 0%, ${hoverColor} 100%)`);
}

function setCustomPrimaryColor(hexColor) {
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(hexColor || "") ? hexColor : "#fc2651";
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.customPrimaryColor, safeColor);
    applyCustomPrimaryColor(safeColor);
}

function clearCustomPrimaryColor() {
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.customPrimaryColor);
    clearCustomPrimaryColorStyles();
}

function applyStoredCustomPrimaryColor() {
    const customColor = getCustomPrimaryColor();
    clearCustomPrimaryColorStyles();
    if (customColor) {
        applyCustomPrimaryColor(customColor);
    }
}

function initializeDefaultTabCloak() {
    if (localStorage.getItem(TAB_CLOAK_STORAGE_KEYS.initialized)) {
        return;
    }

    localStorage.setItem(TAB_CLOAK_STORAGE_KEYS.title, TAB_CLOAK_PRESETS.canvas.title);
    localStorage.setItem(TAB_CLOAK_STORAGE_KEYS.icon, TAB_CLOAK_PRESETS.canvas.icon);
    localStorage.setItem(TAB_CLOAK_STORAGE_KEYS.initialized, "true");
}

function getStoredTabCloak() {
    return {
        title: localStorage.getItem(TAB_CLOAK_STORAGE_KEYS.title) || "GN 2.0",
        icon: localStorage.getItem(TAB_CLOAK_STORAGE_KEYS.icon) || window.GN_ICON_URL
    };
}

function applyStoredTabCloak() {
    const storedCloak = getStoredTabCloak();
    cloakName(storedCloak.title, { persist: false });
    cloakIcon(storedCloak.icon, { persist: false });
}

function getWarnBeforeUnloadEnabled() {
    const value = getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.warnBeforeUnload, "warnBeforeUnload");
    return value === true || value === "true";
}

function setWarnBeforeUnloadEnabled(isEnabled) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.warnBeforeUnload, isEnabled ? "true" : "false");
    updateBeforeUnloadProtection();
}

function updateBeforeUnloadProtection() {
    window.removeEventListener("beforeunload", gnmathBeforeUnloadHandler);
    if (getWarnBeforeUnloadEnabled()) {
        window.addEventListener("beforeunload", gnmathBeforeUnloadHandler);
    }
}

function getReducedMotionEnabled() {
    const value = getVisitorSetting(APP_SETTINGS_STORAGE_KEYS.reducedMotion, "reducedMotion");
    return value === true || value === "true";
}

function setReducedMotionEnabled(isEnabled) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.reducedMotion, isEnabled ? "true" : "false");
    document.body.classList.toggle("reduced-motion", isEnabled);
}

function applyBehaviorSettings() {
    updateBeforeUnloadProtection();
    document.body.classList.toggle("reduced-motion", getReducedMotionEnabled());
}

// ── Hide page in tab previews ────────────────────────────────────────────────
// Chrome's tab hover previews, the Chromebook window switcher (Alt+Tab, the
// overview key) and the taskbar show a picture of the page. When you're about
// to leave, the page is covered with a plain white screen (what a page that's
// still loading looks like), so the picture shows that instead of a game.
// It comes off the moment you're back: the mouse moves over the page or the
// game, a key is pressed, or the tab gets focus again.
//
// When it covers (each level adds to the one before):
//   low    — the tab is hidden or the window loses focus (Alt+Tab, clicking
//            another window, opening the overview)
//   medium — also when the mouse leaves through the top of the window, toward
//            the tabs and address bar (recommended: covers before a tab hover
//            preview is taken)
//   high   — also when the mouse leaves through any edge, and while Ctrl or Alt
//            is held on its own (Ctrl+Tab, Alt+Tab)
// Things that used to go wrong: moving the mouse onto a game counted as leaving
// the page (the game is a page of its own), so the cover came on over the game
// and stayed; clicking into a game counted as the window losing focus; moving
// over the game never took the cover off; it didn't cover a fullscreen game.
const PREVIEW_CLOAK_LEVELS = ["low", "medium", "high"];

function getPreviewCloakEnabled() {
    return localStorage.getItem(PREVIEW_CLOAK_STORAGE_KEYS.enabled) === "true";
}

function setPreviewCloakEnabled(isEnabled) {
    localStorage.setItem(PREVIEW_CLOAK_STORAGE_KEYS.enabled, isEnabled ? "true" : "false");
    if (!isEnabled) setTabPreviewCloak(false);
}

function getPreviewCloakSensitivity() {
    const s = localStorage.getItem(PREVIEW_CLOAK_STORAGE_KEYS.sensitivity) || "medium";
    if (s === "lowMed") return "low";                 // old setting: "Low-medium" was "when the window loses focus"
    return PREVIEW_CLOAK_LEVELS.includes(s) ? s : "medium";
}

function setPreviewCloakSensitivity(sensitivity) {
    localStorage.setItem(PREVIEW_CLOAK_STORAGE_KEYS.sensitivity, PREVIEW_CLOAK_LEVELS.includes(sensitivity) ? sensitivity : "medium");
}

const TAB_PREVIEW_COVER_CSS = "position:fixed;inset:0;background:#fff;z-index:2147483647;pointer-events:none;display:block;";
let tabPreviewCovered = false;

function ensureTabPreviewOverlay() {
    let overlay = document.getElementById("tab-preview-cloak-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "tab-preview-cloak-overlay";
        overlay.setAttribute("aria-hidden", "true");
        document.body.appendChild(overlay);
    }
    return overlay;
}

// The game's own page, if it's one of ours (not a partner site)
function tabPreviewGameDoc() {
    try {
        const f = typeof zoneFrame !== "undefined" ? zoneFrame : null;
        return f && f.isConnected && f.contentDocument && f.contentDocument.documentElement ? f.contentDocument : null;
    } catch (e) { return null; }
}

function setTabPreviewCloak(enabled) {
    const show = !!enabled && getPreviewCloakEnabled();
    tabPreviewCovered = show;
    ensureTabPreviewOverlay().style.display = show ? "block" : "none";
    // A fullscreen game is drawn above everything on the site, so it gets its own cover
    const doc = tabPreviewGameDoc();
    if (!doc) return;
    let c = doc.getElementById("gn-tab-preview-cover");
    if (show && document.fullscreenElement) {
        if (!c) {
            c = doc.createElement("div");
            c.id = "gn-tab-preview-cover";
            c.style.cssText = TAB_PREVIEW_COVER_CSS;
            (doc.body || doc.documentElement).appendChild(c);
        }
    } else if (c) c.remove();
}

// Kept for older callers: covers if this kind of leaving counts at the chosen level
function handlePreviewCloakTrigger(reason) {
    if (!getPreviewCloakEnabled()) return setTabPreviewCloak(false);
    const level = PREVIEW_CLOAK_LEVELS.indexOf(getPreviewCloakSensitivity());
    const needs = { hidden: 0, blur: 0, top: 1, edge: 2, modifier: 2 }[reason];
    if (needs !== undefined && level >= needs) setTabPreviewCloak(true);
}

function setupTabPreviewCloak() {
    ensureTabPreviewOverlay();
    const uncover = () => { if (tabPreviewCovered && !document.hidden) setTabPreviewCloak(false); };

    // Leaving the tab or the window
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) handlePreviewCloakTrigger("hidden");
        else if (document.hasFocus()) uncover();
    });
    // The site loses focus when you click into a game too: only the whole
    // window losing focus counts (checked once the focus has landed)
    const checkBlur = () => setTimeout(() => { if (!document.hasFocus()) handlePreviewCloakTrigger("blur"); }, 0);
    window.addEventListener("blur", checkBlur);

    // The mouse leaving the window. Moving onto the game also looks like
    // leaving (it's a page inside the page), so check where the mouse went.
    const onLeave = e => {
        if (e.relatedTarget) return;
        const x = e.clientX, y = e.clientY, w = window.innerWidth, h = window.innerHeight;
        if (y <= 0) handlePreviewCloakTrigger("top");
        else if (x <= 0 || x >= w - 1 || y >= h - 1) handlePreviewCloakTrigger("edge");
    };
    document.documentElement.addEventListener("mouseleave", onLeave);

    // Holding Ctrl or Alt on its own (Ctrl+Tab and Alt+Tab never reach the page)
    let modTimer = null;
    const onKeyDown = e => {
        clearTimeout(modTimer);
        if ((e.key === "Control" || e.key === "Alt") && !e.repeat && getPreviewCloakSensitivity() === "high") {
            modTimer = setTimeout(() => handlePreviewCloakTrigger("modifier"), 150);
            return;
        }
        uncover();
    };
    const onKeyUp = e => {
        clearTimeout(modTimer);
        if ((e.key === "Control" || e.key === "Alt") && document.hasFocus()) uncover();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);

    // Back on the page
    window.addEventListener("focus", uncover);
    window.addEventListener("pointermove", uncover, { passive: true });
    window.addEventListener("pointerdown", uncover, { passive: true });

    // The same inside the game's page (it gets the mouse and keys while you play)
    const hookGame = () => {
        const doc = tabPreviewGameDoc();
        if (!doc || doc.__gnTabPreview) return;
        doc.__gnTabPreview = true;
        const w = doc.defaultView;
        try {
            w.addEventListener("pointermove", uncover, { passive: true });
            w.addEventListener("pointerdown", uncover, { passive: true });
            w.addEventListener("focus", uncover);
            w.addEventListener("blur", checkBlur);
            w.addEventListener("keydown", onKeyDown, true);
            w.addEventListener("keyup", onKeyUp, true);
            // A fullscreen game: its edges are the screen's edges
            doc.documentElement.addEventListener("mouseleave", e => { if (document.fullscreenElement) onLeave(e); });
        } catch (e) {}
    };
    setInterval(hookGame, 1000);
    document.addEventListener("fullscreenchange", () => { hookGame(); if (tabPreviewCovered) setTabPreviewCloak(true); });
}

function cloakIcon(url, { persist = true } = {}) {
    let iconUrl = (url + "").trim();
    if (!iconUrl || iconUrl === "favicon.png" || (/\/favicon-64\.png$/.test(iconUrl) && !iconUrl.includes("/assets/icons/"))) iconUrl = window.GN_ICON_URL;
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
        link = document.createElement("link");
    }
    link.rel = "icon";
    link.href = iconUrl;
    document.head.appendChild(link);

    if (persist) {
        localStorage.setItem(TAB_CLOAK_STORAGE_KEYS.icon, iconUrl === window.GN_ICON_URL ? "" : iconUrl);
    }
}

function cloakName(title, { persist = true } = {}) {
    const nextTitle = (title + "").trim().length === 0 ? "GN 2.0" : (title + "").trim();
    document.title = nextTitle;

    if (persist) {
        localStorage.setItem(TAB_CLOAK_STORAGE_KEYS.title, nextTitle);
    }
}

function applyTabCloakPreset(presetKey) {
    const preset = TAB_CLOAK_PRESETS[presetKey];
    if (!preset) {
        return;
    }

    cloakName(preset.title);
    cloakIcon(preset.icon);

    const titleInput = document.getElementById('tab-cloak-title-input');
    const iconInput = document.getElementById('tab-cloak-icon-input');
    if (titleInput) titleInput.value = preset.title;
    if (iconInput) iconInput.value = preset.icon;
}

function resetTabCloak() {
    cloakName("GN 2.0");
    cloakIcon(window.GN_ICON_URL);

    const titleInput = document.getElementById('tab-cloak-title-input');
    const iconInput = document.getElementById('tab-cloak-icon-input');
    if (titleInput) titleInput.value = "";
    if (iconInput) iconInput.value = "";
}

function resetAppearanceSettings() {
    localStorage.removeItem("gnmath-mode");
    localStorage.removeItem("gnmath-theme");
    localStorage.removeItem(TAB_CLOAK_STORAGE_KEYS.title);
    localStorage.removeItem(TAB_CLOAK_STORAGE_KEYS.icon);
    localStorage.removeItem(TAB_CLOAK_STORAGE_KEYS.initialized);
    localStorage.removeItem(PREVIEW_CLOAK_STORAGE_KEYS.enabled);
    localStorage.removeItem(PREVIEW_CLOAK_STORAGE_KEYS.sensitivity);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.warnBeforeUnload);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.reducedMotion);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.customPrimaryColor);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.cardSize);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.fontSize);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.defaultSort);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.hideFeatured);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.compactMode);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.gameBar);
    applyGameBar();
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.autofocusSearch);
    localStorage.removeItem(REOPEN_GAME_SETTING);
    localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.showPlayCount);
    clearCustomPrimaryColorStyles();
    location.reload();
}

// ── Panic button ─────────────────────────────────────────────────────────────
const PANIC_DEFAULT_URL = "https://instructure.washk12.org";
const PANIC_DEFAULT_KEY = "`";
let panicKeyListening = false;

function getPanicUrl() {
    return localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.panicUrl) || PANIC_DEFAULT_URL;
}
function setPanicUrl(raw) {
    let url = (raw || "").trim();
    if (!url) { localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.panicUrl); return; }
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
        localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.panicUrl, parsed.href);
    } catch {
        notify("That doesn't look like a website address.", { type: "error" });
    }
}
function getPanicKey() {
    return localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.panicKey) || PANIC_DEFAULT_KEY;
}
function getPanicKeyEnabled() {
    return localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.panicKeyEnabled) !== "false";
}
function setPanicKeyEnabled(isEnabled) {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.panicKeyEnabled, isEnabled ? "true" : "false");
}
function panicKeyName(key) {
    if (key === " ") return "Space";
    if (key === "`") return "` (backtick)";
    return key.length === 1 ? key.toUpperCase() : key;
}
function listenForPanicKey() {
    panicKeyListening = true;
    const label = document.getElementById('panic-key-label');
    if (label) label.textContent = "press any key…";
}

function panicRedirect() {
    // Drop the "are you sure you want to leave?" prompt so it can't block the escape.
    window.removeEventListener("beforeunload", gnmathBeforeUnloadHandler);
    try { zoneFrame.src = "about:blank"; } catch (_) {}
    // replace() so the Back button doesn't come back here
    window.location.replace(getPanicUrl());
}

function handlePanicKeydown(event) {
    if (panicKeyListening) {
        if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
        event.preventDefault();
        panicKeyListening = false;
        const key = event.key === "Escape" ? PANIC_DEFAULT_KEY : event.key;
        localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.panicKey, key);
        const label = document.getElementById('panic-key-label');
        if (label) label.textContent = panicKeyName(key);
        return;
    }
    if (!getPanicKeyEnabled() || event.repeat) return;
    // Don't fire while typing in a text box (search bar, settings, etc.)
    const target = event.target;
    if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
    if (event.key.toLowerCase() === getPanicKey().toLowerCase()) {
        event.preventDefault();
        panicRedirect();
    }
}
window.addEventListener("keydown", handlePanicKeydown, true);

// Games run inside the zone iframe, which swallows key presses, so listen there too.
function attachPanicKeyToFrame() {
    try {
        const doc = zoneFrame && zoneFrame.contentDocument;
        if (doc && !doc.__gnmathPanicAttached) {
            doc.__gnmathPanicAttached = true;
            doc.addEventListener("keydown", handlePanicKeydown, true);
        }
    } catch (_) {} // cross-origin game page: can't attach, the button still works
}
zoneFrame.addEventListener("load", attachPanicKeyToFrame);
setInterval(attachPanicKeyToFrame, 1000);

function tabCloak() {
    closePopup();
    document.getElementById('popupTitle').textContent = "Tab Cloak";
    const popupBody = document.getElementById('popupBody');
    const storedCloak = getStoredTabCloak();

    popupBody.innerHTML = `
        <p style="margin-top: 0;">Tab cloak is set to <b>Canvas</b> by default on first load. You can customize it below.</p>
        <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem;">
            <button class="settings-button" onclick="applyTabCloakPreset('canvas')">Canvas</button>
            <button class="settings-button" onclick="applyTabCloakPreset('googleClassroom')">Classroom</button>
            <button class="settings-button" onclick="applyTabCloakPreset('googleDrive')">Drive</button>
            <button class="settings-button" onclick="resetTabCloak()">Reset</button>
        </div>
        <label for="tab-cloak-title-input" style="font-weight: bold;">Set Tab Title:</label><br>
        <input type="text" id="tab-cloak-title-input" placeholder="Enter new tab name..." oninput="cloakName(this.value)">
        <br><br>
        <label for="tab-cloak-icon-input" style="font-weight: bold;">Set Tab Icon:</label><br>
        <input type="text" id="tab-cloak-icon-input" placeholder="Enter new tab icon URL..." oninput='cloakIcon(this.value)'>
    `;
    document.getElementById('tab-cloak-title-input').value = storedCloak.title;
    document.getElementById('tab-cloak-icon-input').value = storedCloak.icon;
    popupBody.contentEditable = false;
    document.getElementById('popupOverlay').style.display = "flex";
}

// Game files the service worker keeps on this device (sw.js, "Game files kept on the device")
function askGameFiles(type) {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) return Promise.resolve(null);
    return new Promise(resolve => {
        const done = e => {
            if (!e.data || e.data.type !== "gn-gamefiles") return;
            navigator.serviceWorker.removeEventListener("message", done);
            resolve(e.data);
        };
        navigator.serviceWorker.addEventListener("message", done);
        sw.postMessage({ type });
        setTimeout(() => { navigator.serviceWorker.removeEventListener("message", done); resolve(null); }, 5000);
    });
}
function showGameFilesSize(info) {
    const el = document.getElementById("gamefiles-size");
    if (!el) return;
    if (!info) { el.textContent = ""; return; }
    const mb = info.bytes / 1048576;
    el.textContent = info.files ? `Using ${mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : Math.round(mb) + " MB"} now.` : "Nothing saved yet.";
}
async function clearSavedGameFiles() {
    showGameFilesSize(await askGameFiles("gn-gamefiles-clear"));
    notify("Cleared. Games will download again the next time you play them.");
}

const settings = document.getElementById('settings');
settings.addEventListener('click', () => openSettingsPanel());

function openSettingsPanel() {
    document.getElementById('popupTitle').textContent = "Settings";
    const popupBody = document.getElementById('popupBody');
    const previewCloakEnabled    = getPreviewCloakEnabled();
    const previewCloakSensitivity = getPreviewCloakSensitivity();
    const warnBeforeUnload       = getWarnBeforeUnloadEnabled();
    const reducedMotion          = getReducedMotionEnabled();
    const customPrimaryColor     = getCustomPrimaryColor() || "#fc2651";
    const cardSize               = getCardSize();
    const fontSize               = getFontSize();
    const defaultSort            = getDefaultSort();
    const hideFeatured           = getHideFeatured();
    const compactMode            = getCompactMode();
    const autofocusSearch        = getAutofocusSearch();
    const showPlayCount          = getShowPlayCount();

    const row = (label, hint, control) => `
        <div class="set-row"><div class="set-text"><span class="set-label">${label}</span>${hint ? `<small>${hint}</small>` : ""}</div><div class="set-control">${control}</div></div>`;
    const toggle = (checked, onchange, id = "") => `<label class="set-switch"><input type="checkbox" ${id ? `id="${id}"` : ""} ${checked ? "checked" : ""} onchange="${onchange}"><span></span></label>`;
    const select = (value, onchange, options, id = "") => `<select ${id ? `id="${id}"` : ""} class="settings-select set-select" onchange="${onchange}">${options.map(([v, l]) => `<option value="${v}" ${value === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    const isDark = document.body.classList.contains("dark-mode");
    const signedIn = typeof cloudUser !== "undefined" && cloudUser;
    const staff = (typeof isSiteMod === "function" && isSiteMod()) || !!getGithubPat();
    const tab = (() => { try { return localStorage.getItem("gnmath-settings-tab") || "look"; } catch { return "look"; } })();

    popupBody.innerHTML = `
    <input type="search" id="settings-search" class="set-search" placeholder="Search settings…" aria-label="Search settings" data-lpignore="true" data-1p-ignore data-form-type="other">
    <div class="admin-tabs set-tabs" role="tablist">
        <button type="button" role="tab" data-tab="look">${gnIcon("palette")} Look</button>
        <button type="button" role="tab" data-tab="games">${gnIcon("game")} Games</button>
        <button type="button" role="tab" data-tab="privacy">${gnIcon("shield")} Privacy</button>
        <button type="button" role="tab" data-tab="more">⋯ More</button>
    </div>
    <p id="settings-noresults" class="set-empty" hidden>No settings match that.</p>

    <div class="set-pane" data-pane="look">
        <div class="settings-section">
            <h4>Site style</h4>
            <div class="set-row set-col"><div class="set-text"><span class="set-label">How the whole site looks</span><small>Changes fonts, buttons, cards and the header. Scenes and your own background work with Default, Glass and 3D.</small></div>
                <div class="skin-picks">${typeof siteSkinPickerHtml === "function" ? siteSkinPickerHtml() : ""}</div>
            </div>
            ${typeof freshOptionsHtml === "function" ? freshOptionsHtml() : ""}
        </div>
        <div class="settings-section">
            <h4>Colors</h4>
            ${row("Dark mode", "", `<button class="theme-button set-mini" onclick="Promise.resolve(darkMode()).then(openSettingsPanel)">${isDark ? gnIcon("moon") + " On" : gnIcon("sun") + " Off"}</button>`)}
            <div class="set-row set-col"><div class="set-text"><span class="set-label">Theme color</span></div>
                <div class="theme-options set-themes">
                    ${COLOR_THEMES.map(t => `<button class="theme-button" data-theme-option="${t}" onclick="setTheme('${t}')">${themeLabel(t)}</button>`).join("")}
                </div>
            </div>
            ${typeof gzPerksSettingsHtml === "function" ? gzPerksSettingsHtml() : ""}
            <p class="set-note scenes-off-note">Scenes and your own background only show with the Default, Glass and 3D styles, so they're hidden for this style.</p>
            <div class="set-row set-col needs-scenes"><div class="set-text"><span class="set-label">Scenes</span><small>Animated backgrounds with their own colors. Scenes marked with a sun are bright; the rest are dark.</small></div>
                ${Object.entries(SCENE_GROUPS).map(([group, list]) => `<div class="scene-group">${group}</div>
                <div class="scene-picks">
                    ${list.map(t => `<button class="theme-button scene-pick scene-prev-${t}" data-theme-option="${t}" onclick="setTheme('${t}')"><span>${LIGHT_SCENES.has(t) ? gnIcon("sun") + " " : ""}${themeLabel(t)}</span></button>`).join("")}
                </div>`).join("")}
            </div>
            <div class="set-row set-col needs-scenes"><div class="set-text"><span class="set-label">Your own background</span><small>Paste a link to any picture or GIF (no download needed), or pick one from your device. Only you see it.</small></div>
                <div class="custom-bg">
                    <div class="custom-bg-preview" id="custom-bg-preview" data-theme-option="custom"></div>
                    <div class="custom-bg-controls">
                        <div class="custom-bg-line"><input id="custom-bg-url" type="url" class="set-input" placeholder="https://… link to a picture or GIF" data-lpignore="true" data-form-type="other"><button class="theme-button set-mini" type="button" onclick="setCustomBackgroundFromInput()">Use</button></div>
                        <div class="custom-bg-line"><button class="theme-button set-mini" type="button" onclick="document.getElementById('custom-bg-file').click()">${gnIcon("folder")} From my device</button><button class="theme-button set-mini" type="button" onclick="clearCustomBackground()">Remove</button><input id="custom-bg-file" type="file" accept="image/*" hidden onchange="setCustomBackgroundFromFile(this.files[0]); this.value=''"></div>
                        <label class="custom-bg-dim">Darken <input id="custom-bg-dim" type="range" min="0" max="85" step="5" value="${typeof getCustomBgDim === "function" ? getCustomBgDim() : 40}" oninput="setCustomBgDim(this.value)"></label>
                    </div>
                </div>
            </div>
            ${row("Custom color", "Pick any color for buttons and highlights", `<input id="custom-theme-color" type="color" value="${customPrimaryColor}" onchange="setCustomPrimaryColor(this.value)"><button class="theme-button set-mini" type="button" onclick="clearCustomPrimaryColor()">Clear</button>`)}
        </div>
        <div class="settings-section">
            <h4>Layout</h4>
            ${row("Text size", "", select(fontSize, "setFontSize(this.value)", [["small", "Small"], ["medium", "Medium"], ["large", "Large"]]))}
            ${row("Game card size", "", select(cardSize, "setCardSize(this.value)", [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["list", "List"]]))}
            ${row("Compact header", "A slimmer top bar", toggle(compactMode, "setCompactMode(this.checked)"))}
            ${row("Game bar", "The bar above a game while you play", select(getGameBar(), "setGameBar(this.value)", [["new", "New"], ["classic", "Classic"]]))}
            ${row("Reduce motion", "Fewer animations", toggle(reducedMotion, "setReducedMotionEnabled(this.checked)", "reduced-motion-enabled"))}
            ${typeof getLiteFxMode === "function" ? row("Lighter effects", liteFxNote(), select(getLiteFxMode(), "setLiteFxMode(this.value)", [["auto", "Auto"], ["on", "On"], ["off", "Off"]])) : ""}
            ${row("Site status light", "The little light in the bottom-left corner", toggle(typeof getShowSiteStatus !== "function" || getShowSiteStatus(), "setShowSiteStatus(this.checked)"))}
        </div>
        <button class="settings-button set-secondary" onclick="resetAppearanceSettings()">Reset look to default</button>
    </div>

    <div class="set-pane" data-pane="games">
        <div class="settings-section">
            <h4>Game list</h4>
            ${row("Sort games by", "", select(defaultSort, "setDefaultSort(this.value)", [["name", "Name"], ["id", "Date added"], ["popular", "Most popular"], ["trendingDay", "Trending today"], ["trendingWeek", "Trending this week"], ["trendingMonth", "Trending this month"]]))}
            ${row("Hide Featured row", "", toggle(hideFeatured, "setHideFeatured(this.checked)"))}
            ${row("Show play counts", "How many times each game was played, on its card", toggle(showPlayCount, "setShowPlayCount(this.checked)"))}
            ${row("Focus search on load", "Start typing to search right away", toggle(autofocusSearch, "setAutofocusSearch(this.checked)"))}
        </div>
        <div class="settings-section">
            <h4>Your games</h4>
            ${row("Reopen your game when you refresh", "Refreshing the page brings you back into the game you were playing instead of the home page", toggle(getReopenGameOnRefresh(), "setReopenGameOnRefresh(this.checked)"))}
            ${typeof getAutoPauseEnabled === "function" ? row("Pause when you leave the tab", "The game waits for you, then a 3-second countdown when you're back", toggle(getAutoPauseEnabled(), "setAutoPauseEnabled(this.checked)")) : ""}
            ${row("My stats", "Play time, favorites and most played", `<button class="theme-button set-mini" onclick="openStatsPanel()">${gnIcon("chart")} Open</button>`)}
            ${row("Game files on this device", `Games you've played are kept here so they start faster next time. <span id="gamefiles-size">Checking…</span>`, `<button class="theme-button set-mini" onclick="clearSavedGameFiles()">Clear</button>`)}
            ${row("Reload the game list", "If games are missing or look out of date", `<button class="theme-button set-mini" onclick="listZones(); notify('Reloading games…')">↻ Reload</button>`)}
        </div>
    </div>

    <div class="set-pane" data-pane="privacy">
        <div class="settings-section">
            <h4>Panic button</h4>
            <div class="set-row set-col"><div class="set-text"><span class="set-label">Panic website</span><small>Where the panic button or key takes you</small></div>
                <input id="panic-url-input" type="text" class="set-input" placeholder="${PANIC_DEFAULT_URL}" onchange="setPanicUrl(this.value); this.value = getPanicUrl();"></div>
            ${row("Use a panic key", "Press it anywhere to leave instantly", toggle(getPanicKeyEnabled(), "setPanicKeyEnabled(this.checked)"))}
            ${row(`Panic key: <b id="panic-key-label"></b>`, "", `<button class="theme-button set-mini" id="panic-key-change" onclick="listenForPanicKey()">Change</button>`)}
        </div>
        <div class="settings-section">
            <h4>Cloaking</h4>
            ${row("Hide page in tab previews", "Shows a blank page in tab previews and the window switcher instead of your game", toggle(previewCloakEnabled, "setPreviewCloakEnabled(this.checked)", "preview-cloak-enabled"))}
            ${row("When to hide it", "It comes back as soon as you move the mouse or press a key", select(previewCloakSensitivity, "setPreviewCloakSensitivity(this.value)", [["low", "When I switch tabs or windows"], ["medium", "Also when my mouse goes up to the tabs (recommended)"], ["high", "Also when my mouse leaves the page or I hold Ctrl/Alt"]], "preview-cloak-sensitivity"))}
            ${row("Tab name & icon", "Make the tab look like another site", `<button class="theme-button set-mini" onclick="tabCloak()">Set up</button>`)}
            ${row("Warn before leaving", "Asks before the tab closes, so you don't lose a game", toggle(warnBeforeUnload, "setWarnBeforeUnloadEnabled(this.checked)", "warn-before-unload"))}
        </div>
    </div>

    <div class="set-pane" data-pane="more">
        <div class="settings-section">
            <h4>Help make GN 2.0 better</h4>
            <div class="set-grid">
                <button class="settings-button" onclick="openFeedback('bug')">${gnIcon("warning")} Report a problem</button>
                <button class="settings-button" onclick="openFeedback('feature')">${gnIcon("bulb")} Suggest a feature</button>
                <button class="settings-button" onclick="openIdeasBoard()">${gnIcon("vote")} Ideas board</button>
                <button class="settings-button" onclick="openSubmitGame()">${gnIcon("game")} Submit a game</button>
            </div>
            ${signedIn ? "" : `<p class="set-note">These need a free account so you can see replies.</p>`}
        </div>
        <div class="settings-section">
            <h4>Your data</h4>
            <div class="set-grid">
                <button class="settings-button set-secondary" onclick="saveData()">${gnIcon("download")} Export data</button>
                <button class="settings-button set-secondary" onclick="document.getElementById('importData').click()">${gnIcon("upload")} Import data</button>
            </div>
        </div>
        <details class="settings-section set-staff" ${staff ? "open" : ""}>
            <summary><h4>Staff</h4></summary>
            <div class="set-grid">
                <button class="settings-button set-secondary" onclick="openAdminPanel()">Admin Panel</button>
                <button class="settings-button set-secondary" onclick="showOwnerPanel()">Owner Panel</button>
            </div>
        </details>
    </div>
    `;
    // Tabs (the last one used opens next time) and search across every tab
    const panes = [...popupBody.querySelectorAll(".set-pane")];
    const tabs = [...popupBody.querySelectorAll(".set-tabs button")];
    const showTab = name => {
        if (!panes.some(p => p.dataset.pane === name)) name = "look";
        tabs.forEach(b => b.setAttribute("aria-selected", b.dataset.tab === name ? "true" : "false"));
        panes.forEach(p => { p.hidden = p.dataset.pane !== name; });
        try { localStorage.setItem("gnmath-settings-tab", name); } catch {}
    };
    tabs.forEach(b => b.onclick = () => { const q = document.getElementById("settings-search"); if (q.value) { q.value = ""; filterSettings(""); } showTab(b.dataset.tab); });
    showTab(tab);
    if (typeof applyCustomBackground === "function") applyCustomBackground();
    const filterSettings = q => {
        q = q.trim().toLowerCase();
        const noRes = document.getElementById("settings-noresults");
        popupBody.querySelector(".set-tabs").hidden = !!q;
        if (!q) { popupBody.querySelectorAll(".set-row, .settings-section, .set-grid > button, .set-pane > .settings-button").forEach(el => el.hidden = false); noRes.hidden = true; showTab((() => { try { return localStorage.getItem("gnmath-settings-tab") || "look"; } catch { return "look"; } })()); return; }
        let any = false;
        panes.forEach(p => {
            p.hidden = false;
            p.querySelectorAll(".set-row, .set-grid > button, :scope > .settings-button").forEach(el => { const hit = el.textContent.toLowerCase().includes(q); el.hidden = !hit; any = any || hit; });
            p.querySelectorAll(".settings-section").forEach(sec => { sec.hidden = ![...sec.querySelectorAll(".set-row, .set-grid > button")].some(el => !el.hidden); });
        });
        noRes.hidden = any;
    };
    document.getElementById("settings-search").addEventListener("input", e => filterSettings(e.target.value));
    popupBody.contentEditable = false;
    const panicUrlInput = document.getElementById('panic-url-input');
    if (panicUrlInput) panicUrlInput.value = getPanicUrl();
    const panicKeyLabel = document.getElementById('panic-key-label');
    if (panicKeyLabel) panicKeyLabel.textContent = panicKeyName(getPanicKey());
    askGameFiles("gn-gamefiles-stats").then(showGameFilesSize);
    document.getElementById('popupOverlay').style.display = "flex";
    updateThemeButtons();
}

function legalPopup(title, html) {
    document.getElementById('popupTitle').textContent = title;
    const popupBody = document.getElementById('popupBody');
    popupBody.innerHTML = `<div class="legal-doc" style="max-height: 60vh; overflow-y: auto; line-height: 1.55;">${html}</div>`;
    popupBody.contentEditable = false;
    document.getElementById('popupOverlay').style.display = "flex";
}

function loadPrivacy() {
    legalPopup("Privacy Policy", `
        <p><b>Effective November 17, 2026</b></p>
        <p>This policy explains what GN 2.0 collects, why, and what you can do about it. The short version: you can play without an account, accounts use a username only (no email or real name), GN 2.0 adds no ads or trackers, and we don't sell or share your information.</p>

        <h3>What we collect</h3>
        <p><b>If you just play (no account):</b> your settings, favorites, recently played games, play time and game progress are saved only in your own browser on your own device. While the site is open, your browser sends a small "still here" note every couple of minutes under a random ID that lives only in your browser, with the game you have open, so the site can show how many people are online and what's being played. At the start of each visit it also sends a <b>session record</b> under the same random ID: when the visit started, your browser and version, operating system, device type (computer, tablet or phone), screen size, language, time zone and the site address you used. Only the site's admins can see session records; they use them to remove people who are causing problems. We don't collect your IP address, and the random ID isn't linked to your name.</p>
        <p><b>If you create an account:</b></p>
        <ul>
            <li><b>Username, email and password.</b> These are handled by Google Firebase Authentication. Your password is stored by Google in protected (hashed) form; the site owner can never see it. New accounts need an email address (older accounts can add one). If you sign in with Google, Google tells us your email address and that it's verified; nothing else from your Google account is used. It's used only to check it's yours, to send password-reset links you ask for, and so one email can't be used for several accounts. It's kept by Firebase Authentication, not shown on the site, and not used for anything else. Firebase also records when the account was created and last signed in, and may log IP addresses to protect against abuse.</li>
            <li><b>Cloud saves.</b> A copy of the game progress and site settings stored in your browser for this site (including your favorites, recently played list and play time), so you can continue on another device. It is stored in Google Cloud Firestore and locked so only your signed-in account can read or change it. It never includes passwords or access tokens.</li>
            <li><b>Ratings and broken-game reports.</b> When you rate a game or report it as broken, we store your vote or the time of your report together with your account's random ID (not your username). These are combined into the public totals shown on game cards, and the stored entries can be read by anyone, but they don't reveal your username.</li>
            <li><b>Username list.</b> Usernames are listed with their account's random ID, and whether the account has an email (not the email itself), so two accounts can't have the same name. Anyone can check whether a username is taken.</li>
            <li><b>Account profile.</b> Each account keeps a small profile with its username, the date it was created and when it last visited, so site admins can find accounts to manage them, for example to suspend one that's abusing ratings or reports. It also notes the random ID of your current session (see above), so admins can see which session is yours. Only admins and you can see it. Admins can't see your password or your cloud save.</li>
            <li><b>Reports and feature ideas.</b> If you use "Report a problem" or "Suggest a feature", we store what you type (summary, details, the game it's about) with your username and account ID, and, if you leave the box ticked, your browser type and screen size. Only you and the site's mods can read a report. Ideas the mods approve are shown with your username on the ideas board, where signed-in players can vote. You can withdraw anything that hasn't been reviewed yet, and deleting your account removes all of yours.</li>
            <li><b>Game submissions.</b> If you use "Submit a game", we store what you type in the form (game name, link, creator, license, genre and description) with your username and account ID, so the site owner can review it and you can see its status. Only you and the site admins can read it. You can withdraw a pending submission, and deleting your account removes all of yours. Please don't include personal information in a submission.</li>
        </ul>
        <p>We do <b>not</b> ask for your email, real name, age, location, contacts, or any other personal details. Please don't put your real name or personal information in your username.</p>

        <h3>No ads or tracking from GN 2.0</h3>
        <p>GN 2.0 doesn't use advertising, analytics or tracking tools, and doesn't earn money from ads. Many game files come with ad code or Google Analytics added by whoever uploaded them; for every game in the main library and GN Originals, the site removes known ad and tracking code before it runs and blocks it from loading.</p>

        <h3>Children</h3>
        <p>This site is not directed at children under 13, and we do not knowingly collect personal information from them. If you are under 13, you can still play, but please don't create an account. If we learn an account belongs to someone under 13, we will delete it.</p>

        <h3>How we use it</h3>
        <p>Only to run the features you use: signing in, keeping your progress in sync between devices, showing game ratings and broken-game warnings, and counting which missing games people ask for (<b>Ask for this game</b> sends only the name you searched for and a random number for your browser, not your account). We never use it for advertising or profiling, we never sell or rent it, and we don't share it with Famobi or any advertiser.</p>

        <h3>Third-party services</h3>
        <p>Like any website, these services receive basic technical information (such as your IP address and browser type) when your browser connects to them:</p>
        <ul>
            <li><b>Google Firebase</b> &mdash; accounts, cloud saves, ratings and reports.</li>
            <li><b>GitHub</b> &mdash; serves the site and its settings.</li>
            <li><b>jsDelivr</b> and other content networks &mdash; deliver the game files and images, and provide the public play counts.</li>
        </ul>
        <p>Games are made and hosted by third parties. We remove the ad and tracking code we know about, but we can't guarantee every third-party file. Each of these services has its own privacy policy.</p>

        <h3>Keeping and deleting your data</h3>
        <p>Your cloud save is kept until you delete your account; each new save replaces the previous one. Broken-game reports stop counting after ${BROKEN_REPORT_DAYS} days. You can delete your account at any time from <b>Account &rarr; Delete account</b>; this removes your account, your cloud save, and your ratings and reports. Data saved only in your browser stays on your device until you clear your browser data. Accounts that are inactive for a long time may be deleted.</p>

        <h3>Security</h3>
        <p>Cloud saves can only be read or changed by the account that owns them, and connections are encrypted. No system is perfectly secure, so use a password you don't use anywhere else. There is no password reset, so keep your password safe.</p>

        <h3>Changes</h3>
        <p>We may update this policy. The effective date at the top shows when it last changed. Continuing to use the site after a change means you accept the updated policy.</p>
    `);
}

function loadTerms() {
    legalPopup("Terms of Use", `
        <p><b>Effective October 17, 2026</b></p>
        <p>By using GN 2.0 you agree to these terms. If you don't agree, please don't use the site.</p>

        <h3>Games and content</h3>
        <p>The games listed here are made by and belong to their respective creators and owners. This site does not create them. Most game files are loaded from third-party sources; games in the <b>GN Originals</b> row are open-source games shared under their creators' licenses, with each game's license and credit kept with it and shown in its Info panel. We don't claim ownership of any game.</p>

        <h3>No affiliation</h3>
        <p>Game titles, characters, pictures, logos and trademarks belong to their owners. GN 2.0 isn't affiliated with, sponsored by or endorsed by any game's creator, publisher or platform, and using a name here doesn't suggest that it is.</p>

        <h3>Third-party content</h3>
        <p>Library and community games come from outside sources that GN 2.0 doesn't run. We remove the ad and tracking code we know about, but we don't control what's inside third-party games and can't promise they're accurate, appropriate, safe or free of errors. Links to other sites are provided for convenience; we aren't responsible for their content or practices. If something looks wrong, use <a href="#" onclick="openFeedback('bug'); return false;">Report a problem</a>.</p>

        <h3>Copyright and takedowns</h3>
        <p>We respect creators' rights. If you own a game listed here and didn't allow it, send a <a href="#" onclick="openTakedownForm(); return false;">takedown request</a>. It goes straight to the site's admins, who review it and remove the game for everyone once ownership is confirmed. See the <a href="#" onclick="loadDMCA(); return false;">DMCA</a> page for details.</p>

        <h3>Using the site</h3>
        <ul>
            <li>You are responsible for following the rules of any school, workplace, or network you use the site on.</li>
            <li>Don't attempt to break, overload, or get unauthorized access to the site or other people's accounts or saves.</li>
            <li>Don't use offensive or impersonating usernames. We may remove accounts that break these terms.</li>
            <li>You're responsible for keeping your password safe. Lost passwords can't be recovered.</li>
        </ul>

        <h3>Provided "as is"</h3>
        <p>The site and all games are provided "as is" and "as available," without warranties of any kind, express or implied. We don't promise that any game will work, stay available, or keep its progress. Games may stop working or be removed at any time, and cloud saves may be lost. Keep your own backups (Export Data) of anything important.</p>

        <h3>Limitation of liability</h3>
        <p>To the fullest extent allowed by law, the site owner and admins are not liable for any damages or losses from using, or not being able to use, the site, its games, or its accounts and saves, including lost progress or problems caused by third-party games or sites.</p>

        <h3>Changes</h3>
        <p>We may change these terms or the site at any time. Continuing to use the site means you accept the current terms. See also the <a href="#" onclick="loadPrivacy(); return false;">Privacy Policy</a>.</p>
    `);
}

function loadDMCA() {
    document.getElementById('popupTitle').textContent = "DMCA";
    const popupBody = document.getElementById('popupBody');
    popupBody.innerHTML = `
        <div class="dmca-content">
            <p>
                GN 2.0 respects the rights of game creators. If you own or developed a game shown here
                and didn't allow it, you can ask for it to be taken down.
            </p>
            <p><button type="button" class="settings-button" onclick="openTakedownForm()">Send a takedown request</button></p>
            <p>
                Requests go straight to the site's admins. You don't need an account. Please include
                a link to your original game and a way for us to confirm you own it (for example, an email
                from the domain on the official site, or the store page that lists you as the publisher).
                Once it's confirmed, the game is removed for every visitor, usually within minutes of review.
            </p>
            <p>
                You can also email <a href="mailto:gn.math.business@gmail.com?subject=!DMCA">gn.math.business@gmail.com</a>
                with the subject starting with <code>!DMCA</code>.
            </p>
            <p>
                <b>GN Originals</b> are open-source games copied, with their licenses, into
                <a href="https://github.com/SCHSwork/GN-originals" target="_blank" rel="noopener">github.com/SCHSwork/GN-originals</a>.
                To have one of those removed or its credit corrected, use the takedown request or open an issue on that repository.
            </p>
            <p>
                <b>UBZone games</b> come from the unblockedzone collection
                (<a href="https://github.com/s0n-1m-cr1n3/sc13nc3" target="_blank" rel="noopener">github.com/s0n-1m-cr1n3/sc13nc3</a>)
                and the GitHub repos it uses. GN 2.0 doesn't host their files; it loads them from those repos.
                Use the takedown request to have one removed from GN 2.0. The form, and each game's Info panel,
                lists the exact repos its files come from, so you can contact them or send
                <a href="https://github.com/contact/dmca" target="_blank" rel="noopener noreferrer">GitHub a DMCA notice</a> to have the files themselves taken down.
            </p>
            <p>
                <b>Selenite games</b> and <b>55GMS games</b> work the same way: they load from those sites' GitHub repos
                (<a href="https://github.com/selenite-cc/selenite-old" target="_blank" rel="noopener">github.com/selenite-cc/selenite-old</a>,
                <a href="https://github.com/55gms/assets" target="_blank" rel="noopener">github.com/55gms/assets</a>), at a checked version,
                and each game's Info panel lists where its files come from. The takedown request removes one from GN 2.0.
            </p>
            <p style="font-size:13px;color:var(--text-muted);">
                Game names, pictures and trademarks belong to their owners. GN 2.0 isn't affiliated with or endorsed by them.
                See the <a href="#" onclick="loadTerms(); return false;">Terms</a>.
            </p>
        </div>
    `;
    popupBody.contentEditable = false;
    document.getElementById('popupOverlay').style.display = "flex";
}

let _allStatsCache = null;

async function getAllStats() {
  if (_allStatsCache) {
    return _allStatsCache;
  }

  const BASE_URL =
    "https://data.jsdelivr.com/v1/stats/packages/gh/freebuisness/html@main/files";
  const PERIOD = "year";
  const PAGE_BATCH = 5;

  let page = 1;
  let done = false;
  const combinedMap = Object.create(null);

  while (!done) {
    const pages = Array.from({ length: PAGE_BATCH }, (_, i) => page + i);

    const responses = await Promise.all(
      pages.map(p =>
        fetch(`${BASE_URL}?period=${PERIOD}&page=${p}&limit=100`)
          .then(r => (r.ok ? r.json() : []))
      )
    );

    for (const data of responses) {
      if (!Array.isArray(data) || data.length === 0) {
        done = true;
        break;
      }

      for (const item of data) {
        if (!item?.name) continue;

        const match = item.name.match(/^\/(\d+)([.-])/);
        if (!match) continue;

        const id = match[1];

        if (!combinedMap[id]) {
          combinedMap[id] = {
            hits: 0,
            bandwidth: 0
          };
        }

        combinedMap[id].hits += item.hits?.total ?? 0;
        combinedMap[id].bandwidth += item.bandwidth?.total ?? 0;
      }
    }

    page += PAGE_BATCH;
  }

  _allStatsCache = combinedMap;
  return combinedMap;
}

async function getStats(id) {
  id = String(id);
  const allStats = await getAllStats();

  return allStats[id]?.hits ?? 0;
}

function showZoneInfo() {
    let id = Number(document.getElementById('zoneId').textContent);
    document.getElementById('popupTitle').textContent = "Info";
    const popupBody = document.getElementById('popupBody');
    popupBody.innerHTML = `<p>Loading...</p>`
    popupBody.contentEditable = false;
    document.getElementById('popupOverlay').style.display = "flex";
    const original = typeof isOriginalZone === "function" && isOriginalZone(id) ? zones.find(z => Number(z.id) === id) : null;
    if (original) { showOriginalInfo(original); return; }
    const partner = typeof isPartnerZone === "function" && isPartnerZone(id) ? zones.find(z => Number(z.id) === id) : null;
    if (partner) { showPartnerInfo(partner); return; }
    const ubz = typeof isUbzoneZone === "function" && isUbzoneZone(id) ? zones.find(z => Number(z.id) === id) : null;
    if (ubz) { showUbzoneInfo(ubz); return; }
    // Washed games from other collections (ids 990000+): not in the library repo
    const extra = id >= 990000 ? zones.find(z => Number(z.id) === id) : null;
    if (extra) { showExtraGameInfo(extra); return; }
    fetch(`https://api.github.com/repos/freebuisness/html/commits?path=${id}.html`).then(res => res.json()).then(async json => {
        let stats = await getStats (id);
        idjson = zones.filter(a=>a.id===id)[0]
        document.getElementById('popupTitle').textContent = `${idjson.name} Info`;
        const date = new Date(json.at(-1).commit.author.date);
        let formatteddate = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true
}).format(date);
        popupBody.innerHTML = `
        <p>
        <b>Id</b>: ${id}<br>
        <b>Name</b>: ${idjson.name}<br>
        ${idjson.author?`<b>Game Author</b>: ${idjson.author}<br>`:""}
        ${idjson.authorLink?`<b>Game Author Link</b>: <a style="color:#FFFF00;" href=${idjson.authorLink}>${idjson.authorLink}</a><br>`:""}
        ${idjson.special?`<b>Tags</b>: ${idjson.special}<br>`:""}
        <b>Added By</b>: ${json.at(-1).commit.author.name}<br>
        <b>Date Added</b>: ${formatteddate}<br>
        <b>Times Played (Globally)</b>: ${Number(stats).toLocaleString("en-US")}
        </p>`;
    })
}

function showExtraGameInfo(zone) {
    const esc = escapeHtmlText;
    document.getElementById("popupTitle").textContent = `${zone.name} Info`;
    document.getElementById("popupBody").innerHTML = `
        <p>
        <b>Id</b>: ${esc(zone.id)}<br>
        <b>Name</b>: ${esc(zone.name)}<br>
        <b>Game Author</b>: ${zone.author ? esc(zone.author) : `<span style="color:var(--text-muted);">Unknown</span>`}<br>
        ${zone.authorLink ? `<b>Source</b>: <a href="${esc(zone.authorLink)}" target="_blank" rel="noopener noreferrer">${esc(zone.authorLink.replace(/^https:\/\//, "").slice(0, 60))}</a><br>` : ""}
        ${zone.description ? `<b>About</b>: ${esc(gnNoEmoji(zone.description))}<br>` : ""}
        </p>
        <p style="color:var(--text-muted);font-size:13px;">Its files were checked for trackers, ads and hidden scripts before it was added, and it always loads that checked version. All credit goes to the game's creators. Own this game? <a href="#" onclick="openTakedownForm(zones.find(z => z.id === ${Number(zone.id)})); return false;">Send a takedown request</a>.</p>`;
}

function closePopup() {
    document.getElementById('popupOverlay').style.display = "none";
}
applySavedSettings();
// Pull owner settings from GitHub FIRST, then render zones so disabled list is correct
// If GitHub recently said "too many requests", use the saved settings for now
(Date.now() < getSyncPace().pauseUntil ? Promise.resolve() : githubSyncPull()).finally(() => {
    startOwnerSettingsWatch();
    listZones();
    // After zones + settings are loaded, show MOTD and autofocus search if enabled
    if (getAutofocusSearch()) {
        setTimeout(() => document.getElementById('searchBar')?.focus(), 300);
    }
    setTimeout(maybeShowMotd, 800);
});

HTMLCanvasElement.prototype.toDataURL = function (...args) {
    return "";
};
