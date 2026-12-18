// ═════════════════════════════════════════════════════════════════════════════
// Admin, part 1 of 2: what every visitor's page needs. Role checks, the
// signed-in profile heartbeat, the action log and the new-library-games notice.
// The Admin Panel itself (js/admin.js) is only downloaded when it's opened, so
// players never load it; openAdminPanel() below loads it first.
//
// Admin Panel: account management for site admins.
//
// Roles (all checked by config/firestore.rules, not just by this page):
//   • Owner: the account in ownerUid() in config/firestore.rules, filled in by
//     the site when the owner saves their GitHub token (see claimOwnerAccount).
//     Always an admin. Only the owner can add or remove admins, and nobody can
//     remove or suspend the owner.
//   • Game admin: a document admins/<uid>. Admins manage accounts, handle
//     takedowns, review everything mods can, and add or remove mods.
//   • Mod: a document mods/<uid>. Mods review reports, ideas and game
//     submissions, and can look at the account list without changing anything.
//   • Trusted reporter: listed in config/owner-settings.json (needs the owner's
//     GitHub token on this browser to change).
//   • Abilities: a document perks/<uid> the owner sets. Lets someone use a few
//     admin abilities (Jumpscare, Find screen, Boot for up to 15 min), each
//     with its own cooldown, without being an admin (Abilities panel).
//   • Suspended: a document bans/<uid>. A suspended account can still play and
//     keep its cloud save, but can't rate, report or submit games.
// Every account keeps a small profile (profiles/<uid>: username, joined, last
// seen) so admins can find it. Passwords and cloud saves are never visible.
// ═════════════════════════════════════════════════════════════════════════════
let siteAdminState = { uid: null, admin: false, owner: false, mod: false, banned: null, perks: null, perkUse: {} };

// Profile + role check, run whenever someone signs in
async function syncMyProfileAndRoles(user) {
    siteAdminState = { uid: user ? user.uid : null, admin: false, owner: false, mod: false, banned: null, perks: null, perkUse: {} };
    if (!user || !cloudDb) { watchMyRent(null); if (typeof gnStartInbox === "function") gnStartInbox(null); return; }
    await profileBeat(true);
    // From the GN 2.0 Server's live copy when it has them (js/fs-mirror.js): no Firebase reads
    const own = col => (typeof gnMirrorMeDoc === "function" ? gnMirrorMeDoc(col) : Promise.resolve(null))
        .then(s => s || cloudDb.collection(col).doc(user.uid).get());
    try {
        const a = await own("admins");
        siteAdminState.admin = !!(a && a.exists);
    } catch (e) {}
    // This device may not know who the owner is yet (the owner settings come from
    // GitHub and can be slow or blocked): ask the site's own copy
    if (typeof getSiteOwnerUid === "function" && !getSiteOwnerUid()) {
        try {
            const r = await fetch("config/owner-settings.json?t=" + Date.now(), { cache: "no-store" });
            const o = r.ok ? await r.json() : null;
            if (o && typeof o.ownerUid === "string" && /^[A-Za-z0-9]{10,128}$/.test(o.ownerUid)) localStorage.setItem("gnmath-owner-uid", o.ownerUid);
        } catch (e) {}
    }
    if (typeof getSiteOwnerUid === "function" && user.uid === getSiteOwnerUid()) {
        siteAdminState.owner = true;
        siteAdminState.admin = true;
    }
    try {
        const m = await own("mods");
        siteAdminState.mod = !!(m && m.exists);
    } catch (e) {}
    await loadMyPerks(user);
    watchMyRent(user);
    try {
        const b = await own("bans");
        if (b && b.exists) {
            siteAdminState.banned = b.data() || {};
            const why = siteAdminState.banned.reason ? ` Reason: ${siteAdminState.banned.reason}` : "";
            notify(`This account is suspended, so it can't rate, report or submit games. You can still play and keep your saves.${why}`, { type: "error", duration: 9000 });
        }
    } catch (e) {}
    if (typeof refreshAccountButtonAdmin === "function") refreshAccountButtonAdmin();
    // Messages from the mods (and, for staff, players' replies), live (realtime.js)
    if (typeof gnStartInbox === "function") gnStartInbox(user);
    // Opened with ?abilities (the "Use now" button in Gamble Zone): straight to Abilities
    try {
        const q = new URLSearchParams(location.search);
        if (q.has("earn")) {
            q.delete("earn");
            history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
            if (typeof openTokenShop === "function") openTokenShop("earn");
        }
        if (q.has("abilities")) {
            q.delete("abilities");
            history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
            openAbilitiesPanel();
        }
    } catch (e) {}
    // Now that the role is known: tell staff about games waiting to be tested
    if (typeof notifyNewLibraryGames === "function") notifyNewLibraryGames();
    // Owner's browser (GitHub token saved): make sure this account is the owner
    if (isOwnerBrowser() && typeof claimOwnerAccount === "function") claimOwnerAccount();
}
// ── Profile heartbeat ───────────────────────────────────────────────────────
// While signed in and the tab is open, the profile's last-seen time, level,
// XP, badges, minutes played, games tried and the game open now are updated
// every 5 minutes (and soon after opening or closing a game), so admins can
// see who's online and what they're playing. One small write each time.
const PROFILE_BEAT_MS = 5 * 60 * 1000;
const PROFILE_ONLINE_MS = 7 * 60 * 1000;     // seen this recently = online
let profileBeatAt = 0, profileLastPlaying = null, profileBeatTimer = null;
function profileStats() {
    const out = {};
    try {
        if (typeof achSummary === "function") {
            const a = achSummary();
            Object.assign(out, { level: a.level, xp: Math.min(a.xp, 1e8), badges: a.earned.length, tried: Math.min(a.stats.tried, 100000), played: Math.min(Math.round(a.stats.totalSec / 60), 1e8) });
        }
    } catch (e) {}
    const v = document.getElementById("zoneViewer");
    const id = typeof currentGameId !== "undefined" && currentGameId ? String(currentGameId) : "";
    out.playing = v && v.style.display === "flex" && /^\d{1,7}$/.test(id) ? id : "";
    // This browser's session id (js/presence.js), so admins can match the account to its session
    try { const sid = typeof window.gnSessionId === "function" ? window.gnSessionId() : ""; if (/^[A-Za-z0-9]{20}$/.test(sid)) out.sid = sid; } catch (e) {}
    return out;
}
async function profileBeat(force) {
    const user = cloudUser;
    if (!user || !cloudDb) return;
    if (!force && (document.hidden || (typeof fbBackgroundPaused === "function" && fbBackgroundPaused()))) return;
    profileBeatAt = Date.now();
    const base = {
        username: (typeof currentUsername === "function" && cloudUser === user ? currentUsername() : (user.email || "").split("@")[0]).slice(0, 40),
        createdAt: user.metadata && user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : "",
        lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    };
    const extra = profileStats();
    profileLastPlaying = extra.playing;
    const ref = cloudDb.collection("profiles").doc(user.uid);
    try {
        await ref.set({ ...base, ...extra }, { merge: true });
    } catch (e) {
        // Rules without the new fields yet: keep at least the basics updated
        try { await ref.set(base, { merge: true }); } catch (e2) { /* rules not published yet */ }
    }
}
setInterval(() => { if (cloudUser && Date.now() - profileBeatAt >= PROFILE_BEAT_MS - 5000) profileBeat(false); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && cloudUser && Date.now() - profileBeatAt >= PROFILE_BEAT_MS) profileBeat(false); });
window.profileGameChanged = function () {
    if (!cloudUser || profileStats().playing === profileLastPlaying) return;
    clearTimeout(profileBeatTimer);
    profileBeatTimer = setTimeout(() => { if (profileStats().playing !== profileLastPlaying) profileBeat(false); }, Math.max(0, 60000 - (Date.now() - profileBeatAt)) + 2000);
};
function profileOnline(p) { return Date.now() - timeOf(p.lastSeen) < PROFILE_ONLINE_MS; }
function timeAgo(v) {
    const t = timeOf(v);
    if (!t) return "";
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    if (s < 86400 * 30) return `${Math.round(s / 86400)} days ago`;
    return fmtDate(v);
}

function isSiteAdmin() { return !!(siteAdminState.admin && cloudUser && siteAdminState.uid === cloudUser.uid); }
function isSiteOwner() { return !!(siteAdminState.owner && isSiteAdmin()); }
// Admins, or mods who aren't suspended
function isSiteMod() { return isSiteAdmin() || !!(siteAdminState.mod && !siteAdminState.banned && cloudUser && siteAdminState.uid === cloudUser.uid); }
// Abilities the owner gave this account ({ scare: 30, find: 5, boot: 60 },
// minutes between uses), or null
// Abilities this account can use: { ability: minutes between uses }. From the
// owner (perks/<uid>) and from Gamble Zone (perkRent/<uid>: one-time uses, and
// 24-hour passes with RENT_COOLDOWN minutes between uses).
const RENT_COOLDOWN = { scare: 30, troll: 15 };
function myRent() {
    const r = siteAdminState.rent;
    if (!r) return { uses: {}, d: {} };
    const d = {};
    for (const [k, t] of Object.entries(r.d || {})) if (t > Date.now()) d[k] = t;
    const uses = {};
    for (const [k, n] of Object.entries(r.uses || {})) if (n > 0) uses[k] = n;
    return { uses, d };
}
function myPerks() {
    if (!cloudUser || siteAdminState.uid !== cloudUser.uid || siteAdminState.banned) return null;
    const ownerOnes = siteAdminState.perksUntil && Date.now() >= siteAdminState.perksUntil ? {} : siteAdminState.perks;
    const out = Object.assign({}, ownerOnes || {});
    const r = myRent();
    for (const k of Object.keys(r.d)) if (!(k in out)) out[k] = RENT_COOLDOWN[k] || 30;
    for (const k of Object.keys(r.uses)) if (!(k in out)) out[k] = 0;
    return Object.keys(out).length ? out : null;
}
// perkRent/<uid> snapshot -> { uses, d: { ab: until ms }, left }, or null
function rentFrom(r) {
    if (!r || !r.exists) return null;
    const d = r.data() || {}, ms = v => v && v.toMillis ? v.toMillis() : 0;
    return { uses: Object.assign({}, d.uses || {}), d: Object.fromEntries(Object.entries(d.d || {}).map(([k, v]) => [k, ms(v)])), left: Number(d.left) || 0 };
}
// Abilities bought after the page opened (the shop here, or Gamble Zone in another
// tab) show up right away: perkRent/<uid> is watched live, through the GN 2.0
// Server's stream when it can (no Firebase reads), else Firebase.
let rentWatchStop = null, rentWatchUid = "";
function watchMyRent(user) {
    const uid = user && !user.isAnonymous ? user.uid : "";
    if (uid === rentWatchUid && rentWatchStop) return;
    try { rentWatchStop && rentWatchStop(); } catch (e) {}
    rentWatchStop = null; rentWatchUid = uid;
    if (!uid || !cloudDb) return;
    const path = "perkRent/" + uid;
    const onNext = snap => {
        if (!cloudUser || cloudUser.uid !== uid || siteAdminState.uid !== uid) return;
        siteAdminState.rent = rentFrom(snap);
        rentChanged();
    };
    const onError = () => {};
    rentWatchStop = typeof gnLiveDoc === "function" ? gnLiveDoc(path, onNext, onError) : cloudDb.collection("perkRent").doc(uid).onSnapshot(onNext, onError);
}
// Account button and an open Account panel catch up with the player's abilities
function rentChanged() {
    if (typeof refreshAccountButtonAdmin === "function") refreshAccountButtonAdmin();
    const tiles = document.querySelector("#popupBody .acc-tiles");
    if (!tiles) return;
    const has = tiles.querySelector("[data-tile='abilities']");
    if (myPerks() && !has) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "acc-tile"; b.dataset.tile = "abilities";
        b.innerHTML = `${gnIcon("bolt")}<span><b>Abilities</b><small>Jumpscares and pranks</small></span>`;
        b.onclick = () => openAbilitiesPanel();
        tiles.insertBefore(b, tiles.children[1] || null);
    } else if (!myPerks() && has) has.remove();
}
async function loadMyPerks(user = cloudUser, fresh = false) {
    if (!user || !cloudDb) return;
    try {
        const own = col => (typeof gnMirrorMeDoc === "function" && cloudUser === user ? gnMirrorMeDoc(col, fresh) : Promise.resolve(null))
            .then(s => s || cloudDb.collection(col).doc(user.uid).get());
        const [p, u, r] = await Promise.all([
            own("perks"),
            own("perkUse").catch(() => null),
            own("perkRent").catch(() => null)
        ]);
        const pd = p && p.exists ? (p.data() || {}) : null;
        siteAdminState.perks = pd ? (pd.a || null) : null;
        // Given for a while (perks/.until): when they stop working
        siteAdminState.perksUntil = pd && pd.until && pd.until.toMillis ? pd.until.toMillis() : 0;
        siteAdminState.rent = rentFrom(r);
        const use = {};
        if (u && u.exists) for (const [k, v] of Object.entries(u.data() || {})) use[k] = v && v.toMillis ? v.toMillis() : 0;
        siteAdminState.perkUse = use;
    } catch (e) {}
}
function isSuspended() { return !!(siteAdminState.banned && cloudUser && siteAdminState.uid === cloudUser.uid); }
function refreshAccountButtonAdmin() {
    if (cloudUser && siteAdminState.uid === cloudUser.uid && typeof getSiteOwnerUid === "function" && cloudUser.uid === getSiteOwnerUid() && !siteAdminState.owner) {
        siteAdminState.owner = true;
        siteAdminState.admin = true;
        // An Admin Panel opened before this was known: draw it again with the owner's buttons
        try { if (document.querySelector(".adm-shell") && typeof renderAdminList === "function") renderAdminList(); } catch (e) {}
    }
    const btn = document.getElementById("accountButton");
    if (btn) btn.classList.toggle("is-admin", isSiteMod() || !!myPerks());
}

function fmtDate(v) {
    if (!v) return "";
    const d = typeof v.toDate === "function" ? v.toDate() : new Date(v);
    return isNaN(d) ? "" : d.toLocaleDateString();
}
function timeOf(v) {
    if (!v) return 0;
    const d = typeof v.toDate === "function" ? v.toDate() : new Date(v);
    return isNaN(d) ? 0 : d.getTime();
}

// Other actions just add an entry
function logAction(action, target, targetName, detail) {
    if (!cloudUser || !cloudDb) return;
    cloudDb.collection("auditLog").add({ action, target, targetName: String(targetName || "").slice(0, 40), by: cloudUser.uid, byName: currentUsername().slice(0, 40), at: firebase.firestore.FieldValue.serverTimestamp(), detail: String(detail || "").slice(0, 200) })
        .then(() => { if (typeof actionLogCache !== "undefined") actionLogCache = null; })   // the panel's cached log, once loaded
        .catch(e => console.error("Couldn't log action", e));
}

const NEW_GAMES_SEEN_KEY = "gnmath-new-library-games-checked";
function checkedNewGames() { try { return new Set(JSON.parse(localStorage.getItem(NEW_GAMES_SEEN_KEY) || "[]")); } catch { return new Set(); } }
function setCheckedNewGames(set) { try { localStorage.setItem(NEW_GAMES_SEEN_KEY, JSON.stringify([...set])); } catch {} }
function unreviewedNewGames() {
    const seen = checkedNewGames();
    return (typeof newLibraryGames !== "undefined" ? newLibraryGames : []).filter(g => !seen.has(String(g.id)));
}
// Held-back games nobody has marked broken yet (testingGames in app.js)
function untestedGames() { return (typeof testingGames !== "undefined" ? testingGames : []).filter(g => !g.testBroken); }
function isOwnerBrowser() { try { return !!localStorage.getItem("gnmath-owner-github-pat"); } catch { return false; } }
let newGamesNoticeShown = false;
function notifyNewLibraryGames() {
    // Wait until we know whether this is an admin (accounts load after the game list)
    setTimeout(() => {
        if (newGamesNoticeShown) return;
        // Games cleaned and checked, waiting for a staff member to play them (any staff)
        const toTest = untestedGames();
        if (toTest.length && typeof isSiteMod === "function" && isSiteMod()) {
            newGamesNoticeShown = true;
            notify(`${toTest.length} new game${toTest.length === 1 ? " is" : "s are"} ready to test: ${toTest.slice(0, 3).map(g => g.name).join(", ")}${toTest.length > 3 ? "…" : ""}. Players can't see ${toTest.length === 1 ? "it" : "them"} until someone on staff plays ${toTest.length === 1 ? "it" : "one"} and presses "Works, add it". See ${isSiteAdmin() ? "Admin" : "Mod"} Panel → New games.`, { type: "info", duration: 12000 });
            return;
        }
        if (!(isOwnerBrowser() || (typeof isSiteAdmin === "function" && isSiteAdmin()))) return;
        const list = unreviewedNewGames();
        if (!list.length) return;
        newGamesNoticeShown = true;
        notify(`${list.length} new game${list.length === 1 ? " was" : "s were"} added to the game library and ${list.length === 1 ? "is" : "are"} hidden until checked: ${list.slice(0, 3).map(g => g.name).join(", ")}${list.length > 3 ? "…" : ""}. See Admin Panel → New library games.`, { type: "info", duration: 12000 });
    }, 4000);
}

// ── Loading the Admin Panel (js/admin.js) on first use ──────────────────────
let adminPanelLoad = null;
function loadAdminPanel() {
    if (!adminPanelLoad) {
        // The panel also uses the report, submission and prank files (js/lazy.js)
        adminPanelLoad = Promise.all(["feedback", "submit", "identify"].map(gnLoad)).then(() => new Promise((resolve, reject) => {
            const s = document.createElement("script");
            const meta = document.querySelector('meta[name="gn-admin-js"]');
            s.src = (meta && meta.dataset.src) || "js/admin.js";   // versioned by tools/stamp_versions.py
            s.onload = resolve;
            s.onerror = () => { adminPanelLoad = null; reject(new Error("couldn't load the Admin Panel")); };
            document.body.appendChild(s);
        })).catch(e => { adminPanelLoad = null; throw e; });
    }
    return adminPanelLoad;
}
// Replaced by the real one when js/admin.js loads
function openAbilitiesPanel(...args) {
    const stub = openAbilitiesPanel;
    return loadAdminPanel()
        .then(() => { if (window.openAbilitiesPanel !== stub) return window.openAbilitiesPanel(...args); })
        .catch(e => notify("Couldn't open Abilities. Check your connection and try again.", { type: "error" }));
}
function openAdminPanel(...args) {
    const stub = openAdminPanel;
    return loadAdminPanel()
        .then(() => { if (window.openAdminPanel !== stub) return window.openAdminPanel(...args); })
        .catch(e => notify("Couldn't open the Admin Panel. Check your connection and try again.", { type: "error" }));
}
