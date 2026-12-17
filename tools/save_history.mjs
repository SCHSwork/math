// One account's cloud save records (saves/<uid>: current save, kept earlier saves,
// the Firebase copy, which games have data) plus recent site errors about saving,
// encrypted to a public key like feedback_reports.mjs, so nothing readable goes in
// the public log.
//   USERNAME=name PUBKEY="-----BEGIN PUBLIC KEY-----..." OUT=out.bin node tools/save_history.mjs
import admin from "firebase-admin";
import crypto from "crypto";
import fs from "fs";
import zlib from "zlib";

const keyText = fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8");
let key;
try { key = JSON.parse(keyText); }
catch {
    const field = name => { const m = new RegExp(`"${name}"\\s*:\\s*"([^"]*)"`).exec(keyText); return m ? m[1] : ""; };
    key = { project_id: field("project_id"), client_email: field("client_email"), private_key: field("private_key") };
}
key.private_key = String(key.private_key || "").replace(/\\n/g, "\n");
admin.initializeApp({ credential: admin.credential.cert({ projectId: key.project_id, clientEmail: key.client_email, privateKey: key.private_key }) });
const db = admin.firestore();
const conv = v => v && typeof v.toDate === "function" ? v.toDate().toISOString() : Array.isArray(v) ? v.map(conv) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conv(x)])) : v;
// Packed as "g" + base64 gzip, or "r" + base64 plain text (accounts.js gzipToB64)
const unpack = p => { const buf = Buffer.from(p.slice(1), "base64"); return JSON.parse((p[0] === "r" ? buf : zlib.gunzipSync(buf)).toString()); };

const name = String(process.env.USERNAME || "").trim().toLowerCase();
const out = { name };
const u = await db.collection("usernames").doc(name).get();
out.uid = u.exists ? u.data().uid : null;
if (out.uid) {
    const ref = db.collection("saves").doc(out.uid);
    const s = await ref.get();
    out.save = s.exists ? conv(s.data()) : null;
    // What each save holds: databases, stores, keys and sizes (no contents)
    const describe = async m => {
        try {
            if (!m || !m.gen || !m.chunkCount) return null;
            const parts = await Promise.all(Array.from({ length: m.chunkCount }, (_, i) => ref.collection("chunks").doc(`${m.gen}_${i}`).get()));
            if (!parts.every(p => p.exists)) return "some chunks missing";
            const b = unpack(parts.map(p => p.data().d).join(""));
            return {
                v: b.v,
                localStorage: Object.entries(b.localStorage || {}).map(([k, v]) => [k.slice(0, 80), JSON.stringify(v).length]).slice(0, 500),
                // The site's own records of what was played (game ids and seconds only)
                site: Object.fromEntries(["gnmath-playtime", "gnmath-recent"].map(k => [k, String((b.localStorage || {})[k] || "").slice(0, 4000)])),
                indexedDB: (b.indexedDB || []).map(d => ({ name: d.name, stores: d.stores.map(st => ({ name: st.name, keepLocal: !!st.keepLocal, n: st.entries.length,
                    keys: st.entries.slice(0, 800).map(e => e && e.__ref ? `ref ${e.__ref} x${e.n}` : `${JSON.stringify(e[0]).slice(0, 100)} ${JSON.stringify(e[1]).length}`) })) }))
            };
        } catch (e) { return "couldn't read: " + (e.message || e); }
    };
    if (out.save) {
        out.current = await describe(out.save);
        if (out.save.fbCopy && out.save.fbCopy.gen !== out.save.gen) out.fbCopyContents = await describe(out.save.fbCopy);
        out.keptContents = [];
        for (const k of (out.save.kept || []).slice(0, 6)) out.keptContents.push({ gen: k.gen, at: k.at, contents: await describe(k) });
    }
    for (const c of ["profiles", "users"]) {
        const p = await db.collection(c).doc(out.uid).get().catch(() => null);
        if (p && p.exists) out[c] = conv(p.data());
    }
}
// Readable text inside the game data each save points to (blobs), to tell which
// game it is and compare versions: only for blobs named in WATCH (comma list of
// database paths, e.g. "/idbfs"), at most 12, first 3000 characters of text.
if (out.uid && process.env.WATCH) {
    const ref = db.collection("saves").doc(out.uid);
    const ids = new Map();
    const scan = (label, m) => { for (const d of (m && m.indexedDB) || []) if (process.env.WATCH.split(",").includes(d.name)) for (const st of d.stores) for (const k of st.keys) { const r = /^ref (\w+) x(\d+)/.exec(k); if (r && !ids.has(r[1])) ids.set(r[1], { n: +r[2], in: label }); } };
    if (out.current && typeof out.current === "object") scan("current", out.current);
    for (const k of out.keptContents || []) if (k.contents && typeof k.contents === "object") scan(k.gen, k.contents);
    out.blobText = [];
    for (const [id, info] of [...ids].slice(0, 12)) {
        try {
            const parts = await Promise.all(Array.from({ length: info.n }, (_, j) => ref.collection("blobs").doc(`${id}_${j}`).get()));
            if (!parts.every(p => p.exists)) { out.blobText.push({ id, in: info.in, missing: true }); continue; }
            const e = unpack(parts.map(p => p.data().d).join(""));
            const v = e[1], raw = v && v.__b64 !== undefined ? Buffer.from(v.__b64, "base64") : v && v.d ? Buffer.from(v.d, "base64") : Buffer.from(JSON.stringify(v));
            const findB = o => { if (!o || typeof o !== "object") return null; for (const [k, x] of Object.entries(o)) { if (typeof x === "string" && x.length > 200 && /^[A-Za-z0-9+/=]+$/.test(x)) return Buffer.from(x, "base64"); const r = findB(x); if (r) return r; } return null; };
            const bytes = findB(v) || raw;
            out.blobText.push({ id, in: info.in, key: JSON.stringify(e[0]).slice(0, 120), bytes: bytes.length, sha: crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 12),
                text: (bytes.toString("latin1").match(/[\x20-\x7e]{4,}/g) || []).filter(t => !/^D_Player\d|^None$/.test(t)).join(" | ").slice(0, 150000) });
        } catch (err) { out.blobText.push({ id, in: info.in, error: String(err.message || err) }); }
    }
}
const since = new Date(Date.now() - 5 * 86400000);
const errs = await db.collection("errorLogs").where("lastAt", ">", since).get();
out.saveErrors = errs.docs.map(d => conv(d.data())).filter(e => /save|cloud|live|indexeddb|quota/i.test(String(e.message) + String(e.where || "")))
    .map(e => ({ message: String(e.message).slice(0, 300), where: String(e.where || "").slice(0, 200), count: e.count, lastAt: e.lastAt, gameName: e.gameName, last: e.last }));

const plain = Buffer.from(JSON.stringify(out, null, 1));
const aes = crypto.randomBytes(32), iv = crypto.randomBytes(12);
const c = crypto.createCipheriv("aes-256-gcm", aes, iv);
const body = Buffer.concat([c.update(plain), c.final()]);
const wrapped = crypto.publicEncrypt({ key: process.env.PUBKEY, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, aes);
const len = Buffer.alloc(2); len.writeUInt16BE(wrapped.length);
fs.writeFileSync(process.env.OUT || "save.bin", Buffer.concat([len, wrapped, iv, c.getAuthTag(), body]));
console.log("written, encrypted");
