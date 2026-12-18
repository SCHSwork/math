// ════════════════════════════════════════════════════════════════════════════
// Gamble Zone perks on GN 2.0. Players buy these with free tokens in the Gamble
// Zone shop (play/gamblezone → Shop → GN 2.0 perks); the GN 2.0 Server keeps
// what they own (server/casino.js, /api/gz/look → site).
//   • Exclusive scenes and site colors (Settings → Colors → Gamble Zone exclusives)
//   • Cursors and golden game cards
//   • Flair next to their name on the site (name color, title, VIP crown):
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
    { v: "vip", name: "VIP crown", price: 10000000, kind: "vip", note: "A gold crown next to your name on GN 2.0" },
    { v: "theme:emerald", name: "Emerald color", price: 60000, kind: "theme", theme: "emerald", note: "Deep green gem buttons and highlights" },
    { v: "theme:ruby", name: "Ruby color", price: 60000, kind: "theme", theme: "ruby", note: "Rich red gem buttons and highlights" },
    { v: "theme:ice", name: "Ice color", price: 100000, kind: "theme", theme: "ice", note: "Frosty light blue" },
    { v: "theme:neon", name: "Neon color", price: 400000, kind: "theme", theme: "neon", note: "Pink and cyan glow" },
    { v: "scene:midnight", name: "Midnight Lounge", price: 400000, kind: "theme", theme: "midnight", note: "A purple night with slow glowing lights" },
    { v: "cursor:silver", name: "Silver cursor", price: 25000, kind: "cursor", id: "silver" },
    { v: "cursor:neon", name: "Neon cursor", price: 120000, kind: "cursor", id: "neon" },
    { v: "cursor:ruby", name: "Ruby cursor", price: 250000, kind: "cursor", id: "ruby" },
    { v: "cards:silver", name: "Silver game cards", price: 40000, kind: "cards", id: "silver", note: "A silver edge around every game" },
    { v: "cards:neon", name: "Neon game cards", price: 300000, kind: "cards", id: "neon", note: "A neon glow around every game" },
    { v: "cards:rainbow", name: "Rainbow game cards", price: 3000000, kind: "cards", id: "rainbow", note: "An edge around every game that slowly changes color" }
];
const GZ_CURSORS = ["gold", "diamond", "silver", "neon", "ruby"], GZ_CARDS = ["gold", "silver", "neon", "rainbow"];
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
    b.classList.remove(...GZ_CURSORS.map(c => "gz-cursor-" + c), ...GZ_CARDS.map(c => "gz-cards-" + c));
    if (GZ_CURSORS.includes(x.cursor)) b.classList.add("gz-cursor-" + x.cursor);
    if (GZ_CARDS.includes(x.cards)) b.classList.add("gz-cards-" + x.cards);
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


// ── Tokens on GN 2.0: the balance in the top bar, profile icons, clickable names ──
// Profile icons (Tabler Icons, MIT licence): what's bought in the shop's Profile tab
const GZ_PICONS = {"user":"<path d=\"M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0\" /> <path d=\"M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2\" />","star":"<path d=\"M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245\" />","bolt":"<path d=\"M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11\" />","heart":"<path d=\"M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572\" />","device-gamepad-2":"<path d=\"M12 5h3.5a5 5 0 0 1 0 10h-5.5l-4.015 4.227a2.3 2.3 0 0 1 -3.923 -2.035l1.634 -8.173a5 5 0 0 1 4.904 -4.019h3.4\" /> <path d=\"M14 15l4.07 4.284a2.3 2.3 0 0 0 3.925 -2.023l-1.6 -8.232\" /> <path d=\"M8 9v2\" /> <path d=\"M7 10h2\" /> <path d=\"M14 10h2\" />","rocket":"<path d=\"M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3\" /> <path d=\"M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3\" /> <path d=\"M14 9a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" />","music":"<path d=\"M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\" /> <path d=\"M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\" /> <path d=\"M9 17v-13h10v13\" /> <path d=\"M9 8h10\" />","pizza":"<path d=\"M12 21.5c-3.04 0 -5.952 -.714 -8.5 -1.983l8.5 -16.517l8.5 16.517a19.09 19.09 0 0 1 -8.5 1.983\" /> <path d=\"M5.38 15.866a14.94 14.94 0 0 0 6.815 1.634a14.944 14.944 0 0 0 6.502 -1.479\" /> <path d=\"M13 11.01v-.01\" /> <path d=\"M11 14v-.01\" />","leaf":"<path d=\"M5 21c.5 -4.5 2.5 -8 7 -10\" /> <path d=\"M9 18c6.218 0 10.5 -3.288 11 -12v-2h-4.014c-9 0 -11.986 4 -12 9c0 1 0 3 2 5h3l.014 0\" />","moon":"<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\" />","sun":"<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\" /> <path d=\"M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7\" />","snowflake":"<path d=\"M10 4l2 1l2 -1\" /> <path d=\"M12 2v6.5l3 1.72\" /> <path d=\"M17.928 6.268l.134 2.232l1.866 1.232\" /> <path d=\"M20.66 7l-5.629 3.25l.01 3.458\" /> <path d=\"M19.928 14.268l-1.866 1.232l-.134 2.232\" /> <path d=\"M20.66 17l-5.629 -3.25l-2.99 1.738\" /> <path d=\"M14 20l-2 -1l-2 1\" /> <path d=\"M12 22v-6.5l-3 -1.72\" /> <path d=\"M6.072 17.732l-.134 -2.232l-1.866 -1.232\" /> <path d=\"M3.34 17l5.629 -3.25l-.01 -3.458\" /> <path d=\"M4.072 9.732l1.866 -1.232l.134 -2.232\" /> <path d=\"M3.34 7l5.629 3.25l2.99 -1.738\" />","planet":"<path d=\"M18.816 13.58c2.292 2.138 3.546 4 3.092 4.9c-.745 1.46 -5.783 -.259 -11.255 -3.838c-5.47 -3.579 -9.304 -7.664 -8.56 -9.123c.464 -.91 2.926 -.444 5.803 .805\" /> <path d=\"M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\" />","cat":"<path d=\"M20 3v10a8 8 0 1 1 -16 0v-10l3.432 3.432a7.963 7.963 0 0 1 4.568 -1.432c1.769 0 3.403 .574 4.728 1.546l3.272 -3.546\" /> <path d=\"M2 16h5l-4 4\" /> <path d=\"M22 16h-5l4 4\" /> <path d=\"M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M9 11v.01\" /> <path d=\"M15 11v.01\" />","dog":"<path d=\"M11 5h2\" /> <path d=\"M19 12c-.667 5.333 -2.333 8 -5 8h-4c-2.667 0 -4.333 -2.667 -5 -8\" /> <path d=\"M11 16c0 .667 .333 1 1 1s1 -.333 1 -1h-2\" /> <path d=\"M12 18v2\" /> <path d=\"M10 11v.01\" /> <path d=\"M14 11v.01\" /> <path d=\"M5 4l6 .97l-6.238 6.688a1.021 1.021 0 0 1 -1.41 .111a.953 .953 0 0 1 -.327 -.954l1.975 -6.815\" /> <path d=\"M19 4l-6 .97l6.238 6.688c.358 .408 .989 .458 1.41 .111a.953 .953 0 0 0 .327 -.954l-1.975 -6.815\" />","ghost-2":"<path d=\"M10 9h.01\" /> <path d=\"M14 9h.01\" /> <path d=\"M12 3a7 7 0 0 1 7 7v1l1 0a2 2 0 1 1 0 4l-1 0v3l2 3h-10a6 6 0 0 1 -6 -5.775l0 -.226l-1 0a2 2 0 0 1 0 -4l1 0v-1a7 7 0 0 1 7 -7l0 .001\" /> <path d=\"M11 14h2a1 1 0 0 0 -2 0\" />","flame":"<path d=\"M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235\" />","skull":"<path d=\"M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96l0 2.54a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5\" /> <path d=\"M10 17v3\" /> <path d=\"M14 17v3\" /> <path d=\"M8 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M14 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" />","alien":"<path d=\"M11 17a2.5 2.5 0 0 0 2 0\" /> <path d=\"M12 3c-4.664 0 -7.396 2.331 -7.862 5.595a11.816 11.816 0 0 0 2 8.592a10.777 10.777 0 0 0 3.199 3.064c1.666 1 3.664 1 5.33 0a10.777 10.777 0 0 0 3.199 -3.064a11.89 11.89 0 0 0 2 -8.592c-.466 -3.265 -3.198 -5.595 -7.862 -5.595l-.004 0\" /> <path d=\"M8 11l2 2\" /> <path d=\"M16 11l-2 2\" />","robot":"<path d=\"M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4\" /> <path d=\"M12 2v2\" /> <path d=\"M9 12v9\" /> <path d=\"M15 12v9\" /> <path d=\"M5 16l4 -2\" /> <path d=\"M15 14l4 2\" /> <path d=\"M9 18h6\" /> <path d=\"M10 8v.01\" /> <path d=\"M14 8v.01\" />","sword":"<path d=\"M20 4v5l-9 7l-4 4l-3 -3l4 -4l7 -9l5 0\" /> <path d=\"M6.5 11.5l6 6\" />","diamond":"<path d=\"M6 5h12l3 5l-8.5 9.5a.7 .7 0 0 1 -1 0l-8.5 -9.5l3 -5\" /> <path d=\"M10 12l-2 -2.2l.6 -1\" />","trophy":"<path d=\"M8 21l8 0\" /> <path d=\"M12 17l0 4\" /> <path d=\"M7 4l10 0\" /> <path d=\"M17 4v8a5 5 0 0 1 -10 0v-8\" /> <path d=\"M3 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M17 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" />","crown":"<path d=\"M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6\" />","dragon":"<path d=\"M10.706 8.849l-5.706 -3.301l-2 6.452l3.5 -1.973l.5 2.973l3.555 -1.385\" /> <path d=\"M15 9c0 3.5 4 3 4 7c0 3 -3 5 -5.5 5s-6 -.5 -6.5 -5c2 2 6.592 3.043 7.5 1c1.094 -2.461 -4 -3.459 -4 -6.5c0 -2.062 .5 -2.5 1.8 -3.2\" /> <path d=\"M18 6a3 3 270 1 0 -3 3h5l1 -3h-3\" /> <path d=\"M15 3h-8l5 3\" />","coins":"<path d=\"M9 14c0 1.657 2.686 3 6 3s6 -1.343 6 -3s-2.686 -3 -6 -3s-6 1.343 -6 3\" /> <path d=\"M9 14v4c0 1.656 2.686 3 6 3s6 -1.344 6 -3v-4\" /> <path d=\"M3 6c0 1.072 1.144 2.062 3 2.598s4.144 .536 6 0c1.856 -.536 3 -1.526 3 -2.598c0 -1.072 -1.144 -2.062 -3 -2.598s-4.144 -.536 -6 0c-1.856 .536 -3 1.526 -3 2.598\" /> <path d=\"M3 6v10c0 .888 .772 1.45 2 2\" /> <path d=\"M3 11c0 .888 .772 1.45 2 2\" />","mushroom":"<path d=\"M20 11.1c0 -4.474 -3.582 -8.1 -8 -8.1s-8 3.626 -8 8.1a.9 .9 0 0 0 .9 .9h14.2a.9 .9 0 0 0 .9 -.9\" /> <path d=\"M10 12v7a2 2 0 1 0 4 0v-7\" />","cactus":"<path d=\"M6 9v1a3 3 0 0 0 3 3h1\" /> <path d=\"M18 8v5a3 3 0 0 1 -3 3h-1\" /> <path d=\"M10 21v-16a2 2 0 1 1 4 0v16\" /> <path d=\"M7 21h10\" />","fish":"<path d=\"M16.69 7.44a6.973 6.973 0 0 0 -1.69 4.56c0 1.747 .64 3.345 1.699 4.571\" /> <path d=\"M2 9.504c7.715 8.647 14.75 10.265 20 2.498c-5.25 -7.761 -12.285 -6.142 -20 2.504\" /> <path d=\"M18 11v.01\" /> <path d=\"M11.5 10.5c-.667 1 -.667 2 0 3\" />","cookie":"<path d=\"M8 13v.01\" /> <path d=\"M12 17v.01\" /> <path d=\"M12 12v.01\" /> <path d=\"M16 14v.01\" /> <path d=\"M11 8v.01\" /> <path d=\"M13.148 3.476l2.667 1.104a4 4 0 0 0 4.656 6.14l.053 .132a3 3 0 0 1 0 2.296q -.745 1.18 -1.024 1.852q -.283 .684 -.66 2.216a3 3 0 0 1 -1.624 1.623q -1.572 .394 -2.216 .661q -.712 .295 -1.852 1.024a3 3 0 0 1 -2.296 0q -1.203 -.754 -1.852 -1.024q -.707 -.292 -2.216 -.66a3 3 0 0 1 -1.623 -1.624q -.397 -1.577 -.661 -2.216q -.298 -.718 -1.024 -1.852a3 3 0 0 1 0 -2.296q .719 -1.116 1.024 -1.852q .257 -.62 .66 -2.216a3 3 0 0 1 1.624 -1.623q 1.547 -.384 2.216 -.661q .687 -.285 1.852 -1.024a3 3 0 0 1 2.296 0\" />","feather":"<path d=\"M4 20l10 -10m0 -5v5h5m-9 -1v5h5m-9 -1v5h5m-5 -5l4 -4l4 -4\" /> <path d=\"M19 10c.638 -.636 1 -1.515 1 -2.486a3.515 3.515 0 0 0 -3.517 -3.514c-.97 0 -1.847 .367 -2.483 1m-3 13l4 -4l4 -4\" />","ice-cream":"<path d=\"M12 21.5v-4.5\" /> <path d=\"M8 17h8v-10a4 4 0 1 0 -8 0v10\" /> <path d=\"M8 10.5l8 -3.5\" /> <path d=\"M8 14.5l8 -3.5\" />","anchor":"<path d=\"M12 9v12m-8 -8a8 8 0 0 0 16 0m1 0h-2m-14 0h-2\" /> <path d=\"M9 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\" />","bat":"<path d=\"M17 16c.74 -2.286 2.778 -3.762 5 -3c-.173 -2.595 .13 -5.314 -2 -7.5c-1.708 2.648 -3.358 2.557 -5 2.5v-4l-3 2l-3 -2v4c-1.642 .057 -3.292 .148 -5 -2.5c-2.13 2.186 -1.827 4.905 -2 7.5c2.222 -.762 4.26 .714 5 3c2.593 0 3.889 .952 5 4c1.111 -3.048 2.407 -4 5 -4\" /> <path d=\"M9 8a3 3 0 0 0 6 0\" />","ufo":"<path d=\"M16.95 9.01c3.02 .739 5.05 2.123 5.05 3.714c0 2.367 -4.48 4.276 -10 4.276s-10 -1.909 -10 -4.276c0 -1.59 2.04 -2.985 5.07 -3.724\" /> <path d=\"M7 9c0 1.105 2.239 2 5 2s5 -.895 5 -2v-.035c0 -2.742 -2.239 -4.965 -5 -4.965s-5 2.223 -5 4.965v.035\" /> <path d=\"M15 17l2 3\" /> <path d=\"M8.5 17l-1.5 3\" /> <path d=\"M12 14h.01\" /> <path d=\"M7 13h.01\" /> <path d=\"M17 13h.01\" />","butterfly":"<path d=\"M12 18.176a3 3 0 1 1 -4.953 -2.449l-.025 .023a4.502 4.502 0 0 1 1.483 -8.75c1.414 0 2.675 .652 3.5 1.671a4.5 4.5 0 1 1 4.983 7.079a3 3 0 1 1 -4.983 2.25l-.005 .176\" /> <path d=\"M12 19v-10\" /> <path d=\"M9 3l3 2l3 -2\" />","spider":"<path d=\"M5 4v2l5 5\" /> <path d=\"M2.5 9.5l1.5 1.5h6\" /> <path d=\"M4 19v-2l6 -6\" /> <path d=\"M19 4v2l-5 5\" /> <path d=\"M21.5 9.5l-1.5 1.5h-6\" /> <path d=\"M20 19v-2l-6 -6\" /> <path d=\"M8 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\" /> <path d=\"M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" />","bomb":"<path d=\"M15.349 5.349l3.301 3.301a1.2 1.2 0 0 1 0 1.698l-.972 .972a7.5 7.5 0 1 1 -5 -5l.972 -.972a1.2 1.2 0 0 1 1.698 0l.001 .001\" /> <path d=\"M17 7l1.293 -1.293a2.414 2.414 0 0 0 .707 -1.707a1 1 0 0 1 1 -1h1\" /> <path d=\"M7 13a3 3 0 0 1 3 -3\" />","wand":"<path d=\"M6 21l15 -15l-3 -3l-15 15l3 3\" /> <path d=\"M15 6l3 3\" /> <path d=\"M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\" /> <path d=\"M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\" />","chess-knight":"<path d=\"M8 16l-1.447 .724a1 1 0 0 0 -.553 .894v2.382h12v-2.382a1 1 0 0 0 -.553 -.894l-1.447 -.724h-8\" /> <path d=\"M9 3l1 3l-3.491 2.148a1 1 0 0 0 .524 1.852h2.967l-2.073 6h7.961l.112 -5c0 -3 -1.09 -5.983 -4 -7c-1.94 -.678 -2.94 -1.011 -3 -1\" />","meteor":"<path d=\"M21 3l-5 9h5l-6.891 7.086a6.5 6.5 0 1 1 -8.855 -9.506l7.746 -6.58l-1 5l9 -5\" /> <path d=\"M7 14.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0\" />","brain":"<path d=\"M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8\" /> <path d=\"M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8\" /> <path d=\"M17.5 16a3.5 3.5 0 0 0 0 -7h-.5\" /> <path d=\"M19 9.3v-2.8a3.5 3.5 0 0 0 -7 0\" /> <path d=\"M6.5 16a3.5 3.5 0 0 1 0 -7h.5\" /> <path d=\"M5 9.3v-2.8a3.5 3.5 0 0 1 7 0v10\" />","sparkles":"<path d=\"M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6\" />","infinity":"<path d=\"M9.828 9.172a4 4 0 1 0 0 5.656a10 10 0 0 0 2.172 -2.828a10 10 0 0 1 2.172 -2.828a4 4 0 1 1 0 5.656a10 10 0 0 1 -2.172 -2.828a10 10 0 0 0 -2.172 -2.828\" />"};
const gzIco = (n, px = 18, color = "currentColor") => `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GZ_PICONS[n] || ""}</svg>`;
// A profile picture: the icon in its frame (frame: none/silver/ocean/gold/neon/fire/rainbow)
function gzAvatar(picon, frame, px = 40, fallback = "?") {
    const inner = picon && GZ_PICONS[picon] ? gzIco(picon, Math.round(px * 0.55)) : `<b>${escapeHtmlText(String(fallback || "?")[0].toUpperCase())}</b>`;
    return `<span class="gz-pav fr-${/^[a-z]+$/.test(frame || "") ? frame : "none"}" style="--s:${px}px">${inner}</span>`;
}
// A call to Gamble Zone on the GN 2.0 Server, signed in as this account
async function gzApi(method, route, body) {
    if (typeof cloudUser === "undefined" || !cloudUser) throw new Error("Sign in first.");
    const r = await fetch(GZ_API + route, { method: method.toUpperCase(), headers: { Authorization: "Bearer " + await cloudUser.getIdToken(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (d && d.me && typeof d.me.bal === "number") gzShowBalance(Math.floor(d.me.bal));
    if (!r.ok) throw new Error(d.error || "The GN 2.0 Server didn't answer (" + r.status + ").");
    return d;
}
let gzBal = null;
function gzShowBalance(n) {
    gzBal = typeof n === "number" ? n : gzBal;
    const b = document.getElementById("tokenButton");
    if (!b) return;
    const on = typeof cloudUser !== "undefined" && cloudUser && typeof gzBal === "number";
    b.hidden = !on;
    if (!on) return;
    const t = gzBal >= 1e9 ? (gzBal / 1e9).toFixed(gzBal >= 1e10 ? 0 : 1) + "B" : gzBal >= 1e6 ? (gzBal / 1e6).toFixed(gzBal >= 1e7 ? 0 : 1) + "M" : gzBal >= 1e4 ? Math.floor(gzBal / 1e3) + "K" : gzBal.toLocaleString();
    b.querySelector(".tok-n").textContent = t;
    b.title = `${gzBal.toLocaleString()} tokens. Open the shop`;
}
// Ask the server for the balance (and what's unlocked) now and when the page comes back into view
(function gzBalanceLoop() {
    let last = 0, uid = "";
    const tick = async () => {
        const u = typeof cloudUser !== "undefined" ? cloudUser : null;
        if (!u) { if (uid) { uid = ""; gzBal = null; gzShowBalance(); } return; }
        if (u.uid === uid && Date.now() - last < 60000) return;
        uid = u.uid; last = Date.now();
        const d = await gzRefresh();
        if (d && typeof d.bal === "number") gzShowBalance(Math.floor(d.bal));
    };
    setInterval(() => { if (!document.hidden) tick(); }, 5000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = 0; tick(); } });
})();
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
        // Click a name: their profile card (js/gz-shop.js)
        el.classList.add("gz-name");
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.title = "See " + (el.textContent || "their") + "'s profile";
        const open = e => { e.preventDefault(); e.stopPropagation(); openProfileCard(el.dataset.gzUid, el.textContent); };
        el.addEventListener("click", open);
        el.addEventListener("keydown", e => { if (e.key === "Enter") open(e); });
        const f = flair.get(el.dataset.gzUid);
        if (!f) continue;
        if (f.picon && GZ_PICONS[f.picon]) el.insertAdjacentHTML("beforebegin", gzAvatar(f.picon, f.frame, 20));
        if (f.namecolor === "rainbow") el.classList.add("gz-rainbow-name");
        else if (/^#[0-9a-f]{3,8}$/i.test(f.namecolor || "")) el.style.color = f.namecolor;
        if (f.glow) el.classList.add("gz-glow");
        const after = [];
        if (f.vip) { const v = Object.assign(document.createElement("span"), { className: "gz-vip", title: "VIP (Gamble Zone)" }); v.innerHTML = gnIcon("crown"); after.push(v); }
        if (f.title) after.push(Object.assign(document.createElement("span"), { className: "gz-title", textContent: f.title }));
        el.after(...after);
    }
}


// ── Earning tokens (server/casino.js "Earning tokens without gambling") ──────
// The server decides and pays; these only tell it when something happened.
async function gzEarnPost(route, body) {
    if (typeof cloudUser === "undefined" || !cloudUser || cloudUser.isAnonymous) return 0;
    try {
        const r = await fetch(GZ_API + route, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await cloudUser.getIdToken() }, body: JSON.stringify(body || {}) });
        if (!r.ok) return 0;
        const d = await r.json();
        return Number(d && d.got) || 0;
    } catch { return 0; }
}
const gzFmt = n => Math.floor(n).toLocaleString();
// First time playing a game added in the last 2 weeks
async function gzEarnTried(id, name) {
    const got = await gzEarnPost("earn/tried", { id: String(id), name: String(name || "").slice(0, 60) });
    if (got && typeof notify === "function") notify(`+${gzFmt(got)} tokens for trying a new game.`, { type: "success", duration: 5000 });
}
// A "Report a problem" bug report of mine that was marked Fixed
async function gzEarnBug(id) { return gzEarnPost("earn/bug", { id: String(id) }); }
// Tokens the server paid on its own (a fixed game report, a Poly Track place): a pop-up
let gzNewsAt = 0;
async function gzEarnNews() {
    if (document.hidden || Date.now() - gzNewsAt < 5 * 60000) return;
    gzNewsAt = Date.now();
    const d = await gzRefresh();
    const list = d && Array.isArray(d.earned) ? d.earned : [];
    if (!list.length) return;
    const total = list.reduce((a, n) => a + (Number(n.a) || 0), 0);
    if (typeof notify === "function") notify(list.length === 1 ? `+${gzFmt(total)} tokens: ${list[0].note}.` : `+${gzFmt(total)} tokens: ${list.map(n => n.note).join("; ")}.`, { type: "success", duration: 9000 });
    gzEarnPost("earn/seen", {});
}
setInterval(() => { if (typeof cloudUser !== "undefined" && cloudUser && !cloudUser.isAnonymous) gzEarnNews(); }, 60000);
// Poly Track keeps its own player key in this browser (the game runs in a frame of
// this page, so it shares localStorage): tell the server whose it is, so verified
// leaderboard places can pay this account.
let gzPtLinked = "";
async function gzLinkPolyTrack() {
    if (typeof cloudUser === "undefined" || !cloudUser || cloudUser.isAnonymous) return;
    const tokens = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!/^polytrack_v\d+_user_\d+$/.test(k || "")) continue;
            const p = JSON.parse(localStorage.getItem(k) || "null");
            if (p && typeof p.token === "string" && p.token && p.token.length <= 200) tokens.push(p.token);
        }
    } catch {}
    const key = cloudUser.uid + "|" + tokens.join(",");
    if (!tokens.length || key === gzPtLinked) return;
    try {
        const r = await fetch(HOME_SERVER + "/api/polytrack/link", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await cloudUser.getIdToken() }, body: JSON.stringify({ tokens: tokens.slice(0, 6) }) });
        if (r.ok) gzPtLinked = key;
    } catch {}
}
