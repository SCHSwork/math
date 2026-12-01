// Records every file a game downloads from given GitHub repos, so the GN 2.0
// Server can keep a copy of repos that were deleted from GitHub (their files
// only live on in jsDelivr's cache). Opens each game in a test browser for a
// while and notes the requests; merges them into config/rescue-files.json,
// which server/server.js reads once a day and downloads into its rescue folder.
//   SITE_URL=http://127.0.0.1:8081/ node tools/build_rescue_list.mjs --repos=s0n-1m-cr1n3/sc13nc3,matheveryday25/math 300000 300001 …
import fs from "fs";
import { launchBrowser, newContext } from "./test_browser.mjs";

const args = process.argv.slice(2);
const repos = (args.find(a => a.startsWith("--repos=")) || "").slice(8).split(",").filter(Boolean).map(r => r.toLowerCase());
const wait = Number((args.find(a => a.startsWith("--seconds=")) || "--seconds=45").slice(10)) * 1000;
const ids = args.filter(a => /^\d+$/.test(a));
const FILE = new URL("../config/rescue-files.json", import.meta.url);
const SITE = process.env.SITE_URL || "http://127.0.0.1:8081/";
const out = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { files: [] };
const have = new Set(out.files);
// jsDelivr (any of its hosts), GitHub raw, githack and the server's own /gh
const RES = [
    /^https:\/\/[a-z]+\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+)@([0-9a-f]{40})\/([^?#]+)/i,
    /^https:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([0-9a-f]{40})\/([^?#]+)/i,
    /^https:\/\/(?:rawcdn|raw)\.githack\.com\/([\w.-]+)\/([\w.-]+)\/([0-9a-f]{40})\/([^?#]+)/i,
    /^https:\/\/data\.learnresearch\.org\/gh\/([\w.-]+)\/([\w.-]+)@([0-9a-f]{40})\/([^?#]+)/i
];
const b = await launchBrowser();
const ctx = await newContext(b);
const page = await ctx.newPage();
let seen = new Set();
ctx.on("request", r => {
    for (const re of RES) {
        const m = re.exec(r.url());
        if (m && repos.includes(`${m[1]}/${m[2]}`.toLowerCase())) { seen.add(`${m[1]}/${m[2]}@${m[3]}/${decodeURIComponent(m[4])}`); break; }
    }
});
await page.goto(SITE, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => typeof zones !== "undefined" && zones.length > 500, null, { timeout: 120000 });
for (const id of ids) {
    seen = new Set();
    const ok = await page.evaluate(id => { const z = zones.find(x => String(x.id) === id); if (!z || isZoneDisabled(z.id)) return false; openZone(z); return true; }, id).catch(() => false);
    if (!ok) { console.log(id, "skipped"); continue; }
    await page.waitForTimeout(wait);
    // Click into the game once (many only load the rest after a click or key)
    await page.mouse.click(640, 400).catch(() => {});
    await page.keyboard.press("Enter").catch(() => {});
    await page.waitForTimeout(8000);
    let n = 0;
    for (const f of seen) if (!have.has(f)) { have.add(f); out.files.push(f); n++; }
    console.log(id, `${seen.size} files, ${n} new`);
    fs.writeFileSync(FILE, JSON.stringify({ about: "Files from game repos deleted from GitHub, for the GN 2.0 Server to keep (tools/build_rescue_list.mjs)", files: out.files.sort() }, null, 1) + "\n");
    await page.evaluate(() => closeZone()).catch(() => {});
    await page.waitForTimeout(1000);
}
await b.close();
