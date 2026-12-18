// ═════════════════════════════════════════════════════════════════════════════
// Instant changes over Firebase's live connection (the database code is
// already loaded for everyone by accounts.js, so this adds no download).
//
//  • Boots: each tab listens to boots/<its session id>. An admin's boot arrives
//    in a second or two; a lifted boot lets them back in right away. Costs one
//    read when the page opens, then nothing unless a boot is added or lifted.
//  • Site mode: every tab listens to site/mode { mode, msg, backAt, access, at }, which
//    the owner's browser writes whenever the site mode, its message or its
//    "back at" time changes (alongside the usual save to GitHub). Lock,
//    maintenance and shutdown reach everyone at once instead of waiting for
//    GitHub's copy (up to ~5 minutes). One read on open, one per change.
//    Whichever is newer wins: this or the owner settings from GitHub.
//
// If the live connection can't start (blocked network, rules not published),
// the old ways still work: the heartbeat check for boots and the GitHub
// settings for site modes.
// ═════════════════════════════════════════════════════════════════════════════
const REALTIME_LIVE_MODE_KEY = "gnmath-live-site-mode";   // { mode, msg, backAt, at } last seen live

// The live site mode last applied here (its time is compared with GitHub's copy)
function getLiveSiteModeAt() {
    try { return Number(JSON.parse(localStorage.getItem(REALTIME_LIVE_MODE_KEY) || "null")?.at) || 0; } catch { return 0; }
}

(function () {
    if (typeof FIREBASE_CONFIG === "undefined" || !FIREBASE_CONFIG) return;
    const count = (r, snap, tag = "live") => { if (snap && snap.gnMirror) return; try { if (typeof fbCount === "function") fbCount(r, 0, tag); } catch {} };
    const ms = v => v && typeof v.toMillis === "function" ? v.toMillis() : 0;

    function start() {
        // ── Boots ────────────────────────────────────────────────────────────
        const sid = typeof window.gnSessionId === "function" ? window.gnSessionId() : "";
        if (/^[A-Za-z0-9]{20}$/.test(sid) && window.gnBoot) {
            gnLiveDocOr(cloudDb.collection("boots").doc(sid), "boots/" + sid, snap => {
                count(1, snap, "boots");
                const d = snap.exists ? snap.data() || {} : null;
                const until = d ? ms(d.until) : 0;
                if (until > Date.now()) window.gnBoot.apply({ until, reason: String(d.reason || "").slice(0, 200) });
                else window.gnBoot.lift();
            }, () => { window.gnBoot.listenFailed && window.gnBoot.listenFailed(); });
        }
        // ── Find screen, jumpscares and pranks (identify.js) ─────────────────
        if (/^[A-Za-z0-9]{20}$/.test(sid) && typeof gnShowIdentify === "function") listenIdentify(sid);
        // ── Site mode ────────────────────────────────────────────────────────
        gnLiveDocOr(cloudDb.collection("site").doc("mode"), "site/mode", snap => {
            count(1, snap, "site");
            if (!snap.exists) return;
            const d = snap.data() || {};
            const at = ms(d.at);
            if (!at || typeof OWNER_SITE_MODES === "undefined" || !OWNER_SITE_MODES.includes(d.mode)) return;
            // Older than what this browser already has (from GitHub or live): skip
            if (at <= getLiveSiteModeAt()) return;
            if (typeof getAppliedSettingsAt === "function" && at <= getAppliedSettingsAt()) return;
            // The owner's own browser already has its change
            if (typeof getGithubPat === "function" && getGithubPat()) return;
            try { localStorage.setItem(REALTIME_LIVE_MODE_KEY, JSON.stringify({ mode: d.mode, at })); } catch {}
            try {
                localStorage.setItem(OWNER_STORAGE_KEYS.siteMode, d.mode);
                localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.siteMessage, String(d.msg || "").slice(0, 400));
                localStorage.setItem(OWNER_EXTRA_STORAGE_KEYS.siteBackAt, d.backAt && !isNaN(Date.parse(d.backAt)) ? d.backAt : "");
                // Checked again whenever it's read (getSiteAccess)
                if (d.access && typeof d.access === "object" && typeof setSiteAccess === "function") setSiteAccess(d.access);
            } catch {}
            if (typeof applyOwnerSiteMode === "function") applyOwnerSiteMode();
        }, () => {});
    }

    // identify/<session id>: Find screen, jumpscares and pranks sent by an admin.
    // Every tab of this browser has the same session id, so they all hear it: the tab
    // the player is looking at plays it; if none is showing, it waits (up to 10
    // minutes) until one is. A prank played to a tab nobody was looking at was gone
    // by the time they came back. The player's browser writes back a receipt (got,
    // r: "ok", "hidden" (waiting for them to come back), "locked" (a controls prank
    // couldn't reach a game from another site) or "failed" (the prank code didn't
    // load)), which the Admin Panel shows.
    // If the live connection fails, it connects again (it used to stop for good).
    const PLAYED_KEY = "gnmath-identify-played";   // the "at" of the last one played, shared by tabs
    function listenIdentify(sid) {
        const ref = cloudDb.collection("identify").doc(sid);
        let shownAt = 0, first = true, retry = 0, unsub = null;
        const played = at => { try { return Number(localStorage.getItem(PLAYED_KEY)) === at; } catch { return false; } };
        const markPlayed = at => { try { localStorage.setItem(PLAYED_KEY, String(at)); } catch {} };
        const receipt = r => {
            try { ref.update({ got: firebase.firestore.FieldValue.serverTimestamp(), r }).then(() => { try { if (typeof fbCount === "function") fbCount(0, 1); } catch {} }).catch(() => {}); } catch {}
        };
        // A Shield bought in Gamble Zone (shields/<uid>) blocks Jumpscares and Pranks
        // other players send (marked p); admins' still play
        let shieldAt = 0, shieldUntil = 0;
        const shielded = async () => {
            if (typeof cloudUser === "undefined" || !cloudUser) return false;
            if (Date.now() - shieldAt > 20000) {
                try { const s = await cloudDb.collection("shields").doc(cloudUser.uid).get(); shieldUntil = s.exists && s.data().until ? ms(s.data().until) : 0; shieldAt = Date.now(); }
                catch { return false; }
            }
            return shieldUntil > Date.now();
        };
        const play = (d, at, until) => {
            if (!d.p || (d.k !== "scare" && d.k !== "troll")) return playNow(d, at, until);
            shielded().then(on => {
                if (!on) return playNow(d, at, until);
                if (at) { if (played(at)) return; markPlayed(at); }
                receipt("shielded");
                if (typeof notify === "function") notify(`Your Shield blocked a ${d.k === "scare" ? "jumpscare" : "prank"}${d.by ? " from " + String(d.by).slice(0, 40) : ""}.`, { duration: 7000 });
            });
        };
        const playNow = (d, at, until) => {
            if (at) { if (played(at)) return; markPlayed(at); }
            let r = "ok";
            if (d.k === "troll") { if (typeof gnTroll === "function") r = gnTroll(String(d.t || ""), typeof d.x === "string" ? d.x : "", String(d.by || "")) || "ok"; }
            else if (d.k === "scare") { if (typeof gnJumpscare === "function") gnJumpscare(typeof d.u === "string" ? d.u : "", (d.m === "instant" || d.m === "sneaky") ? d.m : "buildup"); }
            else { gnShowIdentify({ c: String(d.c || ""), n: Number(d.n), until }); return; }
            // (lazy-loaded prank code answers with a promise the first time)
            // (nothing back: the prank code couldn't load, e.g. a dropped connection)
            Promise.resolve(r).then(x => receipt(x === "locked" ? "locked" : x === "ok" ? "ok" : "failed"), () => receipt("failed"));
        };
        const subscribe = () => {
            first = true;
            unsub = gnLiveDocOr(ref, "identify/" + sid, snap => {
                count(1, snap, "identify");
                retry = 0;
                // The first answer is what was already there when the page opened (or
                // reconnected); after that, every change was just sent by an admin.
                // (gnResync: the same document again after switching between the
                // GN 2.0 Server and Firebase, js/fs-mirror.js: not a new one)
                const live = !first && !snap.metadata.fromCache && !snap.gnResync;
                first = false;
                const d = snap.exists ? snap.data() || {} : null;
                const at = d ? ms(d.at) : 0;
                let until = d ? ms(d.until) : 0;
                if (!d) { gnHideIdentify(); return; }
                if (at && at <= shownAt) return;
                // "until" is the sender's time + how long it lasts; something that just
                // arrived starts now, whatever the clocks say
                if (live) until = Date.now() + ({ find: 30000, scare: 15000, troll: 60000 }[d.k || "find"] || 30000);
                else if (until <= Date.now()) { gnHideIdentify(); return; }
                shownAt = at || Date.now();
                if (d.k !== "troll" && d.k !== "scare") { play(d, at, until); return; }
                if (!document.hidden) { play(d, at, until); return; }
                // Not being looked at: give a tab that is a moment to play it, then wait
                setTimeout(() => {
                    if (at && played(at)) return;
                    receipt("hidden");
                    const giveUp = Date.now() + 10 * 60000;
                    const onShow = () => {
                        if (document.hidden) return;
                        document.removeEventListener("visibilitychange", onShow);
                        if (Date.now() < giveUp && shownAt === (at || shownAt)) play(d, at, until);
                    };
                    document.addEventListener("visibilitychange", onShow);
                }, 1500);
            }, () => {
                // Lost the live connection (network, Firebase busy): connect again
                try { unsub && unsub(); } catch {}
                const wait = Math.min(120000, 3000 * 2 ** retry++);
                setTimeout(subscribe, wait);
            });
        };
        subscribe();
    }

    // Wait for accounts.js to set up Firebase (it loads right after the page)
    let tries = 0;
    (function wait() {
        if (typeof cloudDb !== "undefined" && cloudDb) { try { start(); } catch (e) { console.warn("Live updates unavailable", e); } return; }
        if (++tries < 240) setTimeout(wait, 500);
        else if (window.gnBoot && window.gnBoot.listenFailed) window.gnBoot.listenFailed();
    })();
})();

// Owner: publish the site mode, its message and "back at" time to site/mode
// so open pages switch right away. Needs the owner signed in to their account.
let _liveModeLast = "";
let _liveModeTimer = null;
function publishLiveSiteMode() {
    if (typeof cloudDb === "undefined" || !cloudDb || typeof cloudUser === "undefined" || !cloudUser) return;
    if (typeof getSiteOwnerUid === "function" && getSiteOwnerUid() && cloudUser.uid !== getSiteOwnerUid()) return;
    const data = {
        mode: getOwnerSiteMode(),
        msg: (typeof getOwnerSiteMessage === "function" ? getOwnerSiteMessage() : "").slice(0, 400),
        backAt: (typeof getSiteBackAt === "function" ? getSiteBackAt() : "") || "",
        // The password to get in and the accounts let in, so a new password
        // works right away instead of after GitHub's copy updates
        access: typeof getSiteAccess === "function" ? (a => ({ allowed: a.allowed, pass: a.pass }))(getSiteAccess()) : { allowed: [], pass: null }
    };
    const key = JSON.stringify(data);
    if (key === _liveModeLast) return;
    clearTimeout(_liveModeTimer);
    _liveModeTimer = setTimeout(async () => {
        try {
            await cloudDb.collection("site").doc("mode").set({ ...data, at: firebase.firestore.FieldValue.serverTimestamp() });
            _liveModeLast = key;
            try { if (typeof fbCount === "function") fbCount(0, 1); } catch {}
        } catch (e) { console.warn("Couldn't publish the site mode live", e); }
    }, 400);
}

// ── Messages about reports (js/feedback.js) ─────────────────────────────────
// Players listen to inbox/<uid>: when a mod messages them, a notice with an
// Open button shows (after their game is closed, not on top of it) and the
// Account button gets a red count. One read when the page opens, one per
// message. Staff also listen to modInbox/latest, so a player's reply shows up
// for them right away.
window.gnInboxState = { n: 0, fid: "", title: "", by: "", at: 0 };
const INBOX_SHOWN_KEY = "gnmath-inbox-shown";       // { <uid>: at of the last notice shown }
const MOD_INBOX_SEEN_KEY = "gnmath-mod-inbox-seen"; // at of the last player reply shown to staff here
let inboxUid = "", inboxStop = null, modInboxStop = null, inboxRetry = 0, inboxRetryTimer = null;
function inboxMs(v) { return v && typeof v.toMillis === "function" ? v.toMillis() : 0; }
function inboxCount(snap) { if (snap && snap.gnMirror) return; try { if (typeof fbCount === "function") fbCount(1, 0, "inbox"); } catch {} }
// Live through the GN 2.0 Server when it can (js/fs-mirror.js), else Firebase
function gnLiveDocOr(ref, path, onNext, onError) {
    if (typeof gnLiveDoc === "function") return gnLiveDoc(path, onNext, onError);
    return ref.onSnapshot(onNext, onError);
}
function inboxReadJson(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }
function setInboxBadge(n) {
    const btn = document.getElementById("accountButton");
    if (!btn) return;
    let b = btn.querySelector(".acct-msg-badge");
    if (!n) { if (b) b.remove(); btn.removeAttribute("data-msgs"); }
    else {
        if (!b) { b = document.createElement("span"); b.className = "acct-msg-badge"; b.setAttribute("aria-hidden", "true"); btn.appendChild(b); }
        b.textContent = n > 9 ? "9+" : String(n);
        btn.setAttribute("data-msgs", n);
    }
    if (typeof updateAccountButton === "function") updateAccountButton();
}
// Waits until no game is open, so the notice doesn't cover one
function inboxWhenFree(fn, tries = 0) {
    const inGame = typeof zoneViewer !== "undefined" && zoneViewer && zoneViewer.style.display === "flex";
    if ((inGame || document.hidden) && tries < 720) { setTimeout(() => inboxWhenFree(fn, tries + 1), 5000); return; }
    fn();
}
function showInboxNotice(uid) {
    const s = window.gnInboxState;
    if (!s.n || !s.fid) return;
    const shown = inboxReadJson(INBOX_SHOWN_KEY) || {};
    if (shown[uid] && shown[uid] >= s.at) return;
    inboxWhenFree(() => {
        const now = window.gnInboxState;
        if (!now.n || inboxUid !== uid) return;
        const seen = inboxReadJson(INBOX_SHOWN_KEY) || {};
        if (seen[uid] && seen[uid] >= now.at) return;   // another tab showed it
        seen[uid] = now.at || Date.now();
        try { localStorage.setItem(INBOX_SHOWN_KEY, JSON.stringify(seen)); } catch {}
        notify(`${now.by ? now.by + " (mod)" : "A mod"} messaged you about "${now.title || "your report"}".${now.n > 1 ? ` You have ${now.n} new messages.` : ""}`, {
            duration: 15000,
            action: { label: "Open", onClick: () => openReportChat(now.fid) }
        });
    });
}
function stopInbox() {
    clearTimeout(inboxRetryTimer);
    try { inboxStop && inboxStop(); } catch {}
    try { modInboxStop && modInboxStop(); } catch {}
    inboxStop = modInboxStop = null;
}
function gnStartInbox(user) {
    if (typeof FIREBASE_CONFIG === "undefined" || !FIREBASE_CONFIG || typeof cloudDb === "undefined" || !cloudDb) return;
    const uid = user && !user.isAnonymous ? user.uid : "";
    const staff = !!uid && typeof isSiteMod === "function" && isSiteMod();
    if (uid === inboxUid && inboxStop && (!!modInboxStop === staff)) return;
    stopInbox();
    inboxUid = uid;
    window.gnInboxState = { n: 0, fid: "", title: "", by: "", at: 0 };
    setInboxBadge(0);
    if (!uid) return;
    const retry = () => {
        stopInbox();
        inboxRetryTimer = setTimeout(() => { if (inboxUid === uid) { inboxUid = ""; gnStartInbox(cloudUser); } }, Math.min(120000, 5000 * 2 ** inboxRetry++));
    };
    inboxStop = gnLiveDocOr(cloudDb.collection("inbox").doc(uid), "inbox/" + uid, snap => {
        inboxCount(snap);
        inboxRetry = 0;
        const d = snap.exists ? snap.data() || {} : {};
        window.gnInboxState = { n: Math.max(0, Number(d.n) || 0), fid: String(d.fid || ""), title: String(d.title || ""), by: String(d.by || ""), at: inboxMs(d.at) };
        setInboxBadge(window.gnInboxState.n);
        if (window.gnInboxState.n) showInboxNotice(uid);
    }, retry);
    if (staff) {
        let first = true;
        modInboxStop = gnLiveDocOr(cloudDb.collection("modInbox").doc("latest"), "modInbox/latest", snap => {
            inboxCount(snap);
            const d = snap.exists ? snap.data() || {} : null;
            const at = d ? inboxMs(d.at) : 0;
            const seen = Number(inboxReadJson(MOD_INBOX_SEEN_KEY)) || 0;
            const wasFirst = first;
            first = false;
            if (!d || !at || at <= seen) return;
            try { localStorage.setItem(MOD_INBOX_SEEN_KEY, String(at)); } catch {}
            // On page open, only replies from the last 2 days are worth a notice
            if (wasFirst && Date.now() - at > 2 * 86400000) return;
            const fid = String(d.fid || "");
            inboxWhenFree(() => notify(`${d.by || "A player"} replied about "${String(d.title || "a report").slice(0, 80)}".`, {
                duration: 15000,
                action: { label: "Open", onClick: () => openModChatById(fid) }
            }));
        }, () => { modInboxStop = null; });
    }
}
// In case the account was already signed in before this file loaded
(function waitInbox(tries = 0) {
    if (typeof cloudDb !== "undefined" && cloudDb && typeof cloudUser !== "undefined" && cloudUser && typeof siteAdminState !== "undefined" && siteAdminState.uid === cloudUser.uid) { gnStartInbox(cloudUser); return; }
    if (tries < 120) setTimeout(() => waitInbox(tries + 1), 1000);
})();
