// GN 2.0 Server (data.learnresearch.org). Runs in the gn-home VM behind a
// Cloudflare tunnel, on 127.0.0.1:8080, kept running by pm2 ("gn-data").
// It updates itself: update.sh (cron, every 5 minutes) installs any new version
// of this file pushed to main, and rolls back if it doesn't start.
// (Auto-update tested 2026-11-19.)
//
//   GET  /health                         alive check
//   GET  /api/status                     uptime, cache, saves, sync, outages (exact times)
//   GET  /gh/:owner/:repo@:ref/:path     backup game-file source (cached copy of GitHub, plus a full copy of the library)
//   POST /api/reach                      which game sources worked for a browser today (counts only)
//   GET  /api/reach                      those counts, last 30 days
//   POST /api/errors                     error reports from browsers (added up, written to Firestore every 10 min)
//   GET  /api/errors                     errors per day and per game, last 7 days
//   GET  /api/minecraft                  GN Craft (the Minecraft server): online, players, version (503 when down)
//   GET  /api/agar                       Agar Online game server: online, players (503 when down)
//   WS   /agar/ws                        Agar Online: passed through to the game server (agar.sh)
//   GET  /api/games                      the multiplayer games: up or not, and what games.sh last said
//   *    /api/gz/...                     Gamble Zone (casino.js): tokens, shop, every game's result
//   *    /draw/ /survev/ /suroi/ /sword /shell/  the multiplayer games (games.sh), passed through (GAME_ROUTES)
//   GET  /api/mirror                     the full library copy: how far along, and repos that couldn't be copied
//   GET  /api/net                        bot check: is this visitor on a cloud network (and is that network trusted)
//   POST /api/trap                       bot check: something opened the hidden trap link
//   GET  /api/bots                       bot check counts per day, last 30 days
//   POST /api/style-vote                 "how do you like 3D?" answer  {vote: up|down|back, v}
//   GET  /api/style-vote                 those answers added up
//   POST /api/want                       "Ask for this game": a search that found nothing  {name, v}
//   GET  /api/want                       the most wanted games (staff)
//   POST /api/want/clear                 take one off that list  {key} (staff)
//   POST /api/play                       count a play  {id, v}
//   GET  /api/plays?period=day|week|month|year
//   GET|HEAD|PUT|DELETE /api/saves/:uid/:kind/:name   cloud save parts (Firebase sign-in required)
//   DELETE /api/saves/:uid/              all of a player's save parts
//
// Cloud saves are synced with Firebase every 30 minutes, both ways, once a
// Firebase service account key is at ~/gn-data/firebase-key.json.
"use strict";
const express = require("express");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const os = require("os");
const zlib = require("zlib");

const ROOT = __dirname;
const DATA = p => path.join(ROOT, p);
const PROJECT_ID = "gn-math-dfd85";
const KEY_FILE = DATA("firebase-key.json");
const CACHE_DIR = DATA("cache/gh");
// Files of game repos that were deleted from GitHub, copied from jsDelivr's
// cache while it still has them (rescueRun below). Never trimmed.
const RESCUE_DIR = DATA("rescue");
const RESCUE_MAX_BYTES = 40 * 1024 ** 3;
const SAVES_DIR = DATA("saves");
const STATE_DIR = DATA("state");
const BACKUP_DIR = DATA("backups");
const CACHE_MAX_BYTES = 15 * 1024 ** 3;   // most game files are in the full library copy (mirror/) now
const SAVE_QUOTA = 400 * 1024 * 1024;   // per player: their save, the earlier ones kept for a week, and Live Save
const BRANCH_TTL_MS = 10 * 60 * 1000;
const SYNC_EVERY_MS = 30 * 60 * 1000;
for (const d of [CACHE_DIR, RESCUE_DIR, SAVES_DIR, STATE_DIR, BACKUP_DIR, DATA("public")]) fs.mkdirSync(d, { recursive: true });
const started = Date.now();
const VERSION = crypto.createHash("sha1").update(fs.readFileSync(__filename)).digest("hex").slice(0, 7);
const log = (...a) => console.log(new Date().toISOString(), ...a);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const writeJson = async (f, v) => { await fsp.writeFile(f + ".tmp", JSON.stringify(v)); await fsp.rename(f + ".tmp", f); };
async function writeAtomic(file, data) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + "." + crypto.randomBytes(4).toString("hex") + ".tmp";
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, file);
}
const exists = f => fsp.stat(f).then(s => s, () => null);

// ── Firebase ────────────────────────────────────────────────────────────────
const admin = require("firebase-admin");
const hasKey = fs.existsSync(KEY_FILE);
admin.initializeApp(hasKey ? { credential: admin.credential.cert(readJson(KEY_FILE, {})), projectId: PROJECT_ID } : { projectId: PROJECT_ID });
const db = hasKey ? admin.firestore() : null;

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);

// ── Live stats for the status page (schswork.github.io/Homework-/server.html) ─
// Requests are counted per minute; the last 24 hours are kept in /api/history.
const HISTORY_FILE = path.join(STATE_DIR, "history.json");
const history = readJson(HISTORY_FILE, []).filter(p => p && Date.now() - p.t < 86400000);
const events = readJson(path.join(STATE_DIR, "events.json"), []).slice(-50);
function event(kind, text) {
    events.push({ t: Date.now(), kind, text });
    while (events.length > 50) events.shift();
    writeJson(path.join(STATE_DIR, "events.json"), events).catch(() => {});
    activity(kind, text);
}

// ── Server activity (Owner Panel → Server → Server Activity) ────────────────
// Everything the server does on its own, kept 30 days: every event above, plus
// updates installed, VM startups, network and disk trouble from the system log,
// services (cloudflared, playit, AMP) and AMP instances starting and stopping,
// pm2 programs restarting, and an hourly summary of what players did.
// One JSON line each in state/activity.jsonl. Owner only (/api/owner/activity).
const ACTIVITY_FILE = path.join(STATE_DIR, "activity.jsonl");
const ACTIVITY_KEEP_MS = 30 * 86400000, ACTIVITY_MAX = 20000;
const activityLog = (() => {
    try {
        const cut = Date.now() - ACTIVITY_KEEP_MS;
        return fs.readFileSync(ACTIVITY_FILE, "utf8").split("\n").map(l => { try { return JSON.parse(l); } catch { return null; } })
            .filter(a => a && a.t >= cut).slice(-ACTIVITY_MAX);
    } catch { return []; }
})();
function activity(kind, text, t = Date.now()) {
    const a = { t, kind, text: String(text).slice(0, 600) };
    activityLog.push(a);
    if (t < (activityLog[activityLog.length - 2] || a).t) activityLog.sort((x, y) => x.t - y.t);
    fs.appendFile(ACTIVITY_FILE, JSON.stringify(a) + "\n", () => {});
}
// Once a day, drop entries older than 30 days from the file
setInterval(() => {
    const cut = Date.now() - ACTIVITY_KEEP_MS;
    let n = 0; while (activityLog.length && (activityLog[0].t < cut || activityLog.length > ACTIVITY_MAX)) { activityLog.shift(); n++; }
    if (n) writeAtomic(ACTIVITY_FILE, activityLog.map(a => JSON.stringify(a)).join("\n") + "\n").catch(() => {});
}, 24 * 3600000);
const blankMinute = () => ({ t: Math.floor(Date.now() / 60000) * 60000, req: 0, saves: 0, gh: 0, plays: 0, bytes: 0, errors: 0, msTotal: 0 });
let minute = blankMinute();
function rollMinute() {
    const m = minute;
    minute = blankMinute();
    history.push({ t: m.t, req: m.req, saves: m.saves, gh: m.gh, plays: m.plays, beats: m.beats || 0, online: live.online, bytes: m.bytes, errors: m.errors, ms: m.req ? Math.round(m.msTotal / m.req) : 0 });
    while (history.length && Date.now() - history[0].t > 86400000) history.shift();
}
setTimeout(() => { rollMinute(); setInterval(rollMinute, 60000); }, 60000 - (Date.now() % 60000));
setInterval(() => writeJson(HISTORY_FILE, history).catch(() => {}), 5 * 60000);
app.use((req, res, next) => {
    const t0 = process.hrtime.bigint();
    res.on("finish", () => {
        if (req.path.startsWith("/api/status") || req.path === "/api/history") return;   // the status page itself
        minute.req++;
        minute.msTotal += Number(process.hrtime.bigint() - t0) / 1e6;
        minute.bytes += Number(res.getHeader("content-length") || 0);
        if (res.statusCode >= 500) minute.errors++;
        if (req.path.startsWith("/api/saves")) minute.saves++;
        else if (req.path.startsWith("/gh/")) minute.gh++;
        else if (req.path === "/api/play") minute.plays++;
        else if (req.path === "/api/presence" && req.method === "POST") minute.beats = (minute.beats || 0) + 1;
    });
    next();
});
app.use((req, res, next) => {
    res.set({
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Range",
        "Access-Control-Expose-Headers": "Content-Length, Content-Range, CF-Cache-Status",
        "Access-Control-Max-Age": "86400"
    });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
});
// Multiplayer games' own pages and APIs (GAME_ROUTES, further down)
app.use((req, res, next) => gameProxy(req, res, next));

// The server's other addresses (Tailscale Funnel, see tailscale.sh), so the site
// remembers them and can switch to one if data.learnresearch.org is lost
const TS_FILE = path.join(STATE_DIR, "tailscale.json");
let tsInfo = { step: "", link: "", address: "", note: "", at: 0 }, tsReadAt = 0;
function tailscaleInfo() {
    if (Date.now() - tsReadAt > 30000) { tsInfo = readJson(TS_FILE, tsInfo); tsReadAt = Date.now(); }
    return tsInfo;
}
const otherAddresses = () => { const t = tailscaleInfo(); return t.step === "done" && /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(t.address || "") ? [t.address] : []; };
app.get("/health", (req, res) => { res.set("Cache-Control", "no-store"); res.json({ ok: true, time: Date.now(), addrs: otherAddresses() }); });
// Where the Tailscale setup is, without its links (those are owner only)
app.get("/api/tailscale-step", (req, res) => { res.set("Cache-Control", "no-store"); const t = tailscaleInfo(); let log = [];
    try { log = fs.readFileSync(path.join(STATE_DIR, "tailscale.log"), "utf8").trim().split("\n").slice(-15).map(l => l.replace(/https:\/\/\S+/g, "[link]")); } catch {}
    res.json({ step: t.step, state: t.state || "", note: t.note, address: t.address, at: t.at, log }); });
// Owner only: where the Tailscale setup is, with its sign-in link (anyone holding that
// link could add the server to their own account, so it's never shown to others)
app.get("/api/owner/tailscale", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const bad = await authed(req, OWNER_UID);
    if (bad) return res.sendStatus(bad);
    tsReadAt = 0;
    res.json(tailscaleInfo());
});

// ── Live link for GN Light: /api/live/<session id> ─────────────────────────
// GN Light has no Firebase of its own, so pranks, jumpscares, Find screen and boots
// reach it over one open connection to this server (Server-Sent Events) instead of
// it checking Firebase. One listener here watches for new ones (it reads only when
// an admin sends something) and passes each to the browser it's for. The main site
// still gets them from Firebase directly (js/realtime.js).
const liveClients = new Map();   // session id → open connections
const LIVE_MAX = 3000;
let liveCount = 0;
app.get("/api/live/:sid", (req, res) => {
    const sid = String(req.params.sid || "");
    if (!/^[A-Za-z0-9]{20}$/.test(sid)) return res.sendStatus(400);
    if (liveCount >= LIVE_MAX) return res.sendStatus(503);
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no", "Connection": "keep-alive" });
    res.flushHeaders();
    res.write("retry: 15000\n\n");
    if (!liveClients.has(sid)) liveClients.set(sid, new Set());
    liveClients.get(sid).add(res); liveCount++;
    // Cloudflare closes a connection that's quiet for 100 seconds
    const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 25000);
    req.on("close", () => {
        clearInterval(ping);
        const set = liveClients.get(sid);
        if (set) { set.delete(res); if (!set.size) liveClients.delete(sid); }
        liveCount--;
    });
});
function livePush(sid, event, data) {
    const set = liveClients.get(sid);
    if (!set) return;
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) { try { res.write(msg); } catch {} }
}
const tsMs = v => (v && typeof v.toMillis === "function" ? v.toMillis() : 0);
function startLiveListeners() {
    if (!db) return;
    const since = admin.firestore.Timestamp.now();
    let retry = 0;
    const again = fn => setTimeout(fn, Math.min(300000, 5000 * 2 ** retry++));
    // New Find screens, jumpscares and pranks (a receipt written back isn't a new one)
    const watchIdentify = () => db.collection("identify").where("at", ">", since).onSnapshot(snap => {
        srvCount("gnLight", snap.docChanges().length);
        retry = 0;
        for (const ch of snap.docChanges()) {
            if (ch.type === "removed" || !liveClients.has(ch.doc.id)) continue;
            const d = ch.doc.data() || {}, at = tsMs(d.at);
            if (!at || tsMs(d.got) >= at) continue;
            livePush(ch.doc.id, "identify", { k: d.k || "find", t: d.t || "", x: typeof d.x === "string" ? d.x : "", by: d.by || "",
                u: typeof d.u === "string" ? d.u : "", m: d.m || "", c: d.c || "", n: Number(d.n) || 0, at });
        }
    }, e => { log("live identify listener", e.message); again(watchIdentify); });
    // Boots: put in place, changed or lifted
    let firstBoots = true;
    // (only boots still in place: the whole collection was read on every restart)
    const watchBoots = () => db.collection("boots").where("until", ">", admin.firestore.Timestamp.now()).onSnapshot(snap => {
        srvCount("gnLight", firstBoots ? snap.size : snap.docChanges().length);
        retry = 0;
        if (firstBoots) { firstBoots = false; return; }   // the ones that were already there
        for (const ch of snap.docChanges()) {
            if (!liveClients.has(ch.doc.id)) continue;
            const d = ch.doc.data() || {};
            if (ch.type === "removed") livePush(ch.doc.id, "unboot", {});
            else livePush(ch.doc.id, "boot", { until: tsMs(d.until), reason: typeof d.reason === "string" ? d.reason.slice(0, 200) : "" });
        }
    }, e => { log("live boots listener", e.message); firstBoots = true; again(watchBoots); });
    watchIdentify(); watchBoots();
}
startLiveListeners();

// ── Ratings + broken reports (gameStats/s0 … s15), handed out from here ─────
// Every browser used to read all 16 docs from Firebase every ~10 minutes,
// which on a busy school day was about half of Firebase's free daily reads.
// The server keeps one live copy instead: 16 reads when it starts, then one
// per vote or report. Browsers get it from /api/game-stats (and only go to
// Firebase themselves when this server can't be reached).
// (kept on disk too, so a restart has it even if Firebase is at its limit)
const GAME_STATS_FILE = path.join(STATE_DIR, "game-stats.json");
let { raw: gameStatsRaw = null, at: gameStatsAt = 0 } = readJson(GAME_STATS_FILE, {});
const plainStats = data => {
    const out = {};
    for (const [zk, entry] of Object.entries(data || {})) {
        if (!/^z-?\d+$/.test(zk) || !entry || typeof entry !== "object") continue;
        const r = {};
        for (const [uid, ts] of Object.entries(entry.r || {})) r[uid] = tsMs(ts) || Number(ts) || 0;
        out[zk] = { v: entry.v || {}, r, ...(entry.fixed ? { fixed: tsMs(entry.fixed) || Number(entry.fixed) || 0 } : {}) };
    }
    return out;
};
function watchGameStats() {
    if (!db) return;
    const docs = new Map();
    let firstStats = true;
    db.collection("gameStats").onSnapshot(snap => {
        srvCount("gameStats", firstStats ? snap.size : snap.docChanges().length, 0); firstStats = false;
        for (const ch of snap.docChanges()) {
            if (ch.type === "removed") docs.delete(ch.doc.id); else docs.set(ch.doc.id, plainStats(ch.doc.data()));
        }
        // Same merge the site does: a game's votes and reports can be in more than one doc
        const raw = {};
        for (const d of docs.values()) for (const [zk, e] of Object.entries(d)) {
            const dest = raw[zk] || (raw[zk] = { v: {}, r: {} });
            Object.assign(dest.v, e.v);
            for (const [uid, ms] of Object.entries(e.r)) dest.r[uid] = Math.max(dest.r[uid] || 0, ms);
            if (e.fixed) dest.fixed = Math.max(dest.fixed || 0, e.fixed);
        }
        gameStatsRaw = raw; gameStatsAt = Date.now();
        writeJson(GAME_STATS_FILE, { raw, at: gameStatsAt }).catch(() => {});
    }, e => {
        log("game stats listener", e.message);
        // Firebase's daily limit: wait a while (the copy we have keeps being served)
        setTimeout(watchGameStats, /RESOURCE_EXHAUSTED|quota/i.test(e.message) ? 30 * 60000 : 60000);
    });
}
watchGameStats();
// ── Firebase use by this server, per feature (for /api/status) ──────────────
const FB_USE_FILE = path.join(STATE_DIR, "firebase-use.json");
let fbUse = readJson(FB_USE_FILE, { day: "", server: {}, browsers: {} });   // browsers: id -> { r, w, by }
const fbDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()).replace(/-/g, "");   // Firebase's day (like the site's fbDayKey)
function fbUseToday() { if (fbUse.day !== fbDay()) fbUse = { day: fbDay(), server: {}, browsers: {} }; return fbUse; }
function srvCount(tag, r = 0, w = 0) {
    const u = fbUseToday(), c = u.server[tag] || (u.server[tag] = [0, 0]);
    c[0] += r; c[1] += w; fbUseDirty = true;
}
let fbUseDirty = false;
setInterval(() => { if (fbUseDirty) { fbUseDirty = false; writeJson(FB_USE_FILE, fbUse).catch(() => {}); } }, 60000);
function fbUseSummary() {
    const u = fbUseToday(), by = {};
    let r = 0, w = 0, browsers = 0;
    for (const b of Object.values(u.browsers)) {
        browsers++; r += b.r || 0; w += b.w || 0;
        for (const [k, v] of Object.entries(b.by || {})) { const c = by[k] || (by[k] = [0, 0]); c[0] += v[0] || 0; c[1] += v[1] || 0; }
    }
    let sr = 0, sw = 0;
    for (const v of Object.values(u.server)) { sr += v[0]; sw += v[1]; }
    const sort = o => Object.fromEntries(Object.entries(o).sort((a, b) => (b[1][0] + b[1][1]) - (a[1][0] + a[1][1])));
    return { day: u.day, reads: r + sr, writes: w + sw, browsers, fromBrowsers: [r, w], fromServer: [sr, sw], byFeature: sort(by), serverByFeature: sort(u.server) };
}

// ── Firebase mirror: small collections kept live here ───────────────────────
// Every open tab used to read these from Firebase itself (roles, abilities,
// whether its save is the newest, boots, Find screen, site mode, messages):
// about 10 reads per page opened, plus more each time school Wi-Fi dropped the
// live connection. This server keeps one live copy instead (a read only when
// something changes) and hands it out: /api/fs/me (signed-in player's own
// documents) and /api/fs/stream (live changes). Whenever a part of the copy
// isn't working (Firebase's limit, an error), the server says so and browsers
// go back to Firebase for that part, so nothing gets worse.
const fsMirror = new Map();       // "col/id" -> encoded data (null: doesn't exist)
const fsMirrorOk = new Map();     // watch name -> true while it's live
const fsMirrorSubs = new Map();   // "col/id" -> Set of stream connections
function fsEncode(v) {
    if (v && typeof v.toMillis === "function" && typeof v.seconds === "number") return { __ts: v.toMillis() };
    if (Array.isArray(v)) return v.map(fsEncode);
    if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fsEncode(x); return o; }
    return v;
}
function fsMirrorSet(key, data) {
    const enc = data == null ? null : fsEncode(data);
    fsMirror.set(key, enc);
    for (const res of fsMirrorSubs.get(key) || []) streamSend(res, "doc", { key, data: enc });
}
// col: collection; q: query (default the whole collection); watch: name for health
// keepOld: documents from before (saves read from disk) stay when the first
// answer doesn't list them; otherwise the first answer is the whole truth
function fsMirrorWatch(watch, col, makeQuery, onChange, keepOld = false) {
    if (!db) return;
    const start = () => {
        let first = true;
        const q = makeQuery ? makeQuery() : db.collection(col);
        q.onSnapshot(snap => {
            const ch = snap.docChanges();
            srvCount("mirror:" + watch, first ? Math.max(1, snap.size) : ch.length, 0);
            for (const c of ch) { fsMirrorSet(col + "/" + c.doc.id, c.type === "removed" ? null : c.doc.data()); if (onChange) onChange(c); }
            if (first) {
                first = false;
                if (!keepOld) {
                    const now = new Set(snap.docs.map(d => col + "/" + d.id));
                    for (const key of [...fsMirror.keys()]) if (key.startsWith(col + "/") && !now.has(key)) fsMirror.delete(key);
                }
                fsMirrorOk.set(watch, true);
                // Live again: browsers that went to Firebase meanwhile get the document back from here
                for (const [key, set] of fsMirrorSubs) if (watchOf(key) === watch) for (const res of set) streamSend(res, "doc", { key, data: fsMirrorGet(key) });
            }
        }, e => {
            fsMirrorOk.set(watch, false);
            log("mirror " + watch, e.message);
            for (const [key, set] of fsMirrorSubs) if (watchOf(key) === watch) for (const res of set) streamSend(res, "lost", { key });
            setTimeout(start, /RESOURCE_EXHAUSTED|quota/i.test(e.message) ? 30 * 60000 : 60000);
        });
    };
    start();
}
const fsMIRROR_COLS = { admins: "admins", mods: "mods", bans: "bans", perks: "perks", perkUse: "perkUse", perkRent: "perkRent",
    inbox: "inbox", boots: "boots", identify: "identify", site: "site", modInbox: "modInbox", saves: "saves" };
const watchOf = key => fsMIRROR_COLS[key.split("/")[0]] || "";
const fsMirrorLive = key => fsMirrorOk.get(watchOf(key)) === true;
// Documents that don't exist aren't in the copy: for a live collection, missing = doesn't exist
const fsMirrorGet = key => fsMirror.has(key) ? fsMirror.get(key) : null;

// Cloud save records: kept on disk, so a restart only reads the ones saved since
const SAVES_META_FILE = path.join(STATE_DIR, "saves-meta.json");
let savesMetaMax = 0, savesMetaDirty = false;
{
    const m = readJson(SAVES_META_FILE, { max: 0, docs: {} });
    savesMetaMax = Number(m.max) || 0;
    for (const [uid, d] of Object.entries(m.docs || {})) fsMirror.set("saves/" + uid, d);
}
setInterval(() => {
    if (!savesMetaDirty) return;
    savesMetaDirty = false;
    const docs = {};
    for (const [k, v] of fsMirror) if (k.startsWith("saves/") && v) docs[k.slice(6)] = v;
    writeJson(SAVES_META_FILE, { max: savesMetaMax, docs }).catch(() => {});
}, 30000);
if (db) {
    for (const c of ["admins", "mods", "bans", "perks", "perkUse", "perkRent", "inbox"]) fsMirrorWatch(c, c);
    fsMirrorWatch("site", "site", () => db.collection("site").where(admin.firestore.FieldPath.documentId(), "==", "mode"));
    fsMirrorWatch("modInbox", "modInbox", () => db.collection("modInbox").where(admin.firestore.FieldPath.documentId(), "==", "latest"));
    // Boots still in place, and Find screens / pranks from the last few minutes
    fsMirrorWatch("boots", "boots", () => db.collection("boots").where("until", ">", admin.firestore.Timestamp.now()));
    fsMirrorWatch("identify", "identify", () => db.collection("identify").where("at", ">", admin.firestore.Timestamp.fromMillis(Date.now() - 5 * 60000)));
    fsMirrorWatch("saves", "saves",
        () => db.collection("saves").where("updatedAt", ">", admin.firestore.Timestamp.fromMillis(Math.max(0, savesMetaMax - 5 * 60000))),
        c => {
            savesMetaDirty = true;
            const u = c.doc.get("updatedAt");
            if (u && u.toMillis) savesMetaMax = Math.max(savesMetaMax, u.toMillis());
        }, true);
}
const isStaffUid = uid => !!uid && (uid === OWNER_UID || !!fsMirrorGet("admins/" + uid) || (!!fsMirrorGet("mods/" + uid) && !fsMirrorGet("bans/" + uid)));
async function tokenUid(req) {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    if (!m) return "";
    const t = await verifyToken(m[1]);
    return t && t.uid ? t.uid : "";
}
// The signed-in player's own documents. A part is left out when it isn't
// live here right now (the browser then reads it from Firebase).
app.get("/api/fs/me", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const uid = await tokenUid(req);
    if (!uid) return res.sendStatus(401);
    const out = {};
    for (const c of ["admins", "mods", "bans", "perks", "perkUse", "perkRent", "saves"]) {
        const key = c + "/" + uid;
        if (fsMirrorLive(key)) out[c] = fsMirrorGet(key);
    }
    res.json(out);
});
// Live changes for one tab: fetch() with the sign-in pass in a header (not in
// the address), read as Server-Sent Events. Events: "doc" { key, data } (the
// current document, null when there's none), "lost" { key } (this part isn't
// live here anymore: use Firebase), "cover" { key } (live again).
function streamSend(res, event, data) { try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {} }
let streamCount = 0;
app.get("/api/fs/stream", async (req, res) => {
    const sid = String(req.query.sid || "");
    if (sid && !/^[A-Za-z0-9]{20}$/.test(sid)) return res.sendStatus(400);
    if (streamCount >= LIVE_MAX) return res.sendStatus(503);
    const uid = await tokenUid(req);
    if (uid) playerOnline(uid, sid);
    const keys = ["site/mode"];
    if (sid) keys.push("boots/" + sid, "identify/" + sid);
    // Abilities too, so one bought (here or in Gamble Zone) shows up in every open tab at once
    if (uid) keys.push("inbox/" + uid, "perkRent/" + uid);
    if (uid && isStaffUid(uid)) keys.push("modInbox/latest");
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no", "Connection": "keep-alive" });
    res.flushHeaders();
    streamCount++;
    for (const key of keys) { if (!fsMirrorSubs.has(key)) fsMirrorSubs.set(key, new Set()); fsMirrorSubs.get(key).add(res); }
    streamSend(res, "hello", { keys, uid: uid || null });
    for (const key of keys) {
        if (fsMirrorLive(key)) streamSend(res, "doc", { key, data: fsMirrorGet(key) });
        else streamSend(res, "lost", { key });
    }
    const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 25000);
    req.on("close", () => {
        clearInterval(ping);
        streamCount--;
        if (uid) playerOffline(uid, sid);
        for (const key of keys) { const set = fsMirrorSubs.get(key); if (set) { set.delete(res); if (!set.size) fsMirrorSubs.delete(key); } }
    });
});
// ── Players: who's on GN 2.0, and finding anyone's profile ─────────────────
// Every signed-in tab keeps a live stream open (above), so the accounts with one
// open are the ones online now, at no Firebase cost. Usernames are looked up once
// (gnUsername: a few Firebase reads) and kept in players.json with when each was
// last on, so the Players list can search everyone who has been on since.
const PLAYERS_FILE = path.join(STATE_DIR, "players.json");
const players = readJson(PLAYERS_FILE, {});      // uid -> { n: username, seen, at: when n was checked }
const playersOn = new Map();                     // uid -> Map(sid -> streams open)
let playersDirty = false;
const NAME_RECHECK_MS = 3 * 86400000;            // usernames can change (with a cooldown)
const nameLookups = new Map();
function playerName(uid) {
    const p = players[uid];
    if (p && p.n && Date.now() - (p.at || 0) < NAME_RECHECK_MS) return Promise.resolve(p.n);
    if (nameLookups.has(uid)) return nameLookups.get(uid);
    const job = gnUsername(uid).catch(() => "").then(n => {
        const q = players[uid] = players[uid] || { seen: Date.now() };
        if (n) q.n = n;
        q.at = Date.now();
        playersDirty = true;
        return q.n || "";
    }).finally(() => nameLookups.delete(uid));
    nameLookups.set(uid, job);
    return job;
}
const sidUid = new Map();                        // session id -> account (signed-in tabs)
function playerOnline(uid, sid) {
    if (sid) sidUid.set(sid, uid);
    let m = playersOn.get(uid);
    if (!m) playersOn.set(uid, m = new Map());
    m.set(sid || "", (m.get(sid || "") || 0) + 1);
    const p = players[uid] = players[uid] || {};
    p.seen = Date.now(); playersDirty = true;
    playerName(uid).catch(() => {});
}
function playerOffline(uid, sid) {
    const m = playersOn.get(uid);
    if (!m) return;
    const k = sid || "", n = (m.get(k) || 1) - 1;
    if (n > 0) m.set(k, n); else { m.delete(k); if (k && sidUid.get(k) === uid) sidUid.delete(k); }
    if (!m.size) playersOn.delete(uid);
    if (players[uid]) { players[uid].seen = Date.now(); playersDirty = true; }
}
setInterval(() => {
    if (!playersDirty) return;
    playersDirty = false;
    writeJson(PLAYERS_FILE, players).catch(() => {});
}, 60000).unref();
// The game an online player has open (from their tabs' "still here" check-ins)
function playerGame(uid) {
    const m = playersOn.get(uid);
    if (!m) return "";
    let best = null;
    for (const sid of m.keys()) { const p = presence.get(sid); if (p && p.g && p.t > Date.now() - ONLINE_MS && (!best || p.t > best.t)) best = p; }
    return best ? best.g : "";
}
const playerRow = uid => ({ uid, name: players[uid].n, on: playersOn.has(uid), g: playerGame(uid), seen: playersOn.has(uid) ? Date.now() : players[uid].seen || 0 });
// GET /api/players            online now (and the last day's), newest first
// GET /api/players?q=name     anyone who has been on whose username has that in it
// The site owner isn't listed (same as the Abilities list), only found by name.
app.get("/api/players", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const q = String(req.query.q || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
    const named = Object.keys(players).filter(uid => players[uid] && players[uid].n);
    if (q) {
        const hits = named.filter(uid => players[uid].n.includes(q))
            .sort((a, b) => (players[b].n === q) - (players[a].n === q) || (players[b].n.startsWith(q)) - (players[a].n.startsWith(q)) || (playersOn.has(b) - playersOn.has(a)) || (players[b].seen || 0) - (players[a].seen || 0))
            .slice(0, 30).map(playerRow);
        return res.json({ results: hits });
    }
    const day = Date.now() - 86400000;
    const online = [...playersOn.keys()].filter(uid => uid !== OWNER_UID && players[uid] && players[uid].n).map(playerRow).sort((a, b) => a.name.localeCompare(b.name));
    const recent = named.filter(uid => uid !== OWNER_UID && !playersOn.has(uid) && (players[uid].seen || 0) > day)
        .sort((a, b) => players[b].seen - players[a].seen).slice(0, 40).map(playerRow);
    // Bought a Spotlight in the shop: at the top, online or not
    let spotlight = [];
    try {
        spotlight = (casinoApi && casinoApi.spotlights ? casinoApi.spotlights() : [])
            .filter(([uid, n]) => uid !== OWNER_UID && (players[uid] && players[uid].n || n))
            .sort((a, b) => b[2] - a[2]).slice(0, 12)
            .map(([uid, n, until]) => Object.assign(players[uid] && players[uid].n ? playerRow(uid) : { uid, name: n, on: playersOn.has(uid), g: playerGame(uid), seen: 0 }, { spot: until }));
    } catch {}
    res.json({ spotlight, online, recent, total: named.length });
});
// One player's name and whether they're on (the profile card)
app.get("/api/players/:uid", (req, res) => {
    res.set("Cache-Control", "no-store");
    const uid = String(req.params.uid || "");
    if (!players[uid] || !players[uid].n) return res.json({ exists: false });
    const r = playerRow(uid);
    if (uid === OWNER_UID) { r.on = false; r.g = ""; r.seen = 0; }
    res.json(Object.assign({ exists: true }, r));
});

app.get("/api/game-stats", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!gameStatsRaw) return res.status(503).json({ error: "not ready" });
    res.json({ at: gameStatsAt, raw: gameStatsRaw });
});

// ── Backup game-file source: /gh/owner/repo@ref/path ────────────────────────
const TYPES = { ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript", ".gz": "application/octet-stream", ".br": "application/octet-stream",
    ".unityweb": "application/octet-stream", ".data": "application/octet-stream", ".pck": "application/octet-stream", ".mem": "application/octet-stream" };
const inflight = new Map();
let active = 0; const queue = [];
const slot = () => new Promise(r => { if (active < 6) { active++; r(); } else queue.push(r); });
const release = () => { const n = queue.shift(); if (n) n(); else active--; };
async function fetchToCache(url, file) {
    if (inflight.has(file)) return inflight.get(file);
    const job = (async () => {
        await slot();
        try {
            const res = await fetch(url, { redirect: "follow" });
            if (res.status === 404) return 404;
            if (!res.ok) return res.status >= 500 ? 502 : res.status;
            await writeAtomic(file, Buffer.from(await res.arrayBuffer()));
            return 200;
        } finally { release(); }
    })().finally(() => inflight.delete(file));
    inflight.set(file, job);
    return job;
}
app.use("/gh", async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return res.sendStatus(405);
    let p; try { p = decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
    const m = /^\/([\w.-]+)\/([\w.-]+?)@([\w.\-\/]+?)\/(.+)$/.exec(p);
    if (!m || p.includes("..") || p.includes("\0")) return res.sendStatus(400);
    const [, owner, repo, ref, file] = m;
    const sha = /^[0-9a-f]{40}$/.test(ref);
    const local = path.join(CACHE_DIR, owner, repo, ref.replace(/\//g, "__"), file);
    if (!local.startsWith(CACHE_DIR + path.sep)) return res.sendStatus(400);
    const send = async f => {
        const type = TYPES[path.extname(f).toLowerCase()];
        const z = await compressedFor(req, f, await exists(f)).catch(() => null);
        res.set("Vary", "Accept-Encoding");
        if (z) {
            fsp.utimes(z.file, new Date(), new Date()).catch(() => {});
            res.set({ "Content-Encoding": z.enc, "Content-Type": type || express.static.mime.lookup(f) });
            return res.sendFile(z.file, { headers: { "Cache-Control": sha ? "public, max-age=31536000, immutable" : "public, max-age=600" }, acceptRanges: false, dotfiles: "allow" });
        }
        res.sendFile(f, {
            headers: { "Cache-Control": sha ? "public, max-age=31536000, immutable" : "public, max-age=600", ...(type ? { "Content-Type": type } : {}) },
            dotfiles: "allow"
        });
    };
    let st = await exists(local);
    // A commit that's in the full library copy needs no download at all
    if (!st && sha) { const mf = await mirrorFile(owner, repo, ref, file); if (mf) return send(mf); }
    // ...nor one rescued from a repo that was deleted from GitHub
    const rescued = sha ? rescuePath(owner, repo, ref, file) : null;
    if (!st && rescued && await exists(rescued)) return send(rescued);
    if (!st || (!sha && Date.now() - st.mtimeMs > BRANCH_TTL_MS)) {
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${ref === "latest" ? "HEAD" : ref}/${file.split("/").map(encodeURIComponent).join("/")}`;
        let code = 502;
        try { code = await fetchToCache(url, local); } catch (e) { log("gh fetch failed", url, e.message); }
        if (code !== 200) {
            // GitHub can't be reached, or the repo was taken down: the library copy still has it
            const mf = await mirrorFile(owner, repo, ref, file);
            if (mf) return send(mf);
            // Deleted from GitHub: jsDelivr's cache may still have that commit's file
            if (!st && rescued && await rescueFile(owner, repo, ref, file) === 200) return send(rescued);
            if (!st) return res.sendStatus(code === 404 ? 404 : 502);
            if (code === 404) { fsp.unlink(local).catch(() => {}); return res.sendStatus(404); }
        }
        st = await exists(local);
    }
    fsp.utimes(local, new Date(), st.mtime).catch(() => {});
    send(local);
});
async function walk(dir, out = []) {
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) await walk(f, out);
        else { const s = await exists(f); if (s) out.push({ f, size: s.size, at: s.atimeMs, m: s.mtimeMs }); }
    }
    return out;
}
let cacheStats = { files: 0, bytes: 0 };
async function trimCache() {
    const all = await walk(CACHE_DIR);
    let total = all.reduce((n, x) => n + x.size, 0);
    if (total > CACHE_MAX_BYTES) {
        all.sort((a, b) => a.at - b.at);
        const was = total;
        for (const x of all) { if (total <= CACHE_MAX_BYTES * 0.9) break; await fsp.unlink(x.f).catch(() => {}); total -= x.size; x.gone = true; }
        activity("system", `Game file cache was full: cleared ${Math.round((was - total) / 1e6)} MB of the least-used files`);
    }
    const left = all.filter(x => !x.gone);
    cacheStats = { files: left.length, bytes: left.reduce((n, x) => n + x.size, 0) };
}

// ── Rescue: repos deleted from GitHub ───────────────────────────────────────
// When a game repo is deleted from GitHub (s0n-1m-cr1n3/sc13nc3 and
// matheveryday25/math were, in November 2026), its files only live on in
// jsDelivr's cache, file by file, until jsDelivr drops them. The site records
// which files its games use (tools/build_rescue_list.mjs → config/
// rescue-files.json); every hour this copies any of them the server doesn't
// have into rescue/, which /gh serves (commits only, so the files never change).
// Files players ask for that GitHub no longer has are rescued the same way.
//   rescue/<owner>/<repo>/<commit>/...   (owner and repo in lower case)
const rescuePath = (o, r, sha, file) => {
    const base = path.join(RESCUE_DIR, o.toLowerCase(), r.toLowerCase(), sha);
    const f = path.join(base, file);
    return f.startsWith(base + path.sep) ? f : null;
};
let rescueBytes = null;       // total size of rescue/, counted on the first run
let rescueStats = { files: 0, bytes: 0, lastRun: null, added: 0, missing: 0, running: false };
// Where a file is gone from jsDelivr too, rescue-files.json can name the game's own
// official site to get it from instead ("fallback": { "owner/repo@commit/": "https://..." }).
// The server fetches it once from home (where that site isn't blocked) and keeps it.
let rescueFallback = {};
async function rescueFile(o, r, sha, file) {
    const dest = rescuePath(o, r, sha, file);
    if (!dest) return 400;
    if (await exists(dest)) return 200;
    if (rescueBytes !== null && rescueBytes >= RESCUE_MAX_BYTES) return 507;
    const p = file.split("/").map(encodeURIComponent).join("/");
    let code = 404;
    for (const host of ["cdn", "fastly", "gcore"]) {
        try { code = await fetchToCache(`https://${host}.jsdelivr.net/gh/${o}/${r}@${sha}/${p}`, dest); } catch (e) { code = 502; }
        if (code === 200) break;
    }
    if (code !== 200) {
        const k = Object.keys(rescueFallback).find(k => k.toLowerCase() === `${o}/${r}@${sha}/`.toLowerCase());
        if (k && /^https:\/\//.test(rescueFallback[k])) { try { code = await fetchToCache(rescueFallback[k].replace(/\/?$/, "/") + p, dest); } catch (e) { code = 502; } }
    }
    if (code === 200 && rescueBytes !== null) rescueBytes += (await exists(dest))?.size || 0;
    return code;
}
async function rescueRun() {
    if (rescueStats.running) return;
    rescueStats.running = true;
    try {
        const r = await fetch(SITE_RAW + "config/rescue-files.json?t=" + Date.now(), { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error("rescue-files.json " + r.status);
        const j = await r.json();
        rescueFallback = j.fallback && typeof j.fallback === "object" ? j.fallback : {};
        const list = (j.files || []).map(x => /^([\w.-]+)\/([\w.-]+)@([0-9a-f]{40})\/(.+)$/.exec(String(x))).filter(Boolean);
        if (rescueBytes === null) rescueBytes = await dirBytes(RESCUE_DIR);
        let added = 0, missing = 0;
        for (const [, o, rp, sha, file] of list) {
            const dest = rescuePath(o, rp, sha, file);
            if (!dest || await exists(dest)) continue;
            if (await mirrorFile(o, rp, sha, file)) continue;          // the library copy has it
            if (rescueBytes >= RESCUE_MAX_BYTES) { event("warn", "Rescue folder is full (40 GB): some files from deleted repos weren't saved"); break; }
            const code = await rescueFile(o, rp, sha, file);
            if (code === 200) added++; else missing++;
        }
        const all = await walk(RESCUE_DIR);
        rescueStats = { files: all.length, bytes: all.reduce((n, x) => n + x.size, 0), lastRun: Date.now(), added, missing, listed: list.length, running: false };
        rescueBytes = rescueStats.bytes;
        if (added) event("mirror", `Rescued ${added} file${added === 1 ? "" : "s"} from game repos deleted from GitHub` + (missing ? ` (${missing} already gone from jsDelivr too)` : ""));
    } catch (e) {
        log("rescue run failed", e.message);
    } finally { rescueStats.running = false; }
}

// ── Full copy of the game library ───────────────────────────────────────────
// The /gh cache above only keeps files someone already played. This keeps a
// whole copy of every GitHub repo the library's games come from, so if
// jsDelivr is blocked at a school, or a game repo disappears or gets tampered
// with, every game still loads from here. The list of repos comes from the
// site itself (SCHSwork/math main): the pinned commits in
// config/library-pins.json, the other catalogs (config/*-games.json), the main
// game library (LIBRARY_REF in js/app.js), GN Originals, plus any other repo the
// copied game pages link to. Each repo is downloaded once per commit (git,
// newest commit only, ~1 Gbps down); branches are refreshed once a day.
//   mirror/<owner>/<repo>/<ref>/...   (owner and repo in lower case)
const MIRROR_DIR = DATA("mirror");
const MIRROR_FILE = path.join(STATE_DIR, "mirror.json");
const MIRROR_MIN_FREE = 30 * 1024 ** 3;
const MIRROR_HARD_FREE = 20 * 1024 ** 3;         // a repo that pushes free space below this is removed again          // stop copying with less disk free than this
const MIRROR_REPO_TIMEOUT = 45 * 60000;
const MIRROR_BRANCH_EVERY = 24 * 3600000;
const MIRROR_MAX_REPOS = 600;
const SITE_RAW = "https://raw.githubusercontent.com/SCHSwork/math/main/";
fs.mkdirSync(MIRROR_DIR, { recursive: true });
let mirror = readJson(MIRROR_FILE, { repos: {}, lastRun: 0 });
mirror.repos ||= {};
let mirrorRun = { running: false, current: null, queued: 0, done: 0, stoppedFor: null };
let mirrorPins = {};   // "owner/repo@branch" (lower case) -> commit, from library-pins.json
const mkey = (o, r, ref) => `${o.toLowerCase()}/${r.toLowerCase()}@${ref}`;
const mirrorPath = (o, r, ref) => path.join(MIRROR_DIR, o.toLowerCase(), r.toLowerCase(), ref.replace(/[\/\\]/g, "__"));
const isSha = ref => /^[0-9a-f]{40}$/.test(ref);

// Where a requested file is in the copy, or null. Commits: that exact copy.
// Branches ("main", "latest"): the branch's copy, or the commit it's pinned to.
async function mirrorFile(owner, repo, ref, file) {
    const tries = [ref];
    if (!isSha(ref)) {
        const branch = ref === "latest" ? "HEAD" : ref;
        tries.splice(0, 1, branch);
        const pin = mirrorPins[mkey(owner, repo, ref)] || mirrorPins[mkey(owner, repo, branch)];
        if (pin) tries.push(pin);
    }
    for (const t of tries) {
        const info = mirror.repos[mkey(owner, repo, t)];
        if (!info || !info.ok) continue;
        const base = mirrorPath(owner, repo, t);
        const f = path.join(base, file);
        if (!f.startsWith(base + path.sep)) return null;
        const st = await exists(f);
        if (st && st.isFile()) return f;
    }
    return null;
}

function run(cmd, args, opts = {}) {
    return new Promise((resolve, reject) => {
        const p = execFile(cmd, args, { timeout: MIRROR_REPO_TIMEOUT, maxBuffer: 1 << 20, ...opts }, (err, out, errOut) => {
            if (err) { err.message = (errOut || err.message || "").toString().trim().split("\n").slice(-2).join(" ").slice(0, 300); reject(err); }
            else resolve(String(out).trim());
        });
        try { os.setPriority(p.pid, 10); } catch {}   // players' requests come first
    });
}
async function diskFree() { try { const d = await fsp.statfs(ROOT); return d.bavail * d.bsize; } catch { return Infinity; } }
async function dirBytes(dir) { return (await walk(dir)).reduce((n, x) => n + x.size, 0); }

// Download one repo at one commit or branch into the copy
async function mirrorRepo(owner, repo, ref) {
    const key = mkey(owner, repo, ref), info = mirror.repos[key] || {};
    if (info.ok && isSha(ref)) return false;                                      // commits never change
    if (info.ok && Date.now() - info.at < MIRROR_BRANCH_EVERY) return false;       // branch checked today
    if (info.gone && Date.now() - info.at < 7 * 86400000) return false;            // repo was missing, try again in a week
    if (!info.ok && info.tries >= 3 && Date.now() - info.at < 86400000) return false;
    if (info.tooBig && Date.now() - info.at < 7 * 86400000) return false;       // try again in a week (maybe there's room by then)
    if (info.tamper && !tamperOk.has(mkey(owner, repo, info.tamper.sha)) && Date.now() - info.tamper.at < 86400000) return false;   // held by the tamper alarm
    const dest = mirrorPath(owner, repo, ref), tmp = dest + ".new";
    await fsp.rm(tmp, { recursive: true, force: true });
    await fsp.mkdir(tmp, { recursive: true });
    mirrorRun.current = key;
    // Lowest CPU and disk priority (ionice idle, nice 19), and git limited to one thread,
    // so the copy can't starve the server, Minecraft or the VM itself
    const git = (...a) => run("ionice", ["-c3", "nice", "-n19", "git", "-c", "advice.detachedHead=false", "-c", "core.longpaths=true", "-c", "pack.threads=1", "-c", "index.threads=1", ...a], { cwd: tmp, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" } });
    try {
        await git("init", "-q");
        await git("remote", "add", "origin", `https://github.com/${owner}/${repo}.git`);
        await git("fetch", "-q", "--depth", "1", "--no-tags", "origin", ref === "HEAD" ? "HEAD" : ref);
        const sha = await git("rev-parse", "FETCH_HEAD");
        if (!isSha(ref) && info.ok && info.sha === sha) {                          // branch hasn't moved
            await fsp.rm(tmp, { recursive: true, force: true });
            mirror.repos[key] = { ...info, at: Date.now() };
            return false;
        }
        await git("checkout", "-q", "FETCH_HEAD");
        await fsp.rm(path.join(tmp, ".git"), { recursive: true, force: true });
        // Tamper alarm: compare with the previous copy of this repo
        if (!tamperOk.has(mkey(owner, repo, sha)) && !tamperOk.has(key)) {
            const prev = info.ok ? dest : previousCopy(owner, repo, key);
            const findings = await tamperCheck(prev, tmp).catch(e => { log("tamper check", key, e.message); return []; });
            if (findings.length) {
                await fsp.rm(tmp, { recursive: true, force: true });
                const known = info.tamper && info.tamper.sha === sha;
                mirror.repos[key] = { ...info, ok: !!info.ok, at: info.ok ? info.at : Date.now(), tamper: { sha, at: Date.now(), findings } };
                if (!known) event("warn", `Tamper alarm: ${owner}/${repo} changed and now has ${findings[0].what} in ${findings[0].file}${findings.length > 1 ? ` (+${findings.length - 1} more)` : ""}. The copy kept the old version.`);
                return false;
            }
        }
        const all = await walk(tmp);
        const old = dest + ".old";
        await fsp.rm(old, { recursive: true, force: true });
        await fsp.rename(dest, old).catch(() => {});
        await fsp.rename(tmp, dest);
        fsp.rm(old, { recursive: true, force: true }).catch(() => {});
        mirror.repos[key] = { ok: true, at: Date.now(), sha, files: all.length, bytes: all.reduce((n, x) => n + x.size, 0) };   // (no tamper flag: this version is fine)
        return true;
    } catch (e) {
        await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
        const gone = /not found|could not read Username|Repository not found|couldn't find remote ref|not our ref/i.test(e.message);
        mirror.repos[key] = { ...info, ok: !!info.ok, at: info.ok ? info.at : Date.now(), tries: (info.tries || 0) + 1, gone: gone && !info.ok, err: e.message };
        log("mirror failed", key, e.message);
        return false;
    } finally { mirrorRun.current = null; }
}

// Every repo the library uses, from the site's own lists
async function mirrorWanted() {
    const getText = async p => { const r = await fetch(SITE_RAW + p + "?t=" + Date.now(), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(p + " " + r.status); return r.text(); };
    const want = new Map();   // key -> [owner, repo, ref]
    const add = (o, r, ref) => { if (o && r && ref && /^[\w.-]+$/.test(o) && /^[\w.-]+$/.test(r) && /^[\w.\-\/]+$/.test(ref)) want.set(mkey(o, r, ref), [o, r, ref]); };
    const app = await getText("js/app.js");
    const lib = /const LIBRARY_REF = "([0-9a-f]{40})"/.exec(app);
    if (lib) add("freebuisness", "html", lib[1]);
    add("freebuisness", "assets", "main");
    add("freebuisness", "covers", "main");
    add("SCHSwork", "GN-originals", "main");
    try { const ok = JSON.parse(await getText("config/tamper-ok.json")); tamperOk = new Set((Array.isArray(ok) ? ok : ok.ok || []).map(k => { const m = /^([\w.-]+)\/([\w.-]+)@(.+)$/.exec(String(k)); return m ? mkey(m[1], m[2], m[3]) : ""; })); } catch { tamperOk = new Set(); }
    const pins = JSON.parse(await getText("config/library-pins.json")).pins || {};
    mirrorPins = {};
    for (const [k, sha] of Object.entries(pins)) {
        const m = /^([\w.-]+)\/([\w.-]+)@(.+)$/.exec(k);
        if (!m || !isSha(sha)) continue;
        mirrorPins[mkey(m[1], m[2], m[3])] = sha;
        add(m[1], m[2], sha);
    }
    for (const c of ["radon", "selenite", "ubzone", "55gms", "bchs"]) {
        try { const j = JSON.parse(await getText(`config/${c}-games.json`)); const [o, r] = String(j.repo || "").split("/"); add(o, r, j.ref || "HEAD"); }
        catch (e) { log("mirror list", c, e.message); }
    }
    return want;
}
// Other repos the copied game pages link to (jsDelivr, GitHub and githack links)
const LINK_RES = [
    /(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+)@([\w.-]+)\//g,
    /raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\//g,
    /(?:rawcdn|raw)\.githack\.com\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\//g
];
async function mirrorLinked(key, out) {
    const [o, rest] = key.split("/"), [r, ref] = rest.split("@");
    const files = (await walk(mirrorPath(o, r, ref))).filter(x => /\.html?$/i.test(x.f) && x.size < 3e6);
    for (const x of files) {
        const s = await fsp.readFile(x.f, "utf8").catch(() => "");
        for (const re of LINK_RES) for (const m of s.matchAll(re)) {
            if (m[1] === "gh" || m[3] === "refs") continue;
            let ref2 = m[3] === "latest" ? "HEAD" : m[3];
            const pin = mirrorPins[mkey(m[1], m[2], m[3])] || mirrorPins[mkey(m[1], m[2], ref2)];
            if (pin) ref2 = pin;
            out.set(mkey(m[1], m[2], ref2), [m[1], m[2], ref2]);
        }
    }
}
// The VM's disk is "grow as needed": it once filled the Windows drive it lives
// on (VirtualBox VERR_DISK_FULL) and froze the VM. It's on D: now (1 TB), and
// the VM's disk can't grow past 526 GB, so D: can't fill up. On top of that the
// copy itself stops at MIRROR_MAX_BYTES, leaving the rest for saves and Minecraft.
const MIRROR_ENABLED = true;
const MIRROR_MAX_BYTES = 300e9;
async function mirrorAll() {
    if (!MIRROR_ENABLED) { mirrorRun.stoppedFor = "off"; return; }
    if (mirrorRun.running) return;
    mirrorRun = { running: true, current: null, queued: 0, done: 0, stoppedFor: null, startedAt: Date.now() };
    let fetched = 0;
    try {
        const want = await mirrorWanted();
        const seen = new Set();
        // Go through the list; repos the copied pages link to are added as they're found
        for (let pass = 0; pass < 3; pass++) {
            const todo = [...want.entries()].filter(([k]) => !seen.has(k)).slice(0, MIRROR_MAX_REPOS - seen.size);
            if (!todo.length) break;
            mirrorRun.queued += todo.length;
            const linked = new Map();
            for (const [k, [o, r, ref]] of todo) {
                seen.add(k);
                if (await diskFree() < MIRROR_MIN_FREE) { mirrorRun.stoppedFor = "disk"; break; }
                if (Object.values(mirror.repos).reduce((n, x) => n + (x.ok ? x.bytes || 0 : 0), 0) >= MIRROR_MAX_BYTES) { mirrorRun.stoppedFor = "limit"; break; }
                if (await mirrorRepo(o, r, ref)) {
                    fetched++;
                    // One huge repo can take a lot at once: never let the copy squeeze out saves
                    if (await diskFree() < MIRROR_HARD_FREE) {
                        await fsp.rm(mirrorPath(o, r, ref), { recursive: true, force: true }).catch(() => {});
                        mirror.repos[k] = { ok: false, at: Date.now(), tries: 3, err: "too big for the disk space left", tooBig: true, bytes: mirror.repos[k].bytes };
                        mirrorRun.stoppedFor = "disk"; fetched--;
                    }
                }
                mirrorRun.done++;
                if (mirror.repos[k]?.ok && pass < 2) await mirrorLinked(k, linked).catch(() => {});
                if (mirrorRun.done % 10 === 0) await writeJson(MIRROR_FILE, mirror).catch(() => {});
            }
            if (mirrorRun.stoppedFor) break;
            for (const [k, v] of linked) if (!want.has(k)) want.set(k, v);
        }
        // Copies no longer on the list (old pins) are removed, once the list is complete
        if (!mirrorRun.stoppedFor) {
            for (const k of Object.keys(mirror.repos)) {
                if (seen.has(k)) continue;
                const [o, rest] = k.split("/"), [r, ref] = rest.split("@");
                await fsp.rm(mirrorPath(o, r, ref), { recursive: true, force: true }).catch(() => {});
                delete mirror.repos[k];
            }
        }
        mirror.lastRun = Date.now();
        await writeJson(MIRROR_FILE, mirror);
        if (mirrorRun.stoppedFor === "disk") event("warn", "Library copy paused: less than 30 GB of disk left");
        else if (mirrorRun.stoppedFor === "limit") event("mirror", "Library copy reached its 300 GB limit");
        else if (fetched) event("mirror", `Library copy updated: ${fetched} repo${fetched === 1 ? "" : "s"} downloaded`);
    } catch (e) {
        log("mirror run failed", e.message);
        event("warn", "Library copy couldn't run: " + e.message);
    } finally {
        mirrorRun.running = false;
        mirrorRun.current = null;
    }
}
function mirrorSummary() {
    const v = Object.values(mirror.repos);
    return {
        repos: v.length, ok: v.filter(x => x.ok).length, failed: v.filter(x => !x.ok).length,
        files: v.reduce((n, x) => n + (x.ok ? x.files || 0 : 0), 0), bytes: v.reduce((n, x) => n + (x.ok ? x.bytes || 0 : 0), 0),
        lastRun: mirror.lastRun || null, running: mirrorRun.running, current: mirrorRun.current,
        progress: mirrorRun.running ? { done: mirrorRun.done, of: mirrorRun.queued } : null, stoppedFor: mirrorRun.stoppedFor,
        held: Object.entries(mirror.repos).filter(([, x]) => x.tamper).map(([k, x]) => ({ repo: k.split("@")[0], newCommit: x.tamper.sha, at: x.tamper.at, findings: x.tamper.findings.slice(0, 5) }))
    };
}
app.get("/api/mirror", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ ...mirrorSummary(), biggest: Object.entries(mirror.repos).filter(([, x]) => x.bytes).sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 15).map(([k, x]) => ({ repo: k, gb: Math.round(x.bytes / 1e8) / 10, ok: !!x.ok })), failedRepos: Object.entries(mirror.repos).filter(([, x]) => !x.ok).map(([k, x]) => ({ repo: k, err: x.err, gone: !!x.gone })).slice(0, 100) });
});

// ── Tamper alarm for the library copy ───────────────────────────────────────
// When a repo in the copy changes (a branch moves, or a pin moves to a newer
// commit), the files that changed are checked for things that weren't there
// before: new outside script hosts, ad networks, crypto miners, packed
// eval() code, and the markers of the Oct 11 gn-math attack. If anything
// turns up, the new version is NOT used: the copy keeps the old one, the
// change is listed on the status page, and an event is logged. A change that
// turns out fine goes in config/tamper-ok.json ("owner/repo@commit") on main.
const TAMPER_MARKERS = [/data-r=["']c7a94e["']/i, /xa0f20fba9693cbb2c66516f1/, /__gnGameAd/];
const TAMPER_WORDS = [
    ["ad network", /googlesyndication|adsbygoogle|doubleclick\.net|popads|propellerads|adsterra|monetag|highperformanceformat|profitablecpm|a-ads\.com|exoclick|juicyads|popcash|hilltopads|clickadu|adcash/i],
    ["crypto miner", /coinhive|cryptoloot|webminepool|coin-hive|miner\.start\(|CoinImp|monero/i],
    ["packed code", /eval\(\s*(?:atob|unescape|decodeURIComponent)\(|document\.write\(\s*unescape\(|new Function\(\s*atob\(/i],
    ["redirect", /(?:window|top|document)\.location(?:\.href)?\s*=\s*["'`]https?:\/\//i]
];
let tamperOk = new Set();   // accepted changes, from config/tamper-ok.json
function tamperSignals(text) {
    const out = new Set();
    if (TAMPER_MARKERS.some(re => re.test(text))) out.add("the Oct 11 gn-math attack's markers");
    for (const [name, re] of TAMPER_WORDS) { const m = re.exec(text); if (m) out.add(`${name} (${m[0].slice(0, 40)})`); }
    for (const m of text.matchAll(/<script[^>]+src\s*=\s*["']?(?:https?:)?\/\/([\w.-]+)/gi)) out.add("script from " + m[1].toLowerCase());
    return out;
}
// Compare a new copy with the previous one; returns what's new and suspicious.
// Files that changed: anything above that the old file didn't have, including
// scripts from a host the old copy never used. Brand-new files (new games
// get added all the time): only the attack markers and crypto miners.
async function tamperCheck(oldDir, newDir) {
    const findings = [];
    if (!oldDir) return findings;
    const files = (await walk(newDir)).filter(x => /\.(html?|m?js)$/i.test(x.f) && x.size <= 5e6);
    let oldHosts = null;
    for (const x of files) {
        const rel = path.relative(newDir, x.f), oldF = path.join(oldDir, rel);
        const [nb, ob] = await Promise.all([fsp.readFile(x.f).catch(() => null), fsp.readFile(oldF).catch(() => null)]);
        if (!nb || (ob && nb.equals(ob))) continue;
        const now = tamperSignals(nb.toString("utf8"));
        if (!ob) {
            for (const sig of now) if (/attack|crypto miner/.test(sig)) findings.push({ file: rel.split(path.sep).join("/"), what: sig + " (new file)" });
        } else {
            const before = tamperSignals(ob.toString("utf8"));
            if (!oldHosts) {   // every script host the old copy used anywhere
                oldHosts = new Set();
                for (const y of (await walk(oldDir)).filter(y => /\.html?$/i.test(y.f) && y.size <= 5e6))
                    for (const sig of tamperSignals(await fsp.readFile(y.f, "utf8").catch(() => ""))) if (sig.startsWith("script from ")) oldHosts.add(sig);
            }
            for (const sig of now) if (!before.has(sig) && !(sig.startsWith("script from ") && oldHosts.has(sig))) findings.push({ file: rel.split(path.sep).join("/"), what: sig });
        }
        if (findings.length >= 20) break;
    }
    return findings;
}
// The newest good copy of the same repo (any commit or branch), to compare with
function previousCopy(owner, repo, exceptKey) {
    const pre = `${owner.toLowerCase()}/${repo.toLowerCase()}@`;
    let best = null;
    for (const [k, v] of Object.entries(mirror.repos)) {
        if (!k.startsWith(pre) || !v.ok || (k === exceptKey && !v.ok)) continue;
        if (!best || v.at > best.v.at) best = { k, v };
    }
    return best ? mirrorPath(owner, repo, best.k.slice(pre.length)) : null;
}

// ── Smaller downloads: compressed copies of game files ──────────────────────
// Your upload is ~20 Mbps, so every byte counts. Text-like game files (code,
// pages, WebAssembly, Unity data) are compressed once in the background and
// kept in compressed/, then sent compressed to browsers (and Cloudflare) that
// accept it. A file that doesn't get at least 10% smaller (already
// compressed) is remembered and sent as it is.
const COMP_DIR = DATA("compressed");
fs.mkdirSync(COMP_DIR, { recursive: true });
const COMP_EXT = new Set([".js", ".mjs", ".html", ".htm", ".css", ".json", ".wasm", ".svg", ".txt", ".xml", ".data", ".unityweb", ".pck", ".mem", ".map", ".csv", ".glsl", ".obj", ".atlas", ".fnt", ".tmx", ".ttf", ".otf", ".md"]);
const COMP_MAX = 300e6, COMP_MIN = 1500;
const compQueue = [], compBusy = new Set();
let compRunning = false;
const compStats = readJson(path.join(STATE_DIR, "compress.json"), { files: 0, saved: 0, skipped: 0 });
function compName(file, st, enc) { return path.join(COMP_DIR, crypto.createHash("sha1").update(`${file}|${st.size}|${st.mtimeMs}`).digest("hex") + "." + enc); }
async function compressedFor(req, file, st) {
    if (!st || st.size < COMP_MIN || st.size > COMP_MAX || !COMP_EXT.has(path.extname(file).toLowerCase())) return null;
    if (req.headers.range) return null;
    const accept = String(req.headers["accept-encoding"] || "");
    const enc = /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gz" : null;
    if (!enc) return null;
    const out = compName(file, st, enc);
    const have = await exists(out);
    if (have && have.size > 0) return { file: out, enc: enc === "br" ? "br" : "gzip" };
    if (have) return null;                          // empty marker: doesn't compress well
    if (await diskFree() < 20 * 1024 ** 3) return null;   // short on space: send files as they are
    if (!compBusy.has(out) && compQueue.length < 500) { compBusy.add(out); compQueue.push([file, st, enc, out]); compNext(); }
    return null;
}
async function compNext() {
    if (compRunning) return;
    compRunning = true;
    try {
        while (compQueue.length) {
            const [file, st, enc, out] = compQueue.shift();
            try {
                const buf = await fsp.readFile(file);
                const z = await new Promise((res, rej) => enc === "br"
                    ? zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: buf.length > 2e6 ? 4 : 8, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }, (e, r) => e ? rej(e) : res(r))
                    : zlib.gzip(buf, { level: 9 }, (e, r) => e ? rej(e) : res(r)));
                if (z.length < buf.length * 0.9) { await writeAtomic(out, z); compStats.files++; compStats.saved += buf.length - z.length; }
                else { await fsp.writeFile(out, ""); compStats.skipped++; }
            } catch (e) { log("compress failed", file, e.message); }
            compBusy.delete(out);
        }
    } finally { compRunning = false; writeJson(path.join(STATE_DIR, "compress.json"), compStats).catch(() => {}); }
}
// Compressed copies of files that are gone, or not asked for in 30 days, are removed nightly
async function trimCompressed() {
    for (const x of await walk(COMP_DIR)) if (Date.now() - x.at > 30 * 86400000) await fsp.unlink(x.f).catch(() => {});
}

// ── Which game sources work for players (the "school block map") ────────────
// Once a day, each browser says which game sources worked for it and which
// were blocked or down (js/app.js, sendReachReport). Counted per day, kept 30
// days. Nothing about the player is kept; only the counts.
const REACH_FILE = path.join(STATE_DIR, "reach.json");
let reach = readJson(REACH_FILE, {});
const REACH_SOURCES = new Set(["jsdelivr", "github", "githack", "fastly", "gcore", "testingcf", "home", "firebase"]);
const perIp = new Map();   // ip -> { hour, n }, so one school can't flood the counts
function ipAllowed(req, max) {
    const ip = req.get("cf-connecting-ip") || req.ip, h = Math.floor(Date.now() / 3600000);
    const e = perIp.get(ip + max) || { h, n: 0 };
    if (e.h !== h) { e.h = h; e.n = 0; }
    e.n++; perIp.set(ip + max, e);
    if (perIp.size > 20000) perIp.clear();
    return e.n <= max;
}
app.post("/api/reach", express.text({ type: "*/*", limit: "4kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}"); } catch { return res.sendStatus(400); }
    if (!ipAllowed(req, 300)) return res.sendStatus(429);
    const okL = (Array.isArray(b.ok) ? b.ok : []).filter(s => REACH_SOURCES.has(s));
    const downL = (Array.isArray(b.down) ? b.down : []).filter(s => REACH_SOURCES.has(s) && !okL.includes(s));
    const d = reach[today()] ||= { browsers: 0, sources: {} };
    d.browsers++;
    if (b.chromebook) d.chromebooks = (d.chromebooks || 0) + 1;
    for (const s of okL) (d.sources[s] ||= { ok: 0, down: 0 }).ok++;
    for (const s of downL) (d.sources[s] ||= { ok: 0, down: 0 }).down++;
    res.sendStatus(204);
});
app.get("/api/reach", (req, res) => {
    res.set("Cache-Control", "no-store");
    const days = Object.keys(reach).sort().slice(-30);
    res.json(days.map(day => ({ day, ...reach[day] })));
});
async function saveReach() {
    const keep = Object.keys(reach).sort().slice(-30);
    for (const k of Object.keys(reach)) if (!keep.includes(k)) delete reach[k];
    await writeJson(REACH_FILE, reach).catch(() => {});
}

// ── "How do you like 3D?" (js/skins.js) ─────────────────────────────────────
// Asked once of everyone moved to the 3D look automatically. One answer per
// browser (its random id, not an account); a later answer replaces the earlier
// one, except "back" (switched back to Flat) is kept next to it.
const STYLE_VOTE_FILE = path.join(STATE_DIR, "style-votes.json");
let styleVotes = readJson(STYLE_VOTE_FILE, { votes: {}, back: {} });
styleVotes.votes ||= {}; styleVotes.back ||= {};
let styleVoteSaveTimer = null;
app.post("/api/style-vote", express.text({ type: "*/*", limit: "1kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}"); } catch { return res.sendStatus(400); }
    const vote = String(b.vote || ""), v = String(b.v || "").slice(0, 40);
    if (!["up", "down", "back"].includes(vote) || !/^[a-z0-9]{6,40}$/.test(v)) return res.sendStatus(400);
    if (!ipAllowed(req, 400)) return res.sendStatus(429);
    if (vote === "back") styleVotes.back[v] = Date.now();
    else styleVotes.votes[v] = { vote, t: Date.now() };
    if (!styleVoteSaveTimer) styleVoteSaveTimer = setTimeout(() => { styleVoteSaveTimer = null; writeJson(STYLE_VOTE_FILE, styleVotes).catch(() => {}); }, 5000);
    res.sendStatus(204);
});
app.get("/api/style-vote", (req, res) => {
    res.set("Cache-Control", "no-store");
    const all = Object.values(styleVotes.votes);
    res.json({ up: all.filter(x => x.vote === "up").length, down: all.filter(x => x.vote === "down").length, switchedBack: Object.keys(styleVotes.back).length });
});

// ── "Ask for this game" (js/browse.js) ──────────────────────────────────────
// A player searched for a game GN 2.0 doesn't have and pressed the button.
// Counted once per browser and name (the random id play counts use, no account).
// What people typed isn't checked by anyone, so only staff can read the list.
const WANT_FILE = path.join(STATE_DIR, "wanted-games.json");
const WANT_MAX_NAMES = 3000, WANT_MAX_VOTERS = 2000, WANT_PER_DAY = 15;
const wanted = new Map(Object.entries(readJson(WANT_FILE, {})));   // key -> { name, first, last, who: [browser ids] }
const wantToday = new Map();   // browser id -> { day, n }
let wantSaveTimer = null;
const wantSave = () => { if (!wantSaveTimer) wantSaveTimer = setTimeout(() => { wantSaveTimer = null; writeJson(WANT_FILE, Object.fromEntries(wanted)).catch(() => {}); }, 5000); };
const wantKey = s => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
app.post("/api/want", express.text({ type: "*/*", limit: "1kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}") || {}; } catch { return res.sendStatus(400); }
    const name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), v = String(b.v || ""), key = wantKey(name);
    if (key.length < 3 || !/^[a-z0-9]{6,40}$/.test(v)) return res.sendStatus(400);
    if (!ipAllowed(req, 401)) return res.sendStatus(429);
    const day = new Date().toISOString().slice(0, 10);
    const mine = wantToday.get(v);
    const n = mine && mine.day === day ? mine.n : 0;
    if (n >= WANT_PER_DAY) return res.sendStatus(429);
    if (wantToday.size > 20000) wantToday.clear();
    wantToday.set(v, { day, n: n + 1 });
    let w = wanted.get(key);
    if (!w) {
        // Full: the name with the fewest votes, longest ago, makes room
        if (wanted.size >= WANT_MAX_NAMES) {
            let out = null;
            for (const [k, x] of wanted) if (!out || x.who.length < out[1].who.length || (x.who.length === out[1].who.length && x.last < out[1].last)) out = [k, x];
            wanted.delete(out[0]);
        }
        wanted.set(key, w = { name, first: Date.now(), last: 0, who: [] });
    }
    if (!w.who.includes(v) && w.who.length < WANT_MAX_VOTERS) w.who.push(v);
    w.last = Date.now();
    wantSave();
    res.sendStatus(204);
});
app.get("/api/want", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!isStaffUid(await tokenUid(req))) return res.sendStatus(403);
    res.json({ total: wanted.size, items: [...wanted].map(([key, w]) => ({ key, name: w.name, n: w.who.length, first: w.first, last: w.last }))
        .sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 100) });
});
app.post("/api/want/clear", express.json({ limit: "1kb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!isStaffUid(await tokenUid(req))) return res.sendStatus(403);
    const gone = wanted.delete(wantKey((req.body || {}).key || ""));
    if (gone) wantSave();
    res.json({ gone });
});

// ── Error reports go through the server (js/errors.js) ──────────────────────
// Browsers send their error reports here instead of writing to Firestore
// themselves. The same error from many players is added up here and written
// to Firestore errorLogs every 10 minutes as ONE write with the total, so the
// Admin Panel's Errors list works the same with far fewer Firebase writes.
// If the server is off, browsers write to Firestore directly like before.
// Each game's crash count for today is also kept for the owner panel.
const pendingErrors = new Map();   // sig -> { entry, n, lastAt }
const ERR_FILE = path.join(STATE_DIR, "errors-daily.json");
let errorsDaily = readJson(ERR_FILE, {});   // day -> { total, games: { id: { name, n } }, sources: { source: n } }
const shortStr = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
app.post("/api/errors", express.json({ limit: "64kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!db) return res.sendStatus(503);
    if (!ipAllowed(req, 400)) return res.sendStatus(429);
    const list = Array.isArray(req.body) ? req.body.slice(0, 10) : [];
    const day = today(), d = errorsDaily[day] ||= { total: 0, games: {}, sources: {} };
    let took = 0;
    for (const e of list) {
        if (!e || typeof e.sig !== "string" || !/^[a-z0-9]{6,30}$/.test(e.sig)) continue;
        const s = e.sample && typeof e.sample === "object" ? e.sample : {};
        const sample = {};
        for (const [k, n] of [["message", 500], ["stack", 1500], ["detail", 500], ["browser", 60], ["ua", 300], ["screen", 30], ["memory", 10], ["version", 20], ["blockedSources", 120], ["user", 40], ["at", 40]]) sample[k] = shortStr(s[k], n);
        sample.online = s.online !== false;
        sample.secondsOnPage = Math.max(0, Math.min(1e7, Number(s.secondsOnPage) || 0));
        const entry = { sig: e.sig, source: shortStr(e.source, 20), message: shortStr(e.message, 200), where: shortStr(e.where, 160), gameId: shortStr(e.gameId, 12), gameName: shortStr(e.gameName, 80) };
        const p = pendingErrors.get(e.sig) || { entry, n: 0, devices: {} };
        p.n++; p.last = sample; p.lastAt = Date.now();
        // Which kinds of device it happens on ("Chrome/131 · ChromeOS": 12), so the
        // Admin Panel shows whether it's one computer or everyone's
        const dev = String(sample.browser || "?").replace(/[^\w .·\/-]/g, "").replace(/\./g, "_").slice(0, 40) || "?";
        p.devices[dev] = (p.devices[dev] || 0) + 1;
        pendingErrors.set(e.sig, p);
        d.total++;
        d.sources[entry.source || "?"] = (d.sources[entry.source || "?"] || 0) + 1;
        if (entry.gameId) { const g = d.games[entry.gameId] ||= { name: entry.gameName, n: 0 }; g.n++; if (entry.gameName) g.name = entry.gameName; }
        took++;
    }
    res.json({ ok: took });
});
app.get("/api/errors", (req, res) => {
    res.set("Cache-Control", "no-store");
    const days = Object.keys(errorsDaily).sort().slice(-7);
    res.json(days.map(day => {
        const d = errorsDaily[day];
        return { day, total: d.total, sources: d.sources, games: Object.entries(d.games).map(([id, g]) => ({ id, name: g.name, n: g.n })).sort((a, b) => b.n - a.n).slice(0, 25) };
    }));
});
async function flushErrors() {
    if (!db || !pendingErrors.size) return;
    const batch = [...pendingErrors.values()];
    pendingErrors.clear();
    const FV = admin.firestore.FieldValue, now = FV.serverTimestamp();
    for (const p of batch) {
        const ref = db.collection("errorLogs").doc("e" + p.entry.sig);
        try {
            const devs = Object.entries(p.devices || {}).slice(0, 20).flatMap(([k, n]) => [new admin.firestore.FieldPath("devices", k), FV.increment(n)]);
            await ref.update("count", FV.increment(p.n), "lastAt", now, "last", p.last, "status", "open", ...devs);
        } catch (e) {
            if (e.code === 5 || /NOT_FOUND|No document/i.test(e.message)) {
                await ref.set({ ...p.entry, count: p.n, firstAt: now, lastAt: now, last: p.last, status: "open", devices: p.devices || {} }).catch(err => log("error log write", err.message));
            } else { log("error log write", e.message); const q = pendingErrors.get(p.entry.sig); if (!q) pendingErrors.set(p.entry.sig, p); }
        }
    }
    const keep = Object.keys(errorsDaily).sort().slice(-7);
    for (const k of Object.keys(errorsDaily)) if (!keep.includes(k)) delete errorsDaily[k];
    await writeJson(ERR_FILE, errorsDaily).catch(() => {});
}

// ── Drive health ────────────────────────────────────────────────────────────
// Checked every 6 hours: the drive's own health report (SMART, through
// smartctl, installed by update.sh), disk errors the system logged in the last
// day, and how fast free space is shrinking. A warning shows on the status page
// and in Recent events. Inside a virtual machine the real drive is hidden, so
// only the error log and free space can be checked there.
const DRIVE_FILE = path.join(STATE_DIR, "drive.json");
let drive = readJson(DRIVE_FILE, { freeByDay: {} });
drive.freeByDay ||= {};
function runAny(cmd, args) {
    return new Promise(resolve => execFile(cmd, args, { timeout: 60000, maxBuffer: 4 << 20 }, (err, out) => resolve(String(out || ""))));
}
async function checkDrive() {
    const h = { checkedAt: Date.now(), warnings: [] };
    try {
        // Which physical drive the server's files are on
        const src = (await runAny("findmnt", ["-n", "-o", "SOURCE", "--target", ROOT])).trim().replace(/\[.*\]$/, "");
        // Follow partitions and LVM volumes down to the whole drive
        const disk = src.startsWith("/dev/") ? (await runAny("lsblk", ["-nspro", "NAME,TYPE", src])).split("\n").map(l => l.trim().split(/\s+/)).find(([, t]) => t === "disk") : null;
        const dev = disk ? disk[0] : src;
        h.device = dev;
        const raw = dev ? await runAny("sudo", ["-n", "smartctl", "-j", "-a", dev]) : "";
        let j = null; try { j = JSON.parse(raw); } catch {}
        const model = j && (j.model_name || j.model_family || (j.device && j.device.model_name)) || "";
        if (!j) h.smart = { available: false, why: "smartctl isn't installed yet (the next update installs it)" };
        else if (/QEMU|VBOX|VirtualBox|Virtual disk|VMware|Msft Virtual/i.test(model + " " + (j.device && j.device.protocol || "")) || (j.smart_support && j.smart_support.available === false) || !j.smart_status) {
            h.smart = { available: false, model, why: "this server runs in a virtual machine, which hides the real drive's health" };
        } else {
            const attrs = {}; for (const a of (j.ata_smart_attributes && j.ata_smart_attributes.table) || []) attrs[a.id] = a.raw && a.raw.value;
            const nv = j.nvme_smart_health_information_log || {};
            h.smart = {
                available: true, model, passed: !!(j.smart_status && j.smart_status.passed),
                tempC: j.temperature && j.temperature.current, hours: j.power_on_time && j.power_on_time.hours,
                reallocated: attrs[5] ?? null, pending: attrs[197] ?? null, uncorrectable: attrs[198] ?? null,
                wearPct: nv.percentage_used ?? null, mediaErrors: nv.media_errors ?? null
            };
            const s = h.smart;
            if (!s.passed) h.warnings.push("the drive says its own health check FAILED: copy everything off it now");
            if (s.reallocated > 0) h.warnings.push(`${s.reallocated} worn-out spots on the drive were replaced`);
            if (s.pending > 0 || s.uncorrectable > 0) h.warnings.push(`${(s.pending || 0) + (s.uncorrectable || 0)} spots on the drive can't be read`);
            if (s.wearPct >= 90) h.warnings.push(`the SSD is ${s.wearPct}% worn out`);
            if (s.mediaErrors > 0) h.warnings.push(`${s.mediaErrors} read errors on the SSD`);
            if (s.tempC >= 65) h.warnings.push(`the drive is hot (${s.tempC} °C)`);
        }
        // Disk errors the system logged in the last 24 hours
        const kern = await runAny("sudo", ["-n", "journalctl", "-k", "--since", "-24h", "--no-pager", "-q", "-o", "cat"]);
        h.diskErrors = (kern.match(/I\/O error|blk_update_request|Buffer I\/O error|EXT4-fs error|XFS .*error|nvme.*(timeout|reset)|ata\d+.*(failed command|exception)/gi) || []).length;
        if (h.diskErrors) h.warnings.push(`${h.diskErrors} disk error${h.diskErrors === 1 ? "" : "s"} in the system log in the last day`);
    } catch (e) { log("drive check", e.message); }
    // Free space: one reading a day, then how many days until it's full at the recent rate
    const free = await diskFree();
    if (isFinite(free)) {
        drive.freeByDay[today()] = free;
        const days = Object.keys(drive.freeByDay).sort().slice(-14);
        for (const k of Object.keys(drive.freeByDay)) if (!days.includes(k)) delete drive.freeByDay[k];
        if (days.length >= 3) {
            const perDay = (drive.freeByDay[days[0]] - free) / (days.length - 1);
            h.fullInDays = perDay > 1e8 ? Math.round(free / perDay) : null;
            if (h.fullInDays != null && h.fullInDays < 30) h.warnings.push(`the disk will be full in about ${h.fullInDays} days at this rate`);
        }
    }
    // The last kernel warnings before the VM's last restart (saved by update.sh), to find crash causes
    const prev = await fsp.readFile(path.join(STATE_DIR, "previous-boot-kernel.log"), "utf8").catch(() => "");
    h.previousBoot = prev.split("\n").filter(Boolean).slice(-15).map(l => l.slice(0, 220));
    h.bootedAt = Date.now() - os.uptime() * 1000;
    const before = (drive.health && drive.health.warnings || []).join("|");
    drive.health = h;
    await writeJson(DRIVE_FILE, drive).catch(() => {});
    if (h.warnings.length && h.warnings.join("|") !== before) event("warn", "Drive health: " + h.warnings.join("; "));
}

// ── Minecraft hosting (owner only) ──────────────────────────────────────────
// minecraft.sh (run by update.sh) installs AMP, Java and playit and writes the
// AMP login and the playit claim link to state/minecraft.json. Only the site
// owner's account can read them (Owner Panel → Minecraft Server).
const OWNER_UID = "AKOZ92Fya7dXqNDcSFl8T6nLHwn2";
app.get("/api/owner/minecraft", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const bad = await authed(req, OWNER_UID);
    if (bad) return res.sendStatus(bad);
    const st = readJson(path.join(STATE_DIR, "minecraft.json"), null);
    const logText = await fsp.readFile(path.join(STATE_DIR, "minecraft.log"), "utf8").catch(() => "");
    let ampUp = false;
    try { const r = await fetch("http://127.0.0.1:8081/", { signal: AbortSignal.timeout(3000) }); ampUp = r.status < 500; } catch {}
    const playit = (await runAny("systemctl", ["is-active", "playit"])).trim();
    await applyGeyserNxs().catch(() => {});
    res.json({ status: st, ampUp, playit, geyser: geyserNxs, setup: mcSetupSummary(), log: logText.split("\n").filter(Boolean).slice(-40) });
});

// ── Server activity: the owner's view, and the watchers that fill it ───────
app.get("/api/owner/activity", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const bad = await authed(req, OWNER_UID);
    if (bad) return res.sendStatus(bad);
    const before = Number(req.query.before) || Infinity;
    const kinds = String(req.query.kinds || "").split(",").filter(Boolean);
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const out = [];
    for (let i = activityLog.length - 1; i >= 0 && out.length < limit; i--) {
        const a = activityLog[i];
        if (a.t >= before) continue;
        if (kinds.length && !kinds.includes(a.kind)) continue;
        out.push(a);
    }
    const dayAgo = Date.now() - 86400000, counts = {};
    for (const a of activityLog) if (a.t >= dayAgo) counts[a.kind] = (counts[a.kind] || 0) + 1;
    res.json({ items: out, more: out.length === limit, oldest: activityLog.length ? activityLog[0].t : null, last24h: counts, bootedAt: Date.now() - os.uptime() * 1000, version: VERSION });
});

// Read a file from where we stopped last time (state/activity-pos.json keeps the places)
const ACT_POS_FILE = path.join(STATE_DIR, "activity-pos.json");
const actPos = readJson(ACT_POS_FILE, {});
async function newLines(file, key) {
    const st = await exists(file);
    if (!st) return [];
    let from = actPos[key];
    if (from == null) { actPos[key] = st.size; await writeJson(ACT_POS_FILE, actPos).catch(() => {}); return []; }   // first look: start from now
    if (st.size < from) from = 0;   // the file was started over
    if (st.size === from) return [];
    const fh = await fsp.open(file, "r");
    try {
        const len = Math.min(st.size - from, 1 << 20);
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, st.size - len);
        actPos[key] = st.size;
        await writeJson(ACT_POS_FILE, actPos).catch(() => {});
        return buf.toString("utf8").split("\n").filter(l => l.trim());
    } finally { await fh.close(); }
}

// The updater's log (update.sh): new versions installed, roll-backs, setup scripts run
async function watchUpdateLog() {
    for (const line of await newLines(path.join(STATE_DIR, "update.log"), "update.log")) {
        const m = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (.*)$/.exec(line);
        const text = (m ? m[2] : line).trim();
        if (!text) continue;
        const t = m ? new Date(m[1].replace(" ", "T")).getTime() || Date.now() : Date.now();
        const bad = /didn't start|rolling back|syntax error|not valid|couldn't|failed|error/i.test(text);
        const quiet = /not updated \(couldn't download it, or it isn't signed yet\)|likely still being signed/i.test(text);
        if (quiet) continue;   // normal for a minute or two after each change
        activity(bad ? "warn" : "update", "Updater: " + text, Math.min(t, Date.now()));
    }
}

// The system log: network card trouble, disk errors, out of memory, crashes.
// Messages are put in plain words where we know what they mean.
const SYS_PATTERNS = [
    [/NETDEV WATCHDOG|transmit queue \d+ timed out/i, "warn", "The VM's network card froze (transmit timed out), so the server was cut off the internet until it reset"],
    [/e1000.*Reset adapter|virtio_net.*reset/i, "system", "The VM's network card was reset"],
    [/Out of memory|oom-kill|Killed process/i, "warn", "Ran out of memory and Linux stopped a program"],
    [/I\/O error|Buffer I\/O error|EXT4-fs error|blk_update_request/i, "warn", "Disk error"],
    [/soft lockup|hard LOCKUP|hung_task|blocked for more than/i, "warn", "The VM froze for a while (CPU stuck)"],
    [/link is down|Link is Down/i, "warn", "The VM's network link went down"],
    [/link is up|Link is Up/i, "system", "The VM's network link is up"],
    [/segfault/i, "warn", "A program crashed (segfault)"],
    [/clocksource.*unstable|time went backwards|Clock: inserting leap second/i, "system", "The VM's clock jumped (the PC was likely busy or asleep)"]
];
let sysCursor = actPos.journalCursor || null;
const sysSeen = new Map();
async function watchSystemLog() {
    const args = ["-n", "journalctl", "-k", "-p", "warning", "--no-pager", "-o", "json", "--output-fields=MESSAGE,__REALTIME_TIMESTAMP"];
    if (sysCursor) args.push("--after-cursor", sysCursor); else args.push("--since", "-6min");
    const out = await runAny("sudo", args);
    for (const line of out.split("\n")) {
        let j; try { j = JSON.parse(line); } catch { continue; }
        sysCursor = j.__CURSOR || sysCursor;
        const msg = Array.isArray(j.MESSAGE) ? Buffer.from(j.MESSAGE).toString() : String(j.MESSAGE || "");
        const t = Math.round(Number(j.__REALTIME_TIMESTAMP) / 1000) || Date.now();
        const hit = SYS_PATTERNS.find(([re]) => re.test(msg));
        if (!hit) continue;
        const [, kind, plain] = hit;
        // the same thing many times in a row is one line
        if (t - (sysSeen.get(plain) || 0) < 10 * 60000) continue;
        sysSeen.set(plain, t);
        activity(kind, `${plain}. System log: ${msg.replace(/\s+/g, " ").slice(0, 200)}`, t);
    }
    if (sysCursor && sysCursor !== actPos.journalCursor) { actPos.journalCursor = sysCursor; await writeJson(ACT_POS_FILE, actPos).catch(() => {}); }
}

// The VM starting up: told once per boot, with what happened just before it went off
async function noteBoot() {
    const bootedAt = Math.round((Date.now() - os.uptime() * 1000) / 1000) * 1000;
    const known = readJson(path.join(STATE_DIR, "activity-boot.json"), {});
    if (known.bootedAt && Math.abs(known.bootedAt - bootedAt) < 120000) return;
    const prevFile = await exists(path.join(STATE_DIR, "previous-boot.log"));
    if ((!prevFile || prevFile.mtimeMs < bootedAt) && os.uptime() < 900) { setTimeout(() => noteBoot().catch(() => {}), 120000); return; }   // update.sh saves it within 5 minutes of startup
    await writeJson(path.join(STATE_DIR, "activity-boot.json"), { bootedAt }).catch(() => {});
    const prev = prevFile && prevFile.mtimeMs >= bootedAt ? (await fsp.readFile(path.join(STATE_DIR, "previous-boot.log"), "utf8").catch(() => "")).trim().split("\n").filter(Boolean) : [];
    const last = prev.length ? prev[prev.length - 1] : "";
    const clean = /reboot|power-?off|shutdown|Shutting down|Stopped target|Reached target.*(Power-Off|Reboot|Shutdown)/i.test(prev.slice(-15).join("\n"));
    activity(clean ? "system" : "warn", "The VM started up" + (prev.length ? (clean ? " (it was shut down or restarted normally)" : ` (it went off without shutting down; last thing logged before: ${last.replace(/\s+/g, " ").slice(0, 200)})`) : ""), bootedAt);
}

// Services: cloudflared (the tunnel), playit (Minecraft's address), AMP
const SERVICES_WATCHED = { cloudflared: "Cloudflare tunnel (cloudflared)", playit: "playit (GN Craft's address)", ampinstmgr: "AMP", chrony: "Clock sync (chrony)" };
const svcState = {};
async function watchServices() {
    for (const [unit, name] of Object.entries(SERVICES_WATCHED)) {
        const s = (await runAny("systemctl", ["is-active", unit])).trim() || "unknown";
        if (s === "unknown" || s === "inactive" && svcState[unit] === undefined) { svcState[unit] = s; continue; }
        if (svcState[unit] !== undefined && svcState[unit] !== s && !(s === "activating" || s === "deactivating")) {
            activity(s === "active" ? "start" : "warn", `${name} is ${s === "active" ? "running again" : s === "failed" ? "failed (stopped with an error)" : "stopped"}`);
        }
        if (!(s === "activating" || s === "deactivating")) svcState[unit] = s;
    }
}

// pm2 programs (this server, the updater, the multiplayer games): restarts and crashes
const pm2State = {};
async function watchPm2() {
    const bin = [path.join(os.homedir(), ".npm-global/bin/pm2"), "/usr/local/bin/pm2", "/usr/bin/pm2"].find(f => fs.existsSync(f)) || "pm2";
    let list; try { list = JSON.parse(await runAny(bin, ["jlist"])); } catch { return; }
    if (!Array.isArray(list)) return;
    for (const p of list) {
        const name = p.name, st = p.pm2_env || {}, status = st.status, restarts = st.restart_time || 0, unstable = st.unstable_restarts || 0;
        if (!name || name === "gn-data" || name === "gn-update") { pm2State[name] = { status, restarts }; continue; }   // gn-data shows as "Server started", gn-update runs and stops every 5 min
        const before = pm2State[name];
        pm2State[name] = { status, restarts };
        if (!before) continue;
        if (restarts > before.restarts) activity(unstable ? "warn" : "system", `${name} restarted${unstable ? " (it keeps crashing)" : ""}`);
        else if (before.status !== status && (status === "online" || status === "stopped" || status === "errored")) activity(status === "online" ? "start" : "warn", `${name} is ${status === "errored" ? "crashed (pm2 gave up restarting it)" : status === "online" ? "running" : "stopped"}`);
    }
}

// AMP instances (GN Craft, GN Proxy...): both whether the instance is on and whether its
// game server inside is running. Uses the AMP login minecraft.sh saved.
const AMP_STATES = { "-1": "unknown", 0: "stopped", 5: "getting ready to start", 7: "being set up", 10: "starting", 20: "running", 30: "restarting", 40: "stopping", 45: "waiting for players to leave before stopping", 50: "sleeping", 60: "waiting", 70: "installing", 75: "updating", 80: "waiting for user info", 100: "failed", 200: "suspended", 250: "being fixed up", 999: "unknown" };
let ampSession = null, ampLoginFailedAt = 0, ampLoginWarned = false;
const ampState = {};
async function ampCall(method, body) {
    const r = await fetch(`http://127.0.0.1:8081/API/${method}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("AMP said " + r.status);
    return r.json();
}
async function watchAmp() {
    const login = (readJson(path.join(STATE_DIR, "minecraft.json"), {}) || {}).amp;
    if (!login || !login.user || !login.pass) return;
    try {
        if (!ampSession) {
            if (Date.now() - ampLoginFailedAt < 30 * 60000) return;
            const r = await ampCall("Core/Login", { username: login.user, password: login.pass, token: "", rememberMe: false });
            if (!r || !r.success || !r.sessionID) {
                ampLoginFailedAt = Date.now();
                if (!ampLoginWarned) { ampLoginWarned = true; activity("warn", "Couldn't sign in to AMP to watch GN Craft and GN Proxy (was the gnadmin password changed?). Trying again every 30 minutes."); }
                return;
            }
            ampSession = r.sessionID; ampLoginWarned = false;
        }
        let r = await ampCall("ADSModule/GetInstances", { SESSIONID: ampSession });
        if (r && r.result !== undefined) r = r.result;
        if (r && (r.Title === "Unauthorized Access" || r.success === false)) { ampSession = null; return; }
        if (!Array.isArray(r)) return;
        for (const target of r) for (const inst of target.AvailableInstances || []) {
            if (!inst || inst.Module === "ADS") continue;
            const id = inst.InstanceID || inst.InstanceName, name = inst.FriendlyName || inst.InstanceName || "an AMP instance";
            const before = ampState[id];
            const now = { on: !!inst.Running, app: inst.AppState == null ? null : Number(inst.AppState) };
            now.onSince = now.on ? (before && before.on ? before.onSince : before ? Date.now() : Date.now() - Math.min(os.uptime() * 1000, 3600000)) : null;
            now.appSince = before && before.app === now.app ? before.appSince : !before && os.uptime() < 1800 ? now.onSince || Date.now() : Date.now();
            now.warned = before && before.app === now.app && before.on === now.on ? before.warned : false;
            ampState[id] = now;
            // On for 3+ minutes (or since the VM started) and its server still isn't running: it didn't start by itself
            if (now.on && now.app === 0 && !now.warned && now.appSince <= now.onSince + 60000 && Date.now() - now.onSince > 3 * 60000) {
                now.warned = true;
                activity("warn", `${name}: the AMP instance is on, but its server isn't running. It didn't start by itself (turn on its auto-start in AMP).`);
            }
            if (!before) continue;
            if (before.on !== now.on) activity(now.on ? "start" : "warn", `${name}: AMP instance ${now.on ? "started" : "stopped"}`);
            if (now.on && before.app !== now.app && now.app != null) {
                const word = AMP_STATES[now.app] || ("state " + now.app);
                if ([20, 0, 100, 50, 30].includes(now.app)) activity(now.app === 20 ? "start" : now.app === 0 || now.app === 50 ? "mc" : "warn", `${name}: server ${word}`);
            }
        }
    } catch (e) { ampSession = null; }
}

// Every hour: what players did in that hour (from the per-minute stats)
let lastSummaryHour = Math.floor(Date.now() / 3600000), promotedAtHour = null;
function hourlySummary() {
    const hour = Math.floor(Date.now() / 3600000);
    if (hour === lastSummaryHour) return;
    const from = lastSummaryHour * 3600000, to = hour * 3600000;
    lastSummaryHour = hour;
    const pts = history.filter(p => p.t >= from && p.t < to);
    if (!pts.length) return;
    const sum = k => pts.reduce((n, p) => n + (p[k] || 0), 0);
    const req = sum("req"), peak = Math.max(0, ...pts.map(p => p.online || 0));
    const promoted = promotedAtHour == null ? null : Math.max(0, liveSavesPromoted - promotedAtHour);
    promotedAtHour = liveSavesPromoted;
    if (!req && !peak) return;
    const ms = req ? Math.round(pts.reduce((n, p) => n + (p.ms || 0) * (p.req || 0), 0) / req) : 0;
    const parts = [`${actNum(req)} requests`, `up to ${peak} ${peak === 1 ? "person" : "people"} online`, `${actNum(sum("plays"))} games started`, `${actNum(sum("saves"))} cloud save uploads`, `${actNum(sum("gh"))} game files served`];
    if (promoted) parts.push(`${promoted} Live Save${promoted === 1 ? "" : "s"} sent to Firebase`);
    if (sum("errors")) parts.push(`${sum("errors")} server errors`);
    parts.push(`${actSize(sum("bytes"))} sent`, `${ms} ms average`);
    const label = new Date(from).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "America/Denver" });
    activity("summary", `Hour from ${label}: ` + parts.join(" · "), to - 1);
}
function actNum(n) { return Number(n || 0).toLocaleString("en-US"); }
function actSize(b) { return b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.round(b / 1e3) + " KB"; }

function startActivityWatchers() {
    const safe = f => () => f().catch(e => log("activity watcher", f.name, e.message));
    setTimeout(safe(noteBoot), 5000);
    setTimeout(() => { safe(watchUpdateLog)(); setInterval(safe(watchUpdateLog), 60000); }, 10000);
    setTimeout(() => { safe(watchSystemLog)(); setInterval(safe(watchSystemLog), 60000); }, 15000);
    setTimeout(() => { safe(watchServices)(); setInterval(safe(watchServices), 60000); }, 20000);
    setTimeout(() => { safe(watchPm2)(); setInterval(safe(watchPm2), 120000); }, 25000);
    setTimeout(() => { safe(watchAmp)(); setInterval(safe(watchAmp), 60000); }, 30000);
    setInterval(hourlySummary, 60000);
}

// ── Status uploads: this server runs the status page's monitor itself ──────
// GitHub was meant to run the status monitor (SCHSwork/Homework- .github/scripts/monitor.mjs)
// every 10 minutes but skipped most runs. So this server runs a signed copy of it
// (status-monitor.mjs) every 10 minutes and uploads the results to the status-data
// branch with the owner's GitHub token (Owner Panel → Server → Status Uploads,
// Firestore serverSecrets/github: a fine-grained token with Contents read/write on
// SCHSwork/Homework- only). GitHub's own run stands down while these keep coming,
// and takes over if this server stops.
const STATUS_REPO = "SCHSwork/Homework-", STATUS_BRANCH = "status-data";
const STATUS_DIR = path.join(STATE_DIR, "status-run");
let statusUp = { configured: false, lastOk: null, lastErr: null, lastErrAt: null, lastRun: null, running: false, commits: 0, warnedAt: 0 };
let ghToken = null, ghTokenAt = 0;
async function loadGhToken() {
    if (!db) return null;
    if (Date.now() - ghTokenAt < 30 * 60000 && ghToken) return ghToken;
    try {
        const d = await db.collection("serverSecrets").doc("github").get();
        const t = d.exists ? String(d.data().token || "") : "";
        ghToken = /^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t) ? t : null;
        ghTokenAt = Date.now();
    } catch (e) { log("github token", e.message); }
    statusUp.configured = !!ghToken;
    return ghToken;
}
async function gh(method, p, body) {
    const r = await fetch("https://api.github.com/repos/" + STATUS_REPO + p, {
        method, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
        headers: { Authorization: "Bearer " + ghToken, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "GN-2.0-Server", ...(body ? { "Content-Type": "application/json" } : {}) }
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(r.status === 401 ? "GitHub didn't accept the token (wrong or expired)" : r.status === 403 || r.status === 404 ? `the token can't ${method === "GET" ? "read" : "write to"} ${STATUS_REPO} (it needs Contents: read and write on that repo)` : `GitHub said ${r.status}: ${j.message || ""}`); e.status = r.status; throw e; }
    return j;
}
async function statusUpload() {
    if (statusUp.running) return;
    if (!await loadGhToken()) return;
    statusUp.running = true; statusUp.lastRun = Date.now();
    try {
        // 1. The status-data branch as it is now
        const ref = await gh("GET", `/git/ref/heads/${STATUS_BRANCH}`);
        const head = ref.object.sha;
        const commit = await gh("GET", `/git/commits/${head}`);
        const tree = await gh("GET", `/git/trees/${commit.tree.sha}`);
        await fsp.rm(STATUS_DIR, { recursive: true, force: true });
        await fsp.mkdir(STATUS_DIR, { recursive: true });
        const before = {};
        for (const f of tree.tree) {
            if (f.type !== "blob" || !/^[\w.-]+\.json$/.test(f.path)) continue;
            const b = await gh("GET", `/git/blobs/${f.sha}`);
            const buf = Buffer.from(b.content || "", b.encoding === "base64" ? "base64" : "utf8");
            await fsp.writeFile(path.join(STATUS_DIR, f.path), buf);
            before[f.path] = buf;
        }
        // 2. The checks (the same script GitHub runs)
        const out = await new Promise(resolve => execFile(process.execPath, [path.join(ROOT, "status-monitor.mjs"), STATUS_DIR], { timeout: 5 * 60000, maxBuffer: 1 << 20, env: { ...process.env, MONITOR_BY: "server" } }, (err, o, e) => resolve(err ? { err: (String(e || "").trim().split("\n").pop() || err.message).slice(0, 200) } : { out: o })));
        if (out.err) throw new Error("the checks failed: " + out.err);
        // 3. Upload whatever changed, as one commit
        const changes = [];
        for (const f of await fsp.readdir(STATUS_DIR)) {
            if (!/^[\w.-]+\.json$/.test(f)) continue;
            const buf = await fsp.readFile(path.join(STATUS_DIR, f));
            if (before[f] && before[f].equals(buf)) continue;
            const blob = await gh("POST", "/git/blobs", { content: buf.toString("base64"), encoding: "base64" });
            changes.push({ path: f, mode: "100644", type: "blob", sha: blob.sha });
        }
        if (changes.length) {
            const t = await gh("POST", "/git/trees", { base_tree: commit.tree.sha, tree: changes });
            const c = await gh("POST", "/git/commits", { message: `Status check ${new Date().toISOString().slice(0, 16)}Z (GN 2.0 Server)`, tree: t.sha, parents: [head], author: { name: "SCHSwork", email: "stggnmath@gmail.com" } });
            // Not forced: if GitHub's backup run saved something in the meantime, skip this one
            await gh("PATCH", `/git/refs/heads/${STATUS_BRANCH}`, { sha: c.sha, force: false });
            statusUp.commits++;
        }
        if (statusUp.lastErr) activity("sync", "Status uploads to GitHub are working again");
        statusUp.lastOk = Date.now(); statusUp.lastErr = null; statusUp.lastErrAt = null;
    } catch (e) {
        statusUp.lastErr = e.message; statusUp.lastErrAt = Date.now();
        if (e.status === 401) ghTokenAt = 0;   // read it again next time, in case a new one was saved
        if (Date.now() - statusUp.warnedAt > 6 * 3600000 && !(e.status === 422)) { statusUp.warnedAt = Date.now(); activity("warn", "Couldn't upload the status check to GitHub: " + e.message); }
        log("status upload", e.message);
    } finally { statusUp.running = false; }
}
app.get("/api/owner/status-upload", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const bad = await authed(req, OWNER_UID);
    if (bad) return res.sendStatus(bad);
    if (req.query.recheck) ghTokenAt = 0;
    await loadGhToken();
    res.json({ configured: statusUp.configured, lastOk: statusUp.lastOk, lastErr: statusUp.lastErr, lastErrAt: statusUp.lastErrAt, lastRun: statusUp.lastRun, running: statusUp.running });
});
app.post("/api/owner/status-upload/run", async (req, res) => {
    const bad = await authed(req, OWNER_UID);
    if (bad) return res.sendStatus(bad);
    ghTokenAt = 0;
    statusUpload().catch(() => {});
    res.json({ started: true });
});
// Every 10 minutes, at 3 past (GitHub's backup is set for 7 past)
function startStatusUploads() {
    const next = () => { const m = 10 * 60000, off = 3 * 60000; return (m - ((Date.now() - off) % m)) % m || m; };
    const tick = () => { statusUpload().catch(() => {}); setTimeout(tick, next()); };
    setTimeout(tick, Math.max(90000, next()));
}

// ── Update right away: when a new commit lands on GitHub (SCHSwork/math main),
// run the updater now instead of waiting for its 5-minute timer. git ls-remote
// is one tiny request and isn't rate limited or cached. If the updater is
// already running, wait for it and try again on the next check.
let seenCommit = null, pendingUpdate = false;
async function watchCommits() {
    const out = (await runAny("git", ["ls-remote", "https://github.com/SCHSwork/math", "refs/heads/main"])).slice(0, 40);
    if (!/^[0-9a-f]{40}$/.test(out)) return;
    if (seenCommit && out !== seenCommit) pendingUpdate = true;
    seenCommit = out;
    if (!pendingUpdate) return;
    let busy = false;
    try { busy = JSON.parse(await runAny("pm2", ["jlist"]) || "[]").some(p => p.name === "gn-update" && p.pm2_env && p.pm2_env.status === "online"); } catch {}
    if (busy) return;
    pendingUpdate = false;
    log("update", "new commit " + out.slice(0, 7) + ", updating now");
    await runAny("pm2", ["restart", "gn-update"]);
}
setTimeout(() => { watchCommits(); setInterval(watchCommits, 30000); }, 15000);

// ── GN Craft sign-in for browser (Eaglercraft) players ──────────────────────
// The GN Craft page (play/gncraft) asks for a one-time join pass with the
// player's GN 2.0 sign-in; the pass rides in the WebSocket address
// (wss://eagler.learnresearch.org/?t=PASS). The GNCraftLogin plugin on GN Proxy
// redeems it here (from this machine only, with a shared key) and lets the
// player in under their GN 2.0 username with a fixed UUID per account.
const MC_KEY_FILE = path.join(STATE_DIR, "mc-login.key");
let mcLoginKey = "";
try { mcLoginKey = require("fs").readFileSync(MC_KEY_FILE, "utf8").trim(); } catch {}
if (!/^[a-f0-9]{48}$/.test(mcLoginKey)) {
    mcLoginKey = crypto.randomBytes(24).toString("hex");
    try { require("fs").writeFileSync(MC_KEY_FILE, mcLoginKey, { mode: 0o600 }); } catch {}
}
// GN Proxy's sign-in plugin reads the key from its own folder (owned by AMP)
async function syncMcKey() {
    const dirs = (await runAny("sudo", ["-n", "find", "/home/amp/.ampdata/instances", "-maxdepth", "4", "-path", "*GNProxy*", "-name", "velocity.toml"])).trim().split("\n").filter(Boolean).map(f => path.dirname(f));
    for (const d of dirs) {
        const k = path.join(d, "plugins", "gncraftlogin", "key.txt");
        if ((await runAny("sudo", ["-n", "cat", k])).trim() === mcLoginKey) continue;
        await runAny("sudo", ["-n", "mkdir", "-p", path.dirname(k)]);
        await runAny("sudo", ["-n", "cp", MC_KEY_FILE, k]);
        await runAny("sudo", ["-n", "chown", "-R", "amp:amp", path.dirname(k)]);
        await runAny("sudo", ["-n", "chmod", "600", k]);
    }
}
setTimeout(() => { syncMcKey().catch(() => {}); setInterval(() => syncMcKey().catch(() => {}), 10 * 60000); }, 10000);
const mcTickets = new Map();   // pass -> { uid, name, at }
const mcName = n => { let s = String(n || "").replace(/[^A-Za-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 16); return s.length >= 3 ? s : ""; };
async function gnUsername(uid) {
    // The same rules as the site (js/accounts.js currentUsername): old accounts
    // sign in as <name>@gnmath.local; newer ones keep it in displayName,
    // checked against the usernames/<name> claim; else their profile.
    const u = await admin.auth().getUser(uid);
    if (u.email && u.email.endsWith("@gnmath.local")) return u.email.split("@")[0];
    const tries = [String(u.displayName || "").trim().toLowerCase()];
    if (db) { try { const p = await db.collection("profiles").doc(uid).get(); if (p.exists && p.data().username) tries.push(String(p.data().username).toLowerCase()); } catch {} }
    for (const n of tries) {
        if (!/^[a-z0-9_]{3,20}$/.test(n) || !db) continue;
        try { const d = await db.collection("usernames").doc(n).get(); if (d.exists && d.data().uid === uid) return n; } catch {}
    }
    return "";
}
app.post("/api/mc/ticket", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    const t = m && await verifyToken(m[1]);
    if (!t) return res.status(401).json({ error: "Sign in to GN 2.0 first." });
    let name = "";
    try { name = mcName(await gnUsername(t.uid)); } catch (e) { log("mc ticket", e.message); }
    if (!name) return res.status(409).json({ error: "Your GN 2.0 account needs a username (3 or more letters or numbers) to play GN Craft." });
    for (const [k, v] of mcTickets) if (Date.now() - v.at > 60 * 60000) mcTickets.delete(k);
    const pass = crypto.randomBytes(18).toString("base64url");
    mcTickets.set(pass, { uid: t.uid, name, at: Date.now() });
    res.json({ pass, name, server: "wss://eagler.learnresearch.org/?t=" + pass });
});
app.get("/api/mc/redeem", (req, res) => {
    res.set("Cache-Control", "no-store");
    // Only GN Proxy on this machine: no Cloudflare headers, local address, right key
    const local = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || "");
    if (!local || req.get("cf-connecting-ip") || req.get("cf-ray") || req.query.k !== mcLoginKey) return res.sendStatus(403);
    const v = mcTickets.get(String(req.query.t || ""));
    if (!v || Date.now() - v.at > 60 * 60000) return res.json({ ok: false });
    // A pass works for an hour (the game may sit in the menu, or reconnect), but only for one account
    // Browser players' UUIDs all start with 6e637261 ("ncra") so GN Craft can tell
    // them apart (the GNCraftBrowser plugin there exempts them from Grim)
    const uuid = "6e637261" + crypto.createHash("md5").update("GNCraft:" + v.uid).digest("hex").slice(8);
    res.json({ ok: true, name: v.name, uuid: uuid.slice(0, 8) + "-" + uuid.slice(8, 12) + "-" + uuid.slice(12, 16) + "-" + uuid.slice(16, 20) + "-" + uuid.slice(20) });
});

// ── Minecraft setup runs: is minecraft.sh running, when did it last finish ──
// Read from state/minecraft.log. Only short, non-secret lines are kept as notes
// (what was added/changed), so this can go in the public /api/status too.
function mcSetupSummary() {
    let text = "";
    try { text = require("fs").readFileSync(path.join(STATE_DIR, "minecraft.log"), "utf8"); } catch { return null; }
    const lines = text.split("\n");
    let start = -1;
    for (let i = lines.length - 1; i >= 0; i--) if (lines[i].includes("== Minecraft setup starting")) { start = i; break; }
    if (start < 0) return null;
    const t = l => { const m = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) /.exec(l); return m ? new Date(m[1].replace(" ", "T")).getTime() : null; };
    const run = lines.slice(start);
    const fin = run.find(l => l.includes("== Minecraft setup finished"));
    const startedAt = t(lines[start]), finishedAt = fin ? t(fin) : null;
    const notes = run.filter(l => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d (GN Proxy|GN Craft|added |couldn't|Geyser|playitd has)/.test(l))
        .map(l => l.slice(20).slice(0, 140)).slice(-12);
    const running = !finishedAt && startedAt && Date.now() - startedAt < 35 * 60000;
    return { running: !!running, startedAt, finishedAt, notes };
}
let mcSetup = mcSetupSummary();
setInterval(() => {
    const n = mcSetupSummary();
    if (n && n.finishedAt && (!mcSetup || mcSetup.finishedAt !== n.finishedAt)) {
        event("mc", "Minecraft setup finished" + (n.notes.length ? ": " + n.notes.slice(-4).join(" · ") : ""));
    }
    mcSetup = n;
}, 20000);

// ── GN Craft (the Minecraft server in AMP): is it up, who's on ──────────────
// Asks the Minecraft server on this machine the same "server list ping" the game
// uses for its server list, every 30 seconds. Shown on the status pages
// (/api/minecraft and mcServer in /api/status). Player names are shown, nothing else.
const net = require("net");
const MC_HOST = "127.0.0.1", MC_PORT = 25565, MC_ADDRESS = "mc.learnresearch.org";
let mcServer = { online: false, checkedAt: 0 };
let mcUpSince = null;
function mcPing(host = MC_HOST, port = MC_PORT, timeout = 4000) {
    return new Promise(resolve => {
        const t0 = Date.now(), sock = net.connect(port, host);
        let buf = Buffer.alloc(0), done = false;
        const finish = r => { if (done) return; done = true; sock.destroy(); resolve(r); };
        const varint = n => { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); };
        const packet = body => Buffer.concat([varint(body.length), body]);
        const readVarint = (b, i) => { let n = 0, s = 0, c; do { if (i >= b.length) return null; c = b[i++]; n |= (c & 0x7f) << s; s += 7; } while (c & 0x80); return [n, i]; };
        sock.setTimeout(timeout, () => finish({ online: false, error: "timeout" }));
        sock.on("error", e => finish({ online: false, error: e.code || e.message }));
        sock.on("connect", () => {
            const addr = Buffer.from(host, "utf8"), p = Buffer.alloc(2); p.writeUInt16BE(port);
            sock.write(packet(Buffer.concat([varint(0), varint(767), varint(addr.length), addr, p, varint(1)])));
            sock.write(packet(varint(0)));
        });
        sock.on("data", d => {
            buf = Buffer.concat([buf, d]);
            const a = readVarint(buf, 0); if (!a) return;
            const [len, i] = a; if (buf.length < i + len) return;
            const b = readVarint(buf, i); if (!b) return;
            const c = readVarint(buf, b[1]); if (!c) return;
            try {
                const j = JSON.parse(buf.slice(c[1], c[1] + c[0]).toString("utf8"));
                const motd = typeof j.description === "string" ? j.description : [j.description?.text, ...(j.description?.extra || []).map(x => x.text || "")].join("");
                finish({ online: true, ms: Date.now() - t0, players: j.players?.online ?? 0, max: j.players?.max ?? 0,
                    names: (j.players?.sample || []).map(x => String(x.name).slice(0, 20)).filter(n => /^[\w.\-*]{1,20}$/.test(n)).slice(0, 20),
                    version: String(j.version?.name || "").slice(0, 40), motd: motd.replace(/§./g, "").slice(0, 100) });
            } catch (e) { finish({ online: false, error: "bad reply" }); }
        });
    });
}
async function checkMc() {
    const r = await mcPing();
    if (r.online && !mcServer.online) mcUpSince = Date.now();
    if (!r.online) mcUpSince = null;
    if (mcServer.checkedAt && r.online !== mcServer.online) event(r.online ? "start" : "warn", r.online ? "GN Craft (Minecraft) is up" : "GN Craft (Minecraft) stopped answering");
    mcServer = { ...r, address: MC_ADDRESS, upSince: mcUpSince, checkedAt: Date.now() };
}
checkMc(); setInterval(checkMc, 30000);
app.get("/api/minecraft", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.status(mcServer.online ? 200 : 503).json(mcServer);
});

// ── Geyser ← playit NetherNet settings (owner pastes them in the Owner Panel) ─
// Bedrock 26.60+ joins over NetherNet, which goes through playit's signaling
// service. playit's tunnel page gives a Geyser config block with a private
// token; the owner pastes it into Owner Panel → Minecraft Server, which stores
// it write-only in Firestore serverSecrets/playit-nxs. Here it's merged into
// every Geyser config on this PC (only the keys in the pasted block change).
// Restart GN Craft in AMP afterwards so Geyser picks it up.
const GEYSER_FILE = path.join(STATE_DIR, "geyser-nxs.json");
let geyserNxs = readJson(GEYSER_FILE, { hash: null, appliedAt: null, error: null, files: 0 });
let yamlLib = null;
async function applyGeyserNxs() {
    if (!db) return;
    let cfg;
    try { const d = await db.collection("serverSecrets").doc("playit-nxs").get(); cfg = d.exists ? String(d.data().config || "") : ""; }
    catch (e) { return; }
    if (!cfg) return;
    // Every Geyser config on the machine: Paper (Geyser-Spigot) and Velocity (Geyser-Velocity)
    const files = (await runAny("sudo", ["-n", "find", "/home/amp/.ampdata/instances", "(", "-path", "*/plugins/Geyser-Spigot/config.yml", "-o", "-path", "*/plugins/Geyser-Velocity/config.yml", "-o", "-path", "*/plugins/geyser/config.yml", ")"])).trim().split("\n").filter(Boolean).sort();
    const hash = crypto.createHash("sha256").update(cfg + "\n" + files.join("\n")).digest("hex").slice(0, 16);
    if (geyserNxs.hash === hash && !geyserNxs.error) return;
    try {
        yamlLib ||= require("yaml");
        const want = yamlLib.parse(cfg);
        if (!want || typeof want !== "object" || !want.bedrock) throw new Error("the pasted text has no bedrock: section");
        if (!files.length) throw new Error("no Geyser config found (start GN Craft once first)");
        for (const f of files) {
            const text = await runAny("sudo", ["-n", "cat", f]);
            const doc = yamlLib.parseDocument(text);
            const setLeaves = (obj, at) => {
                for (const [k, v] of Object.entries(obj)) {
                    if (v && typeof v === "object" && !Array.isArray(v)) setLeaves(v, [...at, k]);
                    else doc.setIn([...at, k], v);
                }
            };
            setLeaves(want, []);
            const tmp = path.join(os.tmpdir(), "geyser-config-" + Date.now() + ".yml");
            await fsp.writeFile(tmp, doc.toString(), { mode: 0o600 });
            await runAny("sudo", ["-n", "cp", f, f + ".before-playit"]);
            await runAny("sudo", ["-n", "cp", tmp, f]);
            await runAny("sudo", ["-n", "chown", "amp:amp", f]);
            await fsp.unlink(tmp).catch(() => {});
        }
        geyserNxs = { hash, appliedAt: Date.now(), error: null, files: files.length };
        event("mc", "Geyser set up for playit's NetherNet tunnel (" + files.map(f => f.split("/")[5]).join(", ") + "): restart those in AMP to use it");
    } catch (e) {
        geyserNxs = { hash, appliedAt: null, error: e.message, files: 0 };
        log("geyser nxs", e.message);
    }
    await writeJson(GEYSER_FILE, geyserNxs).catch(() => {});
}
setTimeout(applyGeyserNxs, 20000); setInterval(applyGeyserNxs, 60000);

// ── Play counts ─────────────────────────────────────────────────────────────
const PLAYS_FILE = path.join(STATE_DIR, "plays.json");
const plays = readJson(PLAYS_FILE, {});           // { "2026-11-20": { "123": 4 } }
const recent = new Map();                          // v|id -> time
let playsDirty = false;
const today = () => new Date().toISOString().slice(0, 10);
app.post("/api/play", express.text({ type: "*/*", limit: "2kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}"); } catch { return res.sendStatus(400); }
    const id = String(b.id || "").slice(0, 40), v = String(b.v || "").slice(0, 40);
    if (!/^[\w.-]+$/.test(id)) return res.sendStatus(400);
    markTrusted(req);
    const key = v + "|" + id, now = Date.now();
    if (v && now - (recent.get(key) || 0) < 30 * 60 * 1000) return res.sendStatus(204);
    if (v) recent.set(key, now);
    const d = (plays[today()] = plays[today()] || {});
    d[id] = (d[id] || 0) + 1;
    playsDirty = true;
    res.sendStatus(204);
});
app.get("/api/plays", (req, res) => {
    const days = { day: 1, week: 7, month: 30, year: 365 }[req.query.period] || 7;
    const from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10), out = {};
    for (const [day, m] of Object.entries(plays)) if (day >= from) for (const [id, n] of Object.entries(m)) out[id] = (out[id] || 0) + n;
    res.set("Cache-Control", "public, max-age=300");
    res.json(out);
});
setInterval(() => {
    if (playsDirty) { playsDirty = false; writeJson(PLAYS_FILE, plays).catch(e => log("plays save failed", e.message)); }
    const cut = Date.now() - 30 * 60 * 1000;
    for (const [k, t] of recent) if (t < cut) recent.delete(k);
    const old = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
    for (const day of Object.keys(plays)) if (day < old) delete plays[day];
}, 60000);

// ── Cloud saves ─────────────────────────────────────────────────────────────
const UID_RE = /^[A-Za-z0-9]{1,128}$/, NAME_RE = /^[A-Za-z0-9_-]{1,120}$/, KINDS = new Set(["chunks", "blobs"]);
const usage = new Map();                           // uid -> bytes
const refused = {};                                // uid -> last refused write (for /api/status)
const dirtyUids = new Set(readJson(path.join(STATE_DIR, "dirty.json"), []));
const saveDirtyUids = () => writeJson(path.join(STATE_DIR, "dirty.json"), [...dirtyUids]).catch(() => {});
async function uidBytes(uid) {
    // Save Rewind's snapshots don't count toward the limit (they're trimmed by age)
    const rw = path.sep + "rewind" + path.sep;
    if (!usage.has(uid)) usage.set(uid, (await walk(path.join(SAVES_DIR, uid))).filter(x => !x.f.includes(rw)).reduce((n, x) => n + x.size, 0));
    return usage.get(uid);
}
// Firebase sign-in tokens say when they were issued. A VM's clock drifts, and
// one even a minute behind would see fresh tokens as "issued in the future"
// and turn them down, so if Firebase's own check fails, the token is checked
// again against Google's keys allowing 5 minutes of clock difference.
let joseLib = null;
const joseLoad = () => joseLib || (joseLib = import("jose").then(j => ({ j, keys: j.createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")) })).catch(() => null));
let authError = null;   // the last reason a sign-in was turned down (for /api/status)
async function verifyToken(token) {
    try { return await admin.auth().verifyIdToken(token); }
    catch (e) {
        const L = await joseLoad();
        if (L) {
            try {
                const { payload } = await L.j.jwtVerify(token, L.keys, { issuer: `https://securetoken.google.com/${PROJECT_ID}`, audience: PROJECT_ID, clockTolerance: 300 });
                if (payload.sub) return { uid: payload.sub };
            } catch (e2) { authError = { at: Date.now(), msg: String(e2.message || e2).slice(0, 200) }; return null; }
        }
        authError = { at: Date.now(), msg: String(e.message || e).slice(0, 200) };
        return null;
    }
}
async function authed(req, uid) {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    if (!m) return 401;
    const t = await verifyToken(m[1]);
    if (!t) return 401;
    return t.uid === uid ? 0 : 403;
}
// ── Live Save: the newest progress while someone plays (js/live-save.js) ────
// One file per player, replaced every time: saves/<uid>/live.json
// { main (packed save), blobs, hash, sum, size, sid, at }. The game data it
// points at is stored as normal blobs parts. promoteLive() below turns it into
// a normal cloud save in Firebase when the player goes offline.
const pendingLive = new Set();

// ── Save Rewind: an hourly snapshot of each player's Live Save, kept 48 hours ─
// saves/<uid>/rewind/<time>.json (same shape as live.json) plus index.json
// [{ at, sum, size }]. Players pick one in Account → Earlier cloud saves to go
// back to it (when a game breaks or wipes its own save). The game data the
// snapshots point at is kept here even after newer saves stop using it.
const REWIND_EVERY_MS = 60 * 60000, REWIND_KEEP_MS = 48 * 3600000;
// Players who bought longer Save Rewind in Gamble Zone keep 7 days (casino.js)
let casinoApi = null;
const rewindKeep = uid => Math.max(REWIND_KEEP_MS, (casinoApi && casinoApi.rewindKeepMs && casinoApi.rewindKeepMs(uid)) || 0);
const rewindBlobCache = new Map();   // uid -> Set of blob part names snapshots need
async function rewindIndex(uid) { return readJson(path.join(SAVES_DIR, uid, "rewind", "index.json"), []); }
async function rewindSnapshot(uid, live, body) {
    const dir = path.join(SAVES_DIR, uid, "rewind");
    let index = (await rewindIndex(uid)).filter(x => Date.now() - x.at < rewindKeep(uid));
    for (const f of await fsp.readdir(dir).catch(() => [])) {
        const at = Number(f.replace(/\.json$/, ""));
        if (/^\d+\.json$/.test(f) && !index.some(x => x.at === at)) await fsp.unlink(path.join(dir, f)).catch(() => {});
    }
    const last = index.length ? index[index.length - 1].at : 0;
    if (live.at - last >= REWIND_EVERY_MS) {
        await writeAtomic(path.join(dir, live.at + ".json"), body);
        index.push({ at: live.at, sum: live.sum || null, size: live.size || 0, blobs: (live.blobs || []).map(b => [b.id, b.n]) });
    }
    await writeAtomic(path.join(dir, "index.json"), JSON.stringify(index));
    rewindBlobCache.delete(uid);
}
async function rewindBlobs(uid) {
    if (!rewindBlobCache.has(uid)) {
        const need = new Set();
        for (const x of await rewindIndex(uid)) for (const [id, n] of x.blobs || []) for (let j = 0; j < (n || 1); j++) need.add(`${id}_${j}`);
        rewindBlobCache.set(uid, need);
    }
    return rewindBlobCache.get(uid);
}
app.get(/^\/api\/saves\/([A-Za-z0-9]{1,128})\/rewind(?:\/(\d{10,16}))?$/, async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
        const uid = req.params[0], at = req.params[1];
        const bad = await authed(req, uid);
        if (bad) return res.sendStatus(bad);
        if (!at) return res.json((await rewindIndex(uid)).filter(x => Date.now() - x.at < rewindKeep(uid)).map(({ at, sum, size }) => ({ at, sum, size })).reverse());
        const file = path.join(SAVES_DIR, uid, "rewind", at + ".json");
        if (!(await exists(file))) return res.sendStatus(404);
        res.type("application/json").send(await fsp.readFile(file, "utf8"));
    } catch (e) { log("rewind error", e.message); res.sendStatus(500); }
});
app.all(/^\/api\/saves\/([A-Za-z0-9]{1,128})\/live$/, express.text({ type: "*/*", limit: "30mb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
        const uid = req.params[0];
        const bad = await authed(req, uid);
        if (bad) return res.sendStatus(bad);
        const file = path.join(SAVES_DIR, uid, "live.json");
        if (req.method === "GET") { const st = await exists(file); if (!st) return res.sendStatus(404); return res.type("application/json").send(await fsp.readFile(file, "utf8")); }
        if (req.method === "DELETE") { await fsp.unlink(file).catch(() => {}); return res.sendStatus(200); }
        if (req.method !== "PUT") return res.sendStatus(405);
        let b; try { b = JSON.parse(req.body || ""); } catch { return res.sendStatus(400); }
        if (!b || typeof b.main !== "string" || !b.main || !Array.isArray(b.blobs) || typeof b.hash !== "string") return res.sendStatus(400);
        const live = { main: b.main, blobs: b.blobs.filter(x => x && /^[A-Za-z0-9_-]{1,64}$/.test(String(x.id))).map(x => ({ id: String(x.id), n: Math.max(1, x.n | 0) })),
            hash: b.hash.slice(0, 64), sum: b.sum && typeof b.sum === "object" ? b.sum : null, size: Number(b.size) || b.main.length,
            sid: ID20.test(String(b.sid || "")) ? String(b.sid) : "", base: /^[A-Za-z0-9]{1,40}$/.test(String(b.base || "")) ? String(b.base) : "", at: Date.now() };
        const old = await exists(file);
        const body = JSON.stringify(live);
        const now = await uidBytes(uid) - (old ? old.size : 0) + Buffer.byteLength(body);
        if (now > SAVE_QUOTA) return res.sendStatus(413);
        await writeAtomic(file, body);
        usage.set(uid, now);
        rewindSnapshot(uid, live, body).catch(e => log("rewind snapshot", e.message));
        pendingLive.add(uid);
        dirtyUids.add(uid); saveDirtyUids();
        liveSavesToday++;
        res.sendStatus(200);
    } catch (e) { log("live save error", e.message); res.sendStatus(500); }
});
// Counted per day, kept on disk so restarts (every update) don't reset it
const LIVE_COUNT_FILE = path.join(STATE_DIR, "live-saves.json");
const liveCount0 = readJson(LIVE_COUNT_FILE, {});
let liveSavesDay = today();
let liveSavesToday = liveCount0.day === liveSavesDay ? liveCount0.n || 0 : 0;
let liveSavesPromoted = liveCount0.day === liveSavesDay ? liveCount0.promoted || 0 : 0;
setInterval(() => {
    if (today() !== liveSavesDay) { liveSavesDay = today(); liveSavesToday = 0; liveSavesPromoted = 0; }
    writeJson(LIVE_COUNT_FILE, { day: liveSavesDay, n: liveSavesToday, promoted: liveSavesPromoted }).catch(() => {});
}, 60000);

app.use("/api/saves", express.text({ type: "*/*", limit: "1100kb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
        const parts = req.path.split("/").filter(Boolean);
        const [uid, kind, name] = parts;
        if (!uid || !UID_RE.test(uid)) return res.sendStatus(400);
        const bad = await authed(req, uid);
        if (bad) return res.sendStatus(bad);
        if (parts.length === 1) {                      // the whole account
            if (req.method !== "DELETE") return res.sendStatus(405);
            await fsp.rm(path.join(SAVES_DIR, uid), { recursive: true, force: true });
            usage.delete(uid);
            return res.sendStatus(200);
        }
        if (parts.length !== 3 || !KINDS.has(kind) || !NAME_RE.test(name)) return res.sendStatus(400);
        const file = path.join(SAVES_DIR, uid, kind, name);
        if (req.method === "GET" || req.method === "HEAD") {
            const st = await exists(file);
            if (!st) return res.sendStatus(404);
            if (req.method === "HEAD") return res.set("Content-Length", String(st.size)).status(200).end();
            res.type("text/plain");
            return res.send(await fsp.readFile(file, "utf8"));
        }
        if (req.method === "PUT") {
            const body = typeof req.body === "string" ? req.body : "";
            if (!body) return res.sendStatus(400);
            const old = await exists(file);
            const now = await uidBytes(uid) - (old ? old.size : 0) + Buffer.byteLength(body);
            if (now > SAVE_QUOTA) { refused[uid] = { at: Date.now(), why: "full", bytes: now }; return res.sendStatus(413); }
            await writeAtomic(file, body);
            usage.set(uid, now);
            dirtyUids.add(uid); saveDirtyUids();
            return res.sendStatus(200);
        }
        if (req.method === "DELETE") {
            const old = await exists(file);
            if (!old) return res.sendStatus(404);
            // Still needed by a Save Rewind snapshot: keep it here (Firebase's copy can go)
            if (kind === "blobs" && (await rewindBlobs(uid)).has(name)) return res.sendStatus(200);
            await fsp.unlink(file);
            usage.set(uid, Math.max(0, (await uidBytes(uid)) - old.size));
            return res.sendStatus(200);
        }
        res.sendStatus(405);
    } catch (e) {
        log("saves error", e.message);
        res.sendStatus(500);
    }
});


// ── Bot check: cloud networks (GET /api/net) and the trap link (POST /api/trap) ─
// Most bots run on cloud servers (AWS, Google Cloud, Azure, Hetzner...), and
// players are at school or home, never on one. The page asks /api/net once in a
// while; a cloud network gets the bot page. Some school web filters send traffic
// out through a cloud, so a network where someone played a game in the last 30
// days (counted per /24) is trusted and never sent to the bot page.
// The network list is the free iptoasn.com table, downloaded weekly. Only the
// ranges that belong to hosting companies are kept in memory.
const ASN_FILE = path.join(STATE_DIR, "ip2asn-v4.tsv.gz");
const TRUSTED_FILE = path.join(STATE_DIR, "trusted-nets.json");
const BOTS_FILE = path.join(STATE_DIR, "bots.json");
const CLOUD_ASNS = new Set([16509, 14618, 8987, 15169, 396982, 19527, 8075, 8068, 14061, 24940, 213230, 16276, 63949, 20473,
    31898, 45102, 132203, 51167, 12876, 60781, 28753, 9009, 47583, 136907, 36352, 212238, 21859, 8560, 54290, 8100, 40676,
    197540, 62567, 202425, 399629, 46664, 53667, 35916, 49981, 206264, 210644, 62240, 395954, 29802, 32244, 55286, 141995]);
const CLOUD_NAMES = /AMAZON|GOOGLE-CLOUD|MICROSOFT-CORP|DIGITALOCEAN|HETZNER|\bOVH|LINODE|VULTR|CHOOPA|ORACLE-|ALIBABA|TENCENT|CONTABO|SCALEWAY|LEASEWEB|\bM247|HOSTINGER|COLOCROSSING|DATACAMP|ZENLAYER|HUAWEI-CLOUD|IONOS|HOSTWINDS|QUADRANET|PSYCHZ|NETCUP|SERVERS-COM|DATAPACKET|GCORE|G-CORE|CDN77|BUYVM|FRANTECH|RACKNERD|WORLDSTREAM|HOSTHATCH|LIQUIDWEB|HIVELOCITY|KAMATERA|UPCLOUD|HOSTROYALE|TERASWITCH|CLOUDZY|PONYNET|ALEXHOST|AEZA|STARK-INDUSTRIES|SPARKLAYER|SHOCK-1|IPXO/i;
const NOT_CLOUD = /CLOUDFLARE|AKAMAI-AS|AKAMAI-ASN|FASTLY|ZSCALER|APPLE|NETSKOPE|IBOSS|LIGHTSPEED|SECURLY|GOGUARDIAN|CONTENTKEEPER|BLOCKSI|FORTINET|PALO-ALTO|CISCO/i;
let cloudStarts = new Uint32Array(0), cloudEnds = new Uint32Array(0), cloudOrg = [];
const trustedNets = readJson(TRUSTED_FILE, {});   // "a.b.c" (/24) -> last time someone played there
const bots = readJson(BOTS_FILE, {});             // day -> { checks, cloud, sent, trusted, trap }
let trustedDirty = false, botsDirty = false;
const ipNum = ip => { const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip || ""); return m ? ((+m[1] << 24) >>> 0) + (+m[2] << 16) + (+m[3] << 8) + +m[4] : -1; };
const net24 = ip => /^\d+\.\d+\.\d+\.\d+$/.test(ip || "") ? ip.split(".").slice(0, 3).join(".") : "";
const clientIp = req => String(req.get("cf-connecting-ip") || req.ip || "").replace(/^::ffff:/, "");
function botCount(k) { const d = (bots[today()] = bots[today()] || {}); d[k] = (d[k] || 0) + 1; botsDirty = true; }
function markTrusted(req) {
    const n = net24(clientIp(req));
    if (!n) return;
    const now = Date.now();
    if (now - (trustedNets[n] || 0) > 3600000) { trustedNets[n] = now; trustedDirty = true; }
}
function cloudOf(ip) {
    const x = ipNum(ip);
    if (x < 0 || !cloudStarts.length) return null;
    let lo = 0, hi = cloudStarts.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cloudStarts[mid] > x) hi = mid - 1;
        else if (cloudEnds[mid] < x) lo = mid + 1;
        else return cloudOrg[mid];
    }
    return null;
}
async function loadCloudRanges() {
    try {
        const st = await exists(ASN_FILE);
        if (!st || Date.now() - st.mtimeMs > 7 * 86400000) {
            const r = await fetch("https://iptoasn.com/data/ip2asn-v4.tsv.gz", { signal: AbortSignal.timeout(120000) });
            if (!r.ok) throw new Error("download " + r.status);
            await writeAtomic(ASN_FILE, Buffer.from(await r.arrayBuffer()));
        }
        const text = zlib.gunzipSync(await fsp.readFile(ASN_FILE)).toString("utf8");
        const s = [], e = [], o = [];
        for (const line of text.split("\n")) {
            const f = line.split("\t");
            if (f.length < 5) continue;
            const asn = +f[2], name = f[4];
            if (!asn || NOT_CLOUD.test(name) || !(CLOUD_ASNS.has(asn) || CLOUD_NAMES.test(name))) continue;
            s.push(ipNum(f[0])); e.push(ipNum(f[1])); o.push(`AS${asn} ${name}`.slice(0, 60));
        }
        const idx = s.map((_, i) => i).sort((a, b) => s[a] - s[b]);
        cloudStarts = Uint32Array.from(idx.map(i => s[i])); cloudEnds = Uint32Array.from(idx.map(i => e[i])); cloudOrg = idx.map(i => o[i]);
        log("cloud network ranges loaded:", cloudStarts.length);
    } catch (err) { log("cloud network list", err.message); }
}
setTimeout(() => { loadCloudRanges(); setInterval(loadCloudRanges, 86400000); }, 20000);
setInterval(() => {
    const cut = Date.now() - 30 * 86400000;
    for (const [k, t] of Object.entries(trustedNets)) if (t < cut) { delete trustedNets[k]; trustedDirty = true; }
    for (const d of Object.keys(bots)) if (d < new Date(cut).toISOString().slice(0, 10)) { delete bots[d]; botsDirty = true; }
    if (trustedDirty) { trustedDirty = false; writeJson(TRUSTED_FILE, trustedNets).catch(() => {}); }
    if (botsDirty) { botsDirty = false; writeJson(BOTS_FILE, bots).catch(() => {}); }
}, 5 * 60000);
app.get("/api/net", (req, res) => {
    res.set("Cache-Control", "no-store");
    const ip = clientIp(req), org = cloudOf(ip), trusted = !!trustedNets[net24(ip)];
    if (ipAllowed(req, 600)) { botCount("checks"); if (org) { botCount("cloud"); botCount(trusted ? "trusted" : "sent"); } }
    res.json({ dc: !!org, org: org || "", trusted });
});
app.post("/api/trap", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (ipAllowed(req, 100)) botCount("trap");
    res.sendStatus(204);
});
app.get("/api/bots", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ days: bots, cloudRanges: cloudStarts.length, trustedNetworks: Object.keys(trustedNets).length });
});

// ── Online now, "N playing", Top 10 (takes over Firestore presence) ─────────
// Each open copy of the site says "still here" (and which game is open) every
// couple of minutes: POST /api/presence. That used to be a Firestore write per
// browser; now it's in memory here. Every few minutes the server adds them up
// (plus anyone still using Firestore because they can't reach this server) and
// writes ONE summary to Firestore live/now and the week's Top 10 counts, the
// same documents as before, so everything that reads them keeps working.
const ONLINE_MS = 5 * 60000, LIST_MS = 10 * 60000, ROUND_MS = 4 * 60000;
const presence = new Map();                      // id -> { t, s, g, u }
const VISITORS_FILE = path.join(STATE_DIR, "visitors.json");
const visitors = readJson(VISITORS_FILE, {});    // id -> [firstSeen, lastSeen, inFirestore: 1 | 0 | -1 unknown]
let visitorsDirty = false;
const ID20 = /^[A-Za-z0-9]{20}$/;
app.post("/api/presence", express.text({ type: "*/*", limit: "4kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}"); } catch { return res.sendStatus(400); }
    const id = String(b.id || "");
    if (!ID20.test(id)) return res.sendStatus(400);
    const g = /^\d{1,7}$/.test(String(b.g || "")) ? String(b.g) : "";
    const site = /^[a-z0-9]{1,10}$/.test(String(b.s || "")) ? String(b.s) : "gn2";
    let u = null;
    if (b.u && typeof b.u === "object") {
        const day = Object.keys(b.u)[0];
        const v = b.u[day] || {};
        if (/^[\w-]{1,12}$/.test(day || "")) u = { day, r: Math.min(100000, Math.max(0, v.r | 0)), w: Math.min(100000, Math.max(0, v.w | 0)) };
        // Today's count per browser, kept for the whole day (with what it was for)
        if (u && day === fbDay()) {
            const by = {};
            if (v.by && typeof v.by === "object") for (const [k, x] of Object.entries(v.by).slice(0, 40)) {
                if (/^[\w:-]{1,24}$/.test(k) && Array.isArray(x)) by[k] = [Math.min(100000, Math.max(0, x[0] | 0)), Math.min(100000, Math.max(0, x[1] | 0))];
            }
            const t = fbUseToday();
            if (Object.keys(t.browsers).length < 20000 || t.browsers[id]) { t.browsers[id] = { r: u.r, w: u.w, by }; fbUseDirty = true; }
        }
    }
    const now = Date.now();
    if (g) markTrusted(req);   // someone playing a game: a real network (bot check)
    presence.set(id, { t: now, s: site, g, u });
    if (g && b.a === 1) earnPlayMinute(id, now);
    const v = visitors[id];
    if (v) v[1] = now; else visitors[id] = [now, now, -1];
    visitorsDirty = true;
    res.json({ ok: true });
});
// ── Tokens for playing (casino.js earn.play) ────────────────────────────────
// A signed-in tab with a game open, the tab in front and in use (a: 1), says
// "still here" every 2 minutes; the minutes between two such check-ins in a row
// are paid (up to 5 at a time, so a long gap pays nothing extra). Per account,
// so several tabs don't pay more.
const playPaid = new Map();                       // uid -> time paid up to
function earnPlayMinute(sid, now) {
    const uid = sidUid.get(sid);
    if (!uid || !casinoApi || !casinoApi.earn) return;
    const last = playPaid.get(uid) || 0;
    if (!last || now - last > 5.5 * 60000) { playPaid.set(uid, now); return; }   // first check-in of a stretch: start counting
    const mins = Math.min(5, Math.floor((now - last) / 60000));
    if (mins < 1) return;
    playPaid.set(uid, last + mins * 60000);
    casinoApi.earn.play(uid, mins).catch(e => log("earn play", e.message));
}
setInterval(() => { const cut = Date.now() - 3600000; for (const [k, t] of playPaid) if (t < cut) playPaid.delete(k); }, 600000).unref();
// ── Tokens for broken-game reports that got fixed ───────────────────────────
// gameStats (watched above) has who reported each game and when staff marked
// it fixed; everyone who reported it before the fix (in the 14 days before) is paid once.
function payFixedReports() {
    if (!gameStatsRaw || !casinoApi || !casinoApi.earn) return;
    const recent = Date.now() - 14 * 86400000;
    for (const [zk, e] of Object.entries(gameStatsRaw)) {
        if (!e.fixed || e.fixed < recent) continue;
        for (const [uid, at] of Object.entries(e.r || {})) {
            if (!at || at >= e.fixed || at < e.fixed - 14 * 86400000 || !/^[A-Za-z0-9]{10,128}$/.test(uid)) continue;
            casinoApi.earn.reportFixed(uid, `g:${zk}:${e.fixed}`, gameNameOf(zk.slice(1))).catch(() => {});
        }
    }
}
setInterval(payFixedReports, 5 * 60000).unref();
setTimeout(payFixedReports, 60000).unref();
// a game's name for messages (from the names browsers send with error reports, else none)
function gameNameOf(id) {
    try { for (const d of Object.values(errorsDaily || {})) if (d.games && d.games[id] && d.games[id].name) return d.games[id].name; } catch {}
    return "";
}
let live = { online: 0, games: {}, at: 0, h: [] };
let liveWeek = { id: "", p: {} };
let fsSessions = [];                             // people still on Firestore presence
let fsUsage = { day: "", r: 0, w: 0 };
let fsCounts = { at: 0, day: null, week: null, all: null };
function weekId(at = Date.now()) {
    const d = new Date(at), t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y = t.getUTCFullYear(), wk = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
    return `w${y}${String(wk).padStart(2, "0")}`;
}
const packHist = list => list.map(([t, n]) => Math.floor(t / 60000).toString(36) + ":" + n.toString(36)).join(",");
const parseHist = str => String(str || "").split(",").map(x => x.split(":")).filter(x => x.length === 2)
    .map(([m, n]) => [parseInt(m, 36) * 60000, parseInt(n, 36)]).filter(([t, n]) => t > 0 && n >= 0 && Date.now() - t < 86400000);
async function liveStartup() {
    if (!db) return;
    try {
        const now = await db.collection("live").doc("now").get();
        if (now.exists) live.h = parseHist(now.get("h"));
    } catch (e) { log("live startup", e.message); }
}
async function readWeek(id) {
    liveWeek = { id, p: {} };
    if (!db) return;
    try { const d = await db.collection("live").doc(id).get(); if (d.exists) liveWeek.p = { ...(d.get("p") || {}) }; } catch {}
}
function usageNow() {
    // Everything counted today: every browser that checked in (not only the ones
    // online now) plus this server's own reads and writes
    const all = fbUseSummary();
    if (all.reads || all.writes) return { day: all.day, r: all.reads, w: all.writes };
    const counts = {};
    for (const p of presence.values()) if (p.u) { const c = counts[p.u.day] = counts[p.u.day] || { r: 0, w: 0 }; c.r += p.u.r; c.w += p.u.w; }
    const day = Object.keys(counts).sort().pop() || fsUsage.day;
    const mine = counts[day] || { r: 0, w: 0 };
    const extra = fsUsage.day === day ? fsUsage : { r: 0, w: 0 };
    return day ? { day, r: mine.r + extra.r, w: mine.w + extra.w } : null;
}
let liveBusy = false;
async function liveRound() {
    if (liveBusy) return;
    liveBusy = true;
    try {
        const now = Date.now(), cutoff = now - ONLINE_MS;
        if (db) {
            try {
                const snap = await db.collection("presence").where("t", ">", admin.firestore.Timestamp.fromMillis(now - LIST_MS)).select("s", "g", "t").get();
                fsSessions = snap.docs.filter(d => !presence.has(d.id)).map(d => ({ id: d.id, t: d.get("t") ? d.get("t").toMillis() : 0, s: d.get("s") || "gn2", g: d.get("g") || "" }));
            } catch (e) { log("presence read", e.message); }
        }
        let online = 0;
        const counts = {};
        const add = p => { if (p.t <= cutoff) return; online++; if (p.g && /^\d{1,7}$/.test(p.g)) counts[p.g] = (counts[p.g] || 0) + 1; };
        for (const [id, p] of presence) { if (p.t < now - 3 * LIST_MS) presence.delete(id); else add(p); }
        fsSessions.forEach(add);
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 150);
        live.h.push([now, online]);
        while (live.h.length > 400 || (live.h.length && now - live.h[0][0] > 86400000)) live.h.shift();
        live = { online, games: Object.fromEntries(top), at: now, h: live.h };
        const wk = weekId(now);
        if (liveWeek.id !== wk) await readWeek(wk);
        for (const [id, n] of top) liveWeek.p[id] = (liveWeek.p[id] || 0) + n;
        if (db) {
            const FV = admin.firestore.FieldValue;
            await db.collection("live").doc("now").set({ online, games: live.games, h: packHist(live.h), at: FV.serverTimestamp() });
            if (top.length) await db.collection("live").doc(wk).set({ at: FV.serverTimestamp(), p: Object.fromEntries(top.map(([id, n]) => [id, FV.increment(n)])) }, { merge: true });
        }
        await checkVisitorsInFirestore();
    } catch (e) {
        log("live round", e.message);
    } finally { liveBusy = false; }
}
// Browsers seen here for the first time: did they ever write Firestore presence
// (so the all-time visitor count doesn't count them twice)? One cheap check each, ever.
async function checkVisitorsInFirestore() {
    if (!db) return;
    const unknown = Object.entries(visitors).filter(([, v]) => v[2] === -1).slice(0, 300).map(([id]) => id);
    for (let i = 0; i < unknown.length; i += 100) {
        const group = unknown.slice(i, i + 100);
        const snaps = await db.getAll(...group.map(id => db.collection("presence").doc(id)), { fieldMask: [] });
        snaps.forEach((s, k) => { visitors[group[k]][2] = s.exists ? 1 : 0; });
        visitorsDirty = true;
    }
}
// Visitor totals and the Firebase use everyone reported (cached 10 minutes)
async function firestoreCounts() {
    if (!db || Date.now() - fsCounts.at < 10 * 60000) return fsCounts;
    const col = db.collection("presence"), TS = admin.firestore.Timestamp;
    const cnt = async q => { try { return (await q.count().get()).data().count; } catch { return null; } };
    const [day, week, all] = await Promise.all([
        cnt(col.where("t", ">", TS.fromMillis(Date.now() - 86400000))),
        cnt(col.where("t", ">", TS.fromMillis(Date.now() - 7 * 86400000))),
        cnt(col)
    ]);
    fsCounts = { at: Date.now(), day, week, all };
    const u = usageNow();
    if (u) {
        try {
            const AF = admin.firestore.AggregateField;
            const out = await col.aggregate({ r: AF.sum(`u.\`${u.day}\`.r`), w: AF.sum(`u.\`${u.day}\`.w`) }).get();
            fsUsage = { day: u.day, r: out.data().r || 0, w: out.data().w || 0 };
        } catch {}
    }
    return fsCounts;
}
app.get("/api/live", (req, res) => {
    res.set("Cache-Control", "no-store");
    const wk = weekId();
    res.json({ online: live.online, games: live.games, at: live.at, h: packHist(live.h), week: { id: wk, p: liveWeek.id === wk ? liveWeek.p : {} }, usage: usageNow() });
});
app.get("/api/presence", (req, res) => {
    res.set("Cache-Control", "no-store");
    const since = Date.now() - LIST_MS;
    const mine = [...presence].filter(([, p]) => p.t > since).map(([id, p]) => ({ id, t: p.t, s: p.s, g: p.g }));
    res.json({ sessions: mine.concat(fsSessions.filter(p => p.t > since)) });
});
app.get("/api/visitors", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const fc = await firestoreCounts();
    const now = Date.now(), list = Object.values(visitors);
    const here = ms => list.filter(v => v[1] > now - ms).length;
    const plus = (a, b) => a == null ? b : a + b;
    res.json({
        day: plus(fc.day, here(86400000)), week: plus(fc.week, here(7 * 86400000)),
        all: plus(fc.all, list.filter(v => v[2] !== 1).length),
        online: live.online
    });
});
setInterval(() => {
    if (!visitorsDirty) return;
    visitorsDirty = false;
    writeJson(VISITORS_FILE, visitors).catch(() => {});
}, 60000);

// ── Games that won't load for real players ──────────────────────────────────
// When a game crashes or never starts, the site tells the server
// (POST /api/game-report). If 3+ different people hit it within a day and it
// fails for a big share of its plays, it's flagged: the site shows a
// "Not loading for many" badge and the status page lists it.
const REPORTS_FILE = path.join(STATE_DIR, "game-reports.json");
let reports = readJson(REPORTS_FILE, []).filter(r => Date.now() - r.t < 7 * 86400000);
const reportSeen = new Map();
const KINDS_OK = new Set(["stopped", "start", "graphics", "crash", "load"]);
let flaggedBefore = new Set();
app.post("/api/game-report", express.text({ type: "*/*", limit: "4kb" }), (req, res) => {
    res.set("Cache-Control", "no-store");
    let b; try { b = JSON.parse(req.body || "{}"); } catch { return res.sendStatus(400); }
    const id = String(b.id || ""), kind = String(b.kind || ""), v = String(b.v || "").slice(0, 40);
    if (!/^[\w.-]{1,40}$/.test(id) || !KINDS_OK.has(kind)) return res.sendStatus(400);
    const key = v + "|" + id, now = Date.now();
    if (v && now - (reportSeen.get(key) || 0) < 30 * 60000) return res.sendStatus(204);
    reportSeen.set(key, now);
    reports.push({ t: now, id, kind, msg: String(b.msg || "").slice(0, 200), v: v || crypto.randomBytes(4).toString("hex") });
    if (reports.length > 5000) reports = reports.slice(-5000);
    writeJson(REPORTS_FILE, reports).catch(() => {});
    gameHealthCache = null;
    res.sendStatus(204);
});
let gameHealthCache = null;
function gameHealth() {
    if (gameHealthCache && Date.now() - gameHealthCache.at < 60000) return gameHealthCache;
    const now = Date.now(), since = now - 86400000;
    const yday = new Date(now - 86400000).toISOString().slice(0, 10);
    const byId = {};
    for (const r of reports) {
        if (r.t < since) continue;
        const g = byId[r.id] = byId[r.id] || { id: r.id, fails: 0, people: new Set(), kinds: {}, lastMsg: "", lastAt: 0, firstAt: r.t };
        g.fails++; g.people.add(r.v); g.kinds[r.kind] = (g.kinds[r.kind] || 0) + 1;
        if (r.t > g.lastAt) { g.lastAt = r.t; if (r.msg) g.lastMsg = r.msg; }
    }
    const list = Object.values(byId).map(g => {
        const playsN = ((plays[today()] || {})[g.id] || 0) + ((plays[yday] || {})[g.id] || 0);
        const people = g.people.size, rate = playsN ? Math.min(1, people / playsN) : 1;
        return { id: g.id, fails: g.fails, people, plays: playsN, rate: Math.round(rate * 100) / 100, kinds: g.kinds, lastMsg: g.lastMsg, lastAt: g.lastAt, since: g.firstAt, flagged: people >= 3 && rate >= 0.25 };
    }).sort((a, b) => b.people - a.people || b.fails - a.fails);
    const flagged = list.filter(g => g.flagged);
    for (const g of flagged) if (!flaggedBefore.has(g.id)) event("warn", `Game ${g.id} isn't loading for ${g.people} players`);
    flaggedBefore = new Set(flagged.map(g => g.id));
    gameHealthCache = { at: now, flagged, watching: list.filter(g => !g.flagged).slice(0, 20) };
    return gameHealthCache;
}
app.get("/api/game-health", (req, res) => {
    res.set("Cache-Control", "public, max-age=60");
    const h = gameHealth();
    res.json({ updated: h.at, flagged: h.flagged, watching: h.watching });
});
setInterval(() => { gameHealth(); const cut = Date.now() - 7 * 86400000; if (reports.length && reports[0].t < cut) { reports = reports.filter(r => r.t >= cut); writeJson(REPORTS_FILE, reports).catch(() => {}); } }, 10 * 60000);

// ── Two-way sync with Firebase (needs firebase-key.json) ────────────────────
// For every save that changed (in Firebase, or written here) since the last
// sync: every part the save record points at (current save, earlier kept
// saves, the Firebase copy) is made to exist in both places. Then fbCopy is
// set to the current save, so the site knows Firebase has the newest one.
const SYNC_FILE = path.join(STATE_DIR, "sync.json");
const syncState = readJson(SYNC_FILE, { lastSync: 0, known: {} });   // known[uid] = [part names known to be in Firebase]
let syncStatus = { enabled: !!db, running: false, lastSync: syncState.lastSync || null, lastResult: hasKey ? "not run yet" : "no firebase-key.json", partsUp: 0, partsDown: 0 };
function partsOf(rec) {
    const out = [];
    const add = s => {
        if (!s || !s.gen) return;
        for (let i = 0; i < (s.chunkCount || 0); i++) out.push(["chunks", `${s.gen}_${i}`]);
        for (const b of Array.isArray(s.blobs) ? s.blobs : []) if (b && b.id) for (let j = 0; j < (b.n || 1); j++) out.push(["blobs", `${b.id}_${j}`]);
    };
    add(rec); (Array.isArray(rec.kept) ? rec.kept : []).forEach(add); add(rec.fbCopy);
    const seen = new Set();
    return out.filter(([k, n]) => !seen.has(k + "/" + n) && seen.add(k + "/" + n));
}
async function syncUid(uid, counts) {
    const ref = db.collection("saves").doc(uid);
    let rec;
    if (fsMirrorLive("saves/" + uid)) rec = fsMirrorGet("saves/" + uid);   // the live copy here: no read
    else { const snap = await ref.get(); srvCount("sync", 1); rec = snap.exists ? snap.data() : null; }
    if (!rec) return;
    const known = new Set(syncState.known[uid] || []);
    const need = partsOf(rec);
    // Game data the newest Live Save points at gets a Firebase copy too
    try {
        const live = JSON.parse(await fsp.readFile(path.join(SAVES_DIR, uid, "live.json"), "utf8"));
        const have = new Set(need.map(([k, n]) => k + "/" + n));
        for (const b of live.blobs || []) for (let j = 0; j < (b.n || 1); j++) if (!have.has(`blobs/${b.id}_${j}`)) need.push(["blobs", `${b.id}_${j}`]);
    } catch {}
    const current = new Set(partsOf({ gen: rec.gen, chunkCount: rec.chunkCount, blobs: rec.blobs }).map(([k, n]) => k + "/" + n));
    let currentInFb = true;
    const check = [];
    for (const [kind, name] of need) {
        const local = await exists(path.join(SAVES_DIR, uid, kind, name));
        if (local && known.has(kind + "/" + name)) continue;
        check.push({ kind, name, local });
    }
    // Which parts Firebase has: asked without their contents (a field mask),
    // so checking is cheap. Parts are up to ~500 KB each, so the ones to
    // download are fetched a few at a time.
    for (let i = 0; i < check.length; i += 100) {
        const group = check.slice(i, i + 100);
        const snaps = await db.getAll(...group.map(c => ref.collection(c.kind).doc(c.name)), { fieldMask: [] });
        srvCount("sync", group.length);
        group.forEach((c, k) => { c.inFb = snaps[k].exists; });
    }
    const downloads = check.filter(c => c.inFb && !c.local);
    for (let i = 0; i < downloads.length; i += 3) {
        await Promise.all(downloads.slice(i, i + 3).map(async c => {
            const s = await ref.collection(c.kind).doc(c.name).get();
            srvCount("sync", 1);
            const d = s.exists ? s.data().d : null;
            if (typeof d === "string") { await writeAtomic(path.join(SAVES_DIR, uid, c.kind, c.name), d); counts.down++; }
        }));
    }
    for (const c of check) {
        const key = c.kind + "/" + c.name, file = path.join(SAVES_DIR, uid, c.kind, c.name);
        {
            if (c.inFb) {
                known.add(key);
            } else if (c.local) {
                await ref.collection(c.kind).doc(c.name).set({ d: await fsp.readFile(file, "utf8") });
                srvCount("sync", 0, 1);
                known.add(key); counts.up++;
            } else if (current.has(key)) currentInFb = false;   // in neither place
        }
    }
    for (const key of current) if (!known.has(key)) currentInFb = false;
    if (currentInFb && rec.gen && (!rec.fbCopy || rec.fbCopy.gen !== rec.gen)) {
        await db.runTransaction(async t => {
            const now = await t.get(ref);
            if (!now.exists || now.data().gen !== rec.gen) return;
            t.set(ref, { fbCopy: { gen: rec.gen, chunkCount: rec.chunkCount || 0, hash: rec.hash || null, sum: rec.sum || null, blobs: rec.blobs || [], at: Date.now() } }, { merge: true });
        });
    }
    // Parts here that no save points at anymore (and are a day old)
    const wanted = new Set(need.map(([k, n]) => k + "/" + n));
    for (const n of await rewindBlobs(uid)) wanted.add("blobs/" + n);   // Save Rewind needs these
    for (const kind of KINDS) {
        for (const e of await fsp.readdir(path.join(SAVES_DIR, uid, kind)).catch(() => [])) {
            if (wanted.has(kind + "/" + e) || e.endsWith(".tmp")) continue;
            const f = path.join(SAVES_DIR, uid, kind, e), st = await exists(f);
            if (st && Date.now() - st.mtimeMs > 86400000) { await fsp.unlink(f).catch(() => {}); known.delete(kind + "/" + e); }
        }
    }
    usage.delete(uid);
    syncState.known[uid] = [...known].filter(k => wanted.has(k));
}
async function runSync() {
    if (!db || syncStatus.running) return;
    syncStatus.running = true;
    const startedAt = Date.now(), counts = { up: 0, down: 0 };
    try {
        const uids = new Set(dirtyUids);
        if (fsMirrorOk.get("saves") === true) {
            // Who saved since last time, from the live copy here (no reads)
            const since = (syncState.lastSync || 0) - 5 * 60 * 1000;
            for (const [k, v] of fsMirror) if (k.startsWith("saves/") && v && (!syncState.lastSync || (v.updatedAt && v.updatedAt.__ts > since))) uids.add(k.slice(6));
        } else {
            let q = db.collection("saves");
            if (syncState.lastSync) q = q.where("updatedAt", ">", admin.firestore.Timestamp.fromMillis(syncState.lastSync - 5 * 60 * 1000));
            const listed = await q.select().get();
            srvCount("sync", Math.max(1, listed.size));
            listed.forEach(d => uids.add(d.id));
        }
        let failed = 0;
        for (const uid of uids) {
            if (!UID_RE.test(uid)) continue;
            try {
                await syncUid(uid, counts);
                dirtyUids.delete(uid);
            } catch (e) {
                if (/RESOURCE_EXHAUSTED|quota/i.test(e.message)) throw e;   // Firebase's daily limit: stop for now
                failed++;
                log("sync failed for", uid, e.message);                     // tried again next time
            }
            await writeJson(SYNC_FILE, syncState).catch(() => {});
        }
        if (!failed) syncState.lastSync = startedAt;
        syncStatus.lastResult = `${failed ? "partly ok" : "ok"}: ${uids.size} player${uids.size === 1 ? "" : "s"}, ${counts.up} up, ${counts.down} down${failed ? `, ${failed} to retry` : ""}`;
    } catch (e) {
        syncStatus.lastResult = (/RESOURCE_EXHAUSTED|quota/i.test(e.message) ? "Firebase daily limit, will retry: " : "error: ") + e.message;
    } finally {
        syncStatus = { ...syncStatus, running: false, lastSync: syncState.lastSync || null, partsUp: syncStatus.partsUp + counts.up, partsDown: syncStatus.partsDown + counts.down };
        await writeJson(SYNC_FILE, syncState).catch(() => {});
        saveDirtyUids();
        log("sync", syncStatus.lastResult);
        event(/^ok/.test(syncStatus.lastResult) ? "sync" : "warn", "Firebase sync " + syncStatus.lastResult);
    }
}
app.get("/api/sync-status", (req, res) => { res.set("Cache-Control", "no-store"); res.json(syncStatus); });

// ── Live Save → Firebase cloud save ─────────────────────────────────────────
// When a player's newest Live Save is newer than their Firebase cloud save and
// they've gone offline (no heartbeat from that browser for 5 minutes), or 30
// minutes have passed in a long session, it becomes their cloud save in
// Firebase: its pieces are written there, and the save record points at it
// (with liveSid, so that browser knows it's its own progress: liveAdopt()).
const PROMOTED_FILE = path.join(STATE_DIR, "promoted.json");
const promoted = readJson(PROMOTED_FILE, {});     // uid -> { mtime, wall }
// Same rule as progressIsLess in js/accounts.js
function lessProgress(a, b) {
    if (!a || !b) return false;
    return (a.level || 0) < (b.level || 0) || (a.playSec || 0) + 600 < (b.playSec || 0) * 0.8;
}
async function promoteOne(uid, live) {
    const ref = db.collection("saves").doc(uid), FV = admin.firestore.FieldValue;
    // The save record from this server's live copy when it has one (no Firebase
    // read). A copy a moment behind can't do harm: the transaction below reads the
    // record again and gives up if it changed.
    let meta, metaAt = 0;
    if (fsMirrorLive("saves/" + uid)) {
        const m = fsMirrorGet("saves/" + uid);
        meta = m || null;
        metaAt = m && m.updatedAt && typeof m.updatedAt.__ts === "number" ? m.updatedAt.__ts : 0;
    } else {
        const snap = await ref.get();
        srvCount("liveSavePromote", 1);
        meta = snap.exists ? snap.data() : null;
        metaAt = meta && meta.updatedAt && meta.updatedAt.toMillis ? meta.updatedAt.toMillis() : 0;
    }
    if (meta && (metaAt > live.at || meta.hash === live.hash)) return "already newer";
    // A browser that hadn't caught up with the cloud save yet (opened with older
    // progress and played before the newer save loaded) must never replace it.
    // Only a Live Save built on the current cloud save (base), or on this same
    // browser's earlier Live Save, becomes the cloud save. Older pages that don't
    // send base: not if it has clearly less progress than the cloud save.
    const sameBrowser = !!(meta && meta.liveSid && live.sid && meta.liveSid === live.sid);
    if (meta && meta.gen && !sameBrowser) {
        if (live.base ? live.base !== meta.gen : lessProgress(live.sum, meta.sum)) return "skipped: built on an older save";
    }
    const gen = "L" + Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
    const CH = 500000, chunkCount = Math.max(1, Math.ceil(live.main.length / CH));
    // The game data first: Firebase must have every piece before the record points at it
    const parts = [];
    for (const b of live.blobs || []) for (let j = 0; j < (b.n || 1); j++) parts.push(`${b.id}_${j}`);
    for (let i = 0; i < parts.length; i += 100) {
        const group = parts.slice(i, i + 100);
        const snaps = await db.getAll(...group.map(n => ref.collection("blobs").doc(n)), { fieldMask: [] });
        srvCount("liveSavePromote:blobs", group.length);
        for (let k = 0; k < group.length; k++) {
            if (snaps[k].exists) continue;
            const d = await fsp.readFile(path.join(SAVES_DIR, uid, "blobs", group[k]), "utf8").catch(() => null);
            if (d == null) throw new Error("missing game data " + group[k]);
            await ref.collection("blobs").doc(group[k]).set({ d });
        }
    }
    for (let i = 0; i < chunkCount; i++) {
        const d = live.main.slice(i * CH, (i + 1) * CH);
        await writeAtomic(path.join(SAVES_DIR, uid, "chunks", `${gen}_${i}`), d);
        await ref.collection("chunks").doc(`${gen}_${i}`).set({ d });
    }
    let dropped = null;
    await db.runTransaction(async t => {
        const cur = await t.get(ref);
        const m = cur.exists ? cur.data() : null;
        if ((m && m.gen) !== (meta && meta.gen)) throw new Error("the save changed meanwhile");
        let kept = Array.isArray(m && m.kept) ? m.kept.slice() : [];
        // The save this replaces is kept for a week, unless it was this same
        // browser's previous Live Save (like an autosave replacing its own)
        if (m && m.gen) {
            if (m.liveSid && m.liveSid === live.sid) dropped = m;
            else kept.unshift({ gen: m.gen, chunkCount: m.chunkCount || 0, sum: m.sum || null, at: metaAt || Date.now(), until: Date.now() + 7 * 86400000, ...(Array.isArray(m.blobs) && m.blobs.length ? { blobs: m.blobs } : {}) });
        }
        kept = kept.filter(k => k && k.gen && (k.until || 0) > Date.now()).slice(0, 6);
        const rec = { gen, chunkCount, hash: live.hash, sum: live.sum || null, blobs: live.blobs || [], size: live.size || live.main.length,
            updatedAt: FV.serverTimestamp(), kept, liveSid: live.sid || null };
        rec.fbCopy = { gen, chunkCount, hash: live.hash, sum: live.sum || null, blobs: rec.blobs, at: Date.now() };
        t.set(ref, rec);
    });
    // Clean up the replaced Live Save's own pieces
    if (dropped) {
        for (let i = 0; i < (dropped.chunkCount || 0); i++) {
            const n = `${dropped.gen}_${i}`;
            ref.collection("chunks").doc(n).delete().catch(() => {});
            fsp.unlink(path.join(SAVES_DIR, uid, "chunks", n)).catch(() => {});
        }
    }
    return "promoted " + gen;
}
let promoting = false;
async function promoteLive() {
    if (!db || promoting) return;
    promoting = true;
    try {
        for (const uid of await fsp.readdir(SAVES_DIR).catch(() => [])) {
            if (!UID_RE.test(uid)) continue;
            const file = path.join(SAVES_DIR, uid, "live.json");
            const st = await exists(file);
            if (!st) continue;
            const pr = promoted[uid] || { mtime: 0, wall: 0 };
            if (st.mtimeMs <= pr.mtime) continue;                       // nothing new since last time
            let live; try { live = JSON.parse(await fsp.readFile(file, "utf8")); } catch { continue; }
            const p = live.sid ? presence.get(live.sid) : null;
            const online = p && Date.now() - p.t < ONLINE_MS;
            if (online && Date.now() - pr.wall < 30 * 60000 && Date.now() - live.at < 30 * 60000) continue;   // still playing
            try {
                const r = await promoteOne(uid, live);
                promoted[uid] = { mtime: st.mtimeMs, wall: Date.now() };
                if (/^promoted/.test(r)) { liveSavesPromoted++; log("live save", uid, r); }
            } catch (e) {
                log("live save promotion failed", uid, e.message);
                if (/RESOURCE_EXHAUSTED|quota/i.test(e.message)) break;
            }
        }
        await writeJson(PROMOTED_FILE, promoted).catch(() => {});
    } finally { promoting = false; }
}
setInterval(promoteLive, 60000);

// ── Nightly backup of saves (keeps 7) ───────────────────────────────────────
function backup() {
    const out = path.join(BACKUP_DIR, `saves-${today()}.tar.gz`);
    if (fs.existsSync(out)) return;
    execFile("tar", ["-czf", out, "-C", ROOT, "saves", "state"], err => {
        if (err) { event("warn", "Save backup failed: " + err.message); return log("backup failed", err.message); }
        const all = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith("saves-")).sort();
        for (const f of all.slice(0, -7)) fs.unlinkSync(path.join(BACKUP_DIR, f));
        log("backup done", out);
        event("backup", "Nightly save backup made");
        offsiteBackup();
    });
}

// ── Off-PC copy of the nightly save backup (Cloudflare R2) ──────────────────
// The nightly backup above stays on this PC, so a dead drive would take it
// too. Each night's backup is also uploaded to a Cloudflare R2 bucket (free up
// to 10 GB), keeping the newest 7. The R2 keys are typed into the Owner Panel,
// which writes them to Firestore serverSecrets/r2: only the owner can write
// that, nobody can read it back, and this server reads it with its admin key.
const https = require("https");
const R2_KEEP = 7;
const R2_FILE = path.join(STATE_DIR, "offsite.json");
let offsite = readJson(R2_FILE, { uploadedDay: null, lastOk: null, bytes: 0 });
let offsiteRun = { configured: false, checkedAt: 0, err: null, running: false };
let r2Cfg = null;
async function loadR2Config() {
    if (!db) return null;
    try {
        const d = await db.collection("serverSecrets").doc("r2").get();
        const c = d.exists ? d.data() : null;
        r2Cfg = c && /^[0-9a-f]{32}$/i.test(c.accountId || "") && c.accessKeyId && c.secretAccessKey && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(c.bucket || "") ? c : null;
    } catch (e) { log("r2 config", e.message); }
    offsiteRun.configured = !!r2Cfg;
    offsiteRun.checkedAt = Date.now();
    return r2Cfg;
}
const hmac = (k, s) => crypto.createHmac("sha256", k).update(s).digest();
const sha256hex = s => crypto.createHash("sha256").update(s).digest("hex");
const awsEnc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
// One signed request to R2's S3-style API. body: a file path to stream, or nothing.
// R2's free tier each month: 1 million Class A operations (uploads, lists) and
// 10 million Class B (downloads, HEAD). Every request is counted here and
// refused before it would go past 90% of either, so R2 never bills anything.
// Deletes are free and not counted.
const R2_OPS_FILE = path.join(STATE_DIR, "r2-ops.json");
const R2_FREE_A = 900000, R2_FREE_B = 9000000;
let r2Ops = readJson(R2_OPS_FILE, { month: "", a: 0, b: 0 });
function r2CountOp(method, query) {
    const month = new Date().toISOString().slice(0, 7);
    if (r2Ops.month !== month) r2Ops = { month, a: 0, b: 0 };
    if (method === "DELETE") return;
    const classA = method === "PUT" || method === "POST" || (method === "GET" && query["list-type"]);
    if (classA ? r2Ops.a >= R2_FREE_A : r2Ops.b >= R2_FREE_B) throw new Error(`stopped for this month to stay in R2's free ${classA ? "1 million uploads" : "10 million downloads"}; carries on the 1st`);
    if (classA) r2Ops.a++; else r2Ops.b++;
    if ((r2Ops.a + r2Ops.b) % 100 === 0) writeJson(R2_OPS_FILE, r2Ops).catch(() => {});
}
function r2Request(cfg, method, key, { query = {}, file = null, size = 0 } = {}) {
    try { r2CountOp(method, query); } catch (e) { return Promise.reject(e); }
    const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
    const uri = "/" + [cfg.bucket, ...(key ? key.split("/") : [])].map(awsEnc).join("/");
    const qs = Object.keys(query).sort().map(k => `${awsEnc(k)}=${awsEnc(query[k])}`).join("&");
    const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""), day = amzDate.slice(0, 8);
    const payload = file ? "UNSIGNED-PAYLOAD" : sha256hex("");
    const headers = { host, "x-amz-content-sha256": payload, "x-amz-date": amzDate };
    if (file) headers["content-length"] = String(size);
    const signed = Object.keys(headers).sort();
    const canon = [method, uri, qs, signed.map(h => `${h}:${headers[h]}\n`).join(""), signed.join(";"), payload].join("\n");
    const scope = `${day}/auto/s3/aws4_request`;
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canon)].join("\n");
    const kSign = hmac(hmac(hmac(hmac("AWS4" + cfg.secretAccessKey, day), "auto"), "s3"), "aws4_request");
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${crypto.createHmac("sha256", kSign).update(toSign).digest("hex")}`;
    return new Promise((resolve, reject) => {
        const req = https.request({ host, method, path: uri + (qs ? "?" + qs : ""), headers, timeout: 30 * 60000 }, res => {
            let text = ""; res.setEncoding("utf8");
            res.on("data", c => { if (text.length < 1e6) text += c; });
            res.on("end", () => res.statusCode < 300 ? resolve(text) : reject(new Error(`R2 said ${res.statusCode}: ${(/<Message>([^<]*)/.exec(text) || [, text.slice(0, 120)])[1]}`)));
        });
        req.on("timeout", () => req.destroy(new Error("R2 upload timed out")));
        req.on("error", reject);
        if (file) fs.createReadStream(file).on("error", e => req.destroy(e)).pipe(req); else req.end();
    });
}
async function offsiteBackup(force) {
    if (offsiteRun.running) return;
    const day = today(), file = path.join(BACKUP_DIR, `saves-${day}.tar.gz`);
    if (!force && offsite.uploadedDay === day) return;
    if (!fs.existsSync(file)) return;
    if (!r2Cfg || Date.now() - offsiteRun.checkedAt > 10 * 60000) await loadR2Config();
    if (!r2Cfg) return;
    offsiteRun.running = true;
    try {
        const size = fs.statSync(file).size;
        await r2Request(r2Cfg, "PUT", `gn2-saves/saves-${day}.tar.gz`, { file, size });
        // Keep the newest 7 there too
        const list = await r2Request(r2Cfg, "GET", "", { query: { "list-type": "2", prefix: "gn2-saves/" } });
        const keys = [...list.matchAll(/<Key>([^<]+)<\/Key>/g)].map(m => m[1]).filter(k => /^gn2-saves\/saves-\d{4}-\d\d-\d\d\.tar\.gz$/.test(k)).sort();
        for (const k of keys.slice(0, -R2_KEEP)) await r2Request(r2Cfg, "DELETE", k).catch(e => log("r2 delete", k, e.message));
        offsite = { uploadedDay: day, lastOk: Date.now(), bytes: size, kept: Math.min(keys.length, R2_KEEP) };
        await writeJson(R2_FILE, offsite);
        offsiteRun.err = null;
        event("backup", `Save backup copied off this PC (Cloudflare R2, ${Math.round(size / 1e6)} MB)`);
    } catch (e) {
        if (offsiteRun.err !== e.message) event("warn", "Off-PC save backup failed: " + e.message);
        offsiteRun.err = e.message;
        log("offsite backup failed", e.message);
    } finally { offsiteRun.running = false; }
}
const offsiteSummary = () => ({ configured: offsiteRun.configured, lastOk: offsite.lastOk, bytes: offsite.bytes, kept: offsite.kept || 0, err: offsiteRun.err, running: offsiteRun.running, library: offLibSummary(), code: codeSummary() });

// ── Off-PC copy of the games GitHub no longer has (Cloudflare R2) ───────────
// The library copy (mirror/) and rescue/ are the only copies left of game repos
// that were deleted from GitHub, so one dead drive would lose those games for
// good. Once a day every copied repo is checked against GitHub (git ls-remote,
// a few KB each). Only what the site's games actually use goes up: everything
// in rescue/ (it only holds files games load), then, from each deleted repo,
// the folders a game points into (catalog game pages, and links from the
// library's game pages), smallest first. A deleted repo can hold far more than
// the site uses (one held 15 GB of other games), so the whole repo isn't sent.
// R2 is free up to 10 GB: the library copy plus the save backups stay under
// R2_FREE_BYTES, and whatever doesn't fit is listed in the status, not uploaded.
// Files already up there are skipped, so an interrupted upload carries on.
//   gn2-library/mirror/<owner>/<repo>/<ref>/...   gn2-library/rescue/<owner>/<repo>/<commit>/...
const LIB_OFFSITE_FILE = path.join(STATE_DIR, "offsite-library.json");
const LIB_CHECK_EVERY = 24 * 3600000;
const R2_FREE_BYTES = 9.5e9;   // R2's free 10 GB, with room to spare
let offLib = readJson(LIB_OFFSITE_FILE, { gone: {}, done: {}, checkedAt: 0 });
offLib.gone ||= {}; offLib.done ||= {};
let offLibRun = { running: false, current: null, uploadedNow: 0, err: null, pendingFiles: 0, pendingBytes: 0, skipped: [] };
// Which copied repos GitHub doesn't have anymore
async function checkGoneRepos() {
    const repos = [...new Set(Object.entries(mirror.repos).filter(([, x]) => x.ok).map(([k]) => k.split("@")[0]))];
    for (const or of repos) {
        const [o, r] = or.split("/");
        let gone = false;
        try { await run("git", ["ls-remote", "--exit-code", `https://github.com/${o}/${r}.git`, "HEAD"], { timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }); }
        catch (e) { gone = /not found|could not read Username|Repository not found|access denied/i.test(e.message); }
        if (gone && !offLib.gone[or]) { offLib.gone[or] = Date.now(); event("warn", `${or} was deleted from GitHub: the GN 2.0 Server has the only copy, copying what the site uses off this PC`); }
        else if (!gone && offLib.gone[or]) delete offLib.gone[or];   // it came back
    }
    offLib.checkedAt = Date.now();
    await writeJson(LIB_OFFSITE_FILE, offLib);
}
// The folder a game file lives in; for a file inside Build/, TemplateData/ etc.,
// the game's own folder above it
const ASSET_DIRS = /^(build|templatedata|assets?|js|css|img|images|data|media|audio|sounds?|lib|libs|scripts|static|res|resources|fonts?)$/i;
function gameFolder(file) {
    const parts = String(file).split("/").filter(Boolean);
    parts.pop();
    while (parts.length > 1 && ASSET_DIRS.test(parts[parts.length - 1])) parts.pop();
    return parts.join("/");
}
// Folders of deleted repos the site's games use: "owner/repo" (lower case) -> Set of folders ("" = whole repo)
async function goneRepoFolders() {
    const used = new Map(), gone = offLib.gone;
    const note = (o, r, file) => {
        const or = `${o}/${r}`.toLowerCase();
        if (!gone[or]) return;
        if (!used.has(or)) used.set(or, new Set());
        used.get(or).add(file === null ? "" : gameFolder(file));
    };
    const getJson = async p => { const r = await fetch(SITE_RAW + p + "?t=" + Date.now(), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
    // 1. The catalogs: each game's page, and the repos it lists as sources
    const scan = [];
    for (const c of ["radon", "selenite", "ubzone", "55gms", "bchs"]) {
        try {
            const j = await getJson(`config/${c}-games.json`);
            const [co, cr] = String(j.repo || "").split("/");
            if (co && cr) scan.push([co, cr]);
            for (const g of j.games || (Array.isArray(j) ? j : [])) {
                if (co && cr && g.path) note(co, cr, g.path);
                for (const src of g.sources || []) {
                    const m = /^([\w.-]+)\/([\w.-]+)@([\w.-]+)(?:\/(.+))?$/.exec(String(src));
                    if (m) note(m[1], m[2], m[4] ? m[4] : null);
                }
            }
        } catch (e) { log("offsite library list", c, e.message); }
    }
    // 2. Links from the library's game pages (and the catalogs' own pages) into deleted repos
    const LINKS = [
        /(?:cdn|fastly|gcore|testingcf|quantil)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+)@[\w.-]+\/([^"'`\s)?#]+)/g,
        /raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/[\w.-]+\/([^"'`\s)?#]+)/g,
        /(?:rawcdn|raw)\.githack\.com\/([\w.-]+)\/([\w.-]+)\/[\w.-]+\/([^"'`\s)?#]+)/g
    ];
    scan.push(["freebuisness", "html"], ["SCHSwork", "GN-originals"]);
    const pages = new Set(scan.map(([o, r]) => `${o}/${r}`.toLowerCase()));
    for (const [k, x] of Object.entries(mirror.repos)) {
        if (!x.ok || !pages.has(k.split("@")[0])) continue;
        const [or, ref] = [k.split("@")[0], k.slice(k.indexOf("@") + 1)];
        const [o, r] = or.split("/");
        for (const f of (await walk(mirrorPath(o, r, ref))).filter(f => /\.html?$/i.test(f.f) && f.size < 3e6)) {
            const text = await fsp.readFile(f.f, "utf8").catch(() => "");
            for (const re of LINKS) for (const m of text.matchAll(re)) note(m[1], m[2], m[3]);
        }
    }
    return used;
}
// What should be off this PC, in upload order: [local file, R2 key, size]
async function offLibWanted() {
    const groups = [];   // { files: [...], bytes, whole }
    const rescue = (await walk(RESCUE_DIR)).map(f => [f.f, "gn2-library/rescue/" + path.relative(RESCUE_DIR, f.f).split(path.sep).join("/"), f.size]);
    groups.push({ name: "rescued files", files: rescue, bytes: rescue.reduce((n, x) => n + x[2], 0), first: true });
    const used = await goneRepoFolders();
    for (const [k, x] of Object.entries(mirror.repos)) {
        const or = k.split("@")[0], ref = k.slice(or.length + 1);
        if (!x.ok || !used.has(or)) continue;
        const [o, r] = or.split("/");
        const base = mirrorPath(o, r, ref);
        for (const folder of used.get(or)) {
            const dir = folder ? path.join(base, folder) : base;
            if (dir !== base && !dir.startsWith(base + path.sep)) continue;
            const files = (await walk(dir)).map(f => [f.f, `gn2-library/mirror/${or}/${ref}/` + path.relative(base, f.f).split(path.sep).join("/"), f.size]);
            if (files.length) groups.push({ name: `${or}${folder ? "/" + folder : ""}`, files, bytes: files.reduce((n, f) => n + f[2], 0), whole: !folder });
        }
    }
    // Rescued files first, then game folders smallest first, whole repos last
    groups.sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || (a.whole ? 1 : 0) - (b.whole ? 1 : 0) || a.bytes - b.bytes);
    const listed = new Set(groups.flatMap(g => g.files.map(f => f[1])));
    const leftover = Object.entries(offLib.done).reduce((n, [k, b]) => n + (listed.has(k) ? 0 : b), 0);   // still in R2, no longer on the list
    const budget = R2_FREE_BYTES - (offsite.bytes || 0) * Math.max(offsite.kept || 0, R2_KEEP) - leftover - codeR2Bytes();   // code backups go first
    let total = 0;
    const out = [], skipped = [], seen = new Set();
    for (const g of groups) {
        const files = g.files.filter(f => !seen.has(f[1]));
        const bytes = files.reduce((n, f) => n + f[2], 0);
        if (total + bytes > budget) { skipped.push({ name: g.name, gb: +(bytes / 1e9).toFixed(2) }); continue; }
        total += bytes;
        for (const f of files) { seen.add(f[1]); out.push(f); }
    }
    offLibRun.skipped = skipped;
    return out;
}
async function offsiteLibrary() {
    if (offLibRun.running) return;
    if (!r2Cfg || Date.now() - offsiteRun.checkedAt > 10 * 60000) await loadR2Config();
    if (!r2Cfg || offsiteRun.running) return;          // the save backup goes first
    offLibRun.running = true; offLibRun.paused = null;
    try {
        if (Date.now() - offLib.checkedAt > LIB_CHECK_EVERY) await checkGoneRepos();
        const want = (await offLibWanted()).filter(([, key, size]) => offLib.done[key] !== size);
        offLibRun.pendingFiles = want.length; offLibRun.pendingBytes = want.reduce((n, x) => n + x[2], 0);
        let n = 0, bytes = 0;
        for (const [file, key, size] of want) {
            if (offsiteRun.running) break;                 // let tonight's save backup through, carry on next time
            offLibRun.current = key;
            if (r2Ops.a >= R2_FREE_A - 1000) { offLibRun.err = null; offLibRun.paused = "monthly upload limit"; break; }   // leave room for the save backups
            await r2Request(r2Cfg, "PUT", key, { file, size });
            offLib.done[key] = size;
            n++; bytes += size; offLibRun.uploadedNow++;
            offLibRun.pendingFiles--; offLibRun.pendingBytes -= size;
            if (n % 50 === 0) await writeJson(LIB_OFFSITE_FILE, offLib);
        }
        await writeJson(LIB_OFFSITE_FILE, offLib);
        if (n) event("backup", `Copied ${n} game file${n === 1 ? "" : "s"} from deleted repos off this PC (Cloudflare R2, ${Math.round(bytes / 1e6)} MB)`);
        offLibRun.err = null;
    } catch (e) {
        await writeJson(LIB_OFFSITE_FILE, offLib).catch(() => {});
        if (offLibRun.err !== e.message) event("warn", "Off-PC copy of deleted game repos failed: " + e.message);
        offLibRun.err = e.message;
        log("offsite library failed", e.message);
    } finally { offLibRun.running = false; offLibRun.current = null; }
}
function offLibSummary() {
    const keys = Object.keys(offLib.done);
    return { goneRepos: Object.keys(offLib.gone).sort(), checkedAt: offLib.checkedAt || null, files: keys.length, bytes: keys.reduce((n, k) => n + offLib.done[k], 0),
        pendingFiles: offLibRun.pendingFiles, pendingBytes: offLibRun.pendingBytes, running: offLibRun.running, err: offLibRun.err,
        freeLimitGb: R2_FREE_BYTES / 1e9, didntFit: offLibRun.skipped, paused: offLibRun.paused || null,
        opsThisMonth: { uploads: r2Ops.a, uploadLimit: R2_FREE_A, downloads: r2Ops.b, downloadLimit: R2_FREE_B } };
}

// ── Code backups: full git copies of the GN repos ───────────────────────────
// If GitHub takes a repo down (or the account), the site's code must not go with
// it. This server keeps a full mirror of each repo (every branch and commit) in
// code-backups/, fetched every 30 minutes, and once a day per changed repo writes a
// git bundle (one file holding the whole history, restorable with
// "git clone x.bundle"). The newest 5 bundles per repo stay on this PC; the newest
// one also goes to Cloudflare R2, if it fits in the free 10 GB with everything else.
// The list is config/code-backups.json. Private repos need a GitHub token that can
// read them: Firestore serverSecrets/githubBackup (read-only token, preferred), or
// the status token in serverSecrets/github if it happens to cover them.
// Mirrors are never pruned: a branch or commit deleted on GitHub stays here.
const CODE_DIR = DATA("code-backups");
const CODE_FILE = path.join(STATE_DIR, "code-backups.json");
const CODE_KEEP = 5;
const CODE_DEFAULT = ["SCHSwork/math", "SCHSwork/GN-originals", "SCHSwork/gn-light", "SCHSwork/Single-file-gn-2.0", "SCHSwork/Gn-light-singlefile", "SCHSwork/Homework-", "SCHSwork/gn-rescue", "paxtolins/Gn-2.0"];
fs.mkdirSync(CODE_DIR, { recursive: true });
let code = readJson(CODE_FILE, { repos: {} });   // "owner/repo" -> { head, fetchedAt, bundle, bundleAt, bundleBytes, r2Bytes, r2At, gone, err, private }
const codeRun = { running: false, current: null, err: null, skipped: [], listAt: 0 };
let codeToken = null, codeTokenAt = 0;
async function loadCodeToken() {
    if (Date.now() - codeTokenAt < 30 * 60000) return codeToken;
    codeTokenAt = Date.now();
    codeToken = null;
    if (db) try {
        const d = await db.collection("serverSecrets").doc("githubBackup").get();
        const t = d.exists ? String(d.data().token || "") : "";
        if (/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) codeToken = t;
    } catch (e) { log("backup token", e.message); }
    if (!codeToken) codeToken = await loadGhToken().catch(() => null);
    return codeToken;
}
// git with the token passed through the environment (never on the command line,
// where any process on the VM could read it), at the lowest priority
function codeGit(args, cwd, token) {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" };
    if (token) Object.assign(env, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader", GIT_CONFIG_VALUE_0: "Authorization: Basic " + Buffer.from("x-access-token:" + token).toString("base64") });
    return run("ionice", ["-c3", "nice", "-n19", "git", "-c", "pack.threads=1", "-c", "index.threads=1", "-c", "gc.auto=0", ...args], { cwd: cwd || CODE_DIR, env, maxBuffer: 16 << 20 });
}
async function codeWanted() {
    if (Date.now() - codeRun.listAt < 3600000 && codeRun.list) return codeRun.list;
    let list = CODE_DEFAULT;
    try {
        const r = await fetch(SITE_RAW + "config/code-backups.json?t=" + Date.now(), { signal: AbortSignal.timeout(30000) });
        if (r.ok) { const j = await r.json(); const l = (Array.isArray(j) ? j : j.repos || []).filter(x => /^[\w.-]+\/[\w.-]+$/.test(x)); if (l.length) list = l; }
    } catch {}
    codeRun.list = list; codeRun.listAt = Date.now();
    return list;
}
const codeDirOf = full => path.join(CODE_DIR, full.replace("/", "__") + ".git");
async function backupRepo(full) {
    const info = code.repos[full] || {}, dir = codeDirOf(full), url = `https://github.com/${full}.git`;
    const token = await loadCodeToken();
    let heads;
    try { heads = await codeGit(["ls-remote", url], CODE_DIR, token); }
    catch (e) {
        // Try once without the token: a token without access to a public repo can be refused
        try { heads = await codeGit(["ls-remote", url], CODE_DIR, null); }
        catch (e2) {
            const missing = /not found|could not read Username|Authentication failed|403|404/i.test(e2.message);
            if (missing && fs.existsSync(dir)) {
                if (!info.gone) event("warn", `GitHub repo ${full} can't be reached any more (deleted, taken down or made private). Its full copy is safe on this server${info.r2At ? " and in Cloudflare R2" : ""}.`);
                code.repos[full] = { ...info, gone: true, err: null, checkedAt: Date.now() };
            } else code.repos[full] = { ...info, err: missing ? (token ? "the backup token can't read this repo" : "private: needs a GitHub token that can read it") : e2.message, checkedAt: Date.now() };
            return;
        }
    }
    const head = sha256hex(heads);
    const fresh = !fs.existsSync(path.join(dir, "HEAD"));
    if (!fresh && info.head === head) { code.repos[full] = { ...info, gone: false, err: null, checkedAt: Date.now() }; return; }
    if (fresh) {
        const tmp = dir + ".new";
        await fsp.rm(tmp, { recursive: true, force: true });
        await codeGit(["clone", "-q", "--mirror", url, tmp], CODE_DIR, token);
        // Keep every ref ever seen: fetch without pruning, and never let git delete old objects
        await codeGit(["config", "remote.origin.prune", "false"], tmp);
        await codeGit(["config", "gc.pruneExpire", "never"], tmp);
        await codeGit(["config", "gc.reflogExpireUnreachable", "never"], tmp);
        await fsp.rename(tmp, dir);
    } else {
        await codeGit(["fetch", "-q", "--no-prune", "origin", "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*"], dir, token);
    }
    code.repos[full] = { ...info, head, fetchedAt: Date.now(), checkedAt: Date.now(), gone: false, err: null, changed: true };
}
async function bundleRepo(full) {
    const info = code.repos[full] || {}, dir = codeDirOf(full);
    if (!info.changed && info.bundle && fs.existsSync(info.bundle)) return;
    if (info.bundleAt && Date.now() - info.bundleAt < 20 * 3600000) return;   // at most one a day
    if (!fs.existsSync(path.join(dir, "HEAD"))) return;
    const out = path.join(CODE_DIR, "bundles", full.replace("/", "__"));
    await fsp.mkdir(out, { recursive: true });
    const file = path.join(out, `${today()}.bundle`);
    await codeGit(["bundle", "create", file + ".tmp", "--all"], dir);
    await codeGit(["bundle", "verify", "-q", file + ".tmp"], dir);
    await fsp.rename(file + ".tmp", file);
    const old = (await fsp.readdir(out)).filter(f => /^\d{4}-\d\d-\d\d\.bundle$/.test(f)).sort();
    for (const f of old.slice(0, -CODE_KEEP)) await fsp.rm(path.join(out, f), { force: true });
    code.repos[full] = { ...info, bundle: file, bundleAt: Date.now(), bundleBytes: fs.statSync(file).size, changed: false };
}
// R2 space the code backups take (or will take) there
const codeR2Bytes = () => Object.values(code.repos).reduce((n, x) => n + (x.r2Bytes || 0), 0);
async function codeToR2() {
    if (!r2Cfg || Date.now() - offsiteRun.checkedAt > 10 * 60000) await loadR2Config();
    if (!r2Cfg) return;
    const skipped = [];
    for (const [full, x] of Object.entries(code.repos)) {
        if (!x.bundle || !fs.existsSync(x.bundle) || (x.r2At && x.r2At >= x.bundleAt)) continue;
        if (offsiteRun.running) break;                                         // tonight's save backup goes first
        if (r2Ops.a >= R2_FREE_A - 1000) break;
        // Everything in R2 must stay under the free 10 GB: saves, deleted games, code
        const libBytes = Object.values(offLib.done).reduce((n, b) => n + b, 0);
        const used = (offsite.bytes || 0) * Math.max(offsite.kept || 0, R2_KEEP) + libBytes + codeR2Bytes() - (x.r2Bytes || 0);
        if (used + x.bundleBytes > R2_FREE_BYTES) { skipped.push({ name: full, gb: +(x.bundleBytes / 1e9).toFixed(2) }); continue; }
        codeRun.current = full + " (to R2)";
        await r2Request(r2Cfg, "PUT", `gn2-code/${full.replace("/", "__")}.bundle`, { file: x.bundle, size: x.bundleBytes });
        code.repos[full] = { ...code.repos[full], r2Bytes: x.bundleBytes, r2At: Date.now() };
        await writeJson(CODE_FILE, code);
    }
    codeRun.skipped = skipped;
}
async function codeBackup() {
    if (codeRun.running) return;
    codeRun.running = true;
    try {
        for (const full of await codeWanted()) {
            codeRun.current = full;
            try { await backupRepo(full); await bundleRepo(full); }
            catch (e) { code.repos[full] = { ...(code.repos[full] || {}), err: e.message, checkedAt: Date.now() }; log("code backup", full, e.message); }
            await writeJson(CODE_FILE, code);
        }
        await codeToR2();
        codeRun.err = null;
    } catch (e) {
        if (codeRun.err !== e.message) event("warn", "Code backup failed: " + e.message);
        codeRun.err = e.message;
        log("code backup failed", e.message);
    } finally { codeRun.running = false; codeRun.current = null; await writeJson(CODE_FILE, code).catch(() => {}); }
}
const codeSummary = () => ({ running: codeRun.running, current: codeRun.current, err: codeRun.err, didntFit: codeRun.skipped,
    repos: Object.entries(code.repos).map(([name, x]) => ({ name, ok: !!x.fetchedAt && !x.err, gone: !!x.gone, err: x.err || null, fetchedAt: x.fetchedAt || null, bundleAt: x.bundleAt || null, bundleBytes: x.bundleBytes || 0, inR2: !!x.r2At })) });

let saveBytes = 0;
async function countSaves() { saveBytes = (await walk(SAVES_DIR)).reduce((n, x) => n + x.size, 0); }
// ── Outage log: exact times for the status page ─────────────────────────────
// The status page and the GitHub monitor can only see outages while they happen to
// be checking. So the server records its own:
//  - Off: the time is saved every 30 seconds (state/heartbeat.json). On start, a gap
//    of more than 3 minutes since the last save is an outage from that moment to now:
//    the PC or VM was off or restarting (or this program wasn't running).
//  - Unreachable while on: every 2 minutes it asks for its own /health the way players
//    reach it, through Cloudflare. Cloudflare's tunnel error (HTTP 530) or 502, or no
//    internet at all, twice in a row is an outage until it answers again.
//  - GN Craft: stopped answering for 2+ minutes while this server was running.
// Kept in state/outages.json (last 300) and listed in /api/status as "outages".
const OUTAGES_FILE = path.join(STATE_DIR, "outages.json"), BEAT_FILE = path.join(STATE_DIR, "heartbeat.json");
const outages = readJson(OUTAGES_FILE, []);
const saveOutages = () => { while (outages.length > 300) outages.shift(); writeJson(OUTAGES_FILE, outages).catch(() => {}); };
const openOutage = id => outages.find(o => o.id === id && !o.end);
function outageStart(id, start, why) { if (openOutage(id)) return; outages.push({ id, start, why }); saveOutages(); }
function outageEnd(id, end = Date.now(), minMs = 0) {
    const o = openOutage(id); if (!o) return;
    if (end - o.start < minMs) outages.splice(outages.indexOf(o), 1); else o.end = end;
    saveOutages();
}
(() => {
    // Anything left open from before this start ended when the server went off
    const beat = readJson(BEAT_FILE, null);
    for (const o of outages) if (!o.end) o.end = beat && beat.t > o.start ? beat.t : o.start;
    if (beat && beat.t && started - beat.t > 3 * 60000) {
        const vmBoot = Date.now() - os.uptime() * 1000;
        const why = vmBoot > beat.t ? "the server's PC/VM was off or restarting" : "the server program wasn't running";
        outages.push({ id: "home", start: beat.t, end: started, why }, { id: "mc", start: beat.t, end: started, why });
        event("warn", `Was down for ${Math.round((started - beat.t) / 60000)} min (${why})`);
    }
    saveOutages();
})();
// Outages from gaps of 15+ minutes in the saved per-minute history (it's saved every
// 5 minutes, so each start is within 5 minutes). Catches ones from before this log
// existed. Checked on every start; a gap already in the log is skipped.
setTimeout(() => {
    let added = 0;
    for (let i = 1; i < history.length; i++) {
        const a = history[i - 1].t;
        if (history[i].t - a <= 15 * 60000) continue;
        // Back when the server program first started again, if that's in the events log
        const st = events.filter(e => e.kind === "start" && /^Server started/.test(e.text) && e.t > a && e.t <= history[i].t).map(e => e.t);
        const b = st.length ? Math.min(...st) : history[i].t;
        const mine = outages.filter(o => o.start === a && /saved history/.test(o.why || ""));
        if (mine.length) { for (const o of mine) if (o.end !== b) { o.end = b; added++; } continue; }
        if (outages.some(o => o.id === "home" && o.start < b + 5 * 60000 && (o.end || Date.now()) > a - 5 * 60000)) continue;
        for (const id of ["home", "mc"]) outages.push({ id, start: a, end: b, why: "off (from the server's saved history, start within 5 min)" });
        added++;
    }
    if (added) { outages.sort((x, y) => x.start - y.start); saveOutages(); log(`outage log: ${added} added or corrected from saved history`); }
}, 15000);
const beat = () => { try { fs.writeFileSync(BEAT_FILE + ".tmp", JSON.stringify({ t: Date.now() })); fs.renameSync(BEAT_FILE + ".tmp", BEAT_FILE); } catch {} };
beat(); setInterval(beat, 30000);
let reachFails = 0, reachFirstFail = 0;
async function checkOwnReach() {
    let why = null;
    try {
        const r = await fetch("https://data.learnresearch.org/health?self=" + Date.now(), { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "GN-Server-self-check" } });
        if (r.status === 530 || r.status === 502) why = "Cloudflare couldn't reach the server (tunnel down)";
        await r.arrayBuffer().catch(() => {});
    } catch { why = "no internet"; }
    if (!why) { reachFails = 0; if (openOutage("home")) { outageEnd("home"); event("start", "Reachable again through Cloudflare"); } return; }
    if (++reachFails === 1) reachFirstFail = Date.now();
    if (reachFails === 2) { outageStart("home", reachFirstFail, why); event("warn", "Not reachable: " + why); }
}
setTimeout(() => { checkOwnReach(); setInterval(checkOwnReach, 120000); }, 60000);
let mcDownSince = null;
setInterval(() => {
    if (!mcServer.checkedAt) return;
    if (mcServer.online) { mcDownSince = null; outageEnd("mc"); }
    else { mcDownSince ||= mcServer.checkedAt; if (Date.now() - mcDownSince > 2 * 60000) outageStart("mc", mcDownSince, "GN Craft stopped answering"); }
}, 30000);

app.get("/api/status", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const saves = await fsp.readdir(SAVES_DIR).catch(() => []);
    let disk = null;
    try { const d = await fsp.statfs(ROOT); disk = { free: d.bavail * d.bsize, total: d.blocks * d.bsize }; } catch {}
    const last = history[history.length - 1] || null;
    res.json({
        ok: true, version: VERSION, uptime: Math.round(process.uptime()), now: Date.now(),   // process.uptime ignores clock changes
        live: liveCount,   // GN Light browsers on the live link (/api/live)
        cacheFiles: cacheStats.files, cacheBytes: cacheStats.bytes,
        players: saves.length, saveBytes, playsToday: Object.values(plays[today()] || {}).reduce((a, b) => a + b, 0),
        online: live.online, onlineHere: [...presence.values()].filter(p => p.t > Date.now() - ONLINE_MS).length, onlineFirestore: fsSessions.filter(p => p.t > Date.now() - ONLINE_MS).length,
        gamesFlagged: gameHealth().flagged.length,
        mirror: mirrorSummary(),
        rescue: rescueStats,
        offsite: offsiteSummary(),
        mcServer,
        mcSetup,
        minecraft: (() => { const m = readJson(path.join(STATE_DIR, "minecraft.json"), null); return m ? { step: m.step, java: m.java, amp: !!m.amp, playit: m.playitRunning, claimLink: !!m.playitClaim } : null; })(),
        compressed: { files: compStats.files, savedBytes: compStats.saved, waiting: compQueue.length },
        drive: drive.health || null,
        reachToday: reach[today()] || null,
        botsToday: bots[today()] || null,
        errorsToday: errorsDaily[today()] ? { total: errorsDaily[today()].total, topGames: Object.entries(errorsDaily[today()].games).map(([id, g]) => ({ id, name: g.name, n: g.n })).sort((a, b) => b.n - a.n).slice(0, 5) } : null,
        liveSaves: { today: liveSavesToday, toFirebase: liveSavesPromoted },
        authError,
        refusedSaves: Object.entries(refused).filter(([, r]) => Date.now() - r.at < 3600000).map(([u, r]) => ({ who: u.slice(0, 5), ...r })),
        firebase: { ...fbUseSummary(), mirror: Object.fromEntries(fsMirrorOk), streams: streamCount },
        biggestPlayers: [...usage].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([u, b]) => ({ who: u.slice(0, 5), mb: Math.round(b / 1e5) / 10 })),
        sync: { ...syncStatus, everyMs: SYNC_EVERY_MS },
        system: { load: os.loadavg()[0], cpus: os.cpus().length, memUsed: os.totalmem() - os.freemem(), memTotal: os.totalmem(), rss: process.memoryUsage().rss, hostUptime: os.uptime(), disk, node: process.version },
        thisMinute: { req: minute.req, saves: minute.saves, gh: minute.gh, plays: minute.plays }, lastMinute: last,
        events: events.slice(-20).reverse(),
        outages: outages.filter(o => !o.end || Date.now() - o.end < 31 * 86400000).slice(-60)
    });
});
app.get("/api/history", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ interval: 60000, points: history });
});

// ── Multiplayer games (play/agar-online, play/drawing, play/survev, play/suroi, play/swordbattle) ──
// Each game server runs here on 127.0.0.1, set up and kept running (pm2) by its own
// script that update.sh runs: agar.sh, games.sh. Browsers reach them through the
// tunnel at data.learnresearch.org: gameProxy (HTTP) and gameUpgrade (WebSocket) below
// pass each route straight through to its game server, so nothing new is opened to the
// internet. Players keep their real IP in X-Forwarded-For / CF-Connecting-IP (from the
// tunnel); the games are set up for whole schools sharing one IP.
const AGAR_PORT = 4500, AGAR_STATS_PORT = 4501;
const GAME_MAX_CONN = 400;
const GAME_ROUTES = [
    // Agar Online (agar.sh, MultiOgarII): WebSocket only, at its root
    { game: "agar", re: /^\/agar\/ws\/?(\?.*)?$/, wsOnly: true, to: () => ({ port: AGAR_PORT, path: "/" }) },
    // Drawing game (games.sh, Scribble.rs): runs under /draw itself (ROOT_PATH=draw)
    { game: "draw", re: /^\/draw(\/.*)?$/, to: (m, url) => ({ port: 4510, path: url }) },
    // Survev (games.sh): API server, the game server (ping test), and one port per running match
    { game: "survev", re: /^\/survev(\/api\/.*|\/stats\/.*|\/team_v2.*)$/, to: m => ({ port: 4520, path: m[1] }) },
    { game: "survev", re: /^\/survev(\/ptc.*)$/, to: m => ({ port: 4521, path: m[1] }) },
    { game: "survev", re: /^\/survev\/p(\d{4})(\/.*)$/, to: m => { const port = Number(m[1]); return port >= 4530 && port < 4560 ? { port, path: m[2] } : null; } },
    // Suroi (games.sh): main server (API, team rooms) and one port per match: /suroi/game/<n> = port 4570+n
    { game: "suroi", re: /^\/suroi\/game\/(\d)(\/.*)?$/, to: m => { const n = Number(m[1]); return n >= 1 && n <= 5 ? { port: 4570 + n, path: m[2] || "/" } : null; } },
    { game: "suroi", re: /^\/suroi(\/.*)$/, to: m => ({ port: 4570, path: m[1] }) },
    // Shell Shockers (games.sh, LegacyShell): item data, the game, and its page
    { game: "shell", re: /^\/shell\/svc\/?(\?.*)?$/, wsOnly: true, to: () => ({ port: 4590, path: "/" }) },
    { game: "shell", re: /^\/shell\/game\/?(\?.*)?$/, wsOnly: true, to: () => ({ port: 4591, path: "/" }) },
    { game: "shell", re: /^\/shell(\/[^?]*)(\?.*)?$/, to: m => ({ port: 4592, path: m[1] + (m[2] || "") }) },
    // Swordbattle.io (games.sh)
    { game: "sword", re: /^\/sword(\/[^?]*)?(\?.*)?$/, to: m => ({ port: 4580, path: (m[1] || "/") + (m[2] || "") }) },
];
const gameConns = {};
function gameRoute(url) {
    for (const r of GAME_ROUTES) {
        const m = r.re.exec(url || "");
        if (!m) continue;
        const t = r.to(m, url);
        if (t) return Object.assign({ game: r.game, wsOnly: !!r.wsOnly }, t);
    }
    return null;
}
const http = require("http");
// The player's IP for the games: the tunnel sends CF-Connecting-IP; without it, the first X-Forwarded-For or the socket
function gameClientIp(req) {
    const f = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return (f || (req.socket && req.socket.remoteAddress) || "127.0.0.1").replace(/^::ffff:/, "");
}
function gameProxy(req, res, next) {
    const g = gameRoute(req.url);
    if (!g || g.wsOnly) return next();
    const headers = Object.assign({}, req.headers);
    if (!headers["cf-connecting-ip"]) headers["cf-connecting-ip"] = gameClientIp(req);
    const up = http.request({ host: "127.0.0.1", port: g.port, method: req.method, path: g.path, headers }, r => {
        const h = Object.assign({}, r.headers);
        if (!h["access-control-allow-origin"]) h["access-control-allow-origin"] = "*";
        res.writeHead(r.statusCode, h);
        r.pipe(res);
    });
    up.setTimeout(30000, () => up.destroy());
    up.on("error", () => { if (!res.headersSent) res.status(503).json({ error: "game server offline", game: g.game }); else res.destroy(); });
    req.pipe(up);
}
function gameUpgrade(req, socket, head) {
    const g = gameRoute(req.url);
    if (!g) return false;
    if ((gameConns[g.game] || 0) >= GAME_MAX_CONN) { socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); return true; }
    gameConns[g.game] = (gameConns[g.game] || 0) + 1;
    let connected = false, closed = false;
    const up = net.connect(g.port, "127.0.0.1");
    const close = () => { if (closed) return; closed = true; gameConns[g.game]--; up.destroy(); socket.destroy(); };
    up.setNoDelay(true); socket.setNoDelay(true);
    up.on("connect", () => {
        connected = true;
        let h = `GET ${g.path} HTTP/1.1\r\n`;
        for (let i = 0; i < req.rawHeaders.length; i += 2) h += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
        if (!req.headers["cf-connecting-ip"]) h += `CF-Connecting-IP: ${gameClientIp(req)}\r\n`;
        up.write(h + "\r\n");
        if (head && head.length) up.write(head);
        up.pipe(socket); socket.pipe(up);
    });
    up.on("error", () => {
        if (!connected && !socket.destroyed) { try { socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); } catch {} }
        close();
    });
    socket.on("error", close); up.on("close", close); socket.on("close", close);
    return true;
}
// ── Poly Track multiplayer (GN Originals games/polytrack, Kodub's 0.6.3) ─────
// Kodub gave GN 2.0 permission to run its own lobby server for this copy, kept
// completely separate from the official servers, leaderboards and players. Races are
// player-to-player (WebRTC); this only passes invites and connection details between
// the host and the players joining, the same way the official lobby does:
//   wss://data.learnresearch.org/polytrack/multiplayer/host   (the player hosting)
//   wss://data.learnresearch.org/polytrack/multiplayer/join   (players joining with a code)
//   https://data.learnresearch.org/polytrack/iceServers       (STUN, and TURN if set up)
// Optional TURN relay (for players whose networks block direct connections): put
// {"keyId":"…","apiToken":"…"} from a Cloudflare Realtime TURN key in state/polytrack-turn.json.
const PT_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PT_MAX_HOSTS = 300, PT_MAX_HOSTS_PER_IP = 60, PT_MAX_JOINS = 600;
const ptHosts = new Map();      // invite code -> { ws, key, ip, sessions: Map(session -> join ws) }
const ptKeys = new Map();       // host key -> invite code (so a renewed invite keeps its code)
let ptJoins = 0, ptStats = { hosted: 0, joined: 0 };
let ptTurn = { at: 0, list: null };
const PT_STUN = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
async function ptIceServers() {
    let cfg = null;
    try { cfg = JSON.parse(fs.readFileSync(path.join(STATE_DIR, "polytrack-turn.json"), "utf8")); } catch {}
    if (!cfg || !cfg.keyId || !cfg.apiToken) return PT_STUN;
    if (ptTurn.list && Date.now() - ptTurn.at < 3600000) return ptTurn.list;
    try {
        const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(cfg.keyId)}/credentials/generate-ice-servers`, {
            method: "POST", headers: { Authorization: "Bearer " + cfg.apiToken, "Content-Type": "application/json" },
            body: JSON.stringify({ ttl: 6 * 3600 }), signal: AbortSignal.timeout(8000)
        });
        const j = await r.json();
        const raw = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [];
        const list = raw.filter(s => s && s.urls).map(s => {
            const o = { urls: Array.isArray(s.urls) ? s.urls.filter(u => !/:53\b/.test(u)) : s.urls };
            if (s.username) o.username = s.username;
            if (s.credential) o.credential = s.credential;
            return o;
        });
        if (list.length) { ptTurn = { at: Date.now(), list: PT_STUN.concat(list) }; return ptTurn.list; }
    } catch (e) { log("polytrack TURN:", e.message); }
    return PT_STUN;
}
app.get("/polytrack/iceServers", async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*"); res.set("Cache-Control", "no-store");
    res.json(await ptIceServers());
});
app.get("/api/polytrack", (req, res) => {
    res.set("Cache-Control", "no-store"); res.set("Access-Control-Allow-Origin", "*");
    let lobbies = 0, joining = 0;
    for (const h of ptHosts.values()) { if (h.ws) lobbies++; joining += h.sessions.size; }
    res.json({ online: true, lobbies, joining, totals: ptStats });
});

// Poly Track Track of the Week, cached for GN 2.0 players (Kodub said yes, Dec 11 2026:
// "Fetching and caching the Track of the Week data on your server every 10 minutes is
// … completely fine"). Only asks Kodub when it's needed: when a player opens Track of
// the Week and the cached week has ended (or there's none yet), shared by every player,
// instead of each player asking vps.kodub.com (blocked for our site / school filters).
// The track file and its pictures are cached too, and the game gets them from here.
const PT_TOTW_SRC = "https://vps.kodub.com/v6/trackOfTheWeek?version=0.6.3";
const PT_TOTW_RETRY = 10 * 60000;
const PT_TOTW_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9",
    "Origin": "https://www.kodub.com", "Referer": "https://www.kodub.com/"
};   // after a failure, or while Kodub has no track this week
let ptTotw = { at: 0, body: null, files: {}, trying: null };
async function ptTotwGet(url, binary) {
    // Asked the way the official game asks from a browser on Kodub's site (Kodub OK'd
    // this server caching Track of the Week; vps.kodub.com only answers browser requests)
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: PT_TOTW_HEADERS });
    if (!r.ok) throw new Error(url + " said " + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) throw new Error("too big: " + url);
    return { buf, type: binary ? (r.headers.get("content-type") || "application/octet-stream") : "text/plain; charset=utf-8" };
}
async function ptTotwRefresh() {
    const j = JSON.parse((await ptTotwGet(PT_TOTW_SRC, false)).buf.toString("utf8"));
    if (!j || typeof j !== "object" || typeof j.serverTime !== "string") throw new Error("unexpected reply");
    const files = {};
    const c = j.current;
    if (c && typeof c === "object" && typeof c.trackId === "string") {
        const id = c.trackId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "track";
        const abs = u => new URL(u, PT_TOTW_SRC).href;
        const withVersion = u => u + (u.includes("?") ? "&" : "?") + "version=0.6.3";
        const mine = kind => `https://data.learnresearch.org/polytrack/totw/${id}/${kind}`;
        const same = ptTotw.body && ptTotw.body.current && ptTotw.body.current.trackId === c.trackId;
        for (const [field, kind, bin] of [["trackUrl", "track", false], ["thumbnailUrl", "thumbnail", true], ["coverUrl", "cover", true]]) {
            if (typeof c[field] !== "string") continue;
            // the same week's files don't change: keep the copies already here
            files[kind] = same && ptTotw.files[kind] ? ptTotw.files[kind] : await ptTotwGet(withVersion(abs(c[field])), bin);
            c[field] = mine(kind);
        }
    }
    if (c && c.trackId && !(ptTotw.body && ptTotw.body.current && ptTotw.body.current.trackId === c.trackId)) activity("mirror", `Poly Track: downloaded this week's Track of the Week${c.name ? ` ("${String(c.name).slice(0, 60)}")` : ""}`);
    ptTotw = { at: Date.now(), body: j, serverAt: new Date(j.serverTime).getTime(), files, trying: null };
    ptTotwArchive(j.current, files);
}
// Every Track of the Week is kept for good (state/polytrack-totw-archive/<track id>/), so
// once its week ends it shows in the game's Community tracks > Past TOTW (/polytrack/extraTracks).
// It keeps its track id, so its records and GN 2.0 leaderboard carry on.
const PT_ARCHIVE = path.join(STATE_DIR, "polytrack-totw-archive");
let ptArchiveList = null;
function ptTotwArchive(c, files) {
    if (!c || typeof c.trackId !== "string" || !/^[0-9a-f]{64}$/.test(c.trackId) || !files.track) return;
    const dir = path.join(PT_ARCHIVE, c.trackId);
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "track"), files.track.buf);
        if (files.thumbnail) { fs.writeFileSync(path.join(dir, "thumbnail"), files.thumbnail.buf); }
        fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({
            id: c.trackId, name: String(c.name || "Track of the Week").slice(0, 100), author: c.author == null ? null : String(c.author).slice(0, 100),
            lastModified: c.lastModified || null, environment: Number.isSafeInteger(c.environment) ? c.environment : 0, endTime: c.endTime,
            thumbnailType: files.thumbnail ? files.thumbnail.type : null, savedAt: Date.now()
        }));
        ptArchiveList = null;
    } catch (e) { log("Track of the Week archive:", e.message); }
}
function ptArchiveRead() {
    if (ptArchiveList && Date.now() - ptArchiveList.at < 5 * 60000) return ptArchiveList.list;
    const list = [];
    let ids = [];
    try { ids = fs.readdirSync(PT_ARCHIVE); } catch {}
    for (const id of ids) {
        const m = readJson(path.join(PT_ARCHIVE, id, "meta.json"), null);
        if (m && m.id === id) list.push(m);
    }
    list.sort((a, b) => Date.parse(b.endTime) - Date.parse(a.endTime));
    ptArchiveList = { at: Date.now(), list };
    return list;
}
app.get("/polytrack/extraTracks", (req, res) => {
    res.set("Access-Control-Allow-Origin", "*"); res.set("Cache-Control", "public, max-age=300");
    const base = "https://data.learnresearch.org/polytrack/totw-archive/";
    res.json(ptArchiveRead().filter(m => Date.parse(m.endTime) < Date.now()).map(m => ({
        id: m.id, group: "Past TOTW", name: m.name, author: m.author, lastModified: m.lastModified, environment: m.environment,
        trackUrl: base + m.id + "/track", thumbnail: m.thumbnailType ? base + m.id + "/thumbnail" : "images/blank_flag.svg"
    })));
});
app.get("/polytrack/totw-archive/:id/:kind", (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    const id = req.params.id, kind = req.params.kind;
    if (!/^[0-9a-f]{64}$/.test(id) || (kind !== "track" && kind !== "thumbnail")) return res.status(404).send("Not found");
    const m = readJson(path.join(PT_ARCHIVE, id, "meta.json"), null);
    if (!m) return res.status(404).send("Not found");
    res.set("Cache-Control", "public, max-age=86400");
    res.type(kind === "track" ? "text/plain; charset=utf-8" : (m.thumbnailType || "application/octet-stream"));
    res.sendFile(path.join(PT_ARCHIVE, id, kind), err => { if (err && !res.headersSent) res.status(404).send("Not found"); });
});
async function ptTotwFresh() {
    const c = ptTotw.body && ptTotw.body.current;
    // This week's track stays the same until its end time: nothing to ask until then
    if (c && Date.parse(c.endTime) > Date.now()) return;
    // Week over (or none this week) but Kodub hasn't put up the next one: at most every 10 minutes
    if (ptTotw.body && Date.now() - ptTotw.at < PT_TOTW_RETRY) return;
    if (ptTotw.failedAt && Date.now() - ptTotw.failedAt < PT_TOTW_RETRY) return;   // Kodub said no or is down: don't ask again for every player
    if (!ptTotw.trying) ptTotw.trying = ptTotwRefresh().then(() => { ptTotw.lastError = null; }).catch(e => { log("Track of the Week:", e.message); ptTotw.trying = null; ptTotw.failedAt = Date.now(); ptTotw.lastError = String(e && (e.cause && e.cause.code || e.message) || e).slice(0, 300); });
    await ptTotw.trying;
}
app.get("/polytrack/trackOfTheWeek", async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*"); res.set("Cache-Control", "no-store");
    await ptTotwFresh();
    if (!ptTotw.body) return res.status(502).json({ error: "Track of the Week isn't available right now" });
    // Kodub's clock moved on since the cached copy: the game works out the time left from it
    const out = Object.assign({}, ptTotw.body, { serverTime: new Date(ptTotw.serverAt + (Date.now() - ptTotw.at)).toISOString() });
    res.json(out);
});
// For status pages: is the Track of the Week cache working, and if not, why
app.get("/api/polytrack/totw", (req, res) => {
    res.set("Cache-Control", "no-store"); res.set("Access-Control-Allow-Origin", "*");
    const c = ptTotw.body && ptTotw.body.current;
    res.json({ cached: !!ptTotw.body, track: c ? c.name : null, fetchedAt: ptTotw.at || null, failedAt: ptTotw.failedAt || null, error: ptTotw.lastError || null });
});
app.get("/polytrack/totw/:id/:kind", async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    await ptTotwFresh();
    const c = ptTotw.body && ptTotw.body.current, f = ptTotw.files[req.params.kind];
    if (!c || !f || String(c.trackId).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) !== req.params.id) return res.status(404).send("Not this week's track");
    res.set("Cache-Control", "public, max-age=600");
    res.type(f.type).send(f.buf);
});

// ── Poly Track leaderboard, GN 2.0 only ──────────────────────────────────────────
// A leaderboard of GN 2.0 players' own, completely separate from Kodub's official one
// (Kodub's condition for hosting the game). Same calls and answers as the official
// server, so the game's Leaderboard, ghosts, "Only verified" and Admin screens all work:
//   GET  /polytrack/lb/leaderboard          a track's ranking (+ your own entry)
//   GET  /polytrack/lb/leaderboardUserEntry your own entry
//   GET  /polytrack/lb/recordings           ghosts (the recorded runs)
//   POST /polytrack/lb/leaderboard          submit a run (kept: each player's best per track)
//   GET/POST /polytrack/lb/user             nickname, flag, car
//   POST /polytrack/lb/verifyRecordings     verifiers only: replayed runs' results in, pending runs out
// New runs are Pending until a verifier's game replays them with the real physics (the
// GN 2.0 Server runs one, see games.sh "Poly Track verifier"). Verifiers are listed (by
// token hash) in state/polytrack-verifiers.json; they also get the in-game Admin screen.
// Stored in state/polytrack-lb/: one file per track, users.json, meta.json.
const PLB_DIR = path.join(STATE_DIR, "polytrack-lb");
const PLB = { tracks: new Map(), dirty: new Set(), users: null, meta: null, saveTimer: null, lastSubmit: new Map() };
const PLB_STATE = { Pending: 0, Verified: 1, Invalid: 2, InvalidDuplicate: 3, InvalidManual: 4 };
const PLB_MAX_PER_TRACK = 20000, PLB_MAX_TRACKS = 5000, PLB_MAX_FRAMES = 1e8;
const plbHex64 = s => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const plbHash = token => crypto.createHash("sha256").update(String(token)).digest("hex");
function plbLoad() {
    if (PLB.meta) return;
    try { fs.mkdirSync(PLB_DIR, { recursive: true }); } catch {}
    PLB.meta = readJson(path.join(PLB_DIR, "meta.json"), null) || { nextId: 1, ids: {} };   // ids: record id -> track id
    PLB.users = readJson(path.join(PLB_DIR, "users.json"), null) || {};
}
function plbTrack(trackId, create) {
    plbLoad();
    if (PLB.tracks.has(trackId)) return PLB.tracks.get(trackId);
    const f = path.join(PLB_DIR, trackId + ".json");
    let t = readJson(f, null);
    if (!t) {
        if (!create) return null;
        try { if (fs.readdirSync(PLB_DIR).length > PLB_MAX_TRACKS) return null; } catch {}
        t = { entries: [] };
    }
    PLB.tracks.set(trackId, t);
    return t;
}
function plbSaveSoon(trackId) {
    if (trackId) PLB.dirty.add(trackId);
    PLB.dirty.add("_meta");
    if (PLB.saveTimer) return;
    PLB.saveTimer = setTimeout(() => {
        PLB.saveTimer = null;
        const write = (name, obj) => { const f = path.join(PLB_DIR, name); try { fs.writeFileSync(f + ".tmp", JSON.stringify(obj)); fs.renameSync(f + ".tmp", f); } catch (e) { log("polytrack lb save:", e.message); } };
        for (const id of PLB.dirty) {
            if (id === "_meta") { write("meta.json", PLB.meta); write("users.json", PLB.users); }
            else if (PLB.tracks.has(id)) write(id + ".json", PLB.tracks.get(id));
        }
        PLB.dirty.clear();
    }, 2000);
}
function plbVerifiers() { return new Set(readJson(path.join(STATE_DIR, "polytrack-verifiers.json"), []) || []); }
// Leaderboard names are seen by everyone: no swear words (masked) and no blank names
const PLB_BAD = /(f+u+c+k|s+h+i+t|b+i+t+c+h|c+u+n+t|d+i+c+k|p+u+s+s+y|n+i+g+g|f+a+g+g?o*t|a+s+s+h+o+l+e|w+h+o+r+e|s+l+u+t|r+e+t+a+r+d|p+e+n+i+s|v+a+g+i+n+a|c+o+c+k|p+o+r+n|r+a+p+e)/gi;
const PLB_INVISIBLE = new RegExp("[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");
function plbNick(s) {
    let n = String(s || "").replace(PLB_INVISIBLE, "").trim();
    if (!n) n = "Player";
    n = Array.from(n).slice(0, 50).join("");
    return n.replace(PLB_BAD, m => "*".repeat(m.length));
}
const plbCountry = c => typeof c === "string" && /^[A-Za-z]{2}$/.test(c) ? c.toUpperCase() : null;
const plbCar = c => typeof c === "string" && c.length <= 2000 && /^[A-Za-z0-9_\-+/=.~%]*$/.test(c) ? c : "";
function plbRanked(t, onlyVerified, includeInvalid) {
    const keep = e => includeInvalid ? true : onlyVerified ? e.state === PLB_STATE.Verified : e.state <= PLB_STATE.Verified;
    return t.entries.filter(keep).sort((a, b) => a.frames - b.frames || a.id - b.id);
}
function plbPosition(ranked, userHash) {
    const i = ranked.findIndex(e => e.u === userHash);
    return i < 0 ? null : { position: i + 1, frames: ranked[i].frames, id: ranked[i].id };
}
function plbForm(req) {   // the game posts application/x-www-form-urlencoded
    return new Promise(resolve => {
        if (req.body && typeof req.body === "object" && Object.keys(req.body).length) return resolve(req.body);
        let s = "", over = false;
        req.on("data", c => { if (over) return; s += c; if (s.length > 300000) { over = true; resolve(null); } });
        req.on("end", () => { if (!over) resolve(Object.fromEntries(new URLSearchParams(s))); });
        req.on("error", () => resolve(null));
    });
}
const plbCors = res => { res.set("Access-Control-Allow-Origin", "*"); res.set("Cache-Control", "no-store"); };
app.options(/^\/polytrack\/lb\//, (req, res) => { plbCors(res); res.set("Access-Control-Allow-Headers", "Content-Type"); res.set("Access-Control-Allow-Methods", "GET, POST"); res.sendStatus(204); });

app.get("/polytrack/lb/leaderboard", (req, res) => {
    plbCors(res);
    const trackId = String(req.query.trackId || ""), onlyVerified = req.query.onlyVerified === "true";
    const skip = Math.max(0, Math.min(1e6, parseInt(req.query.skip, 10) || 0)), amount = Math.max(1, Math.min(100, parseInt(req.query.amount, 10) || 20));
    const me = typeof req.query.userTokenHash === "string" && plbHex64(req.query.userTokenHash) ? req.query.userTokenHash : null;
    if (!plbHex64(trackId)) return res.status(400).send("Bad track");
    const t = plbTrack(trackId, false);
    if (!t) return res.json({ total: 0, entries: [], userEntry: null });
    // Verifiers (the Admin screen) also see invalid runs, so they can undo an invalidation
    const ranked = plbRanked(t, onlyVerified, !onlyVerified && me && plbVerifiers().has(me));
    res.json({
        total: ranked.length,
        entries: ranked.slice(skip, skip + amount).map(e => {
            const u = PLB.users[e.u] || {};
            return { id: e.id, userId: e.u, nickname: u.nickname || "Player", countryCode: u.countryCode || null, frames: e.frames, time: e.time, carStyle: u.carStyle || e.carStyle || "", verifiedState: e.state };
        }),
        userEntry: me ? plbPosition(ranked, me) : null
    });
});
app.get("/polytrack/lb/leaderboardUserEntry", (req, res) => {
    plbCors(res);
    const trackId = String(req.query.trackId || ""), me = String(req.query.userTokenHash || "");
    if (!plbHex64(trackId) || !plbHex64(me)) return res.status(400).send("Bad request");
    const t = plbTrack(trackId, false);
    res.json(t ? plbPosition(plbRanked(t, req.query.onlyVerified === "true", false), me) : null);
});
app.get("/polytrack/lb/recordings", (req, res) => {
    plbCors(res); plbLoad();
    const ids = String(req.query.ids || "").split(",").slice(0, 50).map(n => parseInt(n, 10));
    res.json(ids.map(id => {
        const trackId = PLB.meta.ids[id], t = trackId && plbTrack(trackId, false), e = t && t.entries.find(x => x.id === id);
        return e ? { recording: e.rec, verifiedState: e.state, frames: e.frames, carStyle: (PLB.users[e.u] || {}).carStyle || e.carStyle || "" } : null;
    }));
});
app.get("/polytrack/lb/user", (req, res) => {
    plbCors(res); plbLoad();
    const token = String(req.query.userToken || "");
    if (!token || token.length > 200) return res.status(400).send("Bad token");
    const h = plbHash(token), u = PLB.users[h], verifier = plbVerifiers().has(h);
    // A verifier who hasn't raced yet still has to be told, or the game never shows the Verifier button
    if (!u && verifier) return res.json({ nickname: "Verifier", countryCode: null, carStyle: "", isVerifier: true });
    res.json(u ? { nickname: u.nickname, countryCode: u.countryCode, carStyle: u.carStyle || "", isVerifier: verifier } : null);
});
app.post("/polytrack/lb/user", async (req, res) => {
    plbCors(res); plbLoad();
    const b = await plbForm(req);
    if (!b || !b.userToken || String(b.userToken).length > 200) return res.status(400).send("Bad request");
    const h = plbHash(b.userToken);
    PLB.users[h] = { nickname: plbNick(b.nickname), countryCode: plbCountry(b.countryCode), carStyle: plbCar(b.carStyle), at: Date.now() };
    plbSaveSoon(null);
    res.send("");
});
app.post("/polytrack/lb/leaderboard", async (req, res) => {
    plbCors(res); plbLoad();
    const b = await plbForm(req);
    if (!b) return res.status(400).send("Bad request");
    const token = String(b.userToken || ""), trackId = String(b.trackId || ""), frames = parseInt(b.frames, 10), rec = String(b.recording || "");
    if (!token || token.length > 200 || !plbHex64(trackId) || !Number.isSafeInteger(frames) || frames <= 0 || frames > PLB_MAX_FRAMES || !rec || rec.length > 10000 || !/^[A-Za-z0-9_\-+/=.~%]*$/.test(rec)) return res.status(400).send("Bad run");
    const h = plbHash(token);
    const last = PLB.lastSubmit.get(h) || 0;
    if (Date.now() - last < 2000) return res.status(429).send("Too fast");
    PLB.lastSubmit.set(h, Date.now());
    if (PLB.lastSubmit.size > 50000) PLB.lastSubmit.clear();
    const t = plbTrack(trackId, true);
    if (!t) return res.status(507).send("Leaderboard full");
    PLB.users[h] = { nickname: plbNick(b.nickname), countryCode: plbCountry(b.countryCode), carStyle: plbCar(b.carStyle), at: Date.now() };
    const onlyVerified = b.onlyVerified === "true";
    const before = plbPosition(plbRanked(t, onlyVerified, false), h);
    const mine = t.entries.find(e => e.u === h);
    let id;
    if (mine && mine.state !== PLB_STATE.InvalidManual && mine.frames <= frames && mine.state <= PLB_STATE.Verified) {
        id = mine.id;   // not faster than their best: nothing changes
    } else {
        if (mine && mine.state === PLB_STATE.InvalidManual) return res.json({ uploadId: mine.id, previousPosition: 0, newPosition: 0 });   // removed by staff
        if (!mine && t.entries.length >= PLB_MAX_PER_TRACK) return res.status(507).send("Leaderboard full");
        // the same run already on this track from someone else: a copy
        const dup = t.entries.some(e => e.u !== h && e.rec === rec);
        id = PLB.meta.nextId++;
        const entry = { id, u: h, frames, time: new Date().toISOString(), carStyle: plbCar(b.carStyle), rec, state: dup ? PLB_STATE.InvalidDuplicate : PLB_STATE.Pending };
        if (mine) { delete PLB.meta.ids[mine.id]; Object.assign(mine, entry); } else t.entries.push(entry);
        PLB.meta.ids[id] = trackId;
    }
    plbSaveSoon(trackId);
    const after = plbPosition(plbRanked(t, onlyVerified, false), h);
    res.json({ uploadId: id, previousPosition: before ? before.position : 0, newPosition: after ? after.position : 0 });
});
// Poly Track's own player key (kept by the game in the browser) -> GN 2.0 account,
// sent by the site when Poly Track is opened while signed in (js/app.js), so a
// verified run on this leaderboard can pay that account Gamble Zone tokens.
const PT_LINKS_FILE = path.join(STATE_DIR, "polytrack-links.json");
const ptLinks = readJson(PT_LINKS_FILE, {});     // token hash -> uid
app.post("/api/polytrack/link", express.json({ limit: "4kb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const uid = await tokenUid(req);
    if (!uid) return res.status(401).json({ error: "Sign in first." });
    const tokens = Array.isArray(req.body && req.body.tokens) ? req.body.tokens.slice(0, 6) : [];
    let n = 0;
    for (const t of tokens) {
        if (typeof t !== "string" || !t || t.length > 200) continue;
        const h = plbHash(t);
        if (plbVerifiers().has(h)) continue;     // never the server's verifier
        if (ptLinks[h] !== uid) { ptLinks[h] = uid; n++; }
    }
    if (n) writeJson(PT_LINKS_FILE, ptLinks).catch(() => {});
    res.json({ ok: true });
});
// A run just verified: its place among verified runs pays its player (casino.js earn.ptPlace)
function ptPayVerified(trackId, t, entry) {
    const uid = ptLinks[entry.u];
    if (!uid || !casinoApi || !casinoApi.earn) return;
    const pos = plbPosition(plbRanked(t, true, false), entry.u);
    if (!pos || pos.id !== entry.id || pos.position > 10) return;
    casinoApi.earn.ptPlace(uid, trackId, pos.position, ptTrackName(trackId)).catch(e => log("earn polytrack", e.message));
}
function ptTrackName(trackId) {
    try { const m = readJson(path.join(PT_ARCHIVE, trackId, "meta.json"), null); if (m && m.name) return String(m.name).slice(0, 40); } catch {}
    return "";
}
app.post("/polytrack/lb/verifyRecordings", async (req, res) => {
    plbCors(res); plbLoad();
    const b = await plbForm(req);
    if (!b || !b.userToken) return res.status(400).send("Bad request");
    if (!plbVerifiers().has(plbHash(b.userToken))) return res.status(403).send("Not a verifier");
    let results = [];
    try { results = JSON.parse(b.recordings || "[]"); } catch {}
    for (const r of Array.isArray(results) ? results.slice(0, 500) : []) {
        if (!r || !Number.isSafeInteger(r.id) || !Number.isSafeInteger(r.verifiedState) || r.verifiedState < 0 || r.verifiedState > 4) continue;
        const trackId = PLB.meta.ids[r.id], t = trackId && plbTrack(trackId, false), e = t && t.entries.find(x => x.id === r.id);
        if (e) {
            const was = e.state;
            e.state = r.verifiedState; plbSaveSoon(trackId);
            if (was !== PLB_STATE.Verified && e.state === PLB_STATE.Verified) ptPayVerified(trackId, t, e);
        }
    }
    const trackId = String(b.trackId || ""), maxFrames = parseInt(b.maxFrames, 10) || PLB_MAX_FRAMES;
    if (!plbHex64(trackId)) return res.json({ unverifiedRecordings: [], exhaustive: true, estimatedRemaining: null });
    const t = plbTrack(trackId, false);
    const pending = t ? t.entries.filter(e => e.state === PLB_STATE.Pending && e.frames <= maxFrames).sort((a, c) => a.frames - c.frames) : [];
    const batch = pending.slice(0, 10);
    res.json({
        unverifiedRecordings: batch.map(e => ({ id: e.id, recording: e.rec, frames: e.frames })),
        exhaustive: pending.length <= batch.length,
        estimatedRemaining: b.getEstimatedRemaining === "true" ? pending.length : null
    });
});
// For status pages
app.get("/api/polytrack/leaderboard", (req, res) => {
    plbCors(res); plbLoad();
    let runs = 0, pending = 0;
    for (const t of PLB.tracks.values()) for (const e of t.entries) { runs++; if (e.state === PLB_STATE.Pending) pending++; }
    res.json({ players: Object.keys(PLB.users).length, tracksLoaded: PLB.tracks.size, runsInLoadedTracks: runs, pendingInLoadedTracks: pending, verifiers: plbVerifiers().size, verifier: readJson(path.join(STATE_DIR, "polytrack-verifier.json"), null) });
});

// A small WebSocket (RFC 6455) for these text-only messages, so no new package is needed
function ptAccept(req, socket, head) {
    const key = req.headers["sec-websocket-key"];
    if (String(req.headers.upgrade || "").toLowerCase() !== "websocket" || !key) { socket.destroy(); return null; }
    const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
    socket.setNoDelay(true);
    const ws = { onmessage: null, onclose: null, open: true };
    let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0), parts = [], partLen = 0;
    const frame = (op, data) => {
        const len = data.length;
        const hdr = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255]) : null;
        if (!hdr) { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); return Buffer.concat([h, data]); }
        return Buffer.concat([hdr, data]);
    };
    ws.send = text => { if (ws.open && !socket.destroyed) try { socket.write(frame(1, Buffer.from(text, "utf8"))); } catch {} };
    ws.close = () => {
        if (!ws.open) return;
        ws.open = false;
        try { socket.end(frame(8, Buffer.from([0x03, 0xe8]))); } catch {}
        setTimeout(() => socket.destroy(), 2000).unref();
        if (ws.onclose) ws.onclose();
    };
    const gone = () => { if (ws.open) { ws.open = false; if (ws.onclose) ws.onclose(); } socket.destroy(); };
    const parse = () => {
        while (buf.length >= 2) {
            const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
            let len = buf[1] & 0x7f, off = 2;
            if (!masked) return gone();
            if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
            else if (len === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > 65536n) return gone(); len = Number(big); off = 10; }
            if (len > 65536) return gone();
            if (buf.length < off + 4 + len) return;
            const mask = buf.subarray(off, off + 4), data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
            for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
            buf = buf.subarray(off + 4 + len);
            if (op === 8) return ws.close();
            if (op === 9) { try { socket.write(frame(10, data)); } catch {} continue; }
            if (op === 10) continue;
            if (op === 2) return gone();                       // only text is used
            if (op === 1 || op === 0) {
                parts.push(data); partLen += data.length;
                if (partLen > 65536) return gone();
                if (fin) { const text = Buffer.concat(parts).toString("utf8"); parts = []; partLen = 0; if (ws.onmessage) ws.onmessage(text); }
                continue;
            }
            return gone();
        }
    };
    socket.on("data", d => { buf = buf.length ? Buffer.concat([buf, d]) : d; if (buf.length > 200000) return gone(); parse(); });
    socket.on("error", gone); socket.on("close", gone); socket.on("end", gone);
    if (buf.length) setImmediate(parse);
    return ws;
}
const ptJson = t => { try { const o = JSON.parse(t); return o && typeof o === "object" && !Array.isArray(o) ? o : null; } catch { return null; } };
const ptStr = (v, max) => typeof v === "string" && v.length <= max;
function ptNewCode() {
    for (let tries = 0; tries < 50; tries++) {
        let c = ""; for (const b of crypto.randomBytes(6)) c += PT_CODE_CHARS[b % PT_CODE_CHARS.length];
        if (!ptHosts.has(c)) return c;
    }
    return null;
}
function ptHost(ws, ip) {
    let code = null, idle;
    const bump = () => { clearTimeout(idle); idle = setTimeout(() => ws.close(), 70000); };   // the game pings every 25 s
    bump();
    ws.onmessage = async text => {
        bump();
        const m = ptJson(text);
        if (!m || typeof m.type !== "string") return ws.close();
        if (m.type === "ping") return ws.send(JSON.stringify({ version: "0.6.3", type: "pong" }));
        if (m.type === "createInvite") {
            if (code && ptHosts.get(code)?.ws === ws) {   // already hosting: same invite again
                return ws.send(JSON.stringify({ version: "0.6.3", type: "createInvite", inviteCode: code, key: ptHosts.get(code).key, timeoutMilliseconds: null, censoredNickname: null }));
            }
            let mine = 0, total = 0;
            for (const h of ptHosts.values()) if (h.ws) { total++; if (h.ip === ip) mine++; }
            if (total >= PT_MAX_HOSTS) { ws.send(JSON.stringify({ version: "0.6.3", type: "error", error: "TotalHostLimit" })); return ws.close(); }
            if (mine >= PT_MAX_HOSTS_PER_IP) { ws.send(JSON.stringify({ version: "0.6.3", type: "error", error: "IpLimit" })); return ws.close(); }
            // A host that lost its connection and comes back with its key keeps its code
            const old = ptStr(m.key, 64) ? ptKeys.get(m.key) : null;
            if (old && ptHosts.has(old) && !ptHosts.get(old).ws) code = old;
            else code = ptNewCode();
            if (!code) { ws.send(JSON.stringify({ version: "0.6.3", type: "error", error: "TotalHostLimit" })); return ws.close(); }
            const key = old === code ? m.key : crypto.randomBytes(24).toString("hex");
            const entry = ptHosts.get(code) || { sessions: new Map() };
            clearTimeout(entry.expire);
            Object.assign(entry, { ws, key, ip });
            ptHosts.set(code, entry); ptKeys.set(key, code); ptStats.hosted++;
            const nick = ptStr(m.nickname, 64) ? m.nickname.trim().slice(0, 32) || null : null;
            return ws.send(JSON.stringify({ version: "0.6.3", type: "createInvite", inviteCode: code, key, timeoutMilliseconds: null, censoredNickname: nick }));
        }
        const h = code && ptHosts.get(code);
        if (!h || h.ws !== ws || !ptStr(m.session, 64)) return;
        const j = h.sessions.get(m.session);
        if (!j) return;
        if (m.type === "acceptJoin") {
            if (!ptStr(m.answer, 60000)) return;
            j.send(JSON.stringify({ version: "0.6.3", type: "acceptJoin", answer: m.answer, mods: [], isModsVanillaCompatible: true, clientId: Number.isSafeInteger(m.clientId) && m.clientId > 0 ? m.clientId : 0 }));
            ptStats.joined++;
        } else if (m.type === "declineJoin") {
            j.send(JSON.stringify({ version: "0.6.3", type: "declineJoin", reason: ptStr(m.reason, 64) ? m.reason : "Unknown" }));
            setTimeout(() => j.close(), 500);
        } else if (m.type === "iceCandidate") {
            j.send(JSON.stringify({ version: "0.6.3", type: "iceCandidate", candidate: m.candidate && typeof m.candidate === "object" ? m.candidate : null }));
        }
    };
    ws.onclose = () => {
        clearTimeout(idle);
        const h = code && ptHosts.get(code);
        if (!h || h.ws !== ws) return;
        h.ws = null;
        for (const j of h.sessions.values()) j.close();
        h.sessions.clear();
        // Keep the code for 10 minutes so the host can come back to the same invite
        h.expire = setTimeout(() => { if (ptHosts.get(code) === h && !h.ws) { ptHosts.delete(code); ptKeys.delete(h.key); } }, 600000);
    };
}
function ptJoin(ws) {
    ptJoins++;
    let host = null, session = null, done = false;
    const life = setTimeout(() => ws.close(), 60000);   // only needed while connecting
    let queue = Promise.resolve(), seen = 0;
    // One at a time and in order: the join request has to reach the host before its connection details
    ws.onmessage = text => { if (++seen > 200) return ws.close(); queue = queue.then(() => handle(text)).catch(() => ws.close()); };
    const handle = async text => {
        const m = ptJson(text);
        if (!m) return ws.close();
        if (!session) {
            const code = ptStr(m.inviteCode, 16) ? m.inviteCode.trim().toUpperCase() : "";
            host = ptHosts.get(code);
            if (!host || !host.ws) { ws.send(JSON.stringify({ version: "0.6.3", type: "error", error: "ExpiredInvite" })); return setTimeout(() => ws.close(), 500); }
            if (!ptStr(m.offer, 60000) || !ptStr(m.nickname, 64)) return ws.close();
            const iceServers = await ptIceServers();
            if (!ws.open || !host.ws) return ws.close();
            session = crypto.randomBytes(12).toString("hex");
            host.sessions.set(session, ws);
            host.ws.send(JSON.stringify({
                version: ptStr(m.version, 32) ? m.version : "0.6.3", type: "joinInvite", session, offer: m.offer,
                mods: [], isModsVanillaCompatible: m.isModsVanillaCompatible !== false,
                nickname: m.nickname.slice(0, 32), countryCode: ptStr(m.countryCode, 8) ? m.countryCode : null,
                carStyle: ptStr(m.carStyle, 2000) ? m.carStyle : "", iceServers
            }));
            return;
        }
        if ("candidate" in m && host && host.ws && host.sessions.get(session) === ws)
            host.ws.send(JSON.stringify({ version: "0.6.3", type: "iceCandidate", session, candidate: m.candidate && typeof m.candidate === "object" ? m.candidate : null }));
    };
    ws.onclose = () => {
        if (done) return; done = true;
        ptJoins--; clearTimeout(life);
        if (host && session && host.sessions.get(session) === ws) {
            host.sessions.delete(session);
            if (host.ws) host.ws.send(JSON.stringify({ version: "0.6.3", type: "joinDisconnect", session }));
        }
    };
}
// Called from the server's WebSocket upgrade handler; true if it was a Poly Track address
function polytrackUpgrade(req, socket, head) {
    const m = /^\/polytrack\/multiplayer\/(host|join)\/?(\?.*)?$/.exec(req.url || "");
    if (!m) return false;
    if (m[1] === "join" && ptJoins >= PT_MAX_JOINS) { socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); return true; }
    const ws = ptAccept(req, socket, head);
    if (!ws) return true;
    const ip = String(req.headers["cf-connecting-ip"] || gameClientIp(req));
    if (m[1] === "host") ptHost(ws, ip); else ptJoin(ws);
    return true;
}

// ── WASM-4 netplay and I Spy a Ghost (PeerJS) lobbies ───────────────────────────
// Both are open source and play player-to-player (WebRTC) like Poly Track; the server
// only passes connection details between the players.
// WASM-4 (aduros/wasm4, runtimes/web/webrtc-signal-server): wss://…/wasm4/signal
//   in:  {target, message}  WHOAMI_REQUEST → our 6-letter code as the player's id
//   out: {source, message}; a message for a player who isn't here gets ABORT back
// I Spy a Ghost (PeerJS 0.3.13): wss://…/ispy/peerjs?key=gn&id=…&token=…
//   OPEN on connect; OFFER/ANSWER/CANDIDATE/LEAVE go to "dst" with "src" added;
//   EXPIRE when "dst" isn't connected
const w4Peers = new Map();   // code -> ws
const PEER_MAX = 2000;
function w4Signal(ws, ip) {
    let id = null, count = 0, windowStart = Date.now();
    const idle = () => { clearTimeout(ws._idle); ws._idle = setTimeout(() => ws.close(), 70000); };   // the game sends KEEPALIVE every 15 s
    idle();
    const out = (source, message) => ws.send(JSON.stringify({ source, message }));
    ws.onmessage = async text => {
        idle();
        if (Date.now() - windowStart > 10000) { windowStart = Date.now(); count = 0; }
        if (++count > 400) return ws.close();
        const m = ptJson(text);
        if (!m || !m.message || typeof m.message !== "object" || typeof m.message.type !== "string") return;
        const type = m.message.type;
        if (type === "KEEPALIVE") return;
        if (type === "WHOAMI_REQUEST") {
            if (!id) {
                for (let tries = 0; tries < 50 && !id; tries++) {
                    let c = ""; for (const b of crypto.randomBytes(6)) c += PT_CODE_CHARS[b % PT_CODE_CHARS.length];
                    if (!w4Peers.has(c)) id = c;
                }
                if (!id) return ws.close();
                w4Peers.set(id, ws);
            }
            return out("server", { type: "WHOAMI_REPLY", yourPeerId: id, iceServers: await ptIceServers() });
        }
        if (!id || !ptStr(m.target, 16)) return;
        const target = m.target.trim().toUpperCase();
        const peer = w4Peers.get(target);
        if (peer && peer !== ws) peer.send(JSON.stringify({ source: id, message: m.message }));
        else if (type !== "ABORT") out(m.target, { type: "ABORT" });
    };
    ws.onclose = () => { clearTimeout(ws._idle); if (id && w4Peers.get(id) === ws) w4Peers.delete(id); };
}

const ispyPeers = new Map();   // id -> { ws, token }
function ispySignal(ws, url) {
    const id = String(url.searchParams.get("id") || ""), token = String(url.searchParams.get("token") || "");
    const send = o => ws.send(JSON.stringify(o));
    if (!/^[a-z0-9_-]{1,32}$/i.test(id) || !/^[a-z0-9]{1,40}$/i.test(token)) { send({ type: "ERROR", payload: { msg: "Bad id" } }); return setTimeout(() => ws.close(), 300); }
    const had = ispyPeers.get(id);
    if (had && had.token !== token && had.ws.open) { send({ type: "ID-TAKEN", payload: { msg: "ID is taken" } }); return setTimeout(() => ws.close(), 300); }
    if (had && had.ws !== ws) had.ws.close();
    ispyPeers.set(id, { ws, token });
    send({ type: "OPEN" });
    let count = 0, windowStart = Date.now();
    ws.onmessage = text => {
        if (Date.now() - windowStart > 10000) { windowStart = Date.now(); count = 0; }
        if (++count > 400) return ws.close();
        const m = ptJson(text);
        if (!m || !["OFFER", "ANSWER", "CANDIDATE", "LEAVE"].includes(m.type) || !ptStr(m.dst, 32)) return;
        const dst = ispyPeers.get(m.dst);
        if (dst && dst.ws.open) dst.ws.send(JSON.stringify({ type: m.type, src: id, dst: m.dst, payload: m.payload }));
        else if (m.type !== "LEAVE") send({ type: "EXPIRE", src: m.dst, dst: id });
    };
    ws.onclose = () => { const p = ispyPeers.get(id); if (p && p.ws === ws) ispyPeers.delete(id); };
}
// PeerJS 0.3 also opens an XHR stream next to the WebSocket. Answer it (with CORS, or
// the browser calls it a network error and PeerJS drops the connection); messages go
// over the WebSocket.
app.post(/^\/ispy\/gn\/[^/]+\/[^/]+\/[a-z-]+$/i, (req, res) => {
    res.set("Access-Control-Allow-Origin", "*"); res.set("Cache-Control", "no-store");
    res.type("text/plain").send("");
});
app.options(/^\/ispy\//, (req, res) => {
    res.set("Access-Control-Allow-Origin", "*"); res.set("Access-Control-Allow-Headers", "Content-Type"); res.set("Access-Control-Allow-Methods", "POST");
    res.sendStatus(204);
});
app.get("/api/p2p-lobbies", (req, res) => {
    res.set("Cache-Control", "no-store"); res.set("Access-Control-Allow-Origin", "*");
    res.json({ online: true, wasm4Players: w4Peers.size, ispyPlayers: ispyPeers.size });
});
function p2pUpgrade(req, socket, head) {
    let url;
    try { url = new URL(req.url || "/", "http://x"); } catch { return false; }
    const kind = url.pathname.replace(/\/+$/, "") === "/wasm4/signal" ? "w4" : url.pathname === "/ispy/peerjs" ? "ispy" : null;
    if (!kind) return false;
    if (w4Peers.size + ispyPeers.size >= PEER_MAX) { socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); return true; }
    const ws = ptAccept(req, socket, head);
    if (!ws) return true;
    if (kind === "w4") w4Signal(ws, String(req.headers["cf-connecting-ip"] || gameClientIp(req)));
    else ispySignal(ws, url);
    return true;
}

// Is the game server up, and how many are playing (for status pages)
app.get("/api/agar", (req, res) => {
    res.set("Cache-Control", "no-store");
    const r = require("http").get({ host: "127.0.0.1", port: AGAR_STATS_PORT, path: "/", timeout: 2500 }, resp => {
        let body = ""; resp.setEncoding("utf8");
        resp.on("data", d => { if (body.length < 10000) body += d; });
        resp.on("end", () => {
            try {
                const s = JSON.parse(body);
                res.json({ online: true, players: Number(s.current_players) || 0, playing: Number(s.alive) || 0, bots: Number(s.bots) || 0, connections: gameConns.agar || 0 });
            } catch { res.status(503).json({ online: false }); }
        });
    });
    r.on("timeout", () => r.destroy());
    r.on("error", () => { if (!res.headersSent) res.status(503).json({ online: false }); });
});

// The multiplayer games: what games.sh last said about each, and whether its port answers now
app.get("/api/games", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const setup = readJson(path.join(STATE_DIR, "games.json"), {});
    const ports = { agar: AGAR_PORT, draw: 4510, survev: 4520, suroi: 4570, sword: 4580, shell: 4592 };
    const check = port => new Promise(r => {
        const s = net.connect(port, "127.0.0.1");
        const done = ok => { s.destroy(); r(ok); };
        s.setTimeout(1500, () => done(false)); s.on("connect", () => done(true)); s.on("error", () => done(false));
    });
    const out = {};
    for (const [g, port] of Object.entries(ports)) out[g] = { up: await check(port), connections: gameConns[g] || 0, setup: setup[g] || null };
    // ?log=1: the end of games.sh's log, to see why a setup failed
    if (req.query.log) {
        try {
            const t = await fsp.readFile(path.join(STATE_DIR, "games.log"), "utf8");
            out.log = t.split("\n").slice(-80).map(l => l.replace(/[0-9a-f]{40,}/g, "…")).join("\n");
        } catch { out.log = null; }
    }
    res.json(out);
});

// ── Gamble Zone (play/gamblezone): free-token casino games, in casino.js ─────
// Loaded on its own so a problem there can't stop the rest of the server.
// Admins (admins/<uid> in Firebase, or the site owner) can give players tokens
async function isSiteAdminUid(uid) {
    if (uid === OWNER_UID) return true;
    if (!db) return false;
    try { return (await db.collection("admins").doc(uid).get()).exists; } catch { return false; }
}
try { casinoApi = require("./casino.js")({ app, verifyToken, gnUsername, isAdmin: isSiteAdminUid, fdb: db, Timestamp: admin.firestore.Timestamp, FieldValue: admin.firestore.FieldValue, STATE_DIR, log, mirrorSet: fsMirrorSet }); }
catch (e) { log("Gamble Zone didn't load:", e.message); app.use("/api/gz", (req, res) => res.status(503).json({ error: "Gamble Zone is down for a moment." })); }
// Players list: start with everyone Gamble Zone has a username for (no Firebase reads)
try {
    for (const [uid, n, seen] of (casinoApi && casinoApi.knownNames ? casinoApi.knownNames() : [])) {
        if (players[uid] && players[uid].n) continue;
        players[uid] = Object.assign(players[uid] || {}, { n, seen: (players[uid] && players[uid].seen) || seen || 0, at: 0 });
        playersDirty = true;
    }
} catch (e) { log("players from Gamble Zone", e.message); }

// The site itself is NOT served from here (home upload is only ~20 Mbps):
// learnresearch.org is hosted by Cloudflare Pages. Clear out the copy an
// earlier version kept.
for (const d of ["site", "site.new", "site.old", "site.tgz"]) fsp.rm(DATA(d), { recursive: true, force: true }).catch(() => {});
app.use(express.static(DATA("public"), { maxAge: "1h" }));

app.use((req, res) => res.status(404).json({ error: "not found" }));

const httpServer = app.listen(8080, "127.0.0.1", () => {
    log(`GN 2.0 Server listening on 8080 (Firebase sync ${db ? "on" : "off: no firebase-key.json"})`);
    event("start", `Server started (version ${VERSION})`);
    startActivityWatchers();
    startStatusUploads();
    trimCache(); setInterval(trimCache, 60 * 60 * 1000);
    countSaves(); setInterval(countSaves, 10 * 60 * 1000);
    liveStartup().then(() => setTimeout(liveRound, 30000));
    setInterval(liveRound, ROUND_MS);
    backup(); setInterval(backup, 60 * 60 * 1000);
    setTimeout(offsiteBackup, 60000); setInterval(offsiteBackup, 10 * 60000);   // also picks up new R2 keys within 10 minutes
    setTimeout(mirrorAll, 3 * 60000);
    setTimeout(offsiteLibrary, 8 * 60000); setInterval(offsiteLibrary, 30 * 60000);   // picks up where it stopped
    setTimeout(rescueRun, 5 * 60000); setInterval(rescueRun, 3600000);   // only downloads what it's missing
    setTimeout(codeBackup, 4 * 60000); setInterval(codeBackup, 30 * 60000);   // full git copies of the GN repos
    // On restart (updates), write out error reports and source counts that are waiting
    for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, async () => {
        try { await Promise.race([Promise.all([flushErrors(), saveReach()]), new Promise(r => setTimeout(r, 4000))]); } catch {}
        process.exit(0);
    });
    setInterval(() => { flushErrors().catch(e => log("flush errors", e.message)); saveReach(); }, 10 * 60000);
    setTimeout(checkDrive, 90000); setTimeout(checkDrive, 15 * 60000); setInterval(checkDrive, 6 * 3600000);
    setInterval(trimCompressed, 24 * 3600000); setInterval(mirrorAll, 6 * 3600000);
    if (db) { setTimeout(runSync, 20000); setInterval(runSync, SYNC_EVERY_MS); }
});
// WebSocket upgrades: only the multiplayer games use them (see polytrackUpgrade, gameUpgrade)
// Java's HTTP client (GN Proxy's GNCraftLogin plugin) asks to switch every plain
// request to HTTP/2 ("Upgrade: h2c"). Node hands any request with an Upgrade
// header to this handler, which used to hang up on it, so every browser player
// got "GN Craft couldn't check your sign-in". Those are answered as normal
// HTTP/1.1 requests instead (the client carries on without HTTP/2).
function plainHttpUpgrade(req, socket, head) {
    if (!/^h2c$/i.test(String(req.headers.upgrade || "").trim())) return false;
    if (head && head.length) socket.unshift(head);
    const res = new http.ServerResponse(req);
    res.shouldKeepAlive = false;
    res.assignSocket(socket);
    res.on("finish", () => { res.detachSocket(socket); socket.end(); });
    app(req, res);
    return true;
}
httpServer.on("upgrade", (req, socket, head) => { if (!plainHttpUpgrade(req, socket, head) && !polytrackUpgrade(req, socket, head) && !p2pUpgrade(req, socket, head) && !gameUpgrade(req, socket, head)) socket.destroy(); });
