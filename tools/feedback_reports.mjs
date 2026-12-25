// Dumps the bug reports players sent (feedback/<id>, type "bug"; TYPE=feature for
// their ideas, with how many votes each has) with their chat
// messages, encrypted to a public key, so they can be read outside the Admin Panel.
// The repo is public, so nothing readable goes in the log: the output is written to
// $OUT as an RSA-wrapped AES-256-GCM blob only the key's owner can open.
//   PUBKEY="-----BEGIN PUBLIC KEY-----..." STATUS=confirmed,open OUT=out.bin node tools/feedback_reports.mjs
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

const want = String(process.env.STATUS || "confirmed").split(",").map(s => s.trim()).filter(Boolean);
const ts = t => (t && t.toDate ? t.toDate().toISOString() : t || null);
const snap = await db.collection("feedback").where("type", "==", process.env.TYPE === "feature" ? "feature" : "bug").get();
const rows = [];
for (const d of snap.docs) {
    const f = d.data();
    if (want.length && !want.includes("all") && !want.includes(f.status)) continue;
    const msgs = (await d.ref.collection("msgs").orderBy("at").limit(50).get()).docs.map(m => {
        const x = m.data(); return { at: ts(x.at), byMod: !!x.byMod || !!x.mod, by: x.username || x.by || "", text: String(x.text || "").slice(0, 600) };
    });
    rows.push({ id: d.id, status: f.status, category: f.category, title: f.title, details: f.details, gameId: f.gameId, gameName: f.gameName,
        context: f.context, votes: Object.keys(f.votes || {}).length + (Number(f.boost) || 0), note: f.note || "", reviewedBy: f.reviewedBy || "", username: f.username || "", createdAt: ts(f.createdAt), reviewedAt: ts(f.reviewedAt), msgs });
}
rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
const plain = Buffer.from(JSON.stringify(rows, null, 1));
const aes = crypto.randomBytes(32), iv = crypto.randomBytes(12);
const c = crypto.createCipheriv("aes-256-gcm", aes, iv);
const body = Buffer.concat([c.update(plain), c.final()]);
const wrapped = crypto.publicEncrypt({ key: process.env.PUBKEY, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, aes);
const len = Buffer.alloc(2); len.writeUInt16BE(wrapped.length);
fs.writeFileSync(process.env.OUT || "feedback.bin", Buffer.concat([len, wrapped, iv, c.getAuthTag(), body]));
console.log(`${rows.length} report(s) written, encrypted (statuses: ${want.join(", ")})`);
