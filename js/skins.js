// ═════════════════════════════════════════════════════════════════════════════
// Site styles ("skins"): change how the whole site looks, not just its colors:
// fonts, corners, borders, buttons, cards and the header. The look itself is in
// css/skins/<key>.css. Saved on this device. 3D is the main look; Flat (key
// "default") is the original look, plain styles.css with no skin file.
// ═════════════════════════════════════════════════════════════════════════════
const SITE_SKINS = {
    cube:     { label: "3D",             note: "The GN 2.0 look: chunky 3D buttons you press down, cards that lean toward the mouse, a grid floor and a dice that rolls (uses your colors, light/dark mode and scenes)" },
    glass:    { label: "Glass",          note: "Frosted see-through panels" },
    hub:      { label: "Game hub",       note: "A game launcher's dashboard: a menu down the left, panels with glowing edges and a status bar (always dark, glows in your color)" },
    default:  { label: "Flat",           note: "The original GN 2.0 look, before 3D: flat and simple (uses your colors, light/dark mode and scenes)" },
    terminal: { label: "Hacker terminal", note: "Green text on black, like a computer terminal" },
    desktop:  { label: "Retro desktop",  note: "Gray 90s computer windows and buttons" },
    bold:     { label: "Bold",           note: "Thick black outlines and bright blocks" },
    paper:    { label: "Notebook",       note: "Lined paper, sticky notes and photos" },
    pixel:    { label: "Pixel",          note: "Chunky 8-bit game style" },
    comic:    { label: "Comic book",     note: "Halftone dots and speech bubbles" },
    chalk:    { label: "Chalkboard",     note: "Chalk writing on a green classroom board" },
    blueprint:{ label: "Blueprint",      note: "White lines on blue drafting paper" },
    aero:     { label: "Frutiger Aero",  note: "Blue sky, green hills, bubbles and glossy glass" },
    neon:     { label: "Neon sign",      note: "Glowing tubes on a dark brick wall" },
    lcd:      { label: "Handheld",       note: "A 4-shade green handheld game screen" },
    dock:     { label: "Dock",           note: "Dark desktop with a dock of buttons and a clock along the bottom" },
    hud:      { label: "Sci-fi HUD",     note: "A spaceship console with glowing cyan panels" },
    candy:    { label: "Candy",          note: "Pastel sprinkles and squishy jelly buttons" },
    quest:    { label: "Fantasy quest",  note: "Parchment cards in gold frames on a stone wall" },
    web99:    { label: "Web 1999",       note: "An old-school starry homepage with a rainbow logo" },
    sheet:    { label: "Spreadsheet",    note: "Looks like a work spreadsheet" },
    fresh:    { label: "Fresh",          note: "Clean and calm: white and cool gray, teal buttons, bold headings (follows light/dark mode)" },
    minimal:  { label: "Minimalist",     note: "Clean and spacious, just covers and names (uses your color theme and light/dark mode)" },
    semiflat: { label: "Semi-Flat",      note: "Friendly flat colors and soft shadows (uses your color theme and light/dark mode)" },
    neu:      { label: "Neumorphism",    note: "Soft buttons and cards that look pressed out of the page" },
    cyber:    { label: "Cyberpunk",      note: "Hazard yellow, hot pink and cyan with angled cuts" },
    cards:    { label: "Trading cards",  note: "Games as collectible cards; the frame shows how often it's played (common to legendary)" },
    vhs:      { label: "VHS shelf",      note: "Games as tapes on wooden shelves; point at one to slide it out" },
    denim:    { label: "Patches on denim", note: "Games as stitched-on patches on a jeans background" },
    aqua:     { label: "Aquarium",       note: "Fish, jellyfish, light rays and bubbles drift behind glass cards" },
    arcade:   { label: "Arcade",         note: "Every game is a glowing arcade cabinet with a CRT screen and joystick" },
    popup:    { label: "Pop-up book",    note: "An open storybook; games fold up off the page as you scroll to them" },
    vend:     { label: "Vending machine", note: "Games on coils behind glass, each with a slot number and a price" },
    museum:   { label: "Art museum",     note: "Games hang in frames under spotlights, with a placard" },
    receipt:  { label: "Receipt",        note: "The page is a long store receipt and games are line items" },
    metro:    { label: "Subway map",     note: "Games are stations along colored train lines" }
};
const SKIN_KEY = "gnmath-site-skin";
const SKINS_WITH_SCENES = new Set(["default", "glass", "cube"]);
// 3D is the main look. "default" is the old flat look's key, which everyone on it had
// saved (or nothing at all), so those visitors (and new ones) get 3D, with the colors
// they already use. Picking Flat on purpose saves "classic" instead, so it sticks.
// Everyone on another style keeps it.
const SKIN_MAIN = "cube";
function getSiteSkin() {
    let v = null;
    try { v = localStorage.getItem(SKIN_KEY); } catch {}
    if (!v || v === "default") return SKIN_MAIN;
    if (v === "classic") return "default";
    return SITE_SKINS[v] ? v : SKIN_MAIN;
}
// Each style's look is in css/skins/<key>.css, loaded the first time it's used
const SKIN_CSS_V = window.GN_SKIN_CSS || {};
function skinCssReady(skin) {
    if (skin === "default" || !SITE_SKINS[skin]) return true;
    const link = document.getElementById("skin-css-" + skin);
    return !!(link && (link.sheet || link.dataset.loaded));
}
function ensureSkinCss(skin, done) {
    if (skinCssReady(skin)) { if (done) done(); return; }
    let link = document.getElementById("skin-css-" + skin);
    if (!link) {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.id = "skin-css-" + skin;
        link.href = "css/skins/" + skin + ".css" + (SKIN_CSS_V[skin] ? "?v=" + SKIN_CSS_V[skin] : "");
        document.head.appendChild(link);
    }
    if (!done) return;
    let called = false;
    const finish = () => { if (called) return; called = true; link.dataset.loaded = "1"; done(); };
    link.addEventListener("load", finish, { once: true });
    link.addEventListener("error", finish, { once: true });
    setTimeout(finish, 5000);   // slow network: switch anyway
}
let pendingSkin = null;
function applySiteSkin(skin = getSiteSkin()) {
    if (!skinCssReady(skin)) {
        // keep the current look until the new style's file has loaded, then switch
        pendingSkin = skin;
        ensureSkinCss(skin, () => { if (pendingSkin === skin) applySiteSkin(skin); });
        return;
    }
    pendingSkin = null;
    const b = document.body;
    if (!b) return;
    Object.keys(SITE_SKINS).forEach(k => b.classList.remove("st-" + k));
    if (skin !== "default") b.classList.add("st-" + skin);
    // Only 3D, Flat and Glass draw scenes; settings hides the scene pickers for the rest
    b.classList.toggle("skin-no-scenes", !SKINS_WITH_SCENES.has(skin));
    document.querySelectorAll("[data-skin]").forEach(el => el.classList.toggle("active", el.dataset.skin === skin));
    if (skin === "dock") buildDock();
    if (window.stAquaFx) window.stAquaFx();
    if (window.stPopupFx) window.stPopupFx();
    if (window.stCubeDice) window.stCubeDice();
    placeStatusLight();
}
// The Dock style shows the status light inside the dock, by the clock; other styles keep it in its corner
function placeStatusLight() {
    const light = document.getElementById("siteStatus");
    if (!light) return;
    const dock = document.getElementById("gnDock");
    const inDock = document.body.classList.contains("st-dock") && dock;
    if (inDock && light.parentElement !== dock) dock.insertBefore(light, dock.querySelector(".dock-clock"));
    else if (!inDock && light.parentElement !== document.body) document.body.appendChild(light);
}
// the status light is created by status.js, possibly after this runs
setInterval(placeStatusLight, 1500);

// ── Dock style: section buttons along the bottom. Each one presses the site's own
// button for that feature, so everything (sign-in, random options...) works the same.
function buildDock() {
    if (document.getElementById("gnDock")) return;
    const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const press = id => () => { const b = document.getElementById(id); if (b) b.click(); };
    const items = [
        { key: "games", label: "Games", d: '<rect x="2" y="7" width="20" height="11" rx="4"/><path d="M7 11v3M5.5 12.5h3M15.5 12h.01M18 13.5h.01"/>',
          act: () => window.scrollTo({ top: 0, behavior: "smooth" }) },
        { key: "search", label: "Search", d: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
          act: () => { window.scrollTo({ top: 0, behavior: "smooth" }); const s = document.getElementById("searchBar"); if (s) { s.readOnly = false; s.focus(); } } },
        { key: "yours", label: "Your games", d: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
          act: () => { const y = document.getElementById("yourGames"); if (y && !y.hidden) y.scrollIntoView({ behavior: "smooth", block: "start" }); else if (typeof notify === "function") notify("Games you play or star show up here."); } },
        { key: "random", label: "Random", d: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.2"/><circle cx="15.5" cy="15.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/>', act: press("randomGame") },
        { key: "finder", label: "Find a game", d: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>', act: press("finderButton") },
        { key: "account", label: "Account", d: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>', act: press("accountButton") },
        { key: "settings", label: "Settings", d: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', act: press("settings") }
    ];
    const dock = document.createElement("nav");
    dock.id = "gnDock";
    dock.setAttribute("aria-label", "Sections");
    dock.innerHTML = `<button type="button" class="dock-home" title="Back to the top" aria-label="Back to the top">gn</button><span class="dock-sep" aria-hidden="true"></span>
        <div class="dock-items">${items.map(it => `<button type="button" class="dock-item${it.key === "games" ? " active" : ""}" data-dock="${it.key}">${icon(it.d)}<span>${it.label}</span></button>`).join("")}</div>
        <div class="dock-clock" aria-hidden="true"><b></b><span></span></div>`;
    document.body.appendChild(dock);
    dock.querySelector(".dock-home").onclick = items[0].act;
    items.forEach(it => { dock.querySelector(`[data-dock="${it.key}"]`).onclick = it.act; });
    // Account only when the site's own account button is shown (accounts can be off)
    const syncAccount = () => {
        const a = document.getElementById("accountButton");
        dock.querySelector('[data-dock="account"]').hidden = !a || a.style.display === "none";
    };
    syncAccount();
    const ab = document.getElementById("accountButton");
    if (ab && typeof MutationObserver !== "undefined") new MutationObserver(syncAccount).observe(ab, { attributes: true, attributeFilter: ["style", "hidden"] });
    // Clock: the person's own time and date
    const clock = dock.querySelector(".dock-clock");
    const tick = () => {
        if (!document.body.classList.contains("st-dock") || document.hidden) return;
        const now = new Date();
        clock.querySelector("b").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        clock.querySelector("span").textContent = now.toLocaleDateString();
    };
    tick();
    setInterval(tick, 15000);
    placeStatusLight();
    document.addEventListener("visibilitychange", tick);
}

function setSiteSkin(skin) {
    if (!SITE_SKINS[skin]) skin = SKIN_MAIN;
    try { localStorage.setItem(SKIN_KEY, skin === "default" ? "classic" : skin); } catch {}
    const run = () => applySiteSkin(skin);
    const reduced = document.body.classList.contains("reduced-motion") || document.body.classList.contains("lite-fx") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    // load the style's file first, so the switch happens in one smooth step
    ensureSkinCss(skin, () => {
        if (getSiteSkin() !== skin) return;   // picked another one meanwhile
        if (typeof document.startViewTransition === "function" && !reduced) { const t = document.startViewTransition(run); t.ready.catch(() => {}); t.finished.catch(() => {}); } else run();
    });
    if (typeof syncScrollbarColors === "function") setTimeout(syncScrollbarColors, 400);
}
// Settings → Look: the style picker
function siteSkinPickerHtml() {
    const cur = getSiteSkin();
    return Object.entries(SITE_SKINS).map(([k, s]) =>
        `<button type="button" class="skin-pick skin-prev-${k}${k === cur ? " active" : ""}" data-skin="${k}" onclick="setSiteSkin('${k}')" onpointerenter="ensureSkinCss('${k}')" onfocus="ensureSkinCss('${k}')" title="${s.note}"><span class="skin-art" aria-hidden="true"><i></i><i></i><i></i></span><b>${s.label}</b></button>`).join("");
}
if (document.body) applySiteSkin(); else document.addEventListener("DOMContentLoaded", () => applySiteSkin());

// ── "How do you like 3D?" ────────────────────────────────────────────────────
// Shown once to the people who were moved to 3D automatically (index.html marks
// them on their first load: "moved"). Thumbs up or down, and a reminder they can
// switch back to Flat. The vote goes to the GN 2.0 Server (one per browser, no
// account); the owner sees the totals in the Owner Panel.
const POLL_3D_KEY = "gnmath-3d-poll";   // "moved" → show; "no" never; "done" answered/closed
function send3dVote(vote) {
    try {
        if (typeof HOME_SERVER === "undefined") return;
        const v = typeof homeVisitorId === "function" ? homeVisitorId() : "";
        const body = new Blob([JSON.stringify({ vote, v })], { type: "text/plain" });
        if (navigator.sendBeacon) navigator.sendBeacon(HOME_SERVER + "/api/style-vote", body);
        else fetch(HOME_SERVER + "/api/style-vote", { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
    } catch {}
}
function open3dLookSettings() {
    try { localStorage.setItem("gnmath-settings-tab", "look"); } catch {}
    const b = document.getElementById("settings");
    if (b) b.click();
}
function show3dPoll() {
    let state = null;
    try { state = localStorage.getItem(POLL_3D_KEY); } catch { return; }
    if (state !== "moved" || document.getElementById("poll3d")) return;
    // Already picked a style themselves (anything saved that isn't the old flat key): don't ask
    let saved = null;
    try { saved = localStorage.getItem(SKIN_KEY); } catch {}
    if (saved && saved !== "default") { try { localStorage.setItem(POLL_3D_KEY, "done"); } catch {} return; }
    // Never over a game or an open panel: try again in a bit
    const viewer = document.getElementById("zoneViewer"), pop = document.getElementById("popupOverlay");
    if ((viewer && viewer.style.display === "flex") || (pop && pop.style.display === "flex") || document.querySelector(".dialog-overlay") || document.hidden) {
        setTimeout(show3dPoll, 20000);
        return;
    }
    const done = () => { try { localStorage.setItem(POLL_3D_KEY, "done"); } catch {} };
    const ic = n => typeof gnIcon === "function" ? gnIcon(n) : "";
    const box = document.createElement("div");
    box.id = "poll3d";
    box.className = "poll3d";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-labelledby", "poll3dTitle");
    box.innerHTML = `<button type="button" class="poll3d-x" aria-label="Close">×</button>
        <b id="poll3dTitle">GN 2.0 got a new 3D look</b>
        <p>Your site was switched to it automatically. Do you like it?</p>
        <div class="poll3d-votes">
            <button type="button" class="poll3d-vote" data-vote="up" aria-label="I like it">${ic("thumbUp")}<span>Like it</span></button>
            <button type="button" class="poll3d-vote" data-vote="down" aria-label="I don't like it">${ic("thumbDown")}<span>Not really</span></button>
        </div>
        <p class="poll3d-note">Don't like it? You can change it back to the old look any time in Settings → Look → <b>Flat</b>.</p>`;
    document.body.appendChild(box);
    const close = () => { box.classList.add("poll3d-leaving"); setTimeout(() => box.remove(), 200); };
    box.querySelector(".poll3d-x").onclick = () => { done(); close(); };
    box.querySelectorAll(".poll3d-vote").forEach(btn => btn.onclick = () => {
        const vote = btn.dataset.vote;
        done();
        send3dVote(vote);
        if (vote === "up") {
            box.innerHTML = `<b>Thanks!</b><p>Glad you like it. If you ever want the old look, it's in Settings → Look → <b>Flat</b>.</p>`;
            setTimeout(close, 4500);
            return;
        }
        box.innerHTML = `<button type="button" class="poll3d-x" aria-label="Close">×</button>
            <b>Thanks for telling us</b>
            <p>Want the old look back? You can switch now, or any time later in Settings → Look.</p>
            <div class="poll3d-votes">
                <button type="button" class="poll3d-btn primary" data-act="flat">Switch back to Flat</button>
                <button type="button" class="poll3d-btn" data-act="pick">See all styles</button>
                <button type="button" class="poll3d-btn" data-act="keep">Keep 3D</button>
            </div>`;
        box.querySelector(".poll3d-x").onclick = close;
        box.querySelector('[data-act="flat"]').onclick = () => {
            send3dVote("back");
            setSiteSkin("default");
            close();
            if (typeof notify === "function") notify("Switched back to Flat. You can try 3D again in Settings → Look.", { type: "success" });
        };
        box.querySelector('[data-act="pick"]').onclick = () => { close(); open3dLookSettings(); };
        box.querySelector('[data-act="keep"]').onclick = close;
    });
}
setTimeout(show3dPoll, 6000);

// ── Fresh style: every color and the mark by the logo can be changed ─────────
// Saved on this device as { light: {...}, dark: {...}, mark }. Light and dark
// mode keep their own colors; the picker edits whichever mode is on now.
const FRESH_KEY = "gnmath-fresh";
const FRESH_COLORS = [
    ["mist",    "Page",       "#eef2f4", "#0f171d"],
    ["surface", "Panels",     "#ffffff", "#16212a"],
    ["ink",     "Text",       "#16202a", "#e6edf1"],
    ["slate",   "Quiet text", "#566370", "#93a3af"],
    ["line",    "Lines",      "#d8e0e5", "#24323d"],
    ["teal",    "Accent",     "#0e7c86", "#3bc1c9"],
    ["lemon",   "Highlight",  "#f2ce3b", "#f2ce3b"]
];
const FRESH_MARKS = [["tile", "Tile"], ["pad", "Controller"], ["pixel", "Invader"], ["heart", "Pixel heart"], ["star", "Star"], ["bolt", "Bolt"], ["dice", "Dice"], ["rocket", "Rocket"], ["none", "None"]];
// The marks' shapes: [viewBox, path, pixel art?]
const FRESH_MARK_SVG = {
    pad: ["1.5 5.5 21 12", "M7 6h10a5 5 0 0 1 5 5v2.5a4.5 4.5 0 0 1-8.1 2.7L13 15h-2l-.9 1.2A4.5 4.5 0 0 1 2 13.5V11a5 5 0 0 1 5-5Zm0 3v1.5H5.5v2H7V14h2v-1.5h1.5v-2H9V9H7Zm9.5 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm-2 2.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z"],
    pixel: ["0 0 11 8", "M2 0h1v1h1v1h3V1h1V0h1v1H8v1h1v1h1v3H9V4H8v2H7v1H6V6H5v1H4V6H3V4H2v2H1V3h1V2h1V1H2V0Zm1 3v1h1V3H3Zm4 0v1h1V3H7Z", true],
    heart: ["0 0 12 10", "M1 0h3v1h1v1h2V1h1V0h3v1h1v4h-1v1h-1v1h-1v1h-1v1H7v1H5v-1H4v-1H3v-1H2V6H1V5H0V1h1V0Z", true],
    star: ["0 0 24 24", "m12 2 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2l-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8L12 2Z"],
    bolt: ["0 0 24 24", "M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.5L13.5 2Z"],
    dice: ["0 0 24 24", "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm2.5 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-3.5 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"],
    rocket: ["0 0 24 24", "M12 1.5c3.4 2.4 5 6 5 10.2 0 1.1-.1 2.1-.4 3.1l2.9 3.4-3.7.9-1.3 2.4h-5l-1.3-2.4-3.7-.9 2.9-3.4c-.3-1-.4-2-.4-3.1 0-4.2 1.6-7.8 5-10.2Zm0 6.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"]
};
// Draws the picked mark in the accent color (an image, not a mask, so it stays sharp)
function paintFreshMark() {
    const b = document.body;
    if (!b) return;
    const def = FRESH_MARK_SVG[getFresh().mark];
    if (!def) { b.style.removeProperty("--fr-mark-img"); return; }
    const color = (getComputedStyle(b).getPropertyValue("--fr-teal") || "").trim() || "#0e7c86";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${def[0]}"${def[2] ? ' shape-rendering="crispEdges"' : ""}><path fill="${color}" fill-rule="evenodd" d="${def[1]}"/></svg>`;
    b.style.setProperty("--fr-mark-img", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
function getFresh() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem(FRESH_KEY) || "{}") || {}; } catch {}
    const hex = x => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
    const clean = o => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([k, x]) => FRESH_COLORS.some(c => c[0] === k) && hex(x)));
    return { light: clean(v.light), dark: clean(v.dark), mark: FRESH_MARKS.some(m => m[0] === v.mark) ? v.mark : "tile" };
}
function saveFresh(v) { try { localStorage.setItem(FRESH_KEY, JSON.stringify(v)); } catch {} applyFresh(); }
function freshMode() { return document.body && document.body.classList.contains("dark-mode") ? "dark" : "light"; }
// Black or white, whichever reads better on a color
function freshTextOn(hex) {
    const n = parseInt(hex.slice(1), 16), ch = [n >> 16, (n >> 8) & 255, n & 255].map(c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
    const L = .2126 * ch[0] + .7152 * ch[1] + .0722 * ch[2];
    return (1.05 / (L + .05)) >= ((L + .05) / .05) ? "#ffffff" : "#111111";
}
function applyFresh() {
    const v = getFresh();
    if (document.body) document.body.setAttribute("data-fresh-mark", v.mark);
    let el = document.getElementById("fresh-custom");
    const block = (mode, sel) => {
        const c = v[mode], i = mode === "dark" ? 3 : 2;
        const val = k => c[k] || FRESH_COLORS.find(x => x[0] === k)[i];
        const props = Object.entries(c).map(([k, x]) => `--fr-${k}: ${x};`);
        // Text on the accent, the highlight and dark buttons stays readable whatever was picked
        if (c.teal) props.push(`--fr-on-teal: ${freshTextOn(val("teal"))};`);
        if (c.lemon) props.push(`--fr-on-lemon: ${freshTextOn(val("lemon"))};`);
        if (c.ink || c.mist) props.push(`--fr-on-ink: ${freshTextOn(val("ink"))};`);
        return props.length ? `${sel} { ${props.join(" ")} }` : "";
    };
    const css = [block("light", "body.st-fresh.st-fresh:not(.dark-mode):not(#z)"), block("dark", "body.st-fresh.st-fresh.dark-mode:not(#z)")].join("\n");
    if (!css.trim()) { if (el) el.remove(); paintFreshMark(); return; }
    if (!el) { el = document.createElement("style"); el.id = "fresh-custom"; }
    el.textContent = css;
    document.head.appendChild(el);   // last, so it wins over the style's own colors
    paintFreshMark();
}
function setFreshColor(key, hex) {
    const v = getFresh(), m = freshMode();
    if (/^#[0-9a-f]{6}$/i.test(hex)) v[m][key] = hex.toLowerCase();
    saveFresh(v);
}
function setFreshMark(mark) {
    const v = getFresh(); v.mark = mark; saveFresh(v);
    document.querySelectorAll("[data-fresh-mark-pick]").forEach(b => b.classList.toggle("active", b.dataset.freshMarkPick === mark));
}
function resetFreshColors() {
    const v = getFresh(); v[freshMode()] = {}; saveFresh(v);
    refreshFreshOptions();
}
function refreshFreshOptions() {
    const box = document.getElementById("fresh-options");
    if (box) box.outerHTML = freshOptionsHtml();
}
// Settings → Site style: shown only while Fresh is on (CSS hides it otherwise)
function freshOptionsHtml() {
    const v = getFresh(), m = freshMode(), i = m === "dark" ? 3 : 2;
    return `<div id="fresh-options" class="fresh-options">
        <div class="set-text"><span class="set-label">Fresh colors (${m} mode)</span><small>Pick any color. Light and dark mode each keep their own; switch modes to change the other one.</small></div>
        <div class="fresh-colors">${FRESH_COLORS.map(([k, label, ...def]) => `<label class="fresh-color"><input type="color" value="${v[m][k] || def[i - 2]}" oninput="setFreshColor('${k}', this.value)"><span>${label}</span></label>`).join("")}</div>
        <button type="button" class="settings-button set-secondary" onclick="resetFreshColors()">Reset ${m} colors</button>
        <div class="set-text" style="margin-top:.9rem"><span class="set-label">Mark next to the logo</span></div>
        <div class="fresh-marks">${FRESH_MARKS.map(([k, label]) => `<button type="button" class="theme-button fresh-mark-pick${k === v.mark ? " active" : ""}" data-fresh-mark-pick="${k}" onclick="setFreshMark('${k}')">${label}</button>`).join("")}</div>
    </div>`;
}
if (document.body) applyFresh(); else document.addEventListener("DOMContentLoaded", applyFresh);
// Light/dark switch: the picker shows the other mode's colors
if (typeof MutationObserver !== "undefined") {
    const watch = () => new MutationObserver(() => {
        paintFreshMark();
        const box = document.getElementById("fresh-options");
        if (box && !box.textContent.includes(`(${freshMode()} mode)`)) refreshFreshOptions();
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    if (document.body) watch(); else document.addEventListener("DOMContentLoaded", watch);
}

// Trading cards: the holo foil and a slight tilt follow the pointer (no tilt with reduced motion)
(function () {
    let last = null;
    const reset = c => { if (c) { c.style.removeProperty("--rx"); c.style.removeProperty("--ry"); c.style.removeProperty("--mx"); c.style.removeProperty("--my"); } };
    document.addEventListener("pointermove", e => {
        if (!document.body.classList.contains("st-cards")) return;
        const card = e.target.closest && e.target.closest(".zone-item");
        if (card !== last) { reset(last); last = card; }
        if (!card) return;
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        card.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
        card.style.setProperty("--my", (y * 100).toFixed(1) + "%");
        const still = document.body.classList.contains("reduced-motion") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
        if (!still) { card.style.setProperty("--rx", ((x - .5) * 14).toFixed(1) + "deg"); card.style.setProperty("--ry", ((.5 - y) * 14).toFixed(1) + "deg"); }
    }, { passive: true });
    document.addEventListener("pointerleave", () => { reset(last); last = null; });
})();

// Aquarium: fish, jellyfish, bubbles and seaweed drawn on a canvas behind the page (the light rays are CSS).
// Runs only while the Aquarium style is on, stops while a game is open or the tab is hidden,
// and draws one still frame with reduced motion.
(function () {
    let cv = null, cx = null, raf = 0, W = 0, H = 0, last = 0, lastScroll = 0, fish = [], jellies = [], bubbles = [], weeds = [];
    const on = () => document.body.classList.contains("st-aqua");
    const still = () => document.body.classList.contains("reduced-motion") || document.body.classList.contains("lite-fx") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const gameOpen = () => { const v = document.getElementById("zoneViewer"); return !!v && getComputedStyle(v).display !== "none"; };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const PALETTES = [["#ff8a3d", "#ffb36b", true], ["#4fc3f7", "#0277bd"], ["#ffe14d", "#f9a825"], ["#f472b6", "#be185d"], ["#7ef0d0", "#14a38b"], ["#a78bfa", "#6d28d9"], ["#ff8a3d", "#ffb36b", true]];
    function newFish(anywhere) {
        const depth = rnd(.35, 1), dir = Math.random() < .5 ? 1 : -1, size = 10 + depth * 26, p = PALETTES[Math.floor(Math.random() * PALETTES.length)];
        return { x: anywhere ? rnd(0, W) : (dir > 0 ? -60 : W + 60), y: rnd(H * .12, H * .88), dir, size, depth, speed: (18 + size * 1.6) * rnd(.7, 1.2),
            c1: p[0], c2: p[1], stripes: !!p[2], phase: rnd(0, 6.28), wob: rnd(.4, 1.2) };
    }
    function seed() {
        const n = Math.round(Math.max(6, Math.min(16, W / 95)));
        fish = Array.from({ length: n }, () => newFish(true)).sort((a, b) => a.depth - b.depth);
        jellies = Array.from({ length: W < 700 ? 1 : 3 }, (_, i) => ({ x: rnd(W * .1, W * .9), y: rnd(H * .2, H * .9), r: rnd(16, 30), phase: rnd(0, 6.28), hue: [320, 280, 195][i % 3] }));
        bubbles = Array.from({ length: Math.round(W / 60) }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 4.5), v: rnd(20, 55), ph: rnd(0, 6.28) }));
        weeds = Array.from({ length: Math.round(W / 70) }, (_, i) => ({ x: (i + rnd(.1, .9)) * 70, h: rnd(60, 170), w: rnd(5, 9), ph: rnd(0, 6.28), c: Math.random() < .5 ? "#1f8a52" : "#2fa866" }));
    }
    function resize() {
        if (!cv) return;
        W = innerWidth; H = innerHeight;
        // drawn at half resolution and stretched to fit: a quarter of the pixels, and soft-edged fish don't mind
        cv.width = Math.ceil(W * .5); cv.height = Math.ceil(H * .5); cx.setTransform(.5, 0, 0, .5, 0, 0); seed();
        if (!raf) draw(performance.now() / 1000);
    }
    function drawFish(f, t) {
        const s = f.size, sw = Math.sin(t * 9 * f.wob + f.phase);
        cx.save();
        cx.translate(f.x, f.y + Math.sin(t * 1.3 + f.phase) * 6);
        cx.scale(f.dir, 1);
        cx.globalAlpha = .35 + f.depth * .65;
        // tail
        cx.fillStyle = f.c2;
        cx.beginPath(); cx.moveTo(-s * .8, 0); cx.lineTo(-s * 1.45, -s * .5 + sw * s * .15); cx.lineTo(-s * 1.3, sw * s * .1); cx.lineTo(-s * 1.45, s * .5 + sw * s * .15); cx.closePath(); cx.fill();
        // top fin
        cx.beginPath(); cx.moveTo(-s * .3, -s * .42); cx.quadraticCurveTo(s * .05, -s * .9, s * .35, -s * .38); cx.closePath(); cx.fill();
        // body
        if (!f.grad) { f.grad = cx.createLinearGradient(0, -s * .5, 0, s * .5); f.grad.addColorStop(0, f.c1); f.grad.addColorStop(1, f.c2); }
        cx.fillStyle = f.grad; cx.beginPath(); cx.ellipse(0, 0, s, s * .52, 0, 0, Math.PI * 2); cx.fill();
        if (f.stripes) {
            cx.save(); cx.clip(); cx.fillStyle = "rgba(255,255,255,.92)";
            cx.fillRect(s * .25, -s, s * .22, s * 2); cx.fillRect(-s * .4, -s, s * .2, s * 2);
            cx.restore();
        }
        // belly shine and eye
        cx.fillStyle = "rgba(255,255,255,.25)"; cx.beginPath(); cx.ellipse(s * .1, -s * .2, s * .55, s * .14, 0, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(s * .58, -s * .1, s * .13, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = "#0b1b2b"; cx.beginPath(); cx.arc(s * .62, -s * .1, s * .07, 0, Math.PI * 2); cx.fill();
        cx.restore();
    }
    function drawJelly(j, t) {
        const pulse = (Math.sin(t * 1.6 + j.phase) + 1) / 2, r = j.r, y = j.y;
        cx.save(); cx.translate(j.x, y); cx.scale(1 + pulse * .12, 1 - pulse * .08);
        if (!j.g) {
            j.g = cx.createRadialGradient(0, -r * .2, r * .1, 0, 0, r * 1.2);
            j.g.addColorStop(0, `hsla(${j.hue},100%,85%,.75)`); j.g.addColorStop(1, `hsla(${j.hue},100%,65%,.08)`);
            // soft glow (a gradient; canvas shadows are slow)
            j.glow = cx.createRadialGradient(0, 0, r * .3, 0, 0, r * 1.9);
            j.glow.addColorStop(0, `hsla(${j.hue},100%,70%,.28)`); j.glow.addColorStop(1, `hsla(${j.hue},100%,70%,0)`);
        }
        cx.fillStyle = j.glow; cx.fillRect(-r * 1.9, -r * 1.9, r * 3.8, r * 3.8);
        cx.fillStyle = j.g; cx.beginPath(); cx.ellipse(0, 0, r, r * .7, 0, Math.PI, 0); cx.quadraticCurveTo(r * .5, r * .18, 0, r * .12); cx.quadraticCurveTo(-r * .5, r * .18, -r, 0); cx.fill();
        cx.strokeStyle = `hsla(${j.hue},100%,80%,.45)`; cx.lineWidth = 1.5;
        for (let k = -2; k <= 2; k++) {
            cx.beginPath(); cx.moveTo(k * r * .3, r * .1);
            for (let s = 1; s <= 6; s++) cx.lineTo(k * r * .3 + Math.sin(t * 2 + s * .8 + k + j.phase) * 4, r * .1 + s * r * .28);
            cx.stroke();
        }
        cx.restore();
    }
    function draw(t) {
        cx.clearRect(0, 0, W, H);
        // seaweed swaying along the bottom
        weeds.forEach(w => {
            cx.strokeStyle = w.c; cx.lineWidth = w.w; cx.lineCap = "round";
            cx.beginPath(); cx.moveTo(w.x, H + 4);
            const sway = Math.sin(t * .9 + w.ph) * 18;
            cx.bezierCurveTo(w.x - 14 + sway * .3, H - w.h * .35, w.x + 14 + sway * .7, H - w.h * .7, w.x + sway, H - w.h);
            cx.stroke();
        });
        jellies.forEach(j => drawJelly(j, t));
        fish.forEach(f => drawFish(f, t));
        // bubbles
        bubbles.forEach(b => {
            const x = b.x + Math.sin(t * 2 + b.ph) * 4;
            cx.strokeStyle = "rgba(220,250,255,.55)"; cx.lineWidth = 1; cx.beginPath(); cx.arc(x, b.y, b.r, 0, Math.PI * 2); cx.stroke();
            cx.fillStyle = "rgba(255,255,255,.6)"; cx.beginPath(); cx.arc(x - b.r * .35, b.y - b.r * .35, b.r * .3, 0, Math.PI * 2); cx.fill();
        });
    }
    function step(dt, t) {
        fish.forEach((f, i) => {
            f.x += f.dir * f.speed * dt * (.5 + f.depth * .5);
            if (f.x < -90 || f.x > W + 90) fish[i] = newFish(false);
        });
        fish.sort((a, b) => a.depth - b.depth);
        jellies.forEach(j => { j.y -= (Math.sin(t * 1.6 + j.phase) + 1.1) * 6 * dt; if (j.y < -60) { j.y = H + 60; j.x = rnd(W * .1, W * .9); } });
        bubbles.forEach(b => { b.y -= b.v * dt; if (b.y < -10) { b.y = H + 10; b.x = rnd(0, W); } });
    }
    function frame(ms) {
        raf = 0;
        if (!on() || !cv) return;
        const t = ms / 1000, dt = Math.min(.05, last ? t - last : 0); last = t;
        if (document.hidden || gameOpen()) { last = 0; setTimeout(() => { if (!raf) raf = requestAnimationFrame(frame); }, 600); return; }
        // while you scroll, the page gets the computer's full attention; the fish catch up after
        if (ms - lastScroll > 180) { step(dt, t); draw(t); } else last = 0;
        // about 24 frames a second is plenty for drifting fish, and the gaps leave
        // the browser time for everything else (like building more game cards)
        if (!still()) { raf = -1; setTimeout(() => { if (raf === -1) raf = requestAnimationFrame(frame); }, 38); }
    }
    window.stAquaFx = function () {
        if (!on()) { if (raf > 0) cancelAnimationFrame(raf); raf = 0; return; }
        if (!cv) {
            cv = document.createElement("canvas"); cv.id = "stFx"; cv.setAttribute("aria-hidden", "true");
            document.body.prepend(cv); cx = cv.getContext("2d"); addEventListener("resize", resize); resize();
        }
        if (still()) { draw(performance.now() / 1000); return; }
        if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
    };
    document.addEventListener("visibilitychange", () => { if (!document.hidden) window.stAquaFx(); });
    addEventListener("scroll", () => { if (raf) lastScroll = performance.now(); }, { passive: true });
    window.stAquaFx();
})();

// Pop-up book: each card folds up the first time it scrolls into view. One shared
// watcher that lets go of each card once it has popped up (much lighter than a
// scroll-linked animation on every card).
(function () {
    let io = null, mo = null;
    const on = () => document.body.classList.contains("st-popup");
    const still = () => document.body.classList.contains("reduced-motion") || document.body.classList.contains("lite-fx") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const AREAS = "#container, .shelf";
    function watch(root) {
        (root || document).querySelectorAll(":is(#container, .shelf) > .zone-item:not(.pu-in):not(.pu-watch)").forEach(c => { c.classList.add("pu-watch"); io.observe(c); });
    }
    function stop() {
        if (io) io.disconnect(); if (mo) mo.disconnect(); io = mo = null;
        document.body.classList.remove("pu-ready");
        document.querySelectorAll(".zone-item.pu-watch, .zone-item.pu-in").forEach(c => { c.classList.remove("pu-watch", "pu-in"); c.style.removeProperty("--pu-delay"); });
    }
    window.stPopupFx = function () {
        if (!on() || still() || !("IntersectionObserver" in window)) { stop(); return; }
        if (io) return;
        io = new IntersectionObserver(entries => {
            // cards that arrive together pop up one after another, left to right
            const hits = entries.filter(e => e.isIntersecting).sort((a, b) => (a.boundingClientRect.top - b.boundingClientRect.top) || (a.boundingClientRect.left - b.boundingClientRect.left));
            hits.forEach((e, i) => { const c = e.target; c.style.setProperty("--pu-delay", Math.min(i, 10) * 55 + "ms"); c.classList.add("pu-in"); c.classList.remove("pu-watch"); io.unobserve(c); });
        }, { rootMargin: "0px 0px -6% 0px" });
        document.body.classList.add("pu-ready");
        watch();
        // new cards arrive as you scroll, search or switch tabs
        mo = new MutationObserver(muts => { if (muts.some(m => m.addedNodes.length)) watch(); });
        document.querySelectorAll(AREAS).forEach(el => mo.observe(el, { childList: true }));
    };
    window.stPopupFx();
})();

// 3D: the dice buttons get a real 3D cube, which rolls before the random game opens.
// The cube is 6 small faces turned with CSS 3D transforms (css/skins/cube.css); it is
// only shown in the 3D style. It starts on 1 on a new visit, then every dice on the
// page keeps the face it last landed on and rolls on from there. With reduced motion the
// game opens at once, no roll.
(function () {
    const on = () => document.body.classList.contains("st-cube");
    const still = () => document.body.classList.contains("reduced-motion") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    // How the cube turns to show each face to the front: [around x, around y]
    const FACES = [[0, 0], [0, -90], [-90, 0], [90, 0], [0, 90], [0, 180]];
    const TILT = "rotateX(-24deg) rotateY(34deg)";
    // Where the dice is now, shared by the header dice and the game viewer's dice. It's
    // kept for this tab (sessionStorage), so a reload or a game that reopens keeps the
    // face, while a new visit starts on 1 again.
    const KEY = "gnmath-dice-face";
    const pos = { face: 0, rx: 0, ry: 0 };
    try {
        const f = parseInt(sessionStorage.getItem(KEY), 10);
        if (f >= 0 && f < FACES.length) { pos.face = f; [pos.rx, pos.ry] = FACES[f]; }
    } catch (e) {}
    const keep = () => { try { sessionStorage.setItem(KEY, String(pos.face)); } catch (e) {} };
    const pose = () => `${TILT} rotateX(${pos.rx}deg) rotateY(${pos.ry}deg)`;
    let rolling = false, pressed = null, pressedAt = 0;
    const buttons = () => document.querySelectorAll('#randomGame, .zone-controls [data-random], .zone-controls button[onclick="openRandomZone()"]');
    // Put a cube on its current face at once, with no tumble
    function snap(cube) {
        cube.style.transition = "none";
        cube.style.transform = pose();
        void cube.offsetWidth;
        cube.style.transition = "";
    }
    function addDice() {
        buttons().forEach(btn => {
            if (btn.querySelector(".dice3d")) return;
            if (btn.id !== "randomGame") btn.dataset.random = "1";
            const d = document.createElement("span");
            d.className = "dice3d";
            d.setAttribute("aria-hidden", "true");
            d.innerHTML = '<span class="d3"><i></i><i></i><i></i><i></i><i></i><i></i></span>';
            // Its face is set before it's on the page, so there's nothing to animate (snap
            // makes the browser lay out the whole page)
            d.firstChild.style.transform = pose();
            btn.appendChild(d);
        });
    }
    window.stCubeDice = function () { if (on()) addDice(); };
    // Remember which dice button was pressed (a hold for options never reaches the roll)
    document.addEventListener("click", e => {
        const b = e.target.closest && e.target.closest("#randomGame, .zone-controls [data-random]");
        if (b) { pressed = b; pressedAt = Date.now(); }
    }, true);
    // The roll: a quick squash to wind up, a throw while it tumbles, a landing with a
    // squash, one small bounce and a wobble as it settles (keyframes in cube.css)
    const LAND = 760, DONE = 1120;
    function roll(btn, done) {
        const d = btn.querySelector(".dice3d"), cube = d && d.querySelector(".d3");
        if (!cube || !d.offsetParent) { done(); return; }
        rolling = true;
        // Land on a new face, after one or two full tumbles each way from where it is now
        let face = Math.floor(Math.random() * 5);
        if (face >= pos.face) face++;
        const [fx, fy] = FACES[face];
        const turn = (from, to) => { let a = from + 360 * (2 + Math.floor(Math.random() * 2)); return a - (((a - to) % 360) + 360) % 360; };
        pos.face = face; pos.rx = turn(pos.rx, fx); pos.ry = turn(pos.ry, fy);
        keep();
        d.classList.remove("rolling"); void d.offsetWidth; d.classList.add("rolling");
        cube.style.transform = pose();
        // The other dice (in the game viewer or the header) quietly match it
        buttons().forEach(b => { const c = b.querySelector(".d3"); if (c && c !== cube) snap(c); });
        setTimeout(() => { btn.classList.remove("d3-thud"); void btn.offsetWidth; btn.classList.add("d3-thud"); }, LAND);
        setTimeout(() => { btn.classList.remove("d3-thud"); }, LAND + 260);
        setTimeout(() => { rolling = false; d.classList.remove("rolling"); done(); }, DONE);
    }
    // Wrap the random game button's action: roll first, then pick the game
    const wrap = () => {
        const orig = window.openRandomZone;
        if (typeof orig !== "function" || orig.stCube) return;
        const wrapped = function () {
            const btn = Date.now() - pressedAt < 400 ? pressed : null;
            pressed = null;
            if (!btn || !on() || still()) return orig.apply(this, arguments);
            if (rolling) return;
            const args = arguments;
            roll(btn, () => orig.apply(this, args));
        };
        wrapped.stCube = true;
        window.openRandomZone = wrapped;
    };
    wrap();
    document.addEventListener("DOMContentLoaded", wrap);
    window.stCubeDice();
})();

// 3D: cards lean toward the mouse, with a glint where the pointer is, and the grid
// floor behind the page drifts as you scroll and leans as you move the mouse.
// Mouse only (not touch), and off with Reduce motion. Only sets a few CSS numbers;
// the moving is done in css/skins/cube.css.
(function () {
    const on = () => document.body.classList.contains("st-cube");
    const still = () => document.body.classList.contains("reduced-motion") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    let card = null, frame = 0, last = null;
    const MAX = 11;   // how far a card leans, in degrees
    function paint() {
        frame = 0;
        if (!last || !card) return;
        const r = card.getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (last.clientX - r.left) / r.width));
        const y = Math.min(1, Math.max(0, (last.clientY - r.top) / r.height));
        card.style.setProperty("--tx", ((x - .5) * 2 * MAX).toFixed(2) + "deg");
        card.style.setProperty("--ty", ((.5 - y) * 2 * MAX * .8).toFixed(2) + "deg");
        card.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
        card.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
    }
    function leave(c) {
        if (!c) return;
        c.classList.remove("st-leaning");
        ["--tx", "--ty", "--gx", "--gy"].forEach(v => c.style.removeProperty(v));
    }
    addEventListener("pointermove", e => {
        if (e.pointerType !== "mouse" || !on() || still()) { if (card) { leave(card); card = null; } return; }
        const c = e.target && e.target.closest ? e.target.closest(".zone-item") : null;
        if (c !== card) { leave(card); card = c; if (c) c.classList.add("st-leaning"); }
        last = e;
        if (card && !frame) frame = requestAnimationFrame(paint);
        // The floor leans a little toward the mouse
        floorLean(e.clientX / innerWidth);
    }, { passive: true });
    document.addEventListener("pointerleave", () => { leave(card); card = null; });

    // ── The floor and the wall ──
    // Moved as whole layers with transforms on their own elements (built with the
    // cubes below). Never a page-wide CSS variable: changing one of those on every
    // scroll step made the browser restyle and repaint the whole page each time.
    let fFrame = 0, lean = 0, leanDone = 0;
    const part = sel => document.querySelector(".cb-floaters " + sel);
    function floorLean(x) {
        lean = Math.round((x - .5) * 2 * 40);
        if (!fFrame) fFrame = requestAnimationFrame(floorPaint);
    }
    // Lighter effects (slower computers, picked by GN 2.0 or by hand): the background
    // stays put. Moving those big layers every frame is what made scrolling choppy there.
    const lite = () => document.body.classList.contains("lite-fx");
    function floorPaint() {
        fFrame = 0;
        if (!on() || still() || lite()) return;
        const wall = part(".cbw-g"), floor = part(".cbfl-g"), tilt = part(".cbfl-l");
        if (wall) wall.style.transform = `translate3d(0, ${-((scrollY * .4) % 56).toFixed(1)}px, 0)`;
        if (floor) floor.style.transform = `translate3d(0, ${((scrollY * .35) % 70).toFixed(1)}px, 0)`;
        if (tilt && lean !== leanDone) { leanDone = lean; tilt.style.transform = `translate3d(${-lean}px, 0, 0)`; }
    }
    addEventListener("scroll", () => { if (!fFrame) fFrame = requestAnimationFrame(floorPaint); }, { passive: true });
})();

// 3D: a few see-through cubes floating behind the page (css/skins/cube.css shows them
// only in the 3D style, without a scene). Placed down the sides, so they peek out
// between and around the cards. Same spots on every visit.
(function () {
    function make() {
        if (document.querySelector(".cb-floaters") || !document.body) return;
        const box = document.createElement("div");
        box.className = "cb-floaters";
        box.setAttribute("aria-hidden", "true");
        box.innerHTML = '<div class="cbw"><div class="cbw-g"></div></div><div class="cbfl"><div class="cbfl-l"><div class="cbfl-g"><div class="cbfl-d"></div></div></div></div>';
        // [left %, top %, size px, opacity]
        const SPOTS = [[2.5, 30, 60, .85], [92, 14, 46, .8], [2, 70, 38, .75], [93, 52, 70, .85], [47, 11, 26, .6], [70, 88, 44, .7], [24, 93, 30, .6], [96, 86, 32, .7]];
        SPOTS.forEach(([x, y, s, o], i) => {
            const f = document.createElement("div");
            f.className = "cbf";
            f.style.cssText = `left:${x}%;top:${y}%;--s:${s}px;--o:${o};--bt:${7 + (i % 4) * 2}s;--bd:${-i * 1.3}s;--by:${-14 - (i % 3) * 10}px`;
            const c = document.createElement("div");
            c.className = "cbf-c";
            c.style.cssText = `--rx0:${(i * 37) % 90 - 30}deg;--ry0:${(i * 53) % 90}deg;--st:${22 + (i % 5) * 7}s;--sd:${-i * 3}s`;
            for (let k = 0; k < 6; k++) c.appendChild(document.createElement("i"));
            f.appendChild(c);
            box.appendChild(f);
        });
        document.body.prepend(box);
    }
    if (document.body) make(); else document.addEventListener("DOMContentLoaded", make);
})();
