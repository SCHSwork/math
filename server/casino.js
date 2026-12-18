// Gamble Zone (play/gamblezone on the site): casino games played with free tokens
// on GN 2.0 accounts. No real money anywhere: tokens can't be bought or cashed out,
// and a player who's nearly out can refill for free. Loaded by server.js:
//   require("./casino.js")({ app, verifyToken, gnUsername, isAdmin, STATE_DIR, log })
// Everything that touches tokens happens here, so the page can't be edited to cheat:
// balances, bets, every result (crypto random numbers), the shop and what's equipped.
// Saved in state/gamblezone.json. Bets in progress (Mines, Towers, Hi-Lo, Rocket, the
// tables) are noted in each player's "held" so a restart hands them back.
"use strict";
const fs = require("fs"), fsp = fs.promises, path = require("path"), crypto = require("crypto");

module.exports = function setupCasino({ app, verifyToken, gnUsername, isAdmin, fdb, Timestamp, FieldValue, STATE_DIR, log, mirrorSet }) {
const FILE = path.join(STATE_DIR, "gamblezone.json");
// Balances stay below MAX_BAL (1 quadrillion), far under the largest whole number
// JavaScript counts exactly (about 9 quadrillion), so huge balances never round.
const START = 1000, REFILL_BELOW = 50, MAX_BET = 1e12, MAX_GRANT = 1e12, MAX_BAL = 1e15;

// ── random numbers ───────────────────────────────────────────────────────────
const rand = () => crypto.randomBytes(6).readUIntBE(0, 6) / 2 ** 48;   // [0, 1)
const randInt = (a, b) => crypto.randomInt(a, b);                     // [a, b)
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const round2 = x => Math.floor(x * 100 + 1e-9) / 100;

// ── the shop ─────────────────────────────────────────────────────────────────
// slot: where it's used. v: what the page draws (emoji, colour, text).
const SHOP = [];
const add = (slot, id, name, price, v) => SHOP.push({ slot, id, name, price, v });
// avatars (shown at tables, in Rocket's player list and on the leaderboard)
[["smile", "Smiley", 0, "🙂"], ["cool", "Cool", 0, "😎"], ["dog", "Dog", 500, "🐶"], ["cat", "Cat", 500, "🐱"], ["frog", "Frog", 750, "🐸"],
 ["fox", "Fox", 1000, "🦊"], ["panda", "Panda", 1500, "🐼"], ["monkey", "Monkey", 1500, "🐵"], ["robot", "Robot", 2500, "🤖"], ["alien", "Alien", 3000, "👽"],
 ["skull", "Skull", 4000, "💀"], ["clown", "Clown", 4000, "🤡"], ["cowboy", "Cowboy", 6000, "🤠"], ["lion", "Lion", 8000, "🦁"], ["dragon", "Dragon", 15000, "🐲"],
 ["unicorn", "Unicorn", 20000, "🦄"], ["ghost", "Ghost", 25000, "👻"], ["moneyface", "Money Face", 50000, "🤑"], ["crown", "Royalty", 100000, "👑"], ["goat", "GOAT", 250000, "🐐"]]
  .forEach(([id, n, p, v]) => add("avatar", id, n, p, v));
// emotes (anyone can send the free ones; buy more)
[["thumbs", "Thumbs up", 0, "👍"], ["lol", "Laughing", 0, "😂"], ["wow", "Wow", 0, "😮"], ["cry", "Crying", 0, "😭"], ["fire", "Fire", 0, "🔥"], ["gg", "GG", 0, "GG"],
 ["dead", "Dead", 1000, "💀"], ["rich", "Rich", 2000, "🤑"], ["angry", "Angry", 1000, "😡"], ["party", "Party", 2500, "🎉"], ["clownemote", "Clown", 2500, "🤡"],
 ["rocket", "To the moon", 5000, "🚀"], ["eyes", "Eyes", 1500, "👀"], ["pray", "Please", 1500, "🙏"], ["ez", "EZ", 7500, "EZ"], ["allin", "All in", 10000, "ALL IN"]]
  .forEach(([id, n, p, v]) => add("emote", id, n, p, v));
// Rocket skins: body colour, flame colour
[["classic", "Classic", 0, "#e5e7eb|#f97316"], ["red", "Red Rocket", 2000, "#ef4444|#fbbf24"], ["blue", "Blue Rocket", 2000, "#3b82f6|#67e8f9"],
 ["green", "Green Rocket", 2000, "#22c55e|#a3e635"], ["purple", "Purple Rocket", 4000, "#a855f7|#f0abfc"], ["gold", "Gold Rocket", 15000, "#fbbf24|#fde68a"],
 ["stealth", "Stealth", 10000, "#1f2937|#60a5fa"], ["rainbow", "Rainbow", 40000, "rainbow|#ffffff"]]
  .forEach(([id, n, p, v]) => add("rocket", id, n, p, v));
// card backs
[["red", "Red", 0, "#b91c1c"], ["blue", "Blue", 0, "#1d4ed8"], ["black", "Black", 1500, "#111827"], ["green", "Green", 1500, "#15803d"],
 ["purple", "Purple", 3000, "#7e22ce"], ["gold", "Gold", 12000, "#ca8a04"], ["pink", "Pink", 3000, "#db2777"], ["galaxy", "Galaxy", 25000, "linear-gradient(135deg,#1e1b4b,#7c3aed,#0ea5e9)"]]
  .forEach(([id, n, p, v]) => add("cardback", id, n, p, v));
// table felt
[["green", "Green Felt", 0, "#14532d"], ["blue", "Blue Felt", 2500, "#1e3a8a"], ["red", "Red Felt", 2500, "#7f1d1d"], ["purple", "Purple Felt", 5000, "#4c1d95"],
 ["black", "Black Felt", 8000, "#111111"], ["teal", "Teal Felt", 5000, "#115e59"]]
  .forEach(([id, n, p, v]) => add("felt", id, n, p, v));
// chips
[["classic", "Classic Chips", 0, "#dc2626"], ["blue", "Blue Chips", 1500, "#2563eb"], ["black", "Black Chips", 4000, "#18181b"], ["gold", "Gold Chips", 20000, "#eab308"], ["neon", "Neon Chips", 10000, "#22d3ee"]]
  .forEach(([id, n, p, v]) => add("chip", id, n, p, v));
// profile flair: name colour, badge, title (also shown on GN 2.0 in the account panel)
[["none", "Plain", 0, ""], ["red", "Red Name", 3000, "#f87171"], ["orange", "Orange Name", 3000, "#fb923c"], ["green", "Green Name", 3000, "#4ade80"],
 ["blue", "Blue Name", 3000, "#60a5fa"], ["purple", "Purple Name", 5000, "#c084fc"], ["pink", "Pink Name", 5000, "#f472b6"], ["gold", "Gold Name", 25000, "#facc15"],
 ["rainbow", "Rainbow Name", 75000, "rainbow"],
 ["teal", "Teal Name", 3000, "#2dd4bf"], ["lime", "Lime Name", 3000, "#a3e635"], ["silver", "Silver Name", 10000, "#cbd5e1"],
 ["ice", "Ice Name", 15000, "#a5f3fc"], ["ruby", "Ruby Name", 30000, "#fb7185"], ["emerald", "Emerald Name", 30000, "#34d399"]]
  .forEach(([id, n, p, v]) => add("namecolor", id, n, p, v));
[["none", "No badge", 0, ""], ["dice", "Dice", 2000, "🎲"], ["clover", "Lucky", 4000, "🍀"], ["star", "Star", 6000, "⭐"], ["diamond", "Diamond", 20000, "💎"],
 ["fire", "On Fire", 10000, "🔥"], ["crown", "Crown", 60000, "👑"], ["trophy", "Trophy", 40000, "🏆"], ["moneybag", "Money Bag", 30000, "💰"]]
  .forEach(([id, n, p, v]) => add("badge", id, n, p, v));
[["none", "No title", 0, ""], ["rookie", "Rookie", 1000, "Rookie"], ["gambler", "Gambler", 5000, "Gambler"], ["lucky", "Lucky", 10000, "Lucky"],
 ["shark", "Card Shark", 20000, "Card Shark"], ["highroller", "High Roller", 50000, "High Roller"], ["whale", "Whale", 150000, "Whale"],
 ["legend", "Legend", 500000, "Legend"], ["broke", "Always Broke", 2500, "Always Broke"],
 ["tryhard", "Tryhard", 2500, "Tryhard"], ["nightowl", "Night Owl", 5000, "Night Owl"], ["speedrunner", "Speedrunner", 15000, "Speedrunner"],
 ["progamer", "Pro Gamer", 30000, "Pro Gamer"], ["champion", "Champion", 250000, "Champion"], ["untouchable", "Untouchable", 1000000, "Untouchable"],
 ["royalty", "GN Royalty", 5000000, "GN Royalty"]]
  .forEach(([id, n, p, v]) => add("title", id, n, p, v));
// GN 2.0 perks: things for the website itself. "site" items are unlocked for good
// (the site reads them from /api/gz/look); v is what the site turns on.
[["scene-goldrush", "Gold Rush scene", 250000, "scene:goldrush"], ["scene-highroller", "High Roller scene", 500000, "scene:highroller"],
 ["scene-diamond", "Diamond Vault scene", 1000000, "scene:diamond"], ["scene-jackpot", "Jackpot scene", 2500000, "scene:jackpot"],
 ["color-gold", "Gold site color", 150000, "theme:gold"], ["color-rainbow", "Rainbow site color", 5000000, "theme:rainbow"],
 ["cursor-gold", "Gold cursor", 200000, "cursor:gold"], ["cursor-diamond", "Diamond cursor", 750000, "cursor:diamond"],
 ["cards-gold", "Golden game cards", 1000000, "cards:gold"], ["vip", "VIP crown on GN 2.0", 10000000, "vip"],
 ["color-emerald", "Emerald site color", 60000, "theme:emerald"], ["color-ruby", "Ruby site color", 60000, "theme:ruby"],
 ["color-ice", "Ice site color", 100000, "theme:ice"], ["color-neon", "Neon site color", 400000, "theme:neon"],
 ["scene-midnight", "Midnight Lounge scene", 400000, "scene:midnight"],
 ["cursor-silver", "Silver cursor", 25000, "cursor:silver"], ["cursor-neon", "Neon cursor", 120000, "cursor:neon"], ["cursor-ruby", "Ruby cursor", 250000, "cursor:ruby"],
 ["cards-silver", "Silver game cards", 40000, "cards:silver"], ["cards-neon", "Neon game cards", 300000, "cards:neon"], ["cards-rainbow", "Rainbow game cards", 3000000, "cards:rainbow"]]
  .forEach(([id, n, p, v]) => add("site", id, n, p, v));
// Abilities on GN 2.0 (Account → Abilities): one use, or 24 hours with a wait between uses.
// v: ability | "1" (one use) or "day". Kept in Firebase (perkRent/<uid>), where the
// database rules check them.
[["scare-1", "Jumpscare (1 use)", 10000, "scare|1"], ["scare-day", "Jumpscares for 24 hours", 500000, "scare|day"],
 ["troll-1", "Prank (1 use)", 10000, "troll|1"], ["troll-day", "Pranks for 24 hours", 500000, "troll|day"]]
  .forEach(([id, n, p, v]) => add("ability", id, n, p, v));
// Shield: other players' Jumpscares and Pranks can't reach you for a while
// (shields/<uid> in Firebase; buying more adds to the time left). v: minutes.
[["shield-1h", "Shield for 1 hour", 2500, "60"], ["shield-day", "Shield for 24 hours", 25000, "1440"], ["shield-week", "Shield for 7 days", 100000, "10080"]]
  .forEach(([id, n, p, v]) => add("shield", id, n, p, v));
// Profile on GN 2.0 (the profile card you see when you click a name): a
// picture (drawn icon; v is its name), a frame round it, a banner, and showcase
// slots for favorite games. v of frames and banners is a style the site draws.
[["user", "Player", 0], ["star", "Star", 0], ["bolt", "Bolt", 0], ["heart", "Heart", 0],
 ["device-gamepad-2", "Gamepad", 5000], ["rocket", "Rocket", 5000], ["music", "Music", 5000], ["pizza", "Pizza", 5000], ["leaf", "Leaf", 5000],
 ["moon", "Moon", 10000], ["sun", "Sun", 10000], ["snowflake", "Snowflake", 10000], ["planet", "Planet", 15000], ["cat", "Cat", 15000], ["dog", "Dog", 15000],
 ["ghost-2", "Ghost", 25000], ["flame", "Flame", 25000], ["skull", "Skull", 30000], ["alien", "Alien", 40000], ["robot", "Robot", 40000],
 ["sword", "Sword", 100000], ["diamond", "Diamond", 150000], ["trophy", "Trophy", 200000], ["crown", "Crown", 250000], ["dragon", "Dragon", 400000],
 ["mushroom", "Mushroom", 5000], ["cactus", "Cactus", 5000], ["fish", "Fish", 5000], ["cookie", "Cookie", 5000], ["feather", "Feather", 8000],
 ["ice-cream", "Ice cream", 10000], ["anchor", "Anchor", 10000], ["bat", "Bat", 15000], ["ufo", "UFO", 15000], ["butterfly", "Butterfly", 20000],
 ["spider", "Spider", 25000], ["bomb", "Bomb", 30000], ["wand", "Magic wand", 40000], ["chess-knight", "Knight", 50000], ["meteor", "Meteor", 75000],
 ["brain", "Big brain", 100000], ["sparkles", "Sparkles", 300000], ["infinity", "Infinity", 1000000]]
  .forEach(([v, n, p]) => add("picon", v, n, p, v));
[["none", "No frame", 0, "none"], ["silver", "Silver", 10000, "silver"], ["ocean", "Ocean", 30000, "ocean"], ["gold", "Gold", 75000, "gold"],
 ["neon", "Neon", 150000, "neon"], ["fire", "Fire", 300000, "fire"], ["rainbow", "Rainbow", 750000, "rainbow"],
 ["mint", "Mint", 15000, "mint"], ["ice", "Ice", 40000, "ice"], ["ruby", "Ruby", 60000, "ruby"], ["toxic", "Toxic", 120000, "toxic"],
 ["galaxy", "Galaxy", 1500000, "galaxy"], ["royal", "Royal", 3000000, "royal"]]
  .forEach(([id, n, p, v]) => add("frame", id, n, p, v));
[["default", "Plain", 0, "default"], ["sunset", "Sunset", 15000, "sunset"], ["ocean", "Ocean", 15000, "ocean"], ["forest", "Forest", 15000, "forest"],
 ["candy", "Candy", 25000, "candy"], ["midnight", "Midnight", 25000, "midnight"], ["gold", "Gold", 150000, "gold"], ["casino", "Casino", 250000, "casino"],
 ["aurora", "Aurora", 300000, "aurora"], ["galaxy", "Galaxy", 500000, "galaxy"],
 ["sky", "Sky", 10000, "sky"], ["lava", "Lava", 20000, "lava"], ["arcade", "Arcade", 40000, "arcade"], ["neon", "Neon", 100000, "neon"],
 ["synthwave", "Synthwave", 200000, "synthwave"], ["space", "Deep Space", 400000, "space"], ["royal", "Royal", 2000000, "royal"]]
  .forEach(([id, n, p, v]) => add("banner", id, n, p, v));
[["show-2", "2nd showcase slot", 25000, "2"], ["show-3", "3rd showcase slot", 100000, "3"]].forEach(([id, n, p, v]) => add("showcase", id, n, p, v));
// One-time buys that last a while (buying more adds time): a glow on your name
// wherever it shows on GN 2.0, and the Spotlight (top of the Players list).
// v: kind|minutes
[["glow-day", "Name glow for 24 hours", 20000, "glow|1440"], ["spot-1h", "Spotlight for 1 hour", 50000, "spot|60"]]
  .forEach(([id, n, p, v]) => add("boost", id, n, p, v));
// Save Rewind: hourly save snapshots kept 7 days instead of 2, for 30 days (adds time)
add("rewind", "rewind-30", "7-day Save Rewind for 30 days", 100000, "30");
const SLOTS = ["avatar", "rocket", "cardback", "felt", "chip", "namecolor", "badge", "title", "picon", "frame", "banner"];
const item = (slot, id) => SHOP.find(i => i.slot === slot && i.id === id);
const owns = (u, slot, id) => { const it = item(slot, id); return !!it && it.slot !== "ability" && it.slot !== "shield" && it.slot !== "rewind" && it.slot !== "boost" && (it.price === 0 || u.inv.includes(slot + ":" + id)); };
// Add minutes to a player's Shield: shields/<uid> { until, name }
async function grantShield(u, minutes) {
    if (!fdb || !Timestamp) throw new Error("Shields can't be bought right now (the server isn't connected to Firebase).");
    const ref = fdb.collection("shields").doc(u.uid);
    let until = 0;
    await fdb.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const cur = snap.exists && snap.data().until && snap.data().until.toMillis ? snap.data().until.toMillis() : 0;
        until = Math.min(Math.max(cur, Date.now()) + minutes * 60000, Date.now() + 60 * 86400000);   // at most 60 days ahead
        tx.set(ref, { until: Timestamp.fromMillis(until), name: String(u.name || "").slice(0, 40) });
    });
    u.shieldUntil = until; save();
    return until;
}
// Give a bought ability on GN 2.0: perkRent/<uid> { uses: { ab: n }, d: { ab: until }, left, until, name }
async function grantAbility(u, ab, kind) {
    if (!fdb || !Timestamp) throw new Error("Abilities can't be bought right now (the server isn't connected to Firebase).");
    const ref = fdb.collection("perkRent").doc(u.uid);
    let out = null, written = null;
    await fdb.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const d = snap.exists ? snap.data() || {} : {};
        const uses = Object.assign({}, d.uses || {}), dd = Object.assign({}, d.d || {});
        if (kind === "1") { if ((uses[ab] || 0) >= 999) throw new Error("You already have plenty of those."); uses[ab] = (uses[ab] || 0) + 1; }
        else { const cur = dd[ab] && dd[ab].toMillis ? dd[ab].toMillis() : 0; dd[ab] = Timestamp.fromMillis(Math.max(cur, Date.now()) + 86400000); }
        const left = Object.values(uses).reduce((a, b) => a + (Number(b) || 0), 0);
        const until = Object.values(dd).reduce((m, t) => Math.max(m, t && t.toMillis ? t.toMillis() : 0), 0);
        written = { name: String(u.name || "").slice(0, 40), uses, d: dd, left, until: Timestamp.fromMillis(until) };
        tx.set(ref, written);
        out = { uses: uses[ab] || 0, until: dd[ab] && dd[ab].toMillis ? dd[ab].toMillis() : 0 };
    });
    // The server's live copy (server.js) gets it now, not whenever Firebase's watch
    // catches up, so Account -> Abilities shows it the moment it's bought
    if (written && typeof mirrorSet === "function") try { mirrorSet("perkRent/" + u.uid, written); } catch {}
    return out;
}

// ── players ──────────────────────────────────────────────────────────────────
let data = { users: {} };
try { data = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}
data.users = data.users || {};
// Anything held in a game that was running when the server stopped goes back
for (const u of Object.values(data.users)) {
    for (const v of Object.values(u.held || {})) u.bal += v;
    u.held = {};
}
let dirty = true, writing = false;
const save = () => { dirty = true; };
setInterval(async () => {
    if (!dirty || writing) return;
    dirty = false; writing = true;
    try { await fsp.writeFile(FILE + ".tmp", JSON.stringify(data)); await fsp.rename(FILE + ".tmp", FILE); }
    catch (e) { dirty = true; log("gamblezone save", e.message); }
    writing = false;
}, 2000).unref();
function flushNow() { try { fs.writeFileSync(FILE + ".tmp", JSON.stringify(data)); fs.renameSync(FILE + ".tmp", FILE); } catch {} }

function newUser(uid, name) {
    return { uid, name, bal: START, held: {}, inv: [], eq: { avatar: "smile", rocket: "classic", cardback: "red", felt: "green", chip: "classic", namecolor: "none", badge: "none", title: "none" },
             stats: { bets: 0, wagered: 0, won: 0, best: 0, refills: 0 }, created: Date.now() };
}
const nameCache = new Map();
async function user(req) {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    if (!m) return null;
    const t = await verifyToken(m[1]);
    if (!t) return null;
    let name = nameCache.get(t.uid);
    if (name === undefined) {
        try { name = await gnUsername(t.uid); } catch { name = ""; }
        nameCache.set(t.uid, name);
        setTimeout(() => nameCache.delete(t.uid), 10 * 60000).unref();
    }
    let u = data.users[t.uid];
    if (!u) { u = data.users[t.uid] = newUser(t.uid, name || "player"); save(); }
    if (name && u.name !== name) { u.name = name; save(); }
    return u;
}
// What other players see: name and flair only
function pub(u) {
    const v = s => (item(s, u.eq[s]) || {}).v || "";
    const o = { name: u.name, avatar: v("avatar"), namecolor: v("namecolor"), badge: v("badge"), title: v("title"), chip: v("chip"),
                picon: v("picon"), frame: v("frame"), banner: v("banner") };
    if (u.inv.includes("site:vip")) o.vip = true;
    if (u.glowUntil > Date.now()) o.glow = true;
    if (u.spotUntil > Date.now()) o.spot = true;
    return o;
}
// GN 2.0 perks this player has unlocked (the "site" shop items)
const sitePerks = u => SHOP.filter(i => i.slot === "site" && u.inv.includes("site:" + i.id)).map(i => i.v);
function me(u) {
    return { name: u.name, bal: Math.floor(u.bal), held: Object.values(u.held).reduce((a, b) => a + b, 0), eq: u.eq, inv: u.inv, stats: u.stats,
             canRefill: u.bal < REFILL_BELOW && !Object.keys(u.held).length, look: pub(u),
             gifts: (u.gifts || []).filter(g => !g.seen).map(g => ({ by: g.by, amount: g.amount, note: g.note, at: g.at })),
             shieldUntil: u.shieldUntil > Date.now() ? u.shieldUntil : 0,
             rewindUntil: u.rewindUntil > Date.now() ? u.rewindUntil : 0,
             glowUntil: u.glowUntil > Date.now() ? u.glowUntil : 0, spotUntil: u.spotUntil > Date.now() ? u.spotUntil : 0, showcase: u.showcase || [], showSlots: showSlots(u),
             earn: { playToday: earnDay(u).play, playCap: EARN.playCap, perMin: EARN.perMin, report: EARN.report, newGame: EARN.newGame, pt: EARN.pt, log: (u.earnLog || []).slice(0, 10) } };
}
// ── Earning tokens without gambling ─────────────────────────────────────────
// Paid by the server only (nothing a browser can claim for itself):
//  • playing: EARN.perMin a minute with a game open and the tab in use, up to
//    EARN.playCap a day (server.js counts the minutes from "still here" check-ins)
//  • a broken-game report that staff mark fixed (server.js notices), or a
//    "Report a problem" bug report marked Fixed (checked in Firebase here)
//  • the first time someone plays each game added in the last 14 days
//  • Poly Track: a verified run in a track's top 10 / top 3 / #1 on GN 2.0's
//    leaderboard (paid once a run is verified, so made-up times never pay; a
//    better place later pays the difference)
const EARN = { perMin: 100, playCap: 6000, report: 2000, newGame: 300, pt: [[1, 5000], [3, 2000], [10, 500]] };
function earnDay(u) { const d = dayKey(); if (!u.earn || u.earn.day !== d) u.earn = { day: d, play: 0 }; return u.earn; }
// Add tokens a player earned; news: also tell them with a pop-up on GN 2.0
function credit(u, amount, kind, note, news = false) {
    amount = Math.floor(amount);
    if (!(amount > 0)) return 0;
    const before = Math.floor(u.bal);
    u.bal = Math.min(MAX_BAL, before + amount);
    const got = Math.floor(u.bal) - before;
    if (!got) return 0;
    u.stats.earned = (u.stats.earned || 0) + got;
    const log = u.earnLog = u.earnLog || [];
    // playing adds up into one line a day instead of one a minute
    if (kind === "play" && log[0] && log[0].k === "play" && new Date(log[0].at).toISOString().slice(0, 10) === dayKey()) { log[0].a += got; log[0].at = Date.now(); }
    else log.unshift({ k: kind, a: got, note: String(note || "").slice(0, 80), at: Date.now() });
    if (log.length > 20) log.length = 20;
    if (news) u.earnNews = [{ a: got, note: String(note || "").slice(0, 80), at: Date.now() }, ...(u.earnNews || [])].slice(0, 10);
    save();
    return got;
}
const keepLast = (list, n) => { if (list.length > n) list.splice(0, list.length - n); return list; };
const earnApi = {
    async play(uid, minutes) {
        const u = await playerFor(uid), e = earnDay(u);
        const a = Math.min(Math.max(0, Math.floor(minutes)) * EARN.perMin, EARN.playCap - e.play);
        if (a <= 0) return 0;
        e.play += a;
        return credit(u, a, "play", "Playing games");
    },
    async reportFixed(uid, key, name) {
        const u = await playerFor(uid), done = u.earnedReports = u.earnedReports || [];
        if (done.includes(key)) return 0;
        done.push(key); keepLast(done, 400);
        return credit(u, EARN.report, "report", name ? `Your report of "${name}" got it fixed` : "A report of yours got something fixed", true);
    },
    async tried(uid, gameId, name) {
        const u = await playerFor(uid), done = u.tried = u.tried || [];
        if (done.includes(gameId)) return 0;
        done.push(gameId); keepLast(done, 500);
        return credit(u, EARN.newGame, "new", `Trying a new game: ${name || "#" + gameId}`);
    },
    // place: the run's place among verified runs
    async ptPlace(uid, trackId, place, trackName) {
        const tier = EARN.pt.find(([top]) => place <= top);
        if (!tier || place < 1) return 0;
        const u = await playerFor(uid), paid = u.ptPaid = u.ptPaid || {};
        const before = paid[trackId] || 0;
        if (tier[1] <= before) return 0;
        paid[trackId] = tier[1];
        const ids = Object.keys(paid); if (ids.length > 600) for (const k of ids.slice(0, ids.length - 600)) delete paid[k];
        return credit(u, tier[1] - before, "pt", `Poly Track: ${place === 1 ? "#1" : "top " + tier[0]}${trackName ? " on " + trackName : ""}`, true);
    }
};
// GN 2.0 game ids added in the last 14 days (the site's config/added-dates.json, checked hourly)
let addedDates = {}, addedAt = 0;
async function loadAddedDates() {
    if (Date.now() - addedAt < 3600000) return addedDates;
    addedAt = Date.now();
    try {
        const r = await fetch("https://schswork.github.io/math/config/added-dates.json", { signal: AbortSignal.timeout(10000) });
        if (r.ok) { const j = await r.json(); if (j && j.dates && typeof j.dates === "object") addedDates = j.dates; }
    } catch (e) { log("gamblezone added dates", e.message); }
    return addedDates;
}
const isNewGame = id => { const d = addedDates[id]; const t = d ? Date.parse(d + "T00:00:00Z") : 0; return t && Date.now() - t < 15 * 86400000; };

// Take a bet: whole tokens, at least 1, no more than the balance
function take(u, amount) {
    const a = Math.floor(Number(amount));
    if (!Number.isFinite(a) || a < 1) throw new Error("Bet at least 1 token.");
    if (a > MAX_BET) throw new Error("That bet is too big.");
    if (a > u.bal) throw new Error("You don't have enough tokens.");
    u.bal -= a; u.stats.bets++; u.stats.wagered += a; save();
    return a;
}
function pay(u, amount, bet) {
    const a = Math.min(Math.floor(amount), Math.max(0, MAX_BAL - Math.floor(u.bal)));   // nobody goes over MAX_BAL
    if (a > 0) { u.bal += a; u.stats.won += a; if (a - (bet || 0) > u.stats.best) u.stats.best = a - (bet || 0); }
    save();
    return a;
}

// Small per-player limit so nobody hammers the server (20 actions a second)
const hits = new Map();
setInterval(() => hits.clear(), 1000).unref();
function api(method, route, fn) {
    app[method]("/api/gz/" + route, async (req, res) => {
        res.set("Cache-Control", "no-store");
        const u = await user(req);
        if (!u) return res.status(401).json({ error: "Sign in to GN 2.0 to play." });
        const n = (hits.get(u.uid) || 0) + 1; hits.set(u.uid, n);
        if (n > 20) return res.status(429).json({ error: "Slow down a little." });
        try { const out = await fn(u, req.body || {}, req); res.json(Object.assign({ me: me(u) }, out || {})); }
        catch (e) { res.status(400).json({ error: String(e.message || e), me: me(u) }); }
    });
}
const json = require("express").json({ limit: "20kb" });
app.use("/api/gz", json);

// ── account, refill, shop ────────────────────────────────────────────────────
api("get", "me", () => ({ shop: SHOP, slots: SLOTS }));
api("post", "refill", u => {
    if (u.bal >= REFILL_BELOW) throw new Error("You can refill when you're below " + REFILL_BELOW + " tokens.");
    if (Object.keys(u.held).length) throw new Error("Finish your game in progress first.");
    u.bal = START; u.stats.refills++; save();
    return { ok: true };
});
api("post", "buy", async (u, b) => {
    const it = item(String(b.slot), String(b.id));
    if (!it) throw new Error("That isn't in the shop.");
    if (owns(u, it.slot, it.id)) throw new Error("You already have it.");
    if (u.bal < it.price) throw new Error("You need " + it.price.toLocaleString() + " tokens for that.");
    if (it.id === "show-3" && !owns(u, "showcase", "show-2")) throw new Error("Get the 2nd showcase slot first.");
    if (it.slot === "rewind") {
        u.bal -= it.price;
        u.rewindUntil = Math.min(Math.max(u.rewindUntil || 0, Date.now()) + Number(it.v) * 86400000, Date.now() + 400 * 86400000);
        save();
        return { ok: true, rewindUntil: u.rewindUntil };
    }
    if (it.slot === "boost") {
        const [kind, mins] = it.v.split("|"), key = kind === "glow" ? "glowUntil" : "spotUntil";
        const cap = kind === "glow" ? 30 * 86400000 : 86400000;   // at most 30 days of glow, a day of Spotlight
        const cur = Math.max(u[key] || 0, Date.now());
        if (cur + Number(mins) * 60000 > Date.now() + cap) throw new Error(kind === "glow" ? "You already have 30 days of glow." : "You already have a day of Spotlight.");
        u.bal -= it.price;
        u[key] = cur + Number(mins) * 60000;
        save();
        return { ok: true, boost: { kind, until: u[key] } };
    }
    if (it.slot === "shield") {
        u.bal -= it.price; save();
        try { return { ok: true, shieldUntil: await grantShield(u, Number(it.v)) }; }
        catch (e) { u.bal += it.price; save(); log("gamblezone shield", e.message); throw new Error(/connected/.test(e.message) ? e.message : "Couldn't add it to your account. Your tokens are back; try again in a moment."); }
    }
    if (it.slot === "ability") {
        const [ab, kind] = it.v.split("|");
        u.bal -= it.price; save();   // taken first, so it can't be spent twice while Firebase answers
        try { const got = await grantAbility(u, ab, kind); return { ok: true, ability: Object.assign({ ab, kind }, got) }; }
        catch (e) { u.bal += it.price; save(); log("gamblezone ability", e.message); throw new Error(/plenty|connected/.test(e.message) ? e.message : "Couldn't add it to your account. Your tokens are back; try again in a moment."); }
    }
    u.bal -= it.price; u.inv.push(it.slot + ":" + it.id);
    if (SLOTS.includes(it.slot)) u.eq[it.slot] = it.id;
    save();
    return { ok: true };
});
// Tokens an admin gave (or took): shown once in Gamble Zone, then marked seen
// The first time a player opens a new game (the site calls this)
api("post", "earn/tried", async (u, b) => {
    const id = String(b.id || "");
    if (!/^\d{1,7}$/.test(id)) throw new Error("That isn't a game.");
    await loadAddedDates();
    if (!isNewGame(id)) return { ok: true, got: 0 };
    return { ok: true, got: await earnApi.tried(u.uid, id, String(b.name || "").slice(0, 60)) };
});
// A "Report a problem" bug report of theirs that staff marked Fixed (one Firebase read to check)
api("post", "earn/bug", async (u, b) => {
    const id = String(b.id || "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) throw new Error("That isn't a report.");
    const key = "f:" + id;
    if ((u.earnedReports || []).includes(key)) return { ok: true, got: 0 };
    if (!fdb) throw new Error("Can't check right now.");
    const d = await fdb.collection("feedback").doc(id).get();
    const f = d.exists ? d.data() : null;
    if (!f || f.uid !== u.uid || f.type !== "bug" || f.status !== "fixed") return { ok: true, got: 0 };
    return { ok: true, got: await earnApi.reportFixed(u.uid, key, String(f.title || "").slice(0, 60)) };
});
api("post", "earn/seen", u => { u.earnNews = []; save(); return { ok: true }; });
api("post", "gifts/seen", u => { for (const g of u.gifts || []) g.seen = true; save(); return { ok: true }; });

// ── admins: give players tokens (GN 2.0 Admin Panel → Accounts) ─────────────
// Only admins (admins/<uid> in Firebase, or the site owner), checked here on the
// server. A negative amount takes tokens away (never below 0). Every grant is
// kept in data.grants (newest 300) and shown to the player in Gamble Zone.
async function adminFrom(req) {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    const t = m && await verifyToken(m[1]);
    if (!t) return null;
    if (typeof isAdmin !== "function" || !(await isAdmin(t.uid))) return false;
    let name = ""; try { name = await gnUsername(t.uid); } catch {}
    return { uid: t.uid, name: name || "an admin" };
}
async function playerFor(uid) {
    let u = data.users[uid];
    if (!u) {
        let name = ""; try { name = await gnUsername(uid); } catch { throw new Error("There's no GN 2.0 account with that ID."); }
        u = data.users[uid] = newUser(uid, name || "player"); save();
    }
    return u;
}
app.get("/api/gz/admin/player/:uid", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const a = await adminFrom(req);
    if (!a) return res.status(a === false ? 403 : 401).json({ error: a === false ? "Only admins can do that." : "Sign in first." });
    const u = data.users[String(req.params.uid)];
    res.json(u ? { exists: true, name: u.name, bal: Math.floor(u.bal), held: Object.values(u.held).reduce((x, y) => x + y, 0), bets: u.stats.bets,
                   grants: (data.grants || []).filter(g => g.uid === u.uid).slice(0, 10) }
               : { exists: false, bal: START, grants: [] });
});
app.post("/api/gz/admin/grant", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const a = await adminFrom(req);
    if (!a) return res.status(a === false ? 403 : 401).json({ error: a === false ? "Only admins can do that." : "Sign in first." });
    const b = req.body || {};
    const uid = String(b.uid || ""), amount = Math.trunc(Number(b.amount)), note = String(b.note || "").trim().slice(0, 120);
    if (!/^[A-Za-z0-9]{10,128}$/.test(uid)) return res.status(400).json({ error: "That isn't an account ID." });
    if (!Number.isFinite(amount) || !amount || Math.abs(amount) > MAX_GRANT) return res.status(400).json({ error: "Enter a number of tokens (up to 1,000,000,000,000 at a time)." });
    let u;
    try { u = await playerFor(uid); } catch (e) { return res.status(400).json({ error: e.message }); }
    const before = Math.floor(u.bal);
    u.bal = Math.min(MAX_BAL, Math.max(0, Math.floor(u.bal) + amount));
    const change = Math.floor(u.bal) - before;
    const g = { by: a.name, amount: change, note, at: Date.now() };
    u.gifts = [g, ...(u.gifts || [])].slice(0, 20);
    data.grants = [Object.assign({ uid, name: u.name, byUid: a.uid }, g), ...(data.grants || [])].slice(0, 300);
    save();
    log("Gamble Zone:", a.name, change >= 0 ? "gave" : "took", Math.abs(change), "tokens", change >= 0 ? "to" : "from", u.name);
    res.json({ ok: true, name: u.name, bal: Math.floor(u.bal), change });
});

api("post", "equip", (u, b) => {
    const slot = String(b.slot), id = String(b.id);
    if (!SLOTS.includes(slot)) throw new Error("Can't equip that.");
    if (!owns(u, slot, id)) throw new Error("You don't own that yet.");
    u.eq[slot] = id; save();
    return { ok: true };
});
// Public: someone's flair (the GN 2.0 account panel shows yours), and the leaderboard
app.get("/api/gz/look", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const u = await user(req);
    if (!u) return res.status(401).json({ error: "not signed in" });
    res.json(Object.assign(pub(u), { bal: Math.floor(u.bal), site: sitePerks(u), shieldUntil: u.shieldUntil > Date.now() ? u.shieldUntil : 0,
        earned: (u.earnNews || []).map(n => ({ a: n.a, note: n.note, at: n.at })) }));
});
// Public: the flair of several accounts, for showing next to names on GN 2.0
// (?u=uid1,uid2,…; only accounts with something to show)
app.get("/api/gz/flair", (req, res) => {
    res.set("Cache-Control", "public, max-age=60");
    const out = {};
    for (const uid of String(req.query.u || "").split(",").slice(0, 60)) {
        const u = data.users[uid];
        if (!u) continue;
        const p = pub(u);
        if (p.namecolor || p.badge || p.title || p.vip || p.picon || p.frame || p.glow) out[uid] = { namecolor: p.namecolor, badge: p.badge, title: p.title, vip: !!p.vip, picon: p.picon, frame: p.frame, glow: !!p.glow };
    }
    res.json(out);
});
app.get("/api/gz/leaderboard", (req, res) => {
    res.set("Cache-Control", "public, max-age=15");
    const all = Object.values(data.users).filter(u => u.stats.bets > 0);
    const top = (f, n) => all.map(u => ({ v: f(u), u })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n).map(x => Object.assign(pub(x.u), { value: Math.floor(x.v) }));
    res.json({ richest: top(u => u.bal + Object.values(u.held).reduce((a, b) => a + b, 0), 25), biggestWin: top(u => u.stats.best, 10), players: all.length });
});

// ── quick games: one request, one result ─────────────────────────────────────
function result(u, game, bet, mult, extra) {
    const win = pay(u, bet * mult, bet);
    if (mult >= 10 && win >= 1000) bigWins.unshift(Object.assign(pub(u), { game, bet, mult: round2(mult), win, at: Date.now() })), bigWins.length = Math.min(bigWins.length, 15);
    return Object.assign({ bet, mult: round2(mult), win }, extra);
}
const bigWins = [];
app.get("/api/gz/feed", (req, res) => { res.set("Cache-Control", "public, max-age=5"); res.json({ bigWins }); });

// Dice: roll 0.00–99.99, win if under (or over) the target. 1% house edge.
api("post", "dice", (u, b) => {
    const target = Number(b.target), over = !!b.over;
    if (!(target >= 2 && target <= 98)) throw new Error("Pick a target from 2 to 98.");
    const bet = take(u, b.bet);
    const roll = Math.floor(rand() * 10000) / 100;
    const chance = over ? 100 - target : target;
    const win = over ? roll > target : roll < target;
    return result(u, "Dice", bet, win ? 99 / chance : 0, { roll, chance });
});
// Limbo: a random multiplier; win if it reaches the target
api("post", "limbo", (u, b) => {
    const target = round2(Number(b.target));
    if (!(target >= 1.01 && target <= 1000000)) throw new Error("Target is 1.01× to 1,000,000×.");
    const bet = take(u, b.bet);
    const got = Math.max(1, Math.min(1e6, round2(0.99 / (1 - rand()))));
    return result(u, "Limbo", bet, got >= target ? target : 0, { result: got });
});
// Coin flip
api("post", "coinflip", (u, b) => {
    const side = b.side === "tails" ? "tails" : "heads";
    const bet = take(u, b.bet);
    const got = rand() < 0.5 ? "heads" : "tails";
    return result(u, "Coin Flip", bet, got === side ? 1.98 : 0, { result: got });
});
// Plinko: the ball goes left or right on each row; the slot it lands in pays
const PLINKO = {
    8: { low: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6], medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13], high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29] },
    12: { low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10], medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33], high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170] },
    16: { low: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 1.4, 2, 9, 16], medium: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110], high: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000] },
};
api("post", "plinko", (u, b) => {
    const rows = [8, 12, 16].includes(Number(b.rows)) ? Number(b.rows) : 16;
    const risk = ["low", "medium", "high"].includes(b.risk) ? b.risk : "medium";
    const bet = take(u, b.bet);
    const path = []; let slot = 0;
    for (let i = 0; i < rows; i++) { const r = rand() < 0.5 ? 0 : 1; path.push(r); slot += r; }
    return result(u, "Plinko", bet, PLINKO[rows][risk][slot], { path, slot, table: PLINKO[rows][risk] });
});
app.get("/api/gz/plinko-tables", (req, res) => res.json(PLINKO));
// Wheel: 30 segments; how many pay what depends on the risk
const WHEEL = {
    low: [1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0, 1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0, 1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0],
    medium: [0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 3, 0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 1.6, 0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 1.7],
    high: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 29.4],
};
api("post", "wheel", (u, b) => {
    const risk = ["low", "medium", "high"].includes(b.risk) ? b.risk : "medium";
    const bet = take(u, b.bet);
    const seg = randInt(0, 30);
    return result(u, "Wheel", bet, WHEEL[risk][seg], { seg, wheel: WHEEL[risk] });
});
for (const k of Object.keys(WHEEL)) { const ev = WHEEL[k].reduce((a, b) => a + b, 0) / WHEEL[k].length; WHEEL[k] = WHEEL[k].map(x => x ? round2(x * 0.98 / ev) : 0); }
app.get("/api/gz/wheels", (req, res) => res.json(WHEEL));
// Keno: pick 1–10 of 40 numbers; 10 are drawn
const KENO = (() => {
    const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
    const t = {};
    for (let n = 1; n <= 10; n++) {
        const P = h => C(n, h) * C(40 - n, 10 - h) / C(40, 10);
        // Pays for the better results, more for rarer ones, then scaled to return 97% on average
        const from = Math.max(1, Math.ceil(n / 2));
        const raw = []; for (let h = 0; h <= n; h++) raw.push(h >= from ? Math.pow(1 / P(h), 0.85) : 0);
        const ev = raw.reduce((s, w, h) => s + w * P(h), 0);
        // Top payouts are capped at 10,000×; the rest are scaled up to keep the 97%
        let pay = raw.map(w => w * 0.97 / ev);
        for (let k = 0; k < 20; k++) {
            pay = pay.map(x => Math.min(x, 10000));
            const got = pay.reduce((s2, x, h) => s2 + x * P(h), 0), capped = pay.reduce((s2, x, h) => s2 + (x >= 10000 ? x * P(h) : 0), 0);
            if (Math.abs(got - 0.97) < 1e-6 || got - capped <= 0) break;
            pay = pay.map(x => x >= 10000 ? x : x * (0.97 - capped) / (got - capped));
        }
        t[n] = pay.map(x => x ? Math.max(0.1, Math.round(x * 100) / 100) : 0);
    }
    return t;
})();
app.get("/api/gz/keno-table", (req, res) => res.json(KENO));
api("post", "keno", (u, b) => {
    const picks = [...new Set((Array.isArray(b.picks) ? b.picks : []).map(Number))].filter(x => Number.isInteger(x) && x >= 1 && x <= 40);
    if (picks.length < 1 || picks.length > 10) throw new Error("Pick 1 to 10 numbers.");
    const bet = take(u, b.bet);
    const drawn = shuffle(Array.from({ length: 40 }, (_, i) => i + 1)).slice(0, 10);
    const hitsN = picks.filter(p => drawn.includes(p)).length;
    return result(u, "Keno", bet, KENO[picks.length][hitsN], { drawn, hits: hitsN });
});
// Slots: three reels, one line
const REEL = [["🍒", 30], ["🍋", 26], ["🍊", 22], ["🍇", 16], ["🔔", 10], ["⭐", 6], ["💎", 3], ["7️⃣", 2]];
const SLOT_PAY = { "7️⃣": 200, "💎": 80, "⭐": 30, "🔔": 15, "🍇": 8, "🍊": 5, "🍋": 4, "🍒": 3 };
const SLOT_SCALE = (() => {
    const tot = REEL.reduce((s, r) => s + r[1], 0); let ev = 0;
    for (const [a, wa] of REEL) for (const [b2, wb] of REEL) for (const [c, wc] of REEL) ev += (wa * wb * wc / tot ** 3) * slotRaw(a, b2, c);
    return 0.96 / ev;
})();
function slotRaw(a, b, c) {
    if (a === b && b === c) return SLOT_PAY[a];
    if (a === "🍒" && b === "🍒") return 1.5;
    if (a === "🍒") return 0.5;
    return 0;
}
function spinReel() { const tot = REEL.reduce((s, r) => s + r[1], 0); let x = randInt(0, tot); for (const [s, w] of REEL) { if (x < w) return s; x -= w; } return REEL[0][0]; }
app.get("/api/gz/slots-table", (req, res) => res.json({ pay: Object.fromEntries(Object.entries(SLOT_PAY).map(([k, v]) => [k, round2(v * SLOT_SCALE)])), two: round2(1.5 * SLOT_SCALE), one: round2(0.5 * SLOT_SCALE) }));
api("post", "slots", (u, b) => {
    const bet = take(u, b.bet);
    const reels = [spinReel(), spinReel(), spinReel()];
    return result(u, "Slots", bet, round2(slotRaw(...reels) * SLOT_SCALE), { reels });
});
// Roulette: European wheel (0–36). Several bets per spin.
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
function rouletteWins(type, value, n) {
    switch (type) {
        case "number": return n === Number(value) ? 36 : 0;
        case "red": return n && REDS.has(n) ? 2 : 0;
        case "black": return n && !REDS.has(n) ? 2 : 0;
        case "odd": return n && n % 2 === 1 ? 2 : 0;
        case "even": return n && n % 2 === 0 ? 2 : 0;
        case "low": return n >= 1 && n <= 18 ? 2 : 0;
        case "high": return n >= 19 ? 2 : 0;
        case "dozen": return n && Math.ceil(n / 12) === Number(value) ? 3 : 0;
        case "column": return n && ((n - 1) % 3) + 1 === Number(value) ? 3 : 0;
    }
    return -1;
}
api("post", "roulette", (u, b) => {
    const bets = (Array.isArray(b.bets) ? b.bets : []).slice(0, 50).map(x => ({ type: String(x.type), value: Number(x.value), amount: Math.floor(Number(x.amount)) }));
    if (!bets.length) throw new Error("Place a bet first.");
    for (const x of bets) {
        if (rouletteWins(x.type, x.value, 1) < 0) throw new Error("Unknown bet.");
        if (x.type === "number" && !(x.value >= 0 && x.value <= 36)) throw new Error("Numbers are 0 to 36.");
        if ((x.type === "dozen" || x.type === "column") && ![1, 2, 3].includes(x.value)) throw new Error("Pick 1, 2 or 3.");
        if (!(x.amount >= 1)) throw new Error("Each bet needs at least 1 token.");
    }
    const total = bets.reduce((s, x) => s + x.amount, 0);
    take(u, total);
    const n = randInt(0, 37);
    const back = bets.reduce((s, x) => s + x.amount * rouletteWins(x.type, x.value, n), 0);
    return result(u, "Roulette", total, back / total, { number: n, color: n === 0 ? "green" : REDS.has(n) ? "red" : "black" });
});

// ── games with steps: Mines, Towers, Hi-Lo (one at a time per player) ────────
const live = new Map();   // uid -> { game, bet, ... }
const hold = (u, key, amount) => { u.held[key] = amount; save(); };
const release = (u, key) => { delete u.held[key]; save(); };
function start(u, game, betIn, state) {
    if (live.has(u.uid)) throw new Error("Finish your " + live.get(u.uid).game + " game first.");
    const bet = take(u, betIn);
    const g = Object.assign({ game, bet, at: Date.now() }, state);
    live.set(u.uid, g); hold(u, "step", bet);
    return g;
}
function finish(u, g, mult, extra) {
    live.delete(u.uid); release(u, "step");
    return result(u, g.game, g.bet, mult, Object.assign({ over: true }, extra));
}
api("get", "step", u => ({ game: live.has(u.uid) ? stepView(live.get(u.uid)) : null }));
function stepView(g) {
    if (g.game === "Mines") return { game: g.game, bet: g.bet, mines: g.mines, picked: g.picked, mult: minesMult(g.mines, g.picked.length) };
    if (g.game === "Towers") return { game: g.game, bet: g.bet, level: g.level, floor: g.floor, picks: g.picks, mult: towersMult(g.level, g.floor) };
    if (g.game === "Hi-Lo") return { game: g.game, bet: g.bet, card: g.card, mult: round2(g.mult), history: g.history };
    if (g.game === "Video Poker") return { game: g.game, bet: g.bet, hand: g.hand };
}
// Mines: 25 tiles, pick safe ones; each safe pick raises the multiplier
const minesMult = (m, k) => { let x = 0.99; for (let i = 0; i < k; i++) x *= (25 - i) / (25 - m - i); return round2(x); };
api("post", "mines/start", (u, b) => {
    const m = Math.floor(Number(b.mines));
    if (!(m >= 1 && m <= 24)) throw new Error("Pick 1 to 24 mines.");
    const bombs = shuffle(Array.from({ length: 25 }, (_, i) => i)).slice(0, m);
    return { game: stepView(start(u, "Mines", b.bet, { mines: m, bombs, picked: [] })) };
});
api("post", "mines/pick", (u, b) => {
    const g = live.get(u.uid); const t = Math.floor(Number(b.tile));
    if (!g || g.game !== "Mines") throw new Error("Start a Mines game first.");
    if (!(t >= 0 && t < 25) || g.picked.includes(t)) throw new Error("Pick another tile.");
    if (g.bombs.includes(t)) return finish(u, g, 0, { boom: t, bombs: g.bombs, picked: g.picked });
    g.picked.push(t);
    if (g.picked.length === 25 - g.mines) return finish(u, g, minesMult(g.mines, g.picked.length), { bombs: g.bombs, picked: g.picked });
    return { game: stepView(g) };
});
api("post", "mines/cashout", u => {
    const g = live.get(u.uid);
    if (!g || g.game !== "Mines") throw new Error("No Mines game running.");
    if (!g.picked.length) throw new Error("Pick at least one tile first.");
    return finish(u, g, minesMult(g.mines, g.picked.length), { bombs: g.bombs, picked: g.picked });
});
// Towers: 8 floors; pick a safe tile on each floor to climb
const TOWERS = { easy: [4, 3], medium: [3, 2], hard: [2, 1], expert: [3, 1], master: [4, 1] };   // tiles, safe tiles
const towersMult = (level, floor) => { const [t, s] = TOWERS[level]; return round2(0.98 * Math.pow(t / s, floor)); };
api("post", "towers/start", (u, b) => {
    const level = TOWERS[b.level] ? b.level : "medium";
    const [t, s] = TOWERS[level];
    const safe = Array.from({ length: 8 }, () => shuffle(Array.from({ length: t }, (_, i) => i)).slice(0, s));
    return { game: stepView(start(u, "Towers", b.bet, { level, safe, floor: 0, picks: [] })) };
});
api("post", "towers/pick", (u, b) => {
    const g = live.get(u.uid); const t = Math.floor(Number(b.tile));
    if (!g || g.game !== "Towers") throw new Error("Start a Towers game first.");
    if (!(t >= 0 && t < TOWERS[g.level][0])) throw new Error("Pick a tile.");
    if (!g.safe[g.floor].includes(t)) return finish(u, g, 0, { boom: t, safe: g.safe, picks: g.picks });
    g.picks.push(t); g.floor++;
    if (g.floor === 8) return finish(u, g, towersMult(g.level, 8), { safe: g.safe, picks: g.picks });
    return { game: stepView(g) };
});
api("post", "towers/cashout", u => {
    const g = live.get(u.uid);
    if (!g || g.game !== "Towers") throw new Error("No Towers game running.");
    if (!g.floor) throw new Error("Climb at least one floor first.");
    return finish(u, g, towersMult(g.level, g.floor), { safe: g.safe, picks: g.picks });
});
// Hi-Lo: guess if the next card is higher or lower (ties count for you)
const drawCard = () => ({ rank: randInt(1, 14), suit: "♠♥♦♣"[randInt(0, 4)] });
api("post", "hilo/start", (u, b) => ({ game: stepView(start(u, "Hi-Lo", b.bet, { card: drawCard(), mult: 1, history: [] })) }));
api("post", "hilo/guess", (u, b) => {
    const g = live.get(u.uid);
    if (!g || g.game !== "Hi-Lo") throw new Error("Start a Hi-Lo game first.");
    const r = g.card.rank, guess = b.guess;
    if (guess === "skip") { if (g.history.length >= 50) throw new Error("No more skips."); g.history.push({ card: g.card, guess: "skip" }); g.card = drawCard(); return { game: stepView(g) }; }
    const p = guess === "higher" ? (14 - r) / 13 : guess === "lower" ? r / 13 : 0;
    if (!p || p >= 1) throw new Error(p >= 1 ? "That one's a sure thing, so it pays nothing. Pick the other way or skip." : "Higher, lower or skip?");
    const next = drawCard();
    const ok = guess === "higher" ? next.rank >= r : next.rank <= r;
    g.history.push({ card: g.card, guess, next, ok });
    if (!ok) return finish(u, g, 0, { card: next, history: g.history });
    g.mult *= 0.99 / p; g.card = next;
    if (g.mult > 1e6) return finish(u, g, g.mult, { card: next, history: g.history });
    return { game: stepView(g) };
});
api("post", "hilo/cashout", u => {
    const g = live.get(u.uid);
    if (!g || g.game !== "Hi-Lo") throw new Error("No Hi-Lo game running.");
    if (g.mult <= 1) throw new Error("Win at least one guess first.");
    return finish(u, g, g.mult, { card: g.card, history: g.history });
});

// ── Rocket (crash): one shared round for everyone ────────────────────────────
// The multiplier grows as e^(0.075 s): 2× at ~9 s, 10× at ~31 s. Each round's crash
// point is picked when it starts (0.99 / (1 − random), at least 1.00×).
const GROW = 0.075, WAIT_MS = 8000;
const rocket = { id: 0, phase: "wait", startAt: Date.now() + WAIT_MS, point: 1, crashedAt: 0, bets: new Map(), history: [], v: 0 };
const multAt = t => Math.max(1, Math.floor(Math.exp(GROW * t / 1000) * 100) / 100);
const timeFor = m => Math.log(m) / GROW * 1000;
function rocketTick() {
    const now = Date.now();
    if (rocket.phase === "wait" && now >= rocket.startAt) {
        rocket.phase = "fly";
        rocket.point = Math.min(10000, Math.max(1, Math.floor(0.99 / (1 - rand()) * 100) / 100));
        rocket.crashAt = rocket.startAt + timeFor(rocket.point);
        rocket.v++;
    }
    if (rocket.phase === "fly") {
        const m = multAt(now - rocket.startAt);
        for (const [uid, b] of rocket.bets) {
            if (b.out || !b.auto || b.auto > rocket.point) continue;
            if (m >= b.auto) cashRocket(uid, b.auto);
        }
        if (now >= rocket.crashAt) {
            rocket.phase = "crash"; rocket.crashedAt = now; rocket.v++;
            for (const [uid, b] of rocket.bets) { if (!b.out) { const u = data.users[uid]; if (u) release(u, "rocket"); } }
            rocket.history.unshift(rocket.point); rocket.history.length = Math.min(rocket.history.length, 30);
        }
    }
    if (rocket.phase === "crash" && now - rocket.crashedAt > 3500) {
        rocket.id++; rocket.phase = "wait"; rocket.startAt = now + WAIT_MS; rocket.bets = new Map(); rocket.v++;
    }
}
setInterval(() => { try { rocketTick(); } catch (e) { log("gamblezone rocket", e.message); } }, 50).unref();
function cashRocket(uid, m) {
    const b = rocket.bets.get(uid), u = data.users[uid];
    if (!b || b.out || !u) return null;
    b.out = m; release(u, "rocket");
    b.win = result(u, "Rocket", b.amount, m).win;
    rocket.v++;
    return b;
}
const reactions = [];   // emotes in Rocket: { name, e, at }
app.get("/api/gz/rocket", (req, res) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    while (reactions.length && now - reactions[0].at > 4000) reactions.shift();
    res.json({ id: rocket.id, phase: rocket.phase, now, startAt: rocket.startAt, point: rocket.phase === "crash" ? rocket.point : null,
               grow: GROW, history: rocket.history, reactions,
               bets: [...rocket.bets.values()].map(b => Object.assign({}, b.look, { amount: b.amount, out: b.out || null, win: b.win || 0 })).sort((a, b) => b.amount - a.amount).slice(0, 60) });
});
api("post", "rocket/bet", (u, b) => {
    if (rocket.phase !== "wait") throw new Error("Wait for the next round.");
    if (rocket.bets.has(u.uid)) throw new Error("You already bet this round.");
    const auto = b.auto ? round2(Number(b.auto)) : 0;
    if (auto && !(auto >= 1.01 && auto <= 10000)) throw new Error("Auto cash out is 1.01× to 10,000×.");
    const amount = take(u, b.bet);
    hold(u, "rocket", amount);
    rocket.bets.set(u.uid, { amount, auto, look: pub(u), out: 0, win: 0 }); rocket.v++;
    return { ok: true, round: rocket.id };
});
api("post", "rocket/cashout", u => {
    if (rocket.phase !== "fly") throw new Error("The rocket isn't flying.");
    const b = rocket.bets.get(u.uid);
    if (!b || b.out) throw new Error("You don't have a bet in the air.");
    const m = multAt(Date.now() - rocket.startAt);
    if (m >= rocket.point) throw new Error("Too late!");
    cashRocket(u.uid, m);
    return { ok: true, mult: m, win: b.win };
});
// Emotes in Rocket and at the tables: only ones you own, one every 2 seconds
const lastEmote = new Map();
function emoteOk(u, id) {
    const it = item("emote", String(id));
    if (!it || !owns(u, "emote", it.id)) throw new Error("You don't have that emote.");
    if (Date.now() - (lastEmote.get(u.uid) || 0) < 2000) throw new Error("One emote every 2 seconds.");
    lastEmote.set(u.uid, Date.now());
    return it.v;
}
api("post", "rocket/emote", (u, b) => { reactions.push({ name: u.name, avatar: pub(u).avatar, e: emoteOk(u, b.id), at: Date.now() }); if (reactions.length > 40) reactions.shift(); return { ok: true }; });

// ── cards ────────────────────────────────────────────────────────────────────
const RANKS = "23456789TJQKA";
const newDeck = n => { const d = []; for (let k = 0; k < n; k++) for (const s of "shdc") for (const r of RANKS) d.push(r + s); return shuffle(d); };

// ── tables: Blackjack and Texas Hold'em, public ones plus private rooms by code ─
// Players see a table by asking for it about once a second (GET .../table/<id>).
// A player who stops asking for 40 s is stood up (their chips go back).
const tables = new Map();
const code = () => { const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 5; i++) s += A[randInt(0, A.length)]; return s; };
function newTable(kind, opts) {
    const id = opts.id || code();
    const t = { id, kind, name: opts.name || (kind === "poker" ? "Poker" : "Blackjack"), private: !!opts.private, seats: Array(kind === "poker" ? 6 : 5).fill(null),
                v: 0, msgs: [], emotes: [], small: opts.small || 5, big: opts.big || 10, minBuy: opts.minBuy || 100, maxBuy: opts.maxBuy || 2000, owner: opts.owner || null, created: Date.now(), lastSeen: Date.now() };
    if (kind === "blackjack") Object.assign(t, { phase: "bet", shoe: newDeck(6), dealer: [], turn: -1, timer: 0, minBet: opts.minBet || 10, maxBet: opts.maxBet || 100000 });
    else Object.assign(t, { phase: "idle", deck: [], board: [], pot: 0, button: -1, turn: -1, timer: 0, toCall: 0, minRaise: 0, lastRaiser: -1, results: null });
    tables.set(id, t);
    return t;
}
for (let i = 1; i <= 3; i++) newTable("blackjack", { id: "BJ" + i, name: "Blackjack " + i, minBet: [10, 100, 1000][i - 1], maxBet: [5000, 50000, 1000000][i - 1] });
newTable("poker", { id: "PK1", name: "Poker (5/10)", small: 5, big: 10, minBuy: 200, maxBuy: 2000 });
newTable("poker", { id: "PK2", name: "Poker (50/100)", small: 50, big: 100, minBuy: 2000, maxBuy: 20000 });
newTable("poker", { id: "PK3", name: "Poker (500/1000)", small: 500, big: 1000, minBuy: 20000, maxBuy: 200000 });
const say = (t, text) => { t.msgs.push({ text, at: Date.now() }); if (t.msgs.length > 30) t.msgs.shift(); t.v++; };
const seatOf = (t, uid) => t.seats.findIndex(s => s && s.uid === uid);

app.get("/api/gz/tables", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json([...tables.values()].filter(t => !t.private).map(t => ({ id: t.id, kind: t.kind, name: t.name, players: t.seats.filter(Boolean).length, seats: t.seats.length,
        small: t.small, big: t.big, minBuy: t.minBuy, maxBuy: t.maxBuy, minBet: t.minBet, maxBet: t.maxBet })));
});
api("post", "table/create", (u, b) => {
    const kind = b.kind === "poker" ? "poker" : "blackjack";
    const mine = [...tables.values()].filter(t => t.owner === u.uid);
    if (mine.length >= 2) throw new Error("You already have 2 private rooms open.");
    const big = [10, 100, 1000].includes(Number(b.big)) ? Number(b.big) : 10;
    const t = newTable(kind, { private: true, owner: u.uid, name: (kind === "poker" ? "Poker" : "Blackjack") + " room", small: big / 2, big, minBuy: big * 20, maxBuy: big * 200, minBet: big, maxBet: big * 500 });
    return { id: t.id };
});
// Private rooms with nobody in them for 10 minutes close
setInterval(() => { for (const t of tables.values()) if (t.private && !t.seats.some(Boolean) && Date.now() - t.lastSeen > 10 * 60000) tables.delete(t.id); }, 60000).unref();

function viewTable(t, uid) {
    const pubSeat = (s, i) => s && Object.assign({}, s.look, { seat: i, me: s.uid === uid, stack: s.stack, bet: s.bet, folded: !!s.folded, allIn: !!s.allIn, out: !!s.sittingOut,
        hand: t.kind === "blackjack" ? s.hand : (s.uid === uid || (t.phase === "show" && s.shown)) ? s.hand : (s.hand && s.hand.length ? ["??", "??"] : []),
        total: t.kind === "blackjack" && s.hand ? bjTotal(s.hand) : undefined, done: !!s.done, result: s.result || null, emote: s.emote && Date.now() - s.emote.at < 3500 ? s.emote.e : null, best: s.best || null });
    const v = { id: t.id, kind: t.kind, name: t.name, private: t.private, phase: t.phase, v: t.v, seats: t.seats.map(pubSeat), turn: t.turn, timer: t.timer, now: Date.now(), msgs: t.msgs.slice(-12) };
    if (t.kind === "blackjack") Object.assign(v, { dealer: t.phase === "turns" || t.phase === "bet" && !t.dealer.length ? t.dealer.map((c, i) => i === 1 ? "??" : c) : t.dealer, dealerTotal: t.phase === "turns" ? null : bjTotal(t.dealer), minBet: t.minBet, maxBet: t.maxBet });
    else Object.assign(v, { board: t.board, pot: t.pot + t.seats.reduce((s, x) => s + (x ? x.bet : 0), 0), button: t.button, toCall: t.toCall, minRaise: t.minRaise, small: t.small, big: t.big, minBuy: t.minBuy, maxBuy: t.maxBuy, results: t.results });
    return v;
}
api("get", "table/:id", (u, b, req) => {
    const t = tables.get(String(req.params.id).toUpperCase());
    if (!t) throw new Error("That table doesn't exist (private rooms close when everyone leaves).");
    t.lastSeen = Date.now();
    const i = seatOf(t, u.uid); if (i >= 0) t.seats[i].seen = Date.now();
    return { table: viewTable(t, u.uid) };
});
api("post", "table/:id/sit", (u, b, req) => {
    const t = tables.get(String(req.params.id).toUpperCase());
    if (!t) throw new Error("That table doesn't exist.");
    if (seatOf(t, u.uid) >= 0) throw new Error("You're already sitting here.");
    for (const o of tables.values()) if (seatOf(o, u.uid) >= 0) throw new Error("You're already at another table (" + o.name + "). Leave it first.");
    let i = Number.isInteger(b.seat) && t.seats[b.seat] === null ? b.seat : t.seats.indexOf(null);
    if (i < 0) throw new Error("The table is full.");
    const s = { uid: u.uid, look: pub(u), stack: 0, bet: 0, hand: [], seen: Date.now() };
    if (t.kind === "poker") {
        const buy = Math.floor(Number(b.buyIn));
        if (!(buy >= t.minBuy && buy <= t.maxBuy)) throw new Error(`Buy in for ${t.minBuy.toLocaleString()} to ${t.maxBuy.toLocaleString()} tokens.`);
        s.stack = take(u, buy); u.stats.bets--; u.stats.wagered -= buy;   // buying chips isn't a bet
        hold(u, "table", s.stack);
        s.sittingOut = t.phase === "idle" ? false : "next";   // join from the next hand
    }
    t.seats[i] = s; say(t, u.name + " sat down."); t.v++;
    if (t.kind === "poker") pokerMaybeStart(t);
    return { table: viewTable(t, u.uid) };
});
function standUp(t, i, why) {
    const s = t.seats[i]; if (!s) return;
    const u = data.users[s.uid];
    if (t.kind === "poker") {
        const inPlay = ["preflop", "flop", "turn", "river"].includes(t.phase);
        if (inPlay) { t.pot += s.bet; s.bet = 0; }   // chips already bet stay in the pot
        if (inPlay && !s.folded && s.hand.length) { s.folded = true; t.seats[i] = null; pokerAfterAction(t, i, true); t.seats[i] = s; }
        if (u) { u.bal += s.stack; release(u, "table"); save(); }
    } else if (s.bet && !s.result && u) {
        if (t.phase === "bet") { u.bal += s.bet; release(u, "table"); save(); }   // bet not dealt yet: back
        else release(u, "table");                                                 // left mid-hand: the bet's lost
    }
    t.seats[i] = null; say(t, (u ? u.name : "Someone") + (why ? " " + why : " left.")); t.v++;
    if (t.kind === "blackjack" && t.phase === "turns" && t.turn === i) bjNext(t);
}
api("post", "table/:id/leave", (u, b, req) => {
    const t = tables.get(String(req.params.id).toUpperCase());
    const i = t ? seatOf(t, u.uid) : -1;
    if (i < 0) throw new Error("You're not at that table.");
    standUp(t, i);
    return { ok: true };
});
api("post", "table/:id/emote", (u, b, req) => {
    const t = tables.get(String(req.params.id).toUpperCase());
    const i = t ? seatOf(t, u.uid) : -1;
    if (i < 0) throw new Error("Sit down to send emotes.");
    t.seats[i].emote = { e: emoteOk(u, b.id), at: Date.now() }; t.v++;
    return { ok: true };
});
api("post", "table/:id/act", (u, b, req) => {
    const t = tables.get(String(req.params.id).toUpperCase());
    const i = t ? seatOf(t, u.uid) : -1;
    if (i < 0) throw new Error("You're not at that table.");
    if (t.kind === "blackjack") bjAct(t, i, u, b); else pokerAct(t, i, u, b);
    return { table: viewTable(t, u.uid) };
});

// ── Blackjack: dealer stands on 17, blackjack pays 3:2, double on the first two cards ─
function bjTotal(h) {
    let t = 0, aces = 0;
    for (const c of h) { if (c === "??") continue; const r = c[0]; if (r === "A") { aces++; t += 11; } else t += "TJQK".includes(r) ? 10 : Number(r); }
    while (t > 21 && aces) { t -= 10; aces--; }
    return t;
}
const bjDraw = t => { if (t.shoe.length < 6 * 52 * 0.25) { t.shoe = newDeck(6); say(t, "New shoe shuffled."); } return t.shoe.pop(); };
function bjAct(t, i, u, b) {
    const s = t.seats[i];
    if (b.action === "bet") {
        if (t.phase !== "bet") throw new Error("Wait for the next hand.");
        if (s.bet) throw new Error("You already bet this hand.");
        const amt = Math.floor(Number(b.amount));
        if (!(amt >= t.minBet && amt <= t.maxBet)) throw new Error(`Bets here are ${t.minBet.toLocaleString()} to ${t.maxBet.toLocaleString()}.`);
        s.bet = take(u, amt); hold(u, "table", s.bet); s.result = null; s.hand = []; s.done = false;
        if (!t.timer) t.timer = Date.now() + 10000;      // the hand deals 10 s after the first bet
        if (t.seats.every(x => !x || x.bet)) t.timer = Math.min(t.timer, Date.now() + 1500);
        t.v++; return;
    }
    if (t.phase !== "turns" || t.turn !== i) throw new Error("It's not your turn.");
    if (b.action === "hit") {
        s.hand.push(bjDraw(t));
        if (bjTotal(s.hand) >= 21) { s.done = true; bjNext(t); }
    } else if (b.action === "stand") { s.done = true; bjNext(t); }
    else if (b.action === "double") {
        if (s.hand.length !== 2) throw new Error("You can only double on your first two cards.");
        if (u.bal < s.bet) throw new Error("You don't have enough tokens to double.");
        take(u, s.bet); s.bet *= 2; hold(u, "table", s.bet);
        s.hand.push(bjDraw(t)); s.done = true; bjNext(t);
    } else throw new Error("Hit, stand or double?");
    t.v++;
}
function bjNext(t) {
    let i = t.turn + 1;
    while (i < t.seats.length && !(t.seats[i] && t.seats[i].bet && !t.seats[i].done)) i++;
    if (i < t.seats.length) { t.turn = i; t.timer = Date.now() + 20000; t.v++; return; }
    // Dealer's turn
    t.turn = -1; t.phase = "dealer";
    const anyLive = t.seats.some(s => s && s.bet && bjTotal(s.hand) <= 21 && !(s.hand.length === 2 && bjTotal(s.hand) === 21));
    if (anyLive) while (bjTotal(t.dealer) < 17) t.dealer.push(bjDraw(t));
    const d = bjTotal(t.dealer), dBJ = t.dealer.length === 2 && d === 21;
    for (const s of t.seats) {
        if (!s || !s.bet) continue;
        const u = data.users[s.uid]; const p = bjTotal(s.hand), pBJ = s.hand.length === 2 && p === 21;
        let m = 0, r;
        if (p > 21) r = "Bust";
        else if (pBJ && !dBJ) { m = 2.5; r = "Blackjack!"; }
        else if (dBJ && !pBJ) r = "Dealer blackjack";
        else if (d > 21 || p > d) { m = 2; r = "Win"; }
        else if (p === d) { m = 1; r = "Push"; }
        else r = "Lose";
        if (u) { release(u, "table"); const w = result(u, "Blackjack", s.bet, m).win; s.result = r + (w ? " +" + w.toLocaleString() : ""); }
    }
    t.phase = "done"; t.timer = Date.now() + 5000; t.v++;
}
function bjTick(t) {
    const now = Date.now();
    if (t.phase === "bet" && t.timer && now >= t.timer) {
        if (!t.seats.some(s => s && s.bet)) { t.timer = 0; return; }
        t.dealer = [bjDraw(t), bjDraw(t)];
        for (const s of t.seats) if (s && s.bet) { s.hand = [bjDraw(t), bjDraw(t)]; s.done = bjTotal(s.hand) === 21; s.result = null; }
        t.phase = "turns"; t.turn = -1;
        if (bjTotal(t.dealer) === 21) { for (const s of t.seats) if (s) s.done = true; }
        bjNext(t);
    } else if (t.phase === "turns" && now >= t.timer) {
        const s = t.seats[t.turn]; if (s) { s.done = true; say(t, s.look.name + " took too long (stood)."); }
        bjNext(t);
    } else if (t.phase === "done" && now >= t.timer) {
        t.phase = "bet"; t.dealer = []; t.timer = 0;
        for (const s of t.seats) if (s) { s.bet = 0; s.hand = []; s.done = false; }
        t.v++;
    }
}

// ── Texas Hold'em: no limit, blinds, side pots ───────────────────────────────
function rank5(cs) {   // higher array = better hand
    const v = cs.map(c => RANKS.indexOf(c[0]) + 2).sort((a, b) => b - a), suits = cs.map(c => c[1]);
    const flush = suits.every(s => s === suits[0]);
    const uniq = [...new Set(v)];
    let straight = 0;
    if (uniq.length === 5) { if (v[0] - v[4] === 4) straight = v[0]; else if (v.join() === "14,5,4,3,2") straight = 5; }
    const cnt = {}; for (const x of v) cnt[x] = (cnt[x] || 0) + 1;
    const groups = Object.entries(cnt).map(([r, n]) => [n, Number(r)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const kick = groups.map(g => g[1]);
    if (straight && flush) return [8, straight];
    if (groups[0][0] === 4) return [7, ...kick];
    if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...kick];
    if (flush) return [5, ...v];
    if (straight) return [4, straight];
    if (groups[0][0] === 3) return [3, ...kick];
    if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...kick];
    if (groups[0][0] === 2) return [1, ...kick];
    return [0, ...v];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
const HAND_NAMES = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
function best7(cards) {
    let best = null;
    for (let a = 0; a < cards.length; a++) for (let b = a + 1; b < cards.length; b++) {
        const five = cards.filter((_, k) => k !== a && k !== b);
        const r = rank5(five); if (!best || cmp(r, best) > 0) best = r;
    }
    return best;
}
const inHand = t => t.seats.map((s, i) => ({ s, i })).filter(x => x.s && x.s.hand.length && !x.s.folded);
const canAct = s => s && s.hand.length && !s.folded && !s.allIn;
function pokerMaybeStart(t) {
    if (t.phase !== "idle") return;
    const ready = t.seats.filter(s => s && s.sittingOut !== true && s.stack > 0);
    if (ready.length < 2) return;
    t.phase = "starting"; t.timer = Date.now() + 2500; t.v++;
}
function pokerDeal(t) {
    for (const s of t.seats) if (s) { s.hand = []; s.bet = 0; s.folded = false; s.allIn = false; s.shown = false; s.best = null; s.contributed = 0; if (s.sittingOut === "next") s.sittingOut = false; if (s.stack <= 0) s.sittingOut = true; }
    const players = t.seats.map((s, i) => s && !s.sittingOut && s.stack > 0 ? i : -1).filter(i => i >= 0);
    if (players.length < 2) { t.phase = "idle"; t.v++; return; }
    const nextP = from => { for (let k = 1; k <= t.seats.length; k++) { const j = (from + k) % t.seats.length; if (players.includes(j)) return j; } return -1; };
    t.button = nextP(t.button);
    const sb = players.length === 2 ? t.button : nextP(t.button), bb = nextP(sb);
    t.deck = newDeck(1); t.board = []; t.pot = 0; t.results = null;
    for (const i of players) t.seats[i].hand = [t.deck.pop(), t.deck.pop()];
    const blind = (i, amt) => { const s = t.seats[i]; const a = Math.min(amt, s.stack); s.stack -= a; s.bet += a; if (!s.stack) s.allIn = true; };
    blind(sb, t.small); blind(bb, t.big);
    t.toCall = t.big; t.minRaise = t.big; t.lastRaiser = bb;
    for (const i of players) t.seats[i].acted = false;
    t.phase = "preflop"; t.turn = nextP(bb);
    if (!canAct(t.seats[t.turn])) pokerAdvance(t, t.turn); else t.timer = Date.now() + 25000;
    syncHeld(t); t.v++;
}
function syncHeld(t) { for (const s of t.seats) if (s) { const u = data.users[s.uid]; if (u) hold(u, "table", s.stack + s.bet); } }
function pokerAct(t, i, u, b) {
    if (!["preflop", "flop", "turn", "river"].includes(t.phase) || t.turn !== i) throw new Error("It's not your turn.");
    const s = t.seats[i], owe = t.toCall - s.bet;
    switch (b.action) {
        case "fold": s.folded = true; say(t, s.look.name + " folds."); break;
        case "check": if (owe > 0) throw new Error("You need to call " + owe.toLocaleString() + " or fold."); say(t, s.look.name + " checks."); break;
        case "call": { const a = Math.min(owe, s.stack); if (a <= 0) throw new Error("Nothing to call; check instead."); s.stack -= a; s.bet += a; if (!s.stack) s.allIn = true; say(t, s.look.name + (s.allIn ? " calls all in." : " calls.")); break; }
        case "raise": {   // amount = what your total bet this round becomes
            let to = Math.floor(Number(b.amount));
            const max = s.bet + s.stack;
            if (to >= max) to = max;
            else if (to < t.toCall + t.minRaise) throw new Error("Raise to at least " + (t.toCall + t.minRaise).toLocaleString() + ".");
            if (to <= t.toCall) throw new Error("That's not a raise.");
            const a = to - s.bet; s.stack -= a; s.bet = to; if (!s.stack) s.allIn = true;
            if (to - t.toCall >= t.minRaise) { t.minRaise = to - t.toCall; for (const x of t.seats) if (x) x.acted = false; }
            t.toCall = to; t.lastRaiser = i;
            say(t, s.look.name + (s.allIn ? " goes all in (" + to.toLocaleString() + ")." : " raises to " + to.toLocaleString() + ".")); break;
        }
        default: throw new Error("Fold, check, call or raise?");
    }
    s.acted = true;
    pokerAfterAction(t, i);
    syncHeld(t); t.v++;
}
function pokerAfterAction(t, i, quiet) {
    const live = inHand(t);
    if (live.length === 1) return pokerShowdown(t);
    pokerAdvance(t, i);
}
function pokerAdvance(t, from) {
    // Next player who still has to act this round
    const needs = s => canAct(s) && (!s.acted || s.bet < t.toCall);
    for (let k = 1; k <= t.seats.length; k++) {
        const j = (from + k) % t.seats.length;
        if (needs(t.seats[j])) { t.turn = j; t.timer = Date.now() + 25000; return; }
    }
    // Round over: chips into the pot, next street
    for (const s of t.seats) if (s) { t.pot += s.bet; s.contributed = (s.contributed || 0) + s.bet; s.bet = 0; s.acted = false; }
    t.toCall = 0; t.minRaise = t.big;
    const order = ["preflop", "flop", "turn", "river"];
    const next = order[order.indexOf(t.phase) + 1];
    const actors = inHand(t).filter(x => canAct(x.s));
    if (!next) return pokerShowdown(t);
    t.phase = next;
    if (next === "flop") t.board.push(t.deck.pop(), t.deck.pop(), t.deck.pop()); else t.board.push(t.deck.pop());
    if (actors.length < 2) return pokerAdvance(t, t.button);   // everyone's all in: run the board out
    for (let k = 1; k <= t.seats.length; k++) { const j = (t.button + k) % t.seats.length; if (canAct(t.seats[j])) { t.turn = j; t.timer = Date.now() + 25000; return; } }
}
function pokerShowdown(t) {
    for (const s of t.seats) if (s) { t.pot += s.bet; s.contributed = (s.contributed || 0) + s.bet; s.bet = 0; }
    const live = inHand(t);
    const results = [];
    if (live.length === 1) {
        const w = live[0].s; w.stack += t.pot; results.push(w.look.name + " wins " + t.pot.toLocaleString() + ".");
    } else {
        while (t.board.length < 5) t.board.push(t.deck.pop());
        for (const x of live) { x.s.rank = best7([...x.s.hand, ...t.board]); x.s.best = HAND_NAMES[x.s.rank[0]]; x.s.shown = true; }
        // Side pots: by what each player put in
        const all = t.seats.filter(s => s && s.contributed);
        const levels = [...new Set(all.map(s => s.contributed))].sort((a, b) => a - b);
        let prev = 0, paid = 0, mainWinners = null;
        for (const lv of levels) {
            const pot = all.reduce((sum, s) => sum + Math.max(0, Math.min(s.contributed, lv) - prev), 0);
            const contenders = live.filter(x => x.s.contributed >= lv).map(x => x.s);
            if (pot > 0 && contenders.length) {
                let best = null; for (const s of contenders) if (!best || cmp(s.rank, best) > 0) best = s.rank;
                const winners = contenders.filter(s => cmp(s.rank, best) === 0);
                const share = Math.floor(pot / winners.length);
                winners.forEach((s, k) => s.stack += share + (k === 0 ? pot - share * winners.length : 0));
                paid += pot; if (!mainWinners) mainWinners = winners;
                results.push(winners.map(s => s.look.name).join(" and ") + " win" + (winners.length > 1 ? "" : "s") + " " + pot.toLocaleString() + " with " + HAND_NAMES[best[0]].toLowerCase() + ".");
            }
            prev = lv;
        }
        const left = t.pot - paid;
        if (left > 0 && mainWinners) mainWinners[0].stack += left;
    }
    for (const s of t.seats) if (s) { s.contributed = 0; s.rank = null; }
    t.pot = 0; t.results = results; results.forEach(r => say(t, r));
    t.phase = "show"; t.turn = -1; t.timer = Date.now() + 6000;
    syncHeld(t); t.v++;
}
function pokerTick(t) {
    const now = Date.now();
    if (t.phase === "starting" && now >= t.timer) pokerDeal(t);
    else if (["preflop", "flop", "turn", "river"].includes(t.phase) && now >= t.timer) {
        const s = t.seats[t.turn];
        if (s) {
            const u = data.users[s.uid];
            try { pokerAct(t, t.turn, u, { action: t.toCall - s.bet > 0 ? "fold" : "check" }); } catch { s.folded = true; pokerAfterAction(t, t.turn); }
            s.timeouts = (s.timeouts || 0) + 1;
            if (s.timeouts >= 2) { s.sittingOut = true; say(t, s.look.name + " is sitting out (timed out)."); }
        }
    } else if (t.phase === "show" && now >= t.timer) {
        for (const x of t.seats) if (x) { x.hand = []; x.folded = false; x.allIn = false; x.shown = false; x.best = null; if (x.stack <= 0) x.sittingOut = true; }
        t.board = []; t.results = null; t.phase = "idle"; t.v++;
        pokerMaybeStart(t);
    }
}
api("post", "table/:id/sitin", (u, b, req) => {   // back from sitting out (poker)
    const t = tables.get(String(req.params.id).toUpperCase()); const i = t ? seatOf(t, u.uid) : -1;
    if (i < 0) throw new Error("You're not at that table.");
    const s = t.seats[i]; if (s.stack <= 0) throw new Error("You're out of chips: leave and buy in again.");
    s.sittingOut = t.phase === "idle" ? false : "next"; s.timeouts = 0; t.v++;
    pokerMaybeStart(t);
    return { ok: true };
});
setInterval(() => {
    const now = Date.now();
    for (const t of tables.values()) {
        try {
            // Nobody's been looking: stand them up
            t.seats.forEach((s, i) => { if (s && now - s.seen > 40000) standUp(t, i, "left (disconnected)."); });
            if (t.kind === "blackjack") bjTick(t); else pokerTick(t);
        } catch (e) { log("gamblezone table", t.id, e.message); }
    }
}, 250).unref();

// ── more games ───────────────────────────────────────────────────────────────
// Video Poker (Jacks or Better): deal 5, hold any, draw once. Full-pay 9/6 table.
const VP_PAY = [["Royal flush", 800], ["Straight flush", 50], ["Four of a kind", 25], ["Full house", 9], ["Flush", 6], ["Straight", 4],
                ["Three of a kind", 3], ["Two pair", 2], ["Jacks or better", 1]];
function vpHand(cards) {
    const r = rank5(cards);
    if (r[0] === 8) return r[1] === 14 ? 0 : 1;
    if (r[0] === 7) return 2;
    if (r[0] === 6) return 3;
    if (r[0] === 5) return 4;
    if (r[0] === 4) return 5;
    if (r[0] === 3) return 6;
    if (r[0] === 2) return 7;
    if (r[0] === 1 && r[1] >= 11) return 8;
    return -1;
}
app.get("/api/gz/videopoker-table", (req, res) => res.json(VP_PAY));
api("post", "vp/deal", (u, b) => {
    const deck = newDeck(1);
    const g = start(u, "Video Poker", b.bet, { deck, hand: deck.splice(0, 5) });
    const k = vpHand(g.hand);
    return { game: stepView(g), now: k >= 0 ? VP_PAY[k][0] : "" };
});
api("post", "vp/draw", (u, b) => {
    const g = live.get(u.uid);
    if (!g || g.game !== "Video Poker") throw new Error("Deal first.");
    const keep = Array.isArray(b.hold) ? b.hold.slice(0, 5).map(Boolean) : [];
    g.hand = g.hand.map((c, i) => keep[i] ? c : g.deck.shift());
    const k = vpHand(g.hand);
    return finish(u, g, k >= 0 ? VP_PAY[k][1] : 0, { hand: g.hand, handName: k >= 0 ? VP_PAY[k][0] : "Nothing" });
});

// Baccarat: bet on Player, Banker or Tie. 8-deck shoe, standard drawing rules.
// Player pays 2×, Banker 1.95× (5% commission), Tie 9×; a tie gives back Player/Banker bets.
const bacVal = c => { const r = c[0]; return r === "A" ? 1 : "TJQK".includes(r) ? 0 : Number(r); };
const bacTot = h => h.reduce((s, c) => s + bacVal(c), 0) % 10;
api("post", "baccarat", (u, b) => {
    const side = ["player", "banker", "tie"].includes(b.side) ? b.side : "player";
    const bet = take(u, b.bet);
    const deck = newDeck(8), P = [deck.pop(), deck.pop()], B = [deck.pop(), deck.pop()];
    let p = bacTot(P), k = bacTot(B), p3 = null;
    if (p < 8 && k < 8) {
        if (p <= 5) { p3 = deck.pop(); P.push(p3); p = bacTot(P); }
        const t = p3 === null ? -1 : bacVal(p3);
        const bankerDraws = p3 === null ? k <= 5
            : k <= 2 || (k === 3 && t !== 8) || (k === 4 && t >= 2 && t <= 7) || (k === 5 && t >= 4 && t <= 7) || (k === 6 && (t === 6 || t === 7));
        if (bankerDraws) { B.push(deck.pop()); k = bacTot(B); }
    }
    const winner = p > k ? "player" : k > p ? "banker" : "tie";
    const mult = winner === "tie" ? (side === "tie" ? 9 : 1) : side === winner ? (side === "banker" ? 1.95 : 2) : 0;
    return result(u, "Baccarat", bet, mult, { player: P, banker: B, pTotal: p, bTotal: k, winner });
});

// Scratch card: 9 spots; three of the same prize wins it. The prize is picked
// first (weights below, scaled to return 96% on average), then the card is made
// to show it.
const SCRATCH = [["🍀", 1, 220], ["🍒", 2, 100], ["🔔", 3, 45], ["⭐", 5, 30], ["💎", 10, 12], ["👑", 50, 1.4], ["💰", 100, 0.5]];   // symbol, prize ×, chance in 1000
const SCRATCH_SCALE = 0.96 / SCRATCH.reduce((s, x) => s + x[1] * x[2] / 1000, 0);
app.get("/api/gz/scratch-table", (req, res) => res.json(SCRATCH.map(([e, m, w]) => ({ e, mult: round2(m * SCRATCH_SCALE), chance: w / 1000 }))));
api("post", "scratch", (u, b) => {
    const bet = take(u, b.bet);
    let x = rand() * 1000, win = null;
    for (const row of SCRATCH) { if (x < row[2]) { win = row; break; } x -= row[2]; }
    const syms = SCRATCH.map(r => r[0]), cells = [];
    if (win) cells.push(win[0], win[0], win[0]);
    // Fill the rest with other symbols, no more than two of any (so only one prize shows)
    const count = {}; if (win) count[win[0]] = 3;
    while (cells.length < 9) { const e = syms[randInt(0, syms.length)]; if ((count[e] || 0) < 2 && (!win || e !== win[0])) { cells.push(e); count[e] = (count[e] || 0) + 1; } }
    shuffle(cells);
    return result(u, "Scratch Card", bet, win ? round2(win[1] * SCRATCH_SCALE) : 0, { cells, prize: win ? win[0] : "" });
});

// Diamonds: 5 gems in 7 colours; pays by how they match (like a poker hand)
const GEMS = 7;
const DIA_RAW = { five: 50, four: 5, full: 4, three: 3, two: 2, pair: 0.1 };
const diaKind = g => { const c = {}; for (const x of g) c[x] = (c[x] || 0) + 1; const n = Object.values(c).sort((a, b) => b - a);
    return n[0] === 5 ? "five" : n[0] === 4 ? "four" : n[0] === 3 && n[1] === 2 ? "full" : n[0] === 3 ? "three" : n[0] === 2 && n[1] === 2 ? "two" : n[0] === 2 ? "pair" : "none"; };
const DIA_SCALE = (() => { let ev = 0; const g = [0, 0, 0, 0, 0];
    for (let i = 0; i < GEMS ** 5; i++) { let v = i; for (let k = 0; k < 5; k++) { g[k] = v % GEMS; v = Math.floor(v / GEMS); } ev += DIA_RAW[diaKind(g)] || 0; }
    return 0.98 / (ev / GEMS ** 5); })();
const DIA_PAY = Object.fromEntries(Object.entries(DIA_RAW).map(([k, v]) => [k, round2(v * DIA_SCALE)]));
app.get("/api/gz/diamonds-table", (req, res) => res.json(DIA_PAY));
api("post", "diamonds", (u, b) => {
    const bet = take(u, b.bet);
    const gems = Array.from({ length: 5 }, () => randInt(0, GEMS));
    const kind = diaKind(gems);
    return result(u, "Diamonds", bet, DIA_PAY[kind] || 0, { gems, kind });
});


// ── GN 2.0 profiles, gifts, idea boosts, priority requests ───────────────────
const showSlots = u => 1 + (u.inv.includes("showcase:show-2") ? 1 : 0) + (u.inv.includes("showcase:show-3") ? 1 : 0);
// Public: one player's profile card (click a name on GN 2.0)
app.get("/api/gz/profile/:uid", (req, res) => {
    res.set("Cache-Control", "public, max-age=30");
    const u = data.users[String(req.params.uid)];
    if (!u) return res.json({ exists: false });
    const rich = Object.values(data.users).filter(x => x.stats.bets > 0).sort((a, b) => b.bal - a.bal);
    const rank = rich.findIndex(x => x.uid === u.uid);
    res.json(Object.assign({ exists: true }, pub(u), {
        showcase: (u.showcase || []).slice(0, showSlots(u)), bal: Math.floor(u.bal), rank: rank >= 0 && rank < 100 ? rank + 1 : 0,
        best: Math.floor(u.stats.best || 0), bets: u.stats.bets || 0, since: u.created || 0
    }));
});
// Games on your profile card: up to your number of showcase slots
api("post", "profile/showcase", (u, b) => {
    const games = (Array.isArray(b.games) ? b.games : []).map(String).filter(g => /^[A-Za-z0-9_-]{1,40}$/.test(g));
    u.showcase = [...new Set(games)].slice(0, showSlots(u));
    save();
    return { ok: true, showcase: u.showcase };
});

// Gifts: send tokens to another player by username. To keep alt accounts from
// feeding one account: the sender needs 25 bets and an account at least 3 days
// old in Gamble Zone; at most 250,000 sent and 500,000 received a day.
const GIFT = { minBets: 25, minAgeMs: 3 * 86400000, sendPerDay: 250000, getPerDay: 500000 };
const dayKey = () => new Date().toISOString().slice(0, 10);
const dayUsed = (u, k) => (u.giftDay && u.giftDay.d === dayKey() ? u.giftDay[k] || 0 : 0);
function addDay(u, k, n) { if (!u.giftDay || u.giftDay.d !== dayKey()) u.giftDay = { d: dayKey() }; u.giftDay[k] = (u.giftDay[k] || 0) + n; }
async function uidForName(name) {
    if (!fdb) throw new Error("Gifts aren't working right now.");
    const n = String(name || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(n)) throw new Error("That isn't a username.");
    const d = await fdb.collection("usernames").doc(n).get();
    if (d.exists && d.data().uid) return d.data().uid;
    const q = await fdb.collection("profiles").where("username", "==", n).limit(1).get();
    if (!q.empty) return q.docs[0].id;
    throw new Error(`There's no player called "${n}".`);
}
api("post", "gift", async (u, b) => {
    const amount = Math.floor(Number(b.amount));
    if (!Number.isFinite(amount) || amount < 100) throw new Error("Gifts start at 100 tokens.");
    if ((u.stats.bets || 0) < GIFT.minBets) throw new Error(`You can send gifts after ${GIFT.minBets} bets in Gamble Zone.`);
    if (u.created && Date.now() - u.created < GIFT.minAgeMs) throw new Error("You can send gifts 3 days after you first play Gamble Zone.");
    const left = GIFT.sendPerDay - dayUsed(u, "sent");
    if (amount > left) throw new Error(left > 0 ? `You can send ${left.toLocaleString()} more tokens today.` : "You've sent all you can today. Try again tomorrow.");
    if (u.bal < amount) throw new Error("You don't have that many tokens.");
    const to = await uidForName(b.to);
    if (to === u.uid) throw new Error("You can't send tokens to yourself.");
    const r = await playerFor(to);
    const room = GIFT.getPerDay - dayUsed(r, "got");
    if (amount > room) throw new Error(room > 0 ? `${r.name} can only get ${room.toLocaleString()} more tokens in gifts today.` : `${r.name} has had all the gifts they can get today.`);
    u.bal -= amount; addDay(u, "sent", amount);
    r.bal = Math.min(MAX_BAL, r.bal + amount); addDay(r, "got", amount);
    const note = String(b.note || "").trim().slice(0, 80);
    r.gifts = [{ by: u.name, amount, note, at: Date.now(), kind: "gift" }, ...(r.gifts || [])].slice(0, 20);
    data.grants = [{ uid: to, name: r.name, byUid: u.uid, by: u.name, amount, note, at: Date.now(), kind: "gift" }, ...(data.grants || [])].slice(0, 300);
    save();
    log("Gamble Zone gift:", u.name, "→", r.name, amount);
    return { ok: true, to: r.name, sentToday: dayUsed(u, "sent"), sendLeft: GIFT.sendPerDay - dayUsed(u, "sent") };
});
api("get", "gift/limits", u => ({ sendLeft: GIFT.sendPerDay - dayUsed(u, "sent"), minBets: GIFT.minBets, bets: u.stats.bets || 0,
    canSend: (u.stats.bets || 0) >= GIFT.minBets && !(u.created && Date.now() - u.created < GIFT.minAgeMs), readyAt: u.created ? u.created + GIFT.minAgeMs : 0 }));

// Boost an idea on the ideas board: 5,000 tokens a vote; at most 20 of yours on
// one idea and 100 boosted votes on any idea. Only approved ideas.
const BOOST = { price: 5000, perPlayer: 20, perIdea: 100 };
api("post", "boost", async (u, b) => {
    if (!fdb || !FieldValue) throw new Error("Boosts aren't working right now.");
    const fid = String(b.fid || ""), n = Math.floor(Number(b.votes) || 1);
    if (!/^[A-Za-z0-9]{10,40}$/.test(fid)) throw new Error("That isn't an idea.");
    if (n < 1 || n > 10) throw new Error("Boost 1 to 10 votes at a time.");
    u.boosts = u.boosts || {};
    if ((u.boosts[fid] || 0) + n > BOOST.perPlayer) throw new Error(`You can boost an idea by ${BOOST.perPlayer} votes at most (you've done ${u.boosts[fid] || 0}).`);
    if (u.bal < n * BOOST.price) throw new Error(`You need ${(n * BOOST.price).toLocaleString()} tokens for that.`);
    const ref = fdb.collection("feedback").doc(fid);
    let total = 0;
    await fdb.runTransaction(async tx => {
        const d = await tx.get(ref);
        if (!d.exists) throw new Error("That idea isn't there any more.");
        const f = d.data();
        if (f.type !== "feature" || f.status !== "approved") throw new Error("Only ideas on the ideas board can be boosted.");
        total = (Number(f.boost) || 0) + n;
        if (total > BOOST.perIdea) throw new Error(`That idea is already boosted as much as it can be.`);
        tx.update(ref, { boost: total });
    });
    u.bal -= n * BOOST.price; u.boosts[fid] = (u.boosts[fid] || 0) + n; save();
    return { ok: true, boost: total, mine: u.boosts[fid] };
});

// Priority request: put your own game submission at the top of the staff's list
const PRIORITY_PRICE = 25000;
api("post", "priority", async (u, b) => {
    if (!fdb) throw new Error("That isn't working right now.");
    const sid = String(b.sid || "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(sid)) throw new Error("That isn't a submission.");
    if (u.bal < PRIORITY_PRICE) throw new Error(`You need ${PRIORITY_PRICE.toLocaleString()} tokens for that.`);
    const ref = fdb.collection("submissions").doc(sid);
    const d = await ref.get();
    if (!d.exists || d.data().uid !== u.uid) throw new Error("That isn't one of your submissions.");
    if (d.data().status !== "pending") throw new Error("Staff have already looked at that one.");
    if (d.data().priority) throw new Error("It's already a priority request.");
    u.bal -= PRIORITY_PRICE; save();
    try { await ref.update({ priority: true, priorityAt: Timestamp.now() }); }
    catch (e) { u.bal += PRIORITY_PRICE; save(); throw new Error("Couldn't do that. Your tokens are back; try again in a moment."); }
    return { ok: true };
});

// On shutdown, write everything (held amounts come back on the next start)
for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { for (const t of tables.values()) syncHeld(t); flushNow(); });
log("Gamble Zone ready:", Object.keys(data.users).length, "players");
// How long a player's Save Rewind snapshots are kept (server.js asks)
const rewindKeepMs = uid => { const u = data.users[uid]; return u && u.rewindUntil > Date.now() ? 7 * 86400000 : 0; };
// Usernames Gamble Zone already knows (server.js's Players list starts with these)
const knownNames = () => Object.values(data.users).filter(u => u.uid && /^[a-z0-9_]{3,20}$/.test(u.name || "")).map(u => [u.uid, u.name, 0]);   // when they were last on isn't known here
// Who's in the Spotlight right now (server.js's Players list): [[uid, name, until]]
const spotlights = () => Object.values(data.users).filter(u => u.spotUntil > Date.now()).map(u => [u.uid, u.name || "", u.spotUntil]);
return { flush: flushNow, rewindKeepMs, knownNames, spotlights, earn: earnApi };
};
