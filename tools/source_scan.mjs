// Weekly source scan (.github/workflows/source-scan.yml).
//
// The nightly game check (tools/check_games.mjs) notes which GitHub repos each
// game downloads from and which of its files are missing at the source
// (config/game-sources.json). This goes through those repos once a week, before
// players run into trouble:
//   - jsDelivr started refusing a repo, or a whole account ("User genizy is
//     blocked"): it's added to JSD_REFUSED_REPOS / JSD_REFUSED_OWNERS in
//     js/app.js, so the site gets those files from GitHub instead. (Bendy and
//     the Ink Machine crashed for everyone because of this before anyone knew.)
//   - A repo was deleted from GitHub but jsDelivr still has its files: they're
//     added to config/rescue-files.json, so the GN 2.0 Server keeps a copy.
//   - Game files missing at the source are listed for the Admin Panel's Game
//     check tab.
// Everything it found goes in config/source-scan.json.
//   GITHUB_TOKEN=... node tools/source_scan.mjs [--dry]
import fs from "fs";

const DRY = process.argv.includes("--dry");
const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const APP = new URL("../js/app.js", import.meta.url);
const H = { "User-Agent": "gn-source-scan", Accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) H.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
const get = (u, o = {}) => fetch(u, { ...o, signal: AbortSignal.timeout(30000) });

const sources = read("../config/game-sources.json");
const app = fs.readFileSync(APP, "utf8");
const listOf = name => { const m = new RegExp(`const ${name} = (\\[[^\\]]*\\]);`).exec(app); return m ? JSON.parse(m[1]) : []; };
const refusedRepos = listOf("JSD_REFUSED_REPOS"), refusedOwners = listOf("JSD_REFUSED_OWNERS");
const isRefused = r => refusedOwners.some(o => r.split("/")[0].toLowerCase() === o.toLowerCase()) || refusedRepos.some(x => x.toLowerCase() === r.toLowerCase());

// Every repo (and the refs used) and the games using it
const repos = new Map();
for (const [id, list] of Object.entries(sources.repos || {})) for (const x of list) {
    const [r, ref] = x.split("@");
    if (!repos.has(r)) repos.set(r, { refs: new Set(), games: new Set() });
    if (ref) repos.get(r).refs.add(ref);
    repos.get(r).games.add(id);
}
console.log(`${repos.size} repos used by ${Object.keys(sources.repos || {}).length} games`);

const found = { owners: [], repos: [], deleted: [], gone: [], unknown: [] };
const rescue = read("../config/rescue-files.json");
rescue.files ||= [];
const rescueHave = new Set(rescue.files.map(f => f.toLowerCase()));
let rescueAdded = 0;
const seenOwners = new Set();

for (const [r, info] of repos) {
    if (isRefused(r)) continue;
    const [owner] = r.split("/");
    try {
        const g = await get(`https://api.github.com/repos/${r}`, { headers: H });
        if (g.status === 403 || g.status === 429) { found.unknown.push(`${r} (GitHub rate limit)`); continue; }
        const repoInfo = g.ok ? await g.json() : null;
        if (repoInfo && repoInfo.default_branch) {
            // On GitHub: ask jsDelivr for one small file of the commit the games use
            const ref = [...info.refs].find(x => /^[0-9a-f]{40}$/.test(x)) || repoInfo.default_branch;
            const tree = await (await get(`https://api.github.com/repos/${r}/git/trees/${ref}?recursive=1`, { headers: H })).json();
            const small = (tree.tree || []).filter(t => t.type === "blob" && t.size > 0 && t.size < 200000).sort((a, b) => a.size - b.size)[0];
            if (!small) { found.unknown.push(`${r} (no small file to try)`); continue; }
            const res = await get(`https://cdn.jsdelivr.net/gh/${r}@${ref}/${small.path.split("/").map(encodeURIComponent).join("/")}`);
            if (res.ok) continue;
            const body = (await res.text()).slice(0, 200);
            if (/User .* is blocked/i.test(body)) {
                if (!seenOwners.has(owner.toLowerCase())) { seenOwners.add(owner.toLowerCase()); found.owners.push(owner); }
                console.log(`jsDelivr blocks the account ${owner} (${r}, ${info.games.size} games)`);
            } else if (res.status === 403) {
                found.repos.push(r);
                console.log(`jsDelivr refuses ${r} (${info.games.size} games): ${body.replace(/\s+/g, " ").slice(0, 100)}`);
            } else found.unknown.push(`${r} (jsDelivr HTTP ${res.status})`);
        } else if (g.status === 404) {
            // Deleted from GitHub (or made private): keep jsDelivr's copy while it has one
            const refs = [...info.refs].filter(x => /^[0-9a-f]{40}$/.test(x));
            let files = 0;
            for (const ref of refs) {
                const d = await get(`https://data.jsdelivr.com/v1/packages/gh/${r}@${ref}?structure=flat`);
                const j = d.ok ? await d.json() : null;
                for (const f of (j && j.files) || []) {
                    const entry = `${r}@${ref}${f.name}`;
                    if (rescueHave.has(entry.toLowerCase()) || files >= 5000) continue;
                    rescue.files.push(entry); rescueHave.add(entry.toLowerCase()); files++; rescueAdded++;
                }
            }
            if (files) { found.deleted.push(`${r} (${files} files added to the rescue list)`); console.log(`${r} was deleted from GitHub; ${files} files added to the rescue list`); }
            else if (refs.length) { found.gone.push(r); console.log(`${r} was deleted from GitHub and jsDelivr can't list it (the server rescues files as players ask for them)`); }
        } else found.unknown.push(`${r} (GitHub HTTP ${g.status})`);
    } catch (e) { found.unknown.push(`${r} (${e.message})`); }
}

// Missing files, with the game's name
let names = {};
try {
    const zones = await (await get("https://cdn.jsdelivr.net/gh/freebuisness/assets@main/zones.json")).json();
    for (const z of zones) names[String(z.id)] = z.name;
} catch (e) {}
for (const f of ["ubzone", "selenite", "55gms", "bchs", "radon"]) {
    try { for (const g of read(`../config/${f}-games.json`).games || []) names[String(g.id)] = g.name; } catch (e) {}
}
try { for (const [id, g] of Object.entries(read("../config/library-washed.json").games || {})) names[id] = g.name; } catch (e) {}
const missing = Object.entries(sources.missing || {}).map(([id, files]) => ({ id, name: names[id] || `Game ${id}`, files }));

const report = {
    about: "Weekly source scan (tools/source_scan.mjs): repos jsDelivr started refusing, repos deleted from GitHub, and game files missing at their source",
    updated: new Date().toISOString(),
    repos: repos.size,
    addedOwners: found.owners, addedRepos: found.repos, deleted: found.deleted, gone: found.gone,
    couldntCheck: found.unknown.slice(0, 50),
    missing
};
console.log(`\nAccounts jsDelivr blocks: ${found.owners.join(" ") || "none new"}`);
console.log(`Repos jsDelivr refuses: ${found.repos.join(" ") || "none new"}`);
console.log(`Deleted from GitHub: ${[...found.deleted, ...found.gone].join("; ") || "none"}`);
console.log(`Games with missing files: ${missing.length}`);
if (found.unknown.length) console.log(`Couldn't check: ${found.unknown.join("; ")}`);
if (DRY) process.exit(0);

// Add what jsDelivr refuses to js/app.js, so those downloads go to GitHub
let out = app;
const setList = (name, list) => { out = out.replace(new RegExp(`const ${name} = \\[[^\\]]*\\];`), `const ${name} = ${JSON.stringify(list).replace(/","/g, "\", \"")};`); };
if (found.owners.length) setList("JSD_REFUSED_OWNERS", [...refusedOwners, ...found.owners]);
if (found.repos.length) setList("JSD_REFUSED_REPOS", [...refusedRepos, ...found.repos]);
if (out !== app) fs.writeFileSync(APP, out);
if (rescueAdded) fs.writeFileSync(new URL("../config/rescue-files.json", import.meta.url), JSON.stringify(rescue, null, 1) + "\n");
fs.writeFileSync(new URL("../config/source-scan.json", import.meta.url), JSON.stringify(report, null, 1) + "\n");
