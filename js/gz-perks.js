// ════════════════════════════════════════════════════════════════════════════
// Gamble Zone perks on GN 2.0. Players buy these with free tokens in the Gamble
// Zone shop (play/gamblezone → Shop → GN 2.0 perks); the GN 2.0 Server keeps
// what they own (server/casino.js, /api/gz/look → site).
//   • Exclusive scenes and site colors (Settings → Colors → Gamble Zone exclusives)
//   • Cursors and golden game cards
//   • Flair next to their name on the site (name color, badge, title, VIP crown):
//     anything marked data-gz-uid="<account id>" gets it (gzDecorate)
// Abilities bought there (Jumpscares, Pranks) are in Account → Abilities
// (admin-core.js myPerks / perkRent).
// These are only looks, so the check that they're owned happens here.
// ════════════════════════════════════════════════════════════════════════════
const GZ_API = (typeof HOME_SERVER !== "undefined" ? HOME_SERVER : "https://data.learnresearch.org") + "/api/gz/";
const GZ_OWNED_KEY = "gnmath-gz-site";      // { uid, list } what this account unlocked
const GZ_EXTRAS_KEY = "gnmath-gz-extras";   // { cursor, cards } turned on here
const GZ_PERKS = [
    { v: "scene:goldrush", name: "Gold Rush", price: 250000, kind: "theme", theme: "goldrush", note: "Gold coins raining down" },
    { v: "scene:highroller", name: "High Roller", price: 500000, kind: "theme", theme: "highroller", note: "Casino felt with floating chips" },
    { v: "scene:diamond", name: "Diamond Vault", price: 1000000, kind: "theme", theme: "diamond", note: "Sparkling diamonds" },
    { v: "scene:jackpot", name: "Jackpot", price: 2500000, kind: "theme", theme: "jackpot", note: "Flashing casino lights" },
    { v: "theme:gold", name: "Gold color", price: 150000, kind: "theme", theme: "gold", note: "Shiny gold buttons and highlights" },
    { v: "theme:rainbow", name: "Rainbow color", price: 5000000, kind: "theme", theme: "rainbow", note: "Colors that slowly cycle" },
    { v: "cursor:gold", name: "Gold cursor", price: 200000, kind: "cursor", id: "gold" },
    { v: "cursor:diamond", name: "Diamond cursor", price: 750000, kind: "cursor", id: "diamond" },
    { v: "cards:gold", name: "Golden game cards", price: 1000000, kind: "cards", id: "gold", note: "A gold shine around every game" },
    { v: "vip", name: "VIP crown", price: 10000000, kind: "vip", note: "A crown next to your name on GN 2.0" }
];
function gzOwned() {
    try {
        const o = JSON.parse(localStorage.getItem(GZ_OWNED_KEY) || "null");
        return o && typeof cloudUser !== "undefined" && cloudUser && o.uid === cloudUser.uid && Array.isArray(o.list) ? o.list : [];
    } catch { return []; }
}
function gzHas(v) { return gzOwned().includes(v); }
// Ask the GN 2.0 Server what this account owns (and its flair); kept for next time
async function gzRefresh() {
    if (typeof cloudUser === "undefined" || !cloudUser) return null;
    try {
        const r = await fetch(GZ_API + "look", { headers: { Authorization: "Bearer " + await cloudUser.getIdToken() } });
        if (!r.ok) return null;
        const d = await r.json();
        try { localStorage.setItem(GZ_OWNED_KEY, JSON.stringify({ uid: cloudUser.uid, list: Array.isArray(d.site) ? d.site.slice(0, 50) : [] })); } catch {}
        return d;
    } catch { return null; }
}
function gzExtras() { try { return JSON.parse(localStorage.getItem(GZ_EXTRAS_KEY) || "{}") || {}; } catch { return {}; } }
function applyGzExtras() {
    const x = gzExtras(), b = document.body;
    if (!b) return;
    b.classList.remove("gz-cursor-gold", "gz-cursor-diamond", "gz-cards-gold");
    if (x.cursor === "gold" || x.cursor === "diamond") b.classList.add("gz-cursor-" + x.cursor);
    if (x.cards === "gold") b.classList.add("gz-cards-gold");
}
if (document.body) applyGzExtras(); else document.addEventListener("DOMContentLoaded", applyGzExtras);

function gzOpenShop() { window.open("play/gamblezone/#shop", "_blank"); }
// A perk's button in Settings
function gzPick(v) {
    const p = GZ_PERKS.find(x => x.v === v);
    if (!p) return;
    if (!gzHas(v)) {
        notify(`${p.name} is a Gamble Zone exclusive: ${p.price.toLocaleString()} tokens in the Gamble Zone shop.`, { duration: 9000, action: { label: "Open shop", onClick: gzOpenShop } });
        return;
    }
    const x = gzExtras();
    if (p.kind === "theme") setTheme(p.theme);
    else if (p.kind === "cursor") x.cursor = x.cursor === p.id ? "" : p.id;
    else if (p.kind === "cards") x.cards = x.cards === p.id ? "" : p.id;
    else if (p.kind === "vip") { notify("Your VIP crown shows next to your name on the site automatically.", { type: "success" }); return; }
    try { localStorage.setItem(GZ_EXTRAS_KEY, JSON.stringify(x)); } catch {}
    applyGzExtras();
    gzDrawSettings();
}
function gzPerkHtml(p) {
    const own = gzHas(p.v), x = gzExtras();
    const on = p.kind === "theme" ? (typeof getVisitorSetting === "function" && getVisitorSetting("gnmath-theme", "theme") === p.theme)
        : p.kind === "cursor" ? x.cursor === p.id : p.kind === "cards" ? x.cards === p.id : own;
    const state = own ? (on ? "On" : p.kind === "theme" ? "Use" : "Turn on") : `${gnIcon("lock")} ${p.price >= 1e6 ? (p.price / 1e6) + "M" : (p.price / 1e3) + "K"}`;
    return `<button type="button" class="theme-button scene-pick gz-perk gz-prev-${p.v.replace(/[^a-z]/g, "-")} ${own ? "own" : "locked"} ${on ? "active" : ""}" ${p.kind === "theme" ? `data-theme-option="${p.theme}"` : ""}
        onclick="gzPick('${p.v}')" title="${escapeHtmlText(p.note || p.name)}"><span class="gz-perk-name">${escapeHtmlText(p.name)}</span><small>${state}</small></button>`;
}
function gzDrawSettings() {
    const box = document.getElementById("gz-perks");
    if (box) box.innerHTML = GZ_PERKS.map(gzPerkHtml).join("");
}
// Settings → Colors
function gzPerksSettingsHtml() {
    setTimeout(() => { gzDrawSettings(); gzRefresh().then(gzDrawSettings); }, 0);
    return `<div class="set-row set-col gz-perks-row"><div class="set-text"><span class="set-label">${gnIcon("dice")} Gamble Zone exclusives</span>
        <small>Scenes, colors, cursors and more you can only get with tokens from <a href="play/gamblezone/#shop" target="_blank">Gamble Zone</a>. Tokens are free, just for fun.</small></div>
        <div class="gz-perks" id="gz-perks"></div></div>`;
}

// ── Flair next to names on the site ─────────────────────────────────────────
const gzFlairCache = new Map();   // uid → { at, f }
async function gzFlairFor(uids) {
    const now = Date.now(), want = [...new Set(uids)].filter(u => u && !(gzFlairCache.get(u)?.at > now - 300000));
    for (let i = 0; i < want.length; i += 60) {
        try {
            const r = await fetch(GZ_API + "flair?u=" + encodeURIComponent(want.slice(i, i + 60).join(",")));
            const d = r.ok ? await r.json() : {};
            for (const u of want.slice(i, i + 60)) gzFlairCache.set(u, { at: now, f: d[u] || null });
        } catch { break; }
    }
    return new Map(uids.map(u => [u, gzFlairCache.get(u)?.f || null]));
}
// Every element with data-gz-uid inside root gets that account's flair
async function gzDecorate(root = document) {
    const els = [...root.querySelectorAll("[data-gz-uid]:not([data-gz-done])")];
    if (!els.length) return;
    const flair = await gzFlairFor(els.map(e => e.dataset.gzUid));
    for (const el of els) {
        el.dataset.gzDone = "1";
        const f = flair.get(el.dataset.gzUid);
        if (!f) continue;
        if (f.namecolor === "rainbow") el.classList.add("gz-rainbow-name");
        else if (/^#[0-9a-f]{3,8}$/i.test(f.namecolor || "")) el.style.color = f.namecolor;
        const after = [];
        if (f.vip) after.push(Object.assign(document.createElement("span"), { className: "gz-vip", textContent: "👑", title: "VIP (Gamble Zone)" }));
        if (f.badge) after.push(Object.assign(document.createElement("span"), { className: "gz-badge", textContent: f.badge }));
        if (f.title) after.push(Object.assign(document.createElement("span"), { className: "gz-title", textContent: f.title }));
        el.after(...after);
    }
}
