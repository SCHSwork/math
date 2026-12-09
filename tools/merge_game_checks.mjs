// Puts the shares of a full game check together (.github/workflows/game-check-all.yml):
// each machine checked one share of the games and saved its results as
// shards/<n>/game-check-shard.json. Their results go into the usual files:
// config/game-health.json, game-sizes.json and game-sources.json.
//   node tools/merge_game_checks.mjs shards
import fs from "fs";
import path from "path";

const dir = process.argv[2] || "shards";
const file = p => new URL(p, import.meta.url);
const read = (p, fallback) => { try { return JSON.parse(fs.readFileSync(file(p), "utf8")); } catch { return fallback; } };
const health = read("../config/game-health.json", { games: {} });
const sizes = read("../config/game-sizes.json", { kb: {} });
const sources = read("../config/game-sources.json", {});
health.games ||= {}; sizes.kb ||= {}; sources.repos ||= {}; sources.missing ||= {};

let games = 0, shards = 0;
const found = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === "game-check-shard.json") found.push(p); } })(dir);
for (const p of found) {
    const s = JSON.parse(fs.readFileSync(p, "utf8"));
    shards++;
    for (const [id, h] of Object.entries(s.health || {})) { health.games[id] = h; games++; }
    for (const [id, kb] of Object.entries(s.sizes || {})) sizes.kb[id] = kb;
    for (const k of ["repos", "missing"]) for (const [id, v] of Object.entries(s[k] || {})) { if (v) sources[k][id] = v; else delete sources[k][id]; }
}
const now = new Date().toISOString();
health.updated = now;
health.counts = Object.values(health.games).reduce((c, g) => (c[g.s] = (c[g.s] || 0) + 1, c), {});
sizes.updated = now; sources.updated = now;
fs.writeFileSync(file("../config/game-health.json"), JSON.stringify(health, null, 1) + "\n");
fs.writeFileSync(file("../config/game-sizes.json"), JSON.stringify(sizes) + "\n");
fs.writeFileSync(file("../config/game-sources.json"), JSON.stringify(sources) + "\n");
console.log(`Merged ${games} games from ${shards} shares: ${JSON.stringify(health.counts)}`);
