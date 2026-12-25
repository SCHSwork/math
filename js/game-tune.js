// ═════════════════════════════════════════════════════════════════════════════
// ⋯ More → "Volume, speed and keys…": three things for the game you're playing,
// remembered for that game.
//  • Volume: 0–100%. gameMuteHook (js/game-extras.js) does the work in the game.
//  • Graphics: Full, Faster or Fastest. The game's frame is made smaller and
//    stretched back over the same space, so a game that fills its window draws
//    half (Faster) or a quarter (Fastest) of the dots. School Chromebooks have
//    weak graphics chips and this is what slows most 3D games down. It works
//    without the game knowing about it, and changes right away.
//    Kept on this device only: a faster computer doesn't need it.
//  • Keys: WASD can work as the arrow keys (a Chromebook's up and down arrows are
//    half size), or the arrows as WASD, for games that only take one of them.
// Also, for all games: a frames-per-second counter, to see whether it helped; the time;
// and one reminder at a time you pick ("the bell's at 10:45"). They're drawn inside the
// game page, so they show in fullscreen, where you can't see the Chromebook's clock.
// When a game runs very slowly the site says so once and offers Faster.
// ═════════════════════════════════════════════════════════════════════════════
const TUNE_KEY = "gnmath-game-tune";        // { gameId: { v: 0-100, k: "wasd" | "arrows" } }
const SPEED_KEY = "gnmath-game-speed";      // { gameId: "fast" | "fastest" | "asked" }, not in cloud saves
const FPS_KEY = "gnmath-show-fps", CLOCK_KEY = "gnmath-show-clock";
const REMIND_KEY = "gnmath-remind-at";      // when to remind (ms), this device only
const SPEED_SCALE = { fast: 0.7, fastest: 0.5 };

function tuneRead(key) {
    try { const o = JSON.parse(localStorage.getItem(key) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
function tuneWrite(key, id, value) {
    const all = tuneRead(key);
    delete all[id];                          // put back last, so the oldest go first below
    if (value && (typeof value !== "object" || Object.keys(value).length)) all[id] = value;
    // Number-like keys always come first in an object, so this drops the lowest ids, not
    // strictly the oldest; 500 games is far more than anyone sets
    const ids = Object.keys(all);
    for (const old of ids.slice(0, Math.max(0, ids.length - 500))) if (old !== id) delete all[old];
    try { localStorage.setItem(key, JSON.stringify(all)); } catch {}
}
function gameTune(id) { return tuneRead(TUNE_KEY)[String(id)] || {}; }
function setGameTune(id, name, value) {
    const t = { ...gameTune(id) };
    if (value == null) delete t[name]; else t[name] = value;
    tuneWrite(TUNE_KEY, String(id), t);
}
function gameSpeed(id) { const s = tuneRead(SPEED_KEY)[String(id)]; return SPEED_SCALE[s] ? s : "full"; }
const tuneGameId = () => typeof currentGameId !== "undefined" && currentGameId ? String(currentGameId) : "";
const tuneOpen = () => zoneViewer && zoneViewer.style.display === "flex" && zoneFrame && zoneFrame.isConnected;
function tuneWindow() { try { const w = tuneOpen() ? zoneFrame.contentWindow : null; return w && w.document ? w : null; } catch { return null; } }

// ── Volume ──────────────────────────────────────────────────────────────────
function gameVolume(id = tuneGameId()) { const v = id ? gameTune(id).v : null; return typeof v === "number" ? Math.min(100, Math.max(0, v)) : 100; }
window.__gnmathVolume = () => gameVolume() / 100;      // read by gameMuteHook when a game starts
function setGameVolume(v) {
    const id = tuneGameId();
    if (!id) return;
    setGameTune(id, "v", v >= 100 ? null : Math.max(0, Math.round(v)));
    const w = tuneWindow();
    try { if (w && w.__gnSetVolume) w.__gnSetVolume(gameVolume(id) / 100); } catch {}
}

// ── Keys (runs inside the game page, before the game) ───────────────────────
function gameKeySwapHook() {
    var ARROWS = { ArrowUp: ["ArrowUp", 38], ArrowDown: ["ArrowDown", 40], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39] };
    var LETTERS = { KeyW: ["w", 87], KeyS: ["s", 83], KeyA: ["a", 65], KeyD: ["d", 68] };
    var PAIRS = [["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"], ["KeyA", "ArrowLeft"], ["KeyD", "ArrowRight"]];
    var mode = "", down = {};                // down: real key held -> the key the game was told
    try { if (window.parent && window.parent !== window && window.parent.__gnmathKeyMode) mode = window.parent.__gnmathKeyMode() || ""; } catch (e) {}
    function other(code) {
        for (var i = 0; i < PAIRS.length; i++) {
            if (mode === "wasd" && PAIRS[i][0] === code) return PAIRS[i][1];
            if (mode === "arrows" && PAIRS[i][1] === code) return PAIRS[i][0];
        }
        return "";
    }
    function install(win) {
        try { if (win.__gnKeySwap) return; win.__gnKeySwap = true; } catch (e) { return; }
        var h = function (e) {
            if (!e.isTrusted) return;                              // made by this, or by the game
            var up = e.type === "keyup", to = up ? down[e.code] : "";
            if (up) delete down[e.code];
            else if (mode && !e.ctrlKey && !e.altKey && !e.metaKey) {
                var t = e.target;                                  // typing a name still types letters
                if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
                to = other(e.code);
            }
            if (!to) return;
            if (!up) down[e.code] = to;
            e.stopImmediatePropagation();
            e.preventDefault();
            var k = ARROWS[to] || LETTERS[to], ev;
            ev = new win.KeyboardEvent(e.type, { key: k[0], code: to, keyCode: k[1], which: k[1], repeat: e.repeat, shiftKey: e.shiftKey, bubbles: true, cancelable: true, composed: true });
            try { Object.defineProperty(ev, "keyCode", { get: function () { return k[1]; } }); Object.defineProperty(ev, "which", { get: function () { return k[1]; } }); } catch (err) {}
            (e.target || win.document).dispatchEvent(ev);
        };
        win.addEventListener("keydown", h, true);
        win.addEventListener("keyup", h, true);
    }
    install(window);
    // Games that are a page inside a page: that page gets the keys
    document.addEventListener("load", function (e) {
        try { if (e.target && e.target.tagName === "IFRAME" && e.target.contentWindow.document) install(e.target.contentWindow); } catch (err) {}
    }, true);
    window.__gnSetKeyMode = function (m) { mode = m || ""; };
}
window.__gnmathKeyMode = () => gameTune(tuneGameId()).k || "";
function setGameKeys(mode) {
    const id = tuneGameId();
    if (!id) return;
    setGameTune(id, "k", mode || null);
    const w = tuneWindow();
    try { if (w && w.__gnSetKeyMode) w.__gnSetKeyMode(mode); } catch {}
}
// Called on every game page (adaptGameToMirrors in js/app.js). UBZone pages don't go
// through cleanGameHtml, so they get the sound hook here too: without it neither
// Mute nor the volume did anything in them.
function addTuneHooks(html) {
    if (typeof html !== "string" || html.includes("__gnSetKeyMode")) return html;
    const add = `<script>(${gameKeySwapHook.toString()})();<\/script>` +
        (typeof gameMuteHook === "function" && !html.includes("__gnSetMuted") ? `<script>(${gameMuteHook.toString()})();<\/script>` : "");
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, m => m + add);
    if (/<!doctype[^>]*>/i.test(html)) return html.replace(/<!doctype[^>]*>/i, m => m + add);
    return add + html;
}

// ── Graphics ────────────────────────────────────────────────────────────────
function applyGameSpeed() {
    const f = zoneFrame;
    if (!f || !f.isConnected || f.__retiring) return;
    const s = SPEED_SCALE[gameSpeed(tuneGameId())];
    const st = f.style;
    for (const p of ["flex", "width", "height", "margin-right", "margin-bottom", "transform", "transform-origin"]) st.removeProperty(p);
    // A game that went fullscreen by itself fills the screen (the browser sizes it)
    if (!s || !tuneOpen() || document.fullscreenElement === f) return;
    const w = f.offsetWidth, h = f.offsetHeight, cs = getComputedStyle(f);
    if (!w || !h) return;
    const iw = Math.round(w * s), ih = Math.round(h * s);
    st.flex = "none";
    st.width = iw + "px";
    st.height = ih + "px";
    // Keeps the space it had, so nothing around it moves (site styles give it margins)
    st.marginRight = (parseFloat(cs.marginRight) || 0) + w - iw + "px";
    st.marginBottom = (parseFloat(cs.marginBottom) || 0) + h - ih + "px";
    st.transformOrigin = "0 0";
    st.transform = `scale(${w / iw}, ${h / ih})`;
}
function setGameSpeed(speed) {
    const id = tuneGameId();
    if (!id) return;
    tuneWrite(SPEED_KEY, id, SPEED_SCALE[speed] ? speed : "asked");
    applyGameSpeed();
}
// The picture the game draws: its biggest canvas, in dots
function gameCanvasDots() {
    let best = 0;
    const look = (doc, depth) => {
        for (const c of doc.querySelectorAll("canvas")) if (c.offsetWidth * c.offsetHeight > 10000) best = Math.max(best, c.width * c.height);
        if (depth < 3) for (const f of doc.querySelectorAll("iframe")) try { look(f.contentDocument, depth + 1); } catch {}
    };
    try { look(tuneWindow().document, 0); } catch {}
    return best;
}
// The frame can't be sized by the site while it's the fullscreen element, so with
// Faster graphics on, the player around it goes fullscreen instead (css hides the bar)
(function () {
    const orig = fullscreenZone;
    fullscreenZone = function () {
        if (gameSpeed(tuneGameId()) === "full" || !zoneViewer.requestFullscreen) return orig.apply(this, arguments);
        const p = zoneViewer.requestFullscreen();
        if (p && p.catch) p.catch(() => {});
    };
    window.fullscreenZone = fullscreenZone;
    let t;
    const again = () => { clearTimeout(t); t = setTimeout(applyGameSpeed, 50); };
    window.addEventListener("resize", again);
    document.addEventListener("fullscreenchange", again);
    // A new frame for every game
    new MutationObserver(applyGameSpeed).observe(zoneViewer, { childList: true });
})();

// ── Frames per second, and the clock ────────────────────────────────────────
function tuneFlag(key) { try { return localStorage.getItem(key) === "1"; } catch { return false; } }
function setTuneFlag(key, on) {
    try { if (on) localStorage.setItem(key, "1"); else localStorage.removeItem(key); } catch {}
    fpsTick();
}
const getShowFps = () => tuneFlag(FPS_KEY), setShowFps = on => setTuneFlag(FPS_KEY, on);
const getShowClock = () => tuneFlag(CLOCK_KEY), setShowClock = on => setTuneFlag(CLOCK_KEY, on);
const clockText = (at = Date.now()) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
// How many frames the open game's page drew in `ms`, or null if it was closed meanwhile
function countFrames(ms) {
    const w = tuneWindow();
    if (!w) return Promise.resolve(null);
    return new Promise(resolve => {
        let n = 0, over = false;
        const t0 = performance.now(), token = zoneOpenToken;
        const step = () => { if (over) return; n++; try { w.requestAnimationFrame(step); } catch { over = true; } };
        try { w.requestAnimationFrame(step); } catch { return resolve(null); }
        setTimeout(() => { over = true; resolve(zoneOpenToken === token && !document.hidden ? n * 1000 / (performance.now() - t0) : null); }, ms);
    });
}
let fpsRunning = false;
async function fpsTick() {
    if (fpsRunning) return;
    fpsRunning = true;
    try {
        while ((getShowFps() || getShowClock()) && tuneWindow()) {
            const fps = getShowFps() ? await countFrames(1000) : null, w = tuneWindow();
            if (!w) break;
            if (getShowFps() && fps == null) { await new Promise(r => setTimeout(r, 300)); continue; }
            // Inside the game page, so it shows in fullscreen too
            const doc = w.document;
            let el = doc.getElementById("gn-fps");
            if (!el && doc.documentElement) {
                el = doc.createElement("div");
                el.id = "gn-fps";
                el.setAttribute("aria-hidden", "true");
                el.style.cssText = "position:fixed;top:6px;left:6px;z-index:2147483646;padding:2px 7px;border-radius:6px;background:rgba(0,0,0,.65);color:#fff;font:600 13px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none;";
                doc.documentElement.appendChild(el);
            }
            const text = [getShowClock() ? clockText() : "", fps == null ? "" : Math.round(fps) + " FPS"].filter(Boolean).join("  ");
            if (el && el.textContent !== text) el.textContent = text;
            if (fps == null) await new Promise(r => setTimeout(r, 1000));
        }
    } finally {
        fpsRunning = false;
        if (!getShowFps() && !getShowClock()) { try { tuneWindow().document.getElementById("gn-fps")?.remove(); } catch {} }
    }
}
// Looks at the open game every 15 seconds from its second minute on. Three slow looks in
// a row (under 20 frames a second) and Faster graphics is offered, once per game.
(function () {
    let openId = "", openAt = 0, slow = 0;
    setInterval(async () => {
        const id = tuneGameId();
        if (!id || !tuneOpen()) { openId = ""; return; }
        if (id !== openId) { openId = id; openAt = Date.now(); slow = 0; fpsTick(); return; }
        fpsTick();                               // (does nothing when it's off or already going)
        if (Date.now() - openAt < 60000 || document.hidden || tuneRead(SPEED_KEY)[id] || document.fullscreenElement) return;
        const w = tuneWindow();
        try { if (!w || (w.__gnPaused && w.__gnPaused())) return; } catch { return; }
        const fps = await countFrames(2000);
        if (fps == null || tuneGameId() !== id) return;
        slow = fps < 20 ? slow + 1 : 0;
        if (slow < 3) return;
        slow = 0;
        tuneWrite(SPEED_KEY, id, "asked");
        notify("This game is running slowly on this device. Faster graphics can help: it looks a bit blurrier, and you can change it back in the More menu.",
            { type: "info", duration: 15000, action: { label: "Use Faster", onClick: () => { if (tuneGameId() === id) { setGameSpeed("fast"); if (typeof focusGame === "function") focusGame(); } } } });
    }, 15000);
})();

// The counter and clock start with the game, not up to 15 seconds later
new MutationObserver(() => setTimeout(fpsTick, 1500)).observe(zoneViewer, { childList: true });

// ── One reminder ────────────────────────────────────────────────────────────
function getReminder() { try { return Number(localStorage.getItem(REMIND_KEY)) || 0; } catch { return 0; } }
// "HH:MM" today, or tomorrow when that's already past; "" turns it off
function setReminder(hhmm) {
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
    let at = 0;
    if (m) {
        const d = new Date();
        d.setHours(Number(m[1]), Number(m[2]), 0, 0);
        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
        at = d.getTime();
    }
    try { if (at) localStorage.setItem(REMIND_KEY, String(at)); else localStorage.removeItem(REMIND_KEY); } catch {}
    return at;
}
function checkReminder() {
    const at = getReminder();
    if (!at || Date.now() < at) return;
    setReminder("");
    if (Date.now() - at > 10 * 60000) return;            // the site wasn't open then: too late to matter
    const text = `It's ${clockText()}. This is your reminder` + (tuneOpen() ? " to save your game." : ".");
    const w = tuneWindow();
    let shown = false;
    // Inside the game page, so it shows in fullscreen too. Clicks go through to the game.
    try {
        const doc = w.document, el = doc.createElement("div");
        el.setAttribute("role", "alert");
        el.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90%;padding:12px 20px;border-radius:12px;background:#111827;color:#fff;border:2px solid #fbbf24;box-shadow:0 10px 40px rgba(0,0,0,.6);font:600 17px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none;";
        el.textContent = text;
        doc.documentElement.appendChild(el);
        setTimeout(() => el.remove(), 15000);
        shown = true;
    } catch {}
    if (!shown || !document.fullscreenElement) notify(text, { type: "info", duration: 15000 });
}
setInterval(checkReminder, 5000);

// ── The panel ───────────────────────────────────────────────────────────────
// Next to the ⋯ More button and not over the whole page, so the game stays in view
// while you change things
function closeGameTune() {
    const el = document.getElementById("gameTune");
    if (!el) return;
    el.remove();
    if (typeof gnGameKeysReturn === "function") gnGameKeysReturn();
}
function openGameTune() {
    closeGameTune();
    const id = tuneGameId();
    if (!id || !tuneOpen()) return;
    const w = tuneWindow();
    const el = document.createElement("div");
    el.id = "gameTune";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Volume, speed and keys for this game");
    const choice = (name, label, options, value, note) => `<fieldset class="gt-row"><legend>${label}</legend><div class="gt-seg">${options.map(([v, t]) =>
        `<label><input type="radio" name="gt-${name}" value="${v}"${v === value ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>${note ? `<p class="gt-note" data-note="${name}">${note}</p>` : ""}</fieldset>`;
    const hasSound = !!(w && w.__gnSetVolume), hasKeys = !!(w && w.__gnSetKeyMode);
    const FAST_NOTE = "Faster draws fewer dots, so games run smoother and look blurrier.";
    el.innerHTML = `
        <div class="gt-head"><b>This game</b><button type="button" class="gt-close" aria-label="Close">×</button></div>
        ${hasSound ? `<div class="gt-row"><label for="gt-vol">Volume <output id="gt-vol-n">${gameVolume(id)}%</output></label><input id="gt-vol" type="range" min="0" max="100" step="5" value="${gameVolume(id)}"></div>` : ""}
        ${choice("speed", "Graphics", [["full", "Full"], ["fast", "Faster"], ["fastest", "Fastest"]], gameSpeed(id), FAST_NOTE)}
        ${hasKeys ? choice("keys", "Movement keys", [["", "Normal"], ["wasd", "WASD as arrows"], ["arrows", "Arrows as WASD"]], gameTune(id).k || "", "For games that only take one of them.") : ""}
        <div class="gt-row gt-remind"><label for="gt-remind">Remind me at</label><input type="time" id="gt-remind"><p class="gt-note" id="gt-remind-note" role="status"></p></div>
        <label class="gt-check"><input type="checkbox" id="gt-clock"${getShowClock() ? " checked" : ""}> Show the time in games</label>
        <label class="gt-check"><input type="checkbox" id="gt-fps"${getShowFps() ? " checked" : ""}> Show frames per second in games</label>`;
    document.body.appendChild(el);
    const btn = document.getElementById("gameMenuButton");
    const r = btn.getBoundingClientRect();
    el.style.top = `${r.bottom + 6}px`;
    el.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    el.querySelector(".gt-close").onclick = closeGameTune;
    const vol = el.querySelector("#gt-vol");
    if (vol) vol.oninput = () => {
        el.querySelector("#gt-vol-n").textContent = vol.value + "%";
        setGameVolume(Number(vol.value));
        if (typeof gameMuted !== "undefined" && gameMuted && Number(vol.value) > 0) toggleGameMute();   // moving it means they want to hear it
    };
    el.querySelectorAll('[name="gt-keys"]').forEach(i => i.onchange = () => setGameKeys(i.value));
    const note = el.querySelector('[data-note="speed"]');
    el.querySelectorAll('[name="gt-speed"]').forEach(i => i.onchange = () => {
        const before = gameCanvasDots();
        setGameSpeed(i.value);
        note.textContent = FAST_NOTE;
        // Some games pick their size when they start, or always draw at the same size
        setTimeout(() => {
            if (el.isConnected && before && gameCanvasDots() === before) note.textContent = "Nothing changed yet. This game may need a restart (More, then Restart game), or it always draws at one size.";
        }, 1500);
    });
    el.querySelector("#gt-fps").onchange = e => setShowFps(e.target.checked);
    el.querySelector("#gt-clock").onchange = e => setShowClock(e.target.checked);
    const remind = el.querySelector("#gt-remind"), remindNote = el.querySelector("#gt-remind-note");
    const sayRemind = at => { remindNote.textContent = at ? `Set for ${clockText(at)}${new Date(at).getDate() !== new Date().getDate() ? " tomorrow" : ""}. Shows over the game, fullscreen too.` : "For the end of class, so you can save first."; };
    if (getReminder() > Date.now()) { const d = new Date(getReminder()); remind.value = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
    sayRemind(getReminder() > Date.now() ? getReminder() : 0);
    remind.onchange = () => sayRemind(setReminder(remind.value));
    (vol || el.querySelector("input:checked")).focus();
}
document.addEventListener("click", e => { if (e.target.isConnected && !e.target.closest?.("#gameTune, #gameMenu")) closeGameTune(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeGameTune(); });
// Clicking into the game (an iframe) moves focus away from the page
window.addEventListener("blur", () => setTimeout(() => { if (document.activeElement && document.activeElement.tagName === "IFRAME") closeGameTune(); }, 0));
(function () {
    const orig = closeZone;
    closeZone = function () { closeGameTune(); return orig.apply(this, arguments); };
    window.closeZone = closeZone;
})();
