// ═════════════════════════════════════════════════════════════════════════════
// Firebase reads through the GN 2.0 Server (server/server.js, "Firebase mirror")
//
// The free Firebase plan allows about 50,000 reads a day for the whole site.
// Every open tab used to read its own copy of a few small documents: whether
// the player is an admin, mod or suspended, their abilities, whether their
// cloud save is still the newest, and live ones (boots, Find screen and
// pranks, site mode, messages from mods). The GN 2.0 Server keeps one live
// copy of these and hands it out, so Firebase is read once per change instead
// of once per tab.
//
// Nothing gets worse when the server can't help: each part the server says
// isn't live (Firebase's limit, an error), and everything when the server
// can't be reached, comes from Firebase directly, the way it always did.
//
//   gnMirrorMe(fresh)     the signed-in player's own documents, or null
//   gnMirrorDecode(v)     server times ({ __ts }) back into Firebase Timestamps
//   gnLiveDoc(path, onNext, onError)
//                         like ref.onSnapshot(): live through the server's
//                         stream when it covers that document, else Firebase.
//                         Returns a function that stops it. Snapshots from the
//                         server have gnMirror = true; the first one after a
//                         switch between the two has gnResync = true.
// ═════════════════════════════════════════════════════════════════════════════
function gnMirrorServer() {
    return typeof HOME_SERVER !== "undefined" && HOME_SERVER && !((window.gnHomeDownUntil || 0) > Date.now()) ? HOME_SERVER : "";
}
function gnMirrorDecode(v) {
    if (v && typeof v === "object") {
        if (typeof v.__ts === "number" && Object.keys(v).length === 1) {
            try { return firebase.firestore.Timestamp.fromMillis(v.__ts); } catch { return { toMillis: () => v.__ts, toDate: () => new Date(v.__ts), seconds: Math.floor(v.__ts / 1000) }; }
        }
        if (Array.isArray(v)) return v.map(gnMirrorDecode);
        const o = {};
        for (const [k, x] of Object.entries(v)) o[k] = gnMirrorDecode(x);
        return o;
    }
    return v;
}
// The same document from either place, written the same way (to spot real changes)
function gnMirrorKey(v) {
    const enc = x => {
        if (x && typeof x === "object") {
            if (typeof x.toMillis === "function" && typeof x.seconds === "number") return { __ts: x.toMillis() };
            if (typeof x.__ts === "number") return { __ts: x.__ts };
            if (Array.isArray(x)) return x.map(enc);
            const o = {};
            for (const k of Object.keys(x).sort()) o[k] = enc(x[k]);
            return o;
        }
        return x;
    };
    return JSON.stringify(v == null ? null : enc(v));
}
function gnMirrorSnap(data, extra) {
    const d = data == null ? null : gnMirrorDecode(data);
    return Object.assign({ exists: d !== null, data: () => d, get: k => d ? d[k] : undefined, metadata: { fromCache: false, hasPendingWrites: false }, gnMirror: true }, extra || {});
}

// ── The player's own documents ───────────────────────────────────────────────
let gnMirrorMeCache = null;   // { uid, at, p }
function gnMirrorMe(fresh = false) {
    const user = typeof cloudUser !== "undefined" ? cloudUser : null;
    const server = gnMirrorServer();
    if (!user || user.isAnonymous || !server) return Promise.resolve(null);
    if (!fresh && gnMirrorMeCache && gnMirrorMeCache.uid === user.uid && Date.now() - gnMirrorMeCache.at < 15000) return gnMirrorMeCache.p;
    const p = (async () => {
        try {
            const token = await user.getIdToken();
            const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 6000);
            const res = await fetch(server + "/api/fs/me", { cache: "no-store", signal: ctrl.signal, headers: { Authorization: "Bearer " + token } }).finally(() => clearTimeout(t));
            if (!res.ok) return null;
            const j = await res.json();
            return j && typeof j === "object" ? j : null;
        } catch { return null; }
    })();
    gnMirrorMeCache = { uid: user.uid, at: Date.now(), p };
    p.then(v => { if (!v && gnMirrorMeCache && gnMirrorMeCache.p === p) gnMirrorMeCache = null; });
    return p;
}
// One document of the player's own from the server, as a snapshot, or null
// when the server doesn't have it live (then read Firebase)
async function gnMirrorMeDoc(col, fresh = false) {
    const me = await gnMirrorMe(fresh);
    return me && Object.prototype.hasOwnProperty.call(me, col) ? gnMirrorSnap(me[col]) : null;
}

// ── Live documents ───────────────────────────────────────────────────────────
const gnLive = {
    subs: new Map(),        // path -> Set of subscriptions
    covered: new Map(),     // path -> encoded data, while the stream has it live
    keys: new Set(),        // paths this stream connection carries
    ctrl: null, ready: false, who: null, retry: 0, retryTimer: null, helloTimer: null, failedUntil: 0
};
function gnLiveDeliver(sub, snap, fromServer) {
    const k = gnMirrorKey(snap.exists ? snap.data() : null);
    const switched = sub.source !== null && sub.source !== fromServer;
    sub.source = fromServer;
    if (k === sub.last) return;
    sub.last = k;
    if (switched) snap.gnResync = true;
    try { sub.onNext(snap); } catch (e) { console.warn("Live update", e); }
}
function gnLiveFirebase(sub) {
    clearTimeout(sub.wait); sub.wait = null;
    if (sub.fsStop || sub.stopped) return;
    try {
        const [col, id] = sub.path.split("/");
        sub.fsStop = cloudDb.collection(col).doc(id).onSnapshot(snap => {
            if (gnLive.covered.has(sub.path)) return;   // the server took over meanwhile
            gnLiveDeliver(sub, snap, false);
        }, e => {
            sub.fsStop = null;
            if (sub.onError) try { sub.onError(e); } catch {}
        });
    } catch (e) { if (sub.onError) try { sub.onError(e); } catch {} }
}
function gnLiveStopFirebase(sub) { try { sub.fsStop && sub.fsStop(); } catch {} sub.fsStop = null; }
function gnLiveDoc(path, onNext, onError) {
    const sub = { path, onNext, onError, last: undefined, source: null, fsStop: null, stopped: false };
    if (!gnLive.subs.has(path)) gnLive.subs.set(path, new Set());
    gnLive.subs.get(path).add(sub);
    if (gnLive.covered.has(path)) setTimeout(() => { if (!sub.stopped && gnLive.covered.has(path)) gnLiveDeliver(sub, gnMirrorSnap(gnLive.covered.get(path)), true); }, 0);
    // The stream is (or should soon be) up: give it a moment before reading Firebase
    else if (gnMirrorServer() && Date.now() >= gnLive.failedUntil && !(gnLive.ready && !gnLive.keys.has(path))) sub.wait = setTimeout(() => gnLiveFirebase(sub), 12000);
    else gnLiveFirebase(sub);
    gnLiveConnect();
    return () => {
        sub.stopped = true;
        clearTimeout(sub.wait);
        gnLiveStopFirebase(sub);
        const set = gnLive.subs.get(path);
        if (set) { set.delete(sub); if (!set.size) gnLive.subs.delete(path); }
    };
}
function gnLiveCover(path, data) {
    gnLive.covered.set(path, data);
    for (const sub of gnLive.subs.get(path) || []) {
        clearTimeout(sub.wait); sub.wait = null;
        gnLiveStopFirebase(sub);
        gnLiveDeliver(sub, gnMirrorSnap(data), true);
    }
}
function gnLiveUncover(path) {
    gnLive.covered.delete(path);
    for (const sub of gnLive.subs.get(path) || []) gnLiveFirebase(sub);
}
function gnLiveDropAll(soon = false) {
    gnLive.ready = false;
    clearTimeout(gnLive.helloTimer);
    try { gnLive.ctrl && gnLive.ctrl.abort(); } catch {}
    gnLive.ctrl = null;
    gnLive.covered.clear();
    gnLive.keys.clear();
    for (const set of gnLive.subs.values()) for (const sub of set) {
        // Reconnecting on purpose (signed in or out): the new stream should take over in a moment
        if (soon) { if (!sub.fsStop && !sub.wait) sub.wait = setTimeout(() => gnLiveFirebase(sub), 12000); }
        else gnLiveFirebase(sub);
    }
}
// Who this connection is for: this tab's session and the signed-in account
function gnLiveWho() {
    const sid = typeof window.gnSessionId === "function" ? window.gnSessionId() : "";
    const uid = typeof cloudUser !== "undefined" && cloudUser && !cloudUser.isAnonymous ? cloudUser.uid : "";
    return (/^[A-Za-z0-9]{20}$/.test(sid) ? sid : "") + "|" + uid;
}
async function gnLiveConnect() {
    if (typeof fetch !== "function" || typeof TextDecoder === "undefined" || typeof ReadableStream === "undefined") return;
    const server = gnMirrorServer();
    if (!server) {
        // The server is down right now: try again in a minute (Firebase meanwhile)
        if (!gnLive.retryTimer && !gnLive.ctrl) gnLive.retryTimer = setTimeout(() => { gnLive.retryTimer = null; gnLiveConnect(); }, 60000);
        return;
    }
    // Wait (up to 8 s) to know who's signed in, so the stream isn't opened twice
    if (!window.gnAuthKnown && !gnLive.waitedAuth) {
        if (gnLive.authWait) return;
        gnLive.authWait = setTimeout(() => { gnLive.waitedAuth = true; gnLive.authWait = null; gnLiveConnect(); }, 8000);
        const poll = setInterval(() => { if (window.gnAuthKnown || gnLive.waitedAuth) { clearInterval(poll); if (gnLive.authWait) { clearTimeout(gnLive.authWait); gnLive.authWait = null; gnLive.waitedAuth = true; gnLiveConnect(); } } }, 200);
        return;
    }
    const who = gnLiveWho();
    if (gnLive.ctrl && gnLive.who === who) return;
    if (gnLive.retryTimer && gnLive.who === who) return;
    clearTimeout(gnLive.retryTimer); gnLive.retryTimer = null;
    if (gnLive.ctrl) gnLiveDropAll(true);
    gnLive.who = who;
    const ctrl = gnLive.ctrl = new AbortController();
    // soon: it was working and just ended (the server restarting for an update):
    // it's back within seconds, so don't go to Firebase right away
    const again = (wait, soon = false) => {
        if (gnLive.ctrl !== ctrl) return;
        gnLive.failedUntil = soon ? 0 : Date.now() + wait;
        gnLiveDropAll(soon);
        gnLive.retryTimer = setTimeout(() => { gnLive.retryTimer = null; gnLiveConnect(); }, wait);
    };
    // A school network that holds the stream back (no "hello" soon): Firebase it is
    gnLive.helloTimer = setTimeout(() => { if (!gnLive.ready && gnLive.ctrl === ctrl) again(Math.min(600000, 30000 * 2 ** gnLive.retry++)); }, 10000);
    try {
        const [sid, uid] = who.split("|");
        const headers = {};
        if (uid && cloudUser) headers.Authorization = "Bearer " + await cloudUser.getIdToken();
        if (gnLive.ctrl !== ctrl) return;
        const res = await fetch(server + "/api/fs/stream" + (sid ? "?sid=" + sid : ""), { cache: "no-store", signal: ctrl.signal, headers });
        if (!res.ok || !res.body) throw new Error("stream " + res.status);
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf("\n\n")) >= 0) {
                const block = buf.slice(0, i); buf = buf.slice(i + 2);
                let ev = "message", data = "";
                for (const line of block.split("\n")) {
                    if (line.startsWith("event:")) ev = line.slice(6).trim();
                    else if (line.startsWith("data:")) data += line.slice(5).trim();
                }
                if (!data || gnLive.ctrl !== ctrl) continue;
                let d; try { d = JSON.parse(data); } catch { continue; }
                if (ev === "hello") {
                    gnLive.ready = true; gnLive.retry = 0; clearTimeout(gnLive.helloTimer);
                    gnLive.keys = new Set(Array.isArray(d.keys) ? d.keys : []);
                    // Ones this connection doesn't carry (e.g. not signed in on the server's side)
                    for (const [path, set] of gnLive.subs) if (!gnLive.keys.has(path)) for (const sub of set) gnLiveFirebase(sub);
                } else if (ev === "doc" && gnLive.keys.has(d.key)) gnLiveCover(d.key, d.data);
                else if (ev === "lost" && gnLive.keys.has(d.key)) gnLiveUncover(d.key);
            }
        }
        // The connection ended (server restarting, network)
        const worked = gnLive.ready;
        gnLive.drops = worked && Date.now() - (gnLive.dropAt || 0) < 120000 ? (gnLive.drops || 0) + 1 : 0;
        gnLive.dropAt = Date.now();
        again(5000, worked && gnLive.drops < 3);
    } catch (e) {
        if (e && e.name === "AbortError" && gnLive.ctrl !== ctrl) return;   // replaced on purpose
        again(Math.min(600000, 15000 * 2 ** gnLive.retry++));
    }
}
// Signing in or out changes what the stream carries (staff also get modInbox)
setInterval(() => { if (gnLive.subs.size && gnLive.who !== null && gnLiveWho() !== gnLive.who) gnLiveConnect(); }, 3000);
