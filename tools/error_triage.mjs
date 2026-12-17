// Every open error report (errorLogs), to go through them all, and marking a list
// of them resolved once handled. Output is encrypted to PUBKEY like
// feedback_reports.mjs (the repo is public).
//   MODE=list   PUBKEY=... OUT=out.bin node tools/error_triage.mjs
//   MODE=resolve IDS="eabc,edef" node tools/error_triage.mjs
import admin from "firebase-admin";
import crypto from "crypto";
import fs from "fs";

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
const iso = v => v && v.toDate ? v.toDate().toISOString() : null;

if (process.env.MODE === "resolve") {
    const ids = String(process.env.IDS || "").split(",").map(s => s.trim()).filter(Boolean);
    let n = 0;
    for (let i = 0; i < ids.length; i += 400) {
        const b = db.batch();
        for (const id of ids.slice(i, i + 400)) { b.set(db.collection("errorLogs").doc(id), { status: "resolved" }, { merge: true }); n++; }
        await b.commit();
    }
    console.log(`Marked ${n} error report(s) resolved.`);
} else {
    const snap = await db.collection("errorLogs").get();
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => (e.status || "open") !== "resolved").map(e => {
        const s = e.last || {};
        return { id: e.id, source: e.source, gameId: e.gameId, gameName: e.gameName, count: e.count, firstAt: iso(e.firstAt), lastAt: iso(e.lastAt),
            message: String(e.message || "").slice(0, 400), where: String(e.where || "").slice(0, 300), detail: String(s.detail || "").slice(0, 400),
            stack: String(s.stack || "").slice(0, 600), browser: s.browser, os: s.os, ua: String(s.ua || "").slice(0, 160), memory: s.memory, version: s.version,
            blocked: s.blockedSources, devices: e.devices || e.kinds || null };
    }).sort((a, b) => (b.count || 0) - (a.count || 0));
    const plain = Buffer.from(JSON.stringify(rows, null, 1));
    const aes = crypto.randomBytes(32), iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", aes, iv);
    const body = Buffer.concat([c.update(plain), c.final()]);
    const wrapped = crypto.publicEncrypt({ key: process.env.PUBKEY, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, aes);
    const len = Buffer.alloc(2); len.writeUInt16BE(wrapped.length);
    fs.writeFileSync(process.env.OUT || "errors.bin", Buffer.concat([len, wrapped, iv, c.getAuthTag(), body]));
    console.log(`${rows.length} open error report(s) written, encrypted`);
}
