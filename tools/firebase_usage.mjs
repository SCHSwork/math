// Prints today's Firestore reads/writes/deletes per hour (Pacific day, when the
// free quota resets) from Cloud Monitoring, plus a test read. Counts only: no
// player data, so it's safe in the public Actions log.
import { GoogleAuth } from "google-auth-library";
const keyText = (await import("fs")).readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8");
let sa;
try { sa = JSON.parse(keyText); }
catch {
    const field = name => { const m = new RegExp(`"${name}"\\s*:\\s*"([^"]*)"`).exec(keyText); return m ? m[1] : ""; };
    sa = { project_id: field("project_id"), client_email: field("client_email"), private_key: field("private_key") };
}
sa.private_key = String(sa.private_key || "").replace(/\\n/g, "\n");
const project = sa.project_id;
const auth = new GoogleAuth({ credentials: { client_email: sa.client_email, private_key: sa.private_key }, projectId: project, scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const client = await auth.getClient();
const days = Number(process.env.DAYS || 2);
const end = new Date(), start = new Date(end - days * 86400000);
const LIMIT = { read: 50000, write: 20000, delete: 20000 };
for (const kind of ["read", "write", "delete"]) {
    const filter = `metric.type="firestore.googleapis.com/document/${kind}_count"`;
    const url = `https://monitoring.googleapis.com/v3/projects/${project}/timeSeries?` + new URLSearchParams({
        filter, "interval.startTime": start.toISOString(), "interval.endTime": end.toISOString(),
        "aggregation.alignmentPeriod": "3600s", "aggregation.perSeriesAligner": "ALIGN_SUM",
        "aggregation.crossSeriesReducer": "REDUCE_SUM", "aggregation.groupByFields": "metric.label.type"
    });
    try {
        const r = await client.request({ url });
        const series = r.data.timeSeries || [];
        const hours = new Map();
        for (const s of series) {
            const label = (s.metric.labels || {}).type || "";
            for (const p of s.points) {
                const t = p.interval.endTime, v = Number(p.value.int64Value || 0);
                const h = hours.get(t) || { total: 0, by: {} }; h.total += v; h.by[label] = (h.by[label] || 0) + v; hours.set(t, h);
            }
        }
        const pacificDay = t => new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" });
        const today = pacificDay(Date.now());
        let todayTotal = 0;
        console.log(`\n== ${kind}s per hour (Pacific time) ==`);
        for (const [t, h] of [...hours].sort()) {
            if (pacificDay(t) === today) todayTotal += h.total;
            console.log(new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles" }), String(h.total).padStart(7), JSON.stringify(h.by));
        }
        console.log(`TODAY (Pacific) ${kind}s: ${todayTotal} of ${LIMIT[kind]} free`);
    } catch (e) { console.log(kind, "monitoring failed:", e.response ? e.response.status + " " + JSON.stringify(e.response.data).slice(0, 300) : e.message); }
}
try {
    const admin = (await import("firebase-admin")).default;
    admin.initializeApp({ credential: admin.credential.cert({ projectId: sa.project_id, clientEmail: sa.client_email, privateKey: sa.private_key }) });
    await admin.firestore().collection("perks").limit(1).get();
    console.log("\nTest read: OK");
} catch (e) { console.log("\nTest read failed:", e.code, String(e.message).slice(0, 200)); }
