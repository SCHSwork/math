// Saves how much each game is played to config/play-counts.json, once a day
// (.github/workflows/play-counts.yml). The site asks the GN 2.0 Server for these
// first; this copy is for networks that block it, and for quiet days (js/app.js,
// fetchPopularity). For each period: GN 2.0's own counts when there are enough of
// them, or jsDelivr's download counts for the game library, which every site using
// it adds to. A period nothing answered for keeps yesterday's numbers.
//   node tools/build_play_counts.mjs
import fs from "fs";

const FILE = new URL("../config/play-counts.json", import.meta.url);
const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
// The same minimums as the site, so both make the same choice
const MIN = Object.fromEntries([...app.match(/const OWN_PLAYS_MIN = \{([^}]*)\}/)[1].matchAll(/(\w+):\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
const servers = [...fs.readFileSync(new URL("../js/servers.js", import.meta.url), "utf8").matchAll(/^\s+"(https:\/\/[^"]+)"/gm)].map(m => m[1]);
const get = async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "gn2-play-counts" } });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json();
};
const total = m => Object.values(m).reduce((a, b) => a + (Number(b) || 0), 0);

async function own(period) {
    for (const s of servers) {
        try {
            const m = await get(`${s}/api/plays?period=${period}`);
            return total(m) >= MIN[period] ? m : null;
        } catch (e) { console.log(String(e.message || e)); }
    }
    return null;
}
async function jsdelivr(period) {
    const map = {};
    for (let page = 1; page <= 20; page++) {
        const list = await get(`https://data.jsdelivr.com/v1/stats/packages/gh/freebuisness/html@main/files?period=${period}&limit=100&page=${page}`);
        if (!Array.isArray(list)) throw new Error(`page ${page} isn't a list`);
        for (const f of list) {
            const m = typeof f.name === "string" && f.name.match(/^\/(\d+)(?:[-_.][^/]*)?\.html$/);
            if (m) map[m[1]] = (map[m[1]] || 0) + (f.hits?.total ?? 0);
        }
        if (list.length < 100) break;
    }
    return map;
}

let old = {};
try { old = JSON.parse(fs.readFileSync(FILE, "utf8")).periods || {}; } catch {}
const periods = {};
let fresh = 0;
for (const period of ["year", "month", "week", "day"]) {
    let plays = await own(period), src = "gn2";
    if (!plays) { src = "jsdelivr"; plays = await jsdelivr(period).catch(e => { console.log(String(e.message || e)); return null; }); }
    if (plays && total(plays)) {
        fresh++;
        periods[period] = { src, plays: Object.fromEntries(Object.entries(plays).filter(([id, n]) => /^\d+$/.test(id) && n > 0)) };
    } else if (old[period]) periods[period] = old[period];
    if (periods[period]) console.log(`${period}: ${Object.keys(periods[period].plays).length} games, ${total(periods[period].plays)} plays (${periods[period].src})`);
}
if (!fresh) { console.log("Nothing answered; keeping the old file"); process.exit(0); }
fs.writeFileSync(FILE, JSON.stringify({ at: new Date().toISOString(), periods }) + "\n");
