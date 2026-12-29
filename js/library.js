// ═════════════════════════════════════════════════════════════════════════════
// Library features: favorites, recently played, play time, loading screen,
// "/" search shortcut, and shared ratings + broken-report flags.
// Favorites, recents and play time live in localStorage, so cloud saves and
// Export Data carry them to other devices automatically.
// ═════════════════════════════════════════════════════════════════════════════
const LIB_KEYS = {
    favorites: "gnmath-favorites",
    recent: "gnmath-recent",
    playtime: "gnmath-playtime",
    statsCache: "gnmath-cache-stats"   // gnmath-cache-* is never uploaded in saves
};
const RECENT_MAX = 12;
const BROKEN_FLAG_THRESHOLD = 3;   // distinct people...
const BROKEN_REPORT_DAYS = 14;     // ...within this many days
const MIN_VOTES_TO_SHOW = 3;
const STATS_SHARDS = 16;
const STATS_CACHE_MS = 10 * 60 * 1000;

function readJson(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return v === null || v === undefined ? fallback : v;
    } catch { return fallback; }
}
function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn(e); }
}
function zoneById(id) { return zones.find(z => String(z.id) === String(id)); }

// ── New games ───────────────────────────────────────────────────────────────
// config/added-dates.json has the day each game was added to the site (built
// daily by tools/build_added_dates.py). It drives the NEW badges, the "New
// this week / last 2 weeks" filter, the "Recently added" sort and searching "new".
const NEW_BADGE_DAYS = 7;       // NEW badge on games added in the last week
const NEW_GAME_COUNT = 12;      // without the dates: badge the 12 highest ids
let addedDates = null;          // { id: "YYYY-MM-DD" }
const addedDatesPromise = fetch("config/added-dates.json")
    .then(r => r.ok ? r.json() : null)
    .then(j => { addedDates = (j && j.dates) || {}; return addedDates; })
    .catch(() => { addedDates = {}; return addedDates; });
addedDatesPromise.then(() => {
    // Lists drawn before the dates arrived: redraw them with the badges and order
    newZoneSource = null;
    if (!Array.isArray(zones) || !zones.length) return;
    renderNewRow();
    if (typeof sortOptions !== "undefined" && sortOptions.value === "newest" && typeof sortZones === "function") sortZones();
    else if (typeof applyFilters === "function") applyFilters();
});
function zoneAddedDay(zoneOrId) {
    const id = zoneOrId && typeof zoneOrId === "object" ? zoneOrId.id : zoneOrId;
    return (addedDates && addedDates[String(id)]) || "";
}
// Milliseconds since the game was added (Infinity when unknown)
function zoneAddedAgo(zoneOrId) {
    const d = zoneAddedDay(zoneOrId);
    return d ? Date.now() - Date.parse(d + "T00:00:00") : Infinity;
}
function isAddedWithinDays(zoneOrId, days) {
    return zoneAddedAgo(zoneOrId) < (days + 1) * 86400000;   // +1: count today in full
}
// "today", "yesterday", "3 days ago", "Oct 12"
function addedDayLabel(zoneOrId) {
    const d = zoneAddedDay(zoneOrId);
    if (!d) return "";
    const days = Math.floor(zoneAddedAgo(zoneOrId) / 86400000);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return `${days} days ago`;
    return new Date(d + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
// Newest first: by the day added, then the higher id
function compareAdded(a, b) {
    const da = zoneAddedDay(a), db = zoneAddedDay(b);
    if (da !== db) return da < db ? 1 : -1;
    return Number(b.id) - Number(a.id);
}
let newZoneIds = null, newZoneSource = null, haveDatesFor = null, haveDates = false;
function isNewZone(id) {
    // Looked at once per list, not once per card: it has a date for every game
    if (haveDatesFor !== addedDates) { haveDatesFor = addedDates; haveDates = !!addedDates && Object.keys(addedDates).length > 0; }
    if (haveDates) return isAddedWithinDays(id, NEW_BADGE_DAYS);
    if (newZoneSource !== zones || !newZoneIds) {
        newZoneSource = zones;
        newZoneIds = new Set(zones.map(z => Number(z.id)).filter(n => n >= 0 && n < 100000)   // not GN Originals (own row)
            .sort((a, b) => b - a).slice(0, NEW_GAME_COUNT).map(String));
    }
    return newZoneIds.has(String(id));
}

// ── Game of the Day ─────────────────────────────────────────────────────────
// Picked from the date, so everyone sees the same game on the same day.
function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
}
function gameOfTheDay() {
    // Never picks a partner game (those may have ads)
    const pool = zones.filter(z => z.url && !z.url.startsWith("http") && Number(z.id) >= 0 && !isZoneDisabled(z.id)
            && !(typeof isPartnerZone === "function" && isPartnerZone(z)) && !gamePack(z))
        .sort((a, b) => Number(a.id) - Number(b.id));
    if (!pool.length) return null;
    const start = hashString("gn2-gotd-" + todayKey()) % pool.length;
    // Skip games that are currently flagged as broken
    for (let i = 0; i < pool.length; i++) {
        const z = pool[(start + i) % pool.length];
        if (!isFlaggedBroken(z.id)) return z;
    }
    return pool[start];
}
function renderGameOfTheDay() {
    const box = document.getElementById("gotd");
    if (!box) return;
    let hiddenFor = "";
    try { hiddenFor = localStorage.getItem("gnmath-gotd-hidden") || ""; } catch {}
    const z = hiddenFor === todayKey() ? null : gameOfTheDay();
    if (!z) { box.hidden = true; box.innerHTML = ""; return; }
    const st = getZoneStats(z.id);
    const votes = st.up + st.down;
    const meta = [];
    if (z.author) meta.push("By " + z.author);
    if (votes >= MIN_VOTES_TO_SHOW) meta.push(`${Math.round(st.up / votes * 100)}% liked`);
    const mine = getPlaytime(z.id);
    meta.push(mine >= 60 ? `You've played ${formatPlaytime(mine)}` : "New to you");
    const date = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
    box.innerHTML = "";
    const img = document.createElement("img");
    img.alt = "";
    setCoverImage(img, z.cover || "", false);
    img.onclick = () => openZone(z);
    const info = document.createElement("div");
    info.style.minWidth = "0";
    const label = document.createElement("div"); label.className = "gotd-label"; label.textContent = `Today's pick, ${date}`;
    const h = document.createElement("h2"); h.textContent = z.name;
    const m = document.createElement("div"); m.className = "gotd-meta"; m.textContent = meta.join(" · ");
    const play = document.createElement("button"); play.className = "settings-button gotd-play"; play.textContent = "Play"; play.onclick = () => openZone(z);
    info.append(label, h, m);
    const close = document.createElement("button");
    close.className = "gotd-close"; close.title = "Hide until tomorrow"; close.setAttribute("aria-label", "Hide until tomorrow"); close.textContent = "×";
    close.onclick = () => { try { localStorage.setItem("gnmath-gotd-hidden", todayKey()); } catch {} renderGameOfTheDay(); };
    box.append(img, info, play, close);
    box.hidden = false;
}
// Roll over to the next day's game if the page stays open past midnight
setInterval(() => { const box = document.getElementById("gotd"); if (box && box.dataset.day !== todayKey()) { box.dataset.day = todayKey(); if (Array.isArray(zones) && zones.length) renderGameOfTheDay(); } }, 60000);

// ── Changelog (read from CHANGELOG.md in the repo) ──────────────────────────
async function loadChangelog() {
    legalPopup("Changelog", `<p style="color:var(--text-muted);">Loading…</p>`);
    const body = document.querySelector("#popupBody .legal-doc");
    try {
        const [owner, repo] = GITHUB_SYNC_REPO.split("/");
        const md = await fetchFirst([`https://raw.githubusercontent.com/${GITHUB_SYNC_REPO}/main/CHANGELOG.md?t=${Date.now()}`,
            MIRRORS.github(owner, repo, "HEAD", "CHANGELOG.md"), MIRRORS.jsdelivr(owner, repo, "main", "CHANGELOG.md")],
            { timeoutMs: 10000, validate: r => r.text(), track: false });
        body.innerHTML = `<div class="changelog-doc">${renderSimpleMarkdown(md)}</div>`;
    } catch (e) {
        body.innerHTML = `<p>Couldn't load the changelog right now. You can read it on <a href="https://github.com/${GITHUB_SYNC_REPO}/blob/main/CHANGELOG.md" target="_blank" rel="noopener">GitHub</a>.</p>`;
    }
}
// Just enough Markdown for the changelog: headings, bullet lists, **bold**, `code`, <kbd>
function renderSimpleMarkdown(md) {
    const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inline = t => esc(t)
        .replace(/&lt;kbd&gt;(.*?)&lt;\/kbd&gt;/g, "<kbd>$1</kbd>")
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/`([^`]+)`/g, "<code>$1</code>");
    let html = "", inList = false;
    for (const raw of md.split(/\r?\n/)) {
        const line = raw.trimEnd();
        const li = line.match(/^\s*[-*]\s+(.*)$/);
        if (li) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${inline(li[1])}</li>`; continue; }
        if (inList) { html += "</ul>"; inList = false; }
        const hd = line.match(/^(#{1,3})\s+(.*)$/);
        if (hd) { if (hd[1].length === 1) continue; html += `<h${hd[1].length}>${inline(hd[2])}</h${hd[1].length}>`; continue; }
        if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    if (inList) html += "</ul>";
    return html;
}

// ── Shelf arrows (scrolling rows without a scrollbar) ──────────────────────
function enhanceShelf(shelf) {
    if (!shelf || shelf.dataset.enhanced) return;
    shelf.dataset.enhanced = "1";
    const wrap = document.createElement("div");
    wrap.className = "shelf-wrap";
    shelf.parentNode.insertBefore(wrap, shelf);
    wrap.appendChild(shelf);
    const chevron = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const make = (dir) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `shelf-arrow ${dir}`;
        b.setAttribute("aria-label", dir === "prev" ? "Scroll left" : "Scroll right");
        b.innerHTML = chevron(dir === "prev" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6");
        b.onclick = () => {
            const step = Math.max(200, shelf.clientWidth * 0.85);
            const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches && !document.body.classList.contains("reduced-motion");
            shelf.scrollBy({ left: dir === "prev" ? -step : step, behavior: smooth ? "smooth" : "auto" });
        };
        wrap.appendChild(b);
        return b;
    };
    const prev = make("prev"), next = make("next");
    // Keyboard: Tab to the row, then ← → scroll it
    shelf.tabIndex = 0;
    const section = shelf.closest("details, section");
    const label = section?.querySelector(".section-title")?.childNodes[0]?.textContent?.trim();
    shelf.setAttribute("role", "region");
    shelf.setAttribute("aria-label", (label || "Games") + (shelf.id === "favoriteZones" ? " (favorites)" : shelf.id === "recentZones" ? " (recent)" : "") + ", use the arrow keys to scroll");
    // Reading the row's size forces the browser to lay out the page, so do it at
    // most once per frame instead of once per change (the page has ~2,000 cards).
    let queued = false;
    const update = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; measure(); });
    };
    const measure = () => {
        const max = shelf.scrollWidth - shelf.clientWidth;
        const atStart = shelf.scrollLeft <= 4, atEnd = shelf.scrollLeft >= max - 4;
        prev.hidden = atStart;
        next.hidden = atEnd || max <= 4;
        wrap.classList.toggle("more-left", !atStart);
        wrap.classList.toggle("more-right", !atEnd && max > 4);
        wrap.hidden = shelf.hidden;
    };
    shelf.addEventListener("scroll", update, { passive: true });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(update).observe(shelf);
    new MutationObserver(update).observe(shelf, { childList: true, attributes: true, attributeFilter: ["hidden"] });
    window.addEventListener("resize", update);
    update();
    shelf._updateArrows = update;
}
document.querySelectorAll(".shelf").forEach(enhanceShelf);

// ── Sort & filter menu ──────────────────────────────────────────────────────
function toggleFilterMenu(ev) {
    ev?.stopPropagation();
    const menu = document.getElementById("filterMenu");
    const btn = document.getElementById("filterButton");
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) document.getElementById("sortOptions").focus();
}
function closeFilterMenu() {
    const menu = document.getElementById("filterMenu");
    if (menu && !menu.hidden) {
        menu.hidden = true;
        document.getElementById("filterButton").setAttribute("aria-expanded", "false");
    }
}
function updateFilterDot() {
    const dot = document.querySelector("#filterButton .filter-dot");
    if (!dot) return;
    const changed = (sortOptions.value !== getDefaultSort()) || (filterOptions.value && filterOptions.value !== "none")
        || (typeof extraFiltersActive === "function" && extraFiltersActive());
    dot.hidden = !changed;
    document.getElementById("filterButton").title = changed ? "Sort & filter (changed)" : "Sort & filter";
}
function resetFilters() {
    sortOptions.value = getDefaultSort();
    filterOptions.value = "none";
    if (typeof resetExtraFilters === "function") resetExtraFilters();
    featuredContainer.innerHTML = "";
    sortZones();
    updateFilterDot();
}
document.addEventListener("click", e => { if (!e.target.closest?.("#filterMenu, #filterButton")) closeFilterMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeFilterMenu(); });
document.getElementById("sortOptions")?.addEventListener("change", updateFilterDot);
document.getElementById("filterOptions")?.addEventListener("change", updateFilterDot);

// ── Favorites ───────────────────────────────────────────────────────────────
// A favorite or recent game that's a hidden duplicate (SAME_GAMES in js/app.js)
// shows as its main copy, once each
function mainIds(list) {
    const out = [];
    for (const id of list.map(String)) { const m = (typeof sameGameMain === "function" && sameGameMain(id)) || id; if (!out.includes(m)) out.push(m); }
    return out;
}
function getFavorites() { const f = readJson(LIB_KEYS.favorites, []); return Array.isArray(f) ? mainIds(f) : []; }
function isFavorite(id) { return cardCached("favorites", () => new Set(getFavorites())).has(String(id)); }
function toggleFavorite(id) {
    const favs = getFavorites();
    const key = String(id);
    const i = favs.indexOf(key);
    if (i === -1) favs.unshift(key); else favs.splice(i, 1);
    writeJson(LIB_KEYS.favorites, favs);
    refreshCards();
}

// ── Recently played ─────────────────────────────────────────────────────────
function getRecent() { const r = readJson(LIB_KEYS.recent, []); return Array.isArray(r) ? mainIds(r) : []; }
function addRecentZone(id) {
    const key = String(id);
    const list = [key, ...getRecent().filter(x => x !== key)].slice(0, RECENT_MAX);
    writeJson(LIB_KEYS.recent, list);
}

// ── Rows above Featured ─────────────────────────────────────────────────────
function fillShelf(gridId, ids) {
    const grid = document.getElementById(gridId);
    const items = ids.map(zoneById).filter(z => z && !isZoneDisabled(z.id));
    clearCards(grid);
    items.forEach(z => grid.appendChild(createZoneCard(z)));
    observeLazyZoneImages(`#${gridId} img.lazy-zone-img`);
    return items.length;
}
let yourGamesTab = null;
function setYourGamesTab(tab) {
    yourGamesTab = tab;
    try { localStorage.setItem("gnmath-your-games-tab", tab); } catch {}
    renderPersonalRows();
}
function renderPersonalRows() {
    if (!Array.isArray(zones) || !zones.length) return;
    renderGameOfTheDay();
    const section = document.getElementById("yourGames");
    if (!section) return;
    renderNewRow();
    if (typeof renderTop10 === "function") renderTop10();
    const nRecent = fillShelf("recentZones", getRecent());
    const nFav = fillShelf("favoriteZones", getFavorites());
    if (!yourGamesTab) { try { yourGamesTab = localStorage.getItem("gnmath-your-games-tab"); } catch {} }
    if (yourGamesTab !== "favorites" && yourGamesTab !== "recent") yourGamesTab = nRecent ? "recent" : "favorites";
    section.hidden = nRecent + nFav === 0;
    const showFav = yourGamesTab === "favorites";
    document.getElementById("recentZones").hidden = showFav || !nRecent;
    document.getElementById("favoriteZones").hidden = !showFav || !nFav;
    const empty = document.getElementById("yourGamesEmpty");
    empty.hidden = showFav ? nFav > 0 : nRecent > 0;
    empty.textContent = showFav ? "Tap ☆ on any game to add it here." : "Games you play will show up here.";
    section.querySelectorAll(".seg button").forEach(b => {
        const on = b.dataset.tab === yourGamesTab;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.textContent = b.dataset.tab === "recent" ? "Recent" : `Favorites${nFav ? " " + nFav : ""}`;
    });
}
// ── New games row (added in the last 2 weeks, newest first) ─────────────────
// In a quiet week the row would be one card and a lot of empty space, so it's
// filled up with the games added just before. The number on the tab only counts
// the ones from the last 2 weeks.
const NEW_ROW_DAYS = 14, NEW_ROW_MAX = 24, NEW_ROW_MIN = 12;
function renderNewRow() {
    const wrap = document.getElementById("newGamesWrapper");
    if (!wrap || !Array.isArray(zones) || !zones.length || !addedDates) return;
    // (the big collections of tiny games come hundreds at a time: they're under Source and
    // in the New filter, and would push everything else out of this row)
    const all = zones.filter(z => isAddedWithinDays(z, NEW_ROW_DAYS) && !isZoneDisabled(z.id) && !gamePack(z)
        && !(typeof isPartnerZone === "function" && isPartnerZone(z))).sort(compareAdded);
    wrap.hidden = !all.length;
    if (!all.length) return;
    const grid = document.getElementById("newZones");
    clearCards(grid);
    all.slice(0, NEW_ROW_MAX).forEach(z => grid.appendChild(createZoneCard(z)));
    if (all.length < NEW_ROW_MIN) {
        const have = new Set(all.map(z => String(z.id)));
        zones.filter(z => !have.has(String(z.id)) && !isZoneDisabled(z.id) && !gamePack(z)).sort(compareAdded)
            .slice(0, NEW_ROW_MIN - all.length).forEach(z => grid.appendChild(createZoneCard(z)));
    }
    if (all.length > NEW_ROW_MAX) {
        // Last tile: the rest, through the New filter
        const more = document.createElement("button");
        more.type = "button";
        more.className = "shelf-more";
        more.textContent = `See all ${all.length} new games →`;
        more.onclick = () => {
            const show = document.getElementById("showOptions");
            if (show) { show.value = "new14"; applyFilters(); }
            document.getElementById("allZonesWrapper")?.scrollIntoView({ behavior: "smooth", block: "start" });
        };
        grid.appendChild(more);
    }
    observeLazyZoneImages("#newZones img.lazy-zone-img");
    if (typeof setSectionTitle === "function") setSectionTitle(document.getElementById("newGamesSummary"), "New games", all.length);
}
// Redraw every card section (after a favorite, a vote or new stats)
function refreshCards() {
    if (!Array.isArray(zones) || !zones.length) return;
    featuredContainer.innerHTML = "";
    displayFeaturedZones(zones.filter(z => z.featured));
    applyFilters();
    renderPersonalRows();
}

// ── Play time ───────────────────────────────────────────────────────────────
let playSession = null;
function getPlaytimeMap() { const m = readJson(LIB_KEYS.playtime, {}); return m && typeof m === "object" ? m : {}; }
function getPlaytime(id) { return Number(cardCached("playtime", getPlaytimeMap)[String(id)]) || 0; }
function formatPlaytime(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    return h ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}
function flushPlaytime() {
    if (!playSession || playSession.pending < 1) return;
    const map = getPlaytimeMap();
    map[playSession.id] = (Number(map[playSession.id]) || 0) + Math.round(playSession.pending);
    playSession.pending = 0;
    writeJson(LIB_KEYS.playtime, map);
}
function startPlaytime(id) {
    stopPlaytime();
    let last = Date.now();
    playSession = { id: String(id), pending: 0, timer: null };
    playSession.timer = setInterval(() => {
        const now = Date.now();
        // Only count time while the tab is visible (playing, not just left open)
        if (document.visibilityState === "visible") playSession.pending += Math.min(now - last, 10000) / 1000;
        last = now;
        if (playSession.pending >= 30) flushPlaytime();
    }, 5000);
}
function stopPlaytime() {
    if (!playSession) return;
    clearInterval(playSession.timer);
    flushPlaytime();
    playSession = null;
}
window.addEventListener("pagehide", () => flushPlaytime());

// ── My Stats ────────────────────────────────────────────────────────────────
function openStatsPanel() {
    const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const played = Object.entries(getPlaytimeMap())
        .map(([id, sec]) => ({ id, sec: Number(sec) || 0, zone: zoneById(id) }))
        .filter(x => x.sec > 0 && x.zone)
        .sort((a, b) => b.sec - a.sec);
    const total = played.reduce((n, x) => n + x.sec, 0) + (typeof achBonus === "function" ? achBonus().sec : 0);
    const tried = new Set([...played.filter(x => x.sec >= 60).map(x => x.id), ...getRecent().filter(id => zoneById(id))]);
    const library = zones.filter(z => !isZoneDisabled(z.id) && z.url && !z.url.startsWith("http")).length;
    const pct = library ? Math.round(tried.size / library * 100) : 0;
    const favs = getFavorites().filter(id => zoneById(id)).length;
    let votes = 0, reports = 0;
    const uid = typeof cloudUser !== "undefined" && cloudUser ? cloudUser.uid : null;
    if (uid) for (const st of Object.values(gameStats)) {
        if (st.v && uid in st.v) votes++;
        if (st.r && uid in st.r) reports++;
    }
    const top = played.slice(0, 5);
    const max = top.length ? top[0].sec : 1;
    const lastId = getRecent()[0];
    const last = lastId ? zoneById(lastId) : null;
    const tile = (big, label) => `<div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:12px;padding:0.75rem;text-align:center;">
        <div style="font-size:22px;font-weight:800;">${big}</div><div style="font-size:12px;color:var(--text-muted);">${label}</div></div>`;

    document.getElementById("popupTitle").textContent = "My Stats";
    const body = document.getElementById("popupBody");
    body.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:0.6rem;margin-bottom:1rem;">
            ${tile(total >= 60 ? formatPlaytime(total) : "0m", "total play time")}
            ${tile(tried.size, "games tried")}
            ${tile(pct + "%", `of ${library} games explored`)}
            ${tile(favs, "favorites")}
        </div>
        <h4 style="margin:0 0 0.5rem;">Most played</h4>
        ${top.length ? top.map((x, i) => `
            <div style="display:flex;align-items:center;gap:0.6rem;margin-bottom:0.45rem;cursor:pointer;" onclick="closePopup(); openZone(zoneById('${esc(x.id)}'))" title="Play">
                <span style="width:1.2rem;color:var(--text-muted);font-weight:700;">${i + 1}</span>
                <span style="flex:0 0 38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;">${esc(x.zone.name)}</span>
                <span style="flex:1;height:8px;border-radius:99px;background:var(--bg-secondary);overflow:hidden;">
                    <span style="display:block;height:100%;width:${Math.max(4, Math.round(x.sec / max * 100))}%;background:var(--primary);border-radius:99px;"></span></span>
                <span style="flex:0 0 4.5rem;text-align:right;font-size:13px;color:var(--text-muted);">${formatPlaytime(x.sec)}</span>
            </div>`).join("") : `<p style="color:var(--text-muted);">Play a game for a minute and it'll show up here.</p>`}
        <p style="font-size:13px;color:var(--text-muted);margin:1rem 0 0;">
            ${last ? `Last played: <b>${esc(last.name)}</b>. ` : ""}
            ${uid ? `You've rated ${votes} game${votes === 1 ? "" : "s"} and reported ${reports}.` : "Sign in to keep these stats on every computer."}
        </p>
        <button class="settings-button" style="margin-top:1rem;background:var(--surface-hover);" onclick="resetMyStats()">Reset my stats</button>`;
    body.contentEditable = false;
    document.getElementById("popupOverlay").style.display = "flex";
}
async function resetMyStats() {
    if (!(await askConfirm("Your play time and recently played list will be cleared. Favorites and game progress are kept.", { title: "Reset your stats?", confirmText: "Reset", danger: true }))) return;
    try { localStorage.removeItem(LIB_KEYS.playtime); localStorage.removeItem(LIB_KEYS.recent); } catch {}
    // Play time given back by a grant counts as play time too
    try { if (typeof achNote === "function") achNote(a => { if (a.bonus) a.bonus.sec = 0; }); } catch {}
    refreshCards();
    openStatsPanel();
}

// ── Loading screen ──────────────────────────────────────────────────────────
// Big games (measured by the nightly game check, js/game-extras.js) say so while
// they load, so nobody closes one thinking it's stuck
const BIG_GAME_KB = 60 * 1024;
function bigGameNote(file) {
    const kb = typeof gameSizeKb === "function" ? gameSizeKb(file) : null;
    if (!kb || kb < BIG_GAME_KB) return "";
    return `This is a big game (${formatGameSize(kb)}), so it can take a minute to load. It's not stuck.`;
}
// ── Not enough memory (RAM) for a game ──────────────────────────────────────
// Browsers only say roughly how much memory the device has (2, 4, 8 GB...), and
// Firefox and Safari don't say at all: no warning there. How much a game needs
// isn't known, so it goes by the measured download, which unpacks to several
// times its size. "8" can mean more than 8 on some browsers, so it never warns.
const LOW_RAM_KB = [[2, 60 * 1024], [4, 200 * 1024]];   // up to this many GB: warn from this size
const LOW_RAM_OK_KEY = "gnmath-low-ram-ok";              // games the player chose to play anyway
function lowRamWarning(file) {
    const ram = navigator.deviceMemory;
    const kb = typeof gameSizeKb === "function" ? gameSizeKb(file) : null;
    if (!ram || !kb) return "";
    const rule = LOW_RAM_KB.find(([gb]) => ram <= gb);
    if (!rule || kb < rule[1]) return "";
    try { if (JSON.parse(localStorage.getItem(LOW_RAM_OK_KEY) || "[]").includes(String(file.id))) return ""; } catch {}
    return `This device has about ${ram} GB of memory, and ${file.name} is a heavy game (${formatGameSize(kb)} download). It may run slowly, freeze or crash the tab. Closing other tabs first helps.`;
}
function rememberLowRamOk(id) {
    try {
        const list = JSON.parse(localStorage.getItem(LOW_RAM_OK_KEY) || "[]").filter(x => x !== String(id));
        list.push(String(id));
        localStorage.setItem(LOW_RAM_OK_KEY, JSON.stringify(list.slice(-200)));
    } catch {}
}
function gameLoadingScreenHtml(file) {
    const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const cover = coverSources(file.cover)[0] || "";
    const bigNote = bigGameNote(file);
    // The site's accent color, so the screen matches the style in use
    let accent = "#fc2651";
    try { const c = getComputedStyle(document.body).getPropertyValue("--primary").trim(); if (/^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%deg]+\))$/i.test(c)) accent = c; } catch {}
    return `<!doctype html><html><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%;color:#e2e8f0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
        body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:16px;box-sizing:border-box;background:#0b1120;
            background:radial-gradient(ellipse at 50% 35%,color-mix(in srgb,${accent} 22%,#0f172a) 0%,#0b1120 70%)}
        .cv{position:relative;width:150px;height:150px}
        .cv img{width:100%;height:100%;object-fit:cover;border-radius:24px;box-shadow:0 14px 40px rgba(0,0,0,.55);animation:float 3s ease-in-out infinite}
        .cv::after{content:"";position:absolute;inset:-6px;border-radius:30px;border:2px solid ${accent};opacity:.5;animation:pulse 1.8s ease-out infinite}
        @keyframes float{50%{transform:translateY(-6px)}}
        @keyframes pulse{0%{transform:scale(.96);opacity:.6}100%{transform:scale(1.12);opacity:0}}
        h1{font-size:22px;margin:4px 0 0;max-width:90vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .bar{width:min(280px,80vw);height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}
        #gn-load-fill{height:100%;width:0;border-radius:99px;background:${accent};transition:width .3s ease}
        #gn-load-fill.ind{width:35%;animation:slide 1.1s ease-in-out infinite}
        @keyframes slide{0%{transform:translateX(-110%)}100%{transform:translateX(300%)}}
        #gn-load-status{margin:0;color:#94a3b8;font-size:14px;min-height:1.3em;max-width:90vw}
        .big{margin:0;color:#cbd5e1;font-size:13px;max-width:min(360px,90vw);opacity:.85}
        @media (prefers-reduced-motion:reduce){.cv img,.cv::after{animation:none}#gn-load-fill.ind{animation-duration:3s}}
    </style></head><body>
        ${cover ? `<div class="cv"><img src="${esc(cover)}" alt=""></div>` : ""}
        <h1>${esc(file.name)}</h1>
        <div class="bar"><div id="gn-load-fill" class="ind"></div></div>
        <p id="gn-load-status">Finding the fastest source…</p>
        ${bigNote ? `<p class="big">${esc(bigNote)}</p>` : ""}
    </body></html>`;
}

// ── Keyboard shortcuts panel ("?") ──────────────────────────────────────────
function showShortcuts() {
    const panic = typeof getPanicKey === "function" ? panicKeyName(getPanicKey()) : "`";
    const panicOn = typeof getPanicKeyEnabled !== "function" || getPanicKeyEnabled();
    const rows = [
        ["/", "Jump to the search box"],
        [panic, panicOn ? "Panic: leave instantly for your safe website (works during games too)" : "Panic key (turned off in Settings)"],
        ["Alt+M", "Mute or unmute the game you're playing"],
        ["?", "Show this list"],
        ["Esc", "Close a panel, menu or dialog"],
        ["Tab", "Move between buttons and links; Enter or Space presses them"],
        ["← →", "Scroll a row of games (Tab to the row first)"]
    ];
    document.getElementById("popupTitle").textContent = "Keyboard shortcuts";
    const body = document.getElementById("popupBody");
    body.innerHTML = "";
    const table = document.createElement("table");
    table.className = "shortcuts";
    for (const [key, what] of rows) {
        const tr = table.insertRow();
        const k = tr.insertCell(); const kbd = document.createElement("kbd"); kbd.textContent = key; k.appendChild(kbd);
        tr.insertCell().textContent = what;
    }
    const note = document.createElement("p");
    note.style.cssText = "margin:1rem 0 0;font-size:13px;color:var(--text-muted);";
    note.textContent = "Shortcuts don't work while you're typing in a box. You can change the panic key in Settings.";
    body.append(table, note);
    body.contentEditable = false;
    document.getElementById("popupOverlay").style.display = "flex";
}
window.addEventListener("keydown", e => {
    if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
    if (zoneViewer.style.display === "flex") return;
    e.preventDefault();
    showShortcuts();
});

// ── "/" jumps to search ─────────────────────────────────────────────────────
window.addEventListener("keydown", e => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
    if (zoneViewer.style.display === "flex") return; // a game is open
    e.preventDefault();
    searchBar.focus();
    searchBar.select();
});

// ── Shared ratings + broken reports (Firestore: gameStats/s0 … s15) ─────────
// Each shard doc holds { "z<id>": { v: { <uid>: 1 | -1 }, r: { <uid>: timestamp } } }.
// Rules only let a signed-in user change their own entry.
let gameStats = {};   // { "<id>": { up, down, reports, v: {uid: ±1}, r: {uid: ms} } }
function shardFor(id) { const n = Number(id) || 0; return "s" + (((n % STATS_SHARDS) + STATS_SHARDS) % STATS_SHARDS); }
function getZoneStats(id) { return gameStats[String(id)] || { up: 0, down: 0, reports: 0, v: {}, r: {} }; }

// ── Trusted reporters ───────────────────────────────────────────────────────
// Accounts the owner trusts (set in the owner panel, saved in owner-settings.json).
// One recent "broken" report from a trusted account flags the game right away.
// Safe because the database rules only let an account write reports under its own id.
const TRUSTED_REPORTERS_KEY = "gnmath-owner-trusted-reporters";
function getTrustedReporters() {
    try {
        const list = JSON.parse(localStorage.getItem(TRUSTED_REPORTERS_KEY) || "[]");
        return Array.isArray(list) ? list.filter(x => x && typeof x.uid === "string" && x.uid) : [];
    } catch { return []; }
}
function setTrustedReporters(list) {
    try { localStorage.setItem(TRUSTED_REPORTERS_KEY, JSON.stringify(list)); } catch {}
}
function isTrustedReporter(uid) { return !!uid && getTrustedReporters().some(x => x.uid === uid); }
function hasTrustedReport(stats) {
    const cutoff = Date.now() - BROKEN_REPORT_DAYS * 86400000;
    return Object.entries(stats.r || {}).some(([uid, ms]) => ms >= cutoff && isTrustedReporter(uid));
}
function isFlaggedBroken(statsOrId) {
    const s = typeof statsOrId === "object" && statsOrId ? statsOrId : getZoneStats(statsOrId);
    return s.reports >= BROKEN_FLAG_THRESHOLD || hasTrustedReport(s);
}
function ratingScore(id) {
    const s = getZoneStats(id);
    return (s.up + 1) / (s.up + s.down + 2); // smoothed % liked, so 1 vote doesn't beat 50
}
function summarizeStats(raw) {
    const out = {};
    const cutoff = Date.now() - BROKEN_REPORT_DAYS * 86400000;
    for (const [zk, entry] of Object.entries(raw)) {
        const id = zk.slice(1);
        const fixed = Number(entry.fixed) || 0;
        const v = entry.v || {};
        // Reports from before an admin marked the game fixed don't count
        const r = Object.fromEntries(Object.entries(entry.r || {}).filter(([, ms]) => ms > fixed));
        const values = Object.values(v);
        out[id] = {
            up: values.filter(x => x === 1).length,
            down: values.filter(x => x === -1).length,
            reports: Object.values(r).filter(ms => ms >= cutoff).length,
            v, r, fixed
        };
    }
    return out;
}
function applyGameStatsRaw(raw) {
    writeJson(LIB_KEYS.statsCache, { t: Date.now(), raw });
    gameStats = summarizeStats(raw);
    setTimeout(checkFixedReports, 3000);
    scheduleFullRefresh();
    const open = document.getElementById("zoneId")?.textContent;
    if (open && zoneViewer.style.display === "flex") updateRatingBar(open);
}
async function loadGameStats({ force = false } = {}) {
    const cached = readJson(LIB_KEYS.statsCache, null);
    if (cached && cached.raw) gameStats = summarizeStats(cached.raw);
    // Refreshes less often when lots of people are online (firebase-pace.js)
    const maxAge = typeof fbEvery === "function" ? fbEvery(STATS_CACHE_MS) : STATS_CACHE_MS;
    if (!force && cached && Date.now() - cached.t < maxAge) return;
    if (typeof cloudDb === "undefined" || !cloudDb) return;
    if (!force && typeof fbBackgroundPaused === "function" && fbBackgroundPaused()) return;
    // The GN 2.0 Server keeps a live copy (no Firebase reads for this browser)
    try {
        if (typeof HOME_SERVER !== "undefined" && HOME_SERVER && !((window.gnHomeDownUntil || 0) > Date.now())) {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 6000);
            const res = await fetch(HOME_SERVER + "/api/game-stats", { cache: "no-store", signal: ctrl.signal }).finally(() => clearTimeout(timer));
            const j = res.ok ? await res.json() : null;
            if (j && j.raw && typeof j.raw === "object") { applyGameStatsRaw(j.raw); return; }
        }
    } catch {}
    try {
        const snap = await cloudDb.collection("gameStats").get();
        if (typeof noteFbOk === "function") noteFbOk();
        const raw = {};
        snap.docs.forEach(doc => {
            const data = doc.data() || {};
            for (const [zk, entry] of Object.entries(data)) {
                if (!/^z-?\d+$/.test(zk) || !entry || typeof entry !== "object") continue;
                const dest = raw[zk] || (raw[zk] = { v: {}, r: {} });
                for (const [uid, val] of Object.entries(entry.v || {})) if (val === 1 || val === -1) dest.v[uid] = val;
                // When an admin last marked the game fixed (older reports stop counting)
                if (entry.fixed) {
                    const fms = typeof entry.fixed.toMillis === "function" ? entry.fixed.toMillis() : Number(entry.fixed) || 0;
                    dest.fixed = Math.max(dest.fixed || 0, fms);
                }
                for (const [uid, ts] of Object.entries(entry.r || {})) {
                    const ms = ts && typeof ts.toMillis === "function" ? ts.toMillis() : Number(ts) || 0;
                    dest.r[uid] = Math.max(dest.r[uid] || 0, ms);
                }
            }
        });
        applyGameStatsRaw(raw);
    } catch (e) {
        if (typeof noteFbError === "function") noteFbError(e);
        console.warn("Couldn't load ratings/reports", e);
    }
}
function updateRatingBar(id) {
    const s = getZoneStats(id);
    const uid = cloudUser && cloudUser.uid;
    const mine = uid ? s.v[uid] : undefined;
    const up = document.getElementById("rateUp"), down = document.getElementById("rateDown");
    if (!up || !down) return;
    document.getElementById("rateUpCount").textContent = s.up || "";
    document.getElementById("rateDownCount").textContent = s.down || "";
    up.classList.toggle("voted", mine === 1);
    down.classList.toggle("voted", mine === -1);
}
function statsErrorText(e) {
    const code = (e && e.code) || "";
    if (code.includes("permission-denied") || /insufficient permissions/i.test((e && e.message) || ""))
        return "this feature isn't switched on yet (the site owner needs to update the database rules).";
    return (e && e.message) || String(e);
}
function needAccountFor(what) {
    if (typeof FIREBASE_CONFIG === "undefined" || !FIREBASE_CONFIG) { notify(`${what} isn't available on this site.`); return true; }
    if (!cloudUser) {
        notify(`Sign in or create a free account to use ${what.toLowerCase()}, so each person only counts once.`);
        openAccountPanel();
        return true;
    }
    if (typeof isSuspended === "function" && isSuspended()) {
        notify(`This account is suspended, so ${what.toLowerCase()} is turned off for it.`, { type: "error" });
        return true;
    }
    return false;
}
async function writeGameStat(id, field, value, { remove = false } = {}) {
    const zk = "z" + String(id);
    const uid = cloudUser.uid;
    const stored = remove ? firebase.firestore.FieldValue.delete()
        : field === "r" ? firebase.firestore.FieldValue.serverTimestamp() : value;
    await cloudDb.collection("gameStats").doc(shardFor(id)).set({
        [zk]: { [field]: { [uid]: stored } },
        last: { z: zk, u: uid }
    }, { merge: true });
    // Update our local copy right away so the UI reacts instantly
    const cached = readJson(LIB_KEYS.statsCache, { t: 0, raw: {} });
    const entry = cached.raw[zk] || (cached.raw[zk] = { v: {}, r: {} });
    if (field === "v") { if (remove) delete entry.v[uid]; else entry.v[uid] = value; }
    if (field === "r") entry.r[uid] = Date.now();
    writeJson(LIB_KEYS.statsCache, cached);
    gameStats = summarizeStats(cached.raw);
}
async function rateCurrentZone(value) {
    const id = document.getElementById("zoneId").textContent;
    if (!id || needAccountFor("Rating games")) return;
    const current = getZoneStats(id).v[cloudUser.uid];
    try {
        // Clicking your current vote again removes it
        await writeGameStat(id, "v", value, { remove: current === value });
        updateRatingBar(id);
        refreshCards();
    } catch (e) {
        console.error(e);
        notify("Couldn't save your rating: " + statsErrorText(e), { type: "error" });
    }
}
async function reportBrokenShared(zone) {
    if (needAccountFor("Reporting broken games")) return;
    const trusted = isTrustedReporter(cloudUser && cloudUser.uid);
    const how = trusted
        ? `You're a trusted reporter, so your report flags this game for everyone right away. Report it again later to take the flag back off.`
        : `When ${BROKEN_FLAG_THRESHOLD} or more people report a game within ${BROKEN_REPORT_DAYS} days, it gets a warning flag for everyone.`;
    if (!(await askConfirm(how + " What the game said and this device's details (browser, screen, graphics) are sent along, to help fix it.", { title: `Report "${zone.name}" as broken?`, confirmText: "Report" }))) return;
    try {
        await writeGameStat(zone.id, "r", true);
        if (typeof sendBrokenDiag === "function") sendBrokenDiag(zone);
        refreshCards();
        notify(`Thanks, "${zone.name}" was reported. It has ${getZoneStats(zone.id).reports} report(s) in the last ${BROKEN_REPORT_DAYS} days.`, { type: "success" });
    } catch (e) {
        console.error(e);
        notify("Couldn't send the report: " + statsErrorText(e), { type: "error" });
    }
}

// ── Admins: mark a game fixed ───────────────────────────────────────────────
// Saves when the game was fixed: broken reports from before then stop counting
// (so its warning flag goes away for everyone), and the Game check list hides
// it until a later nightly check finds it failing again. The reports themselves
// are kept, so each person who reported it gets a thank-you pop-up
// (checkFixedReports below). Database rules let only admins set "fixed".
async function markGameFixed(id, { confirm = true } = {}) {
    id = String(id);
    if (!cloudUser || !cloudDb || typeof isSiteAdmin !== "function" || !isSiteAdmin()) {
        notify("Only admins can mark games fixed.", { type: "error" });
        return false;
    }
    const zone = typeof zoneById === "function" ? zoneById(id) : null;
    const name = zone ? zone.name : `Game #${id}`;
    const n = Object.keys(getZoneStats(id).r || {}).length;
    if (confirm && !(await askConfirm(`${n ? `This clears its ${n} broken report${n === 1 ? "" : "s"} and takes the warning off for everyone. ${n === 1 ? "The person" : "Everyone"} who reported it gets a thank-you pop-up.` : "It has no broken reports right now."} It also leaves the Game check list until a later nightly check finds it failing again.`,
        { title: `Mark "${name}" fixed?`, confirmText: "Mark fixed" }))) return false;
    const zk = "z" + id;
    try {
        await cloudDb.collection("gameStats").doc(shardFor(id)).set({
            [zk]: { fixed: firebase.firestore.FieldValue.serverTimestamp() },
            last: { z: zk, u: cloudUser.uid }
        }, { merge: true });
    } catch (e) {
        console.error(e);
        notify("Couldn't mark it fixed: " + statsErrorText(e), { type: "error" });
        return false;
    }
    // The reports' "What the game said" too
    try {
        const snap = await cloudDb.collection("brokenDiag").where("gameId", "==", id).get();
        await Promise.all(snap.docs.map(d => d.ref.delete().catch(() => {})));
    } catch (e) { console.warn("Couldn't clear the report details", e); }
    const cached = readJson(LIB_KEYS.statsCache, { t: 0, raw: {} });
    const entry = cached.raw[zk] || (cached.raw[zk] = { v: {}, r: {} });
    entry.fixed = Date.now();
    writeJson(LIB_KEYS.statsCache, cached);
    gameStats = summarizeStats(cached.raw);
    // The owner's own browser tally too
    if (typeof getBrokenReports === "function") { const local = getBrokenReports(); if (local[id]) { delete local[id]; setBrokenReports(local); } }
    if (typeof logAction === "function") logAction("mark_fixed", id, name, n ? `cleared ${n} broken report${n === 1 ? "" : "s"}` : "");
    refreshCards();
    notify(`"${name}" is marked fixed.`, { type: "success" });
    return true;
}

// ── Thanking people whose report got fixed ──────────────────────────────────
// When staff mark a game fixed (markGameFixed) or a "Report a problem" bug
// report as Fixed (Admin → Feedback), the person who reported it gets a pop-up
// saying so, with a thank-you. Shown once per report for the account (what was
// shown is kept in saves/<uid>/meta/fixThanks, so another Chromebook won't show
// it again), never while a game is open, and only for fixes from the last 14 days.
// That document is only read when this device has something to show.
const FIX_THANKS_SEEN_KEY = "gnmath-fix-thanks-seen";
const FIX_THANKS_DAYS = 14;
const FIX_FEEDBACK_EVERY_MS = 6 * 3600000;   // bug reports: one small database read per 6 hours at most
let fixThanksBusy = false;
async function checkFixedReports() {
    if (fixThanksBusy || typeof cloudUser === "undefined" || !cloudUser || cloudUser.isAnonymous || typeof cloudDb === "undefined" || !cloudDb) return;
    if (typeof zoneViewer !== "undefined" && zoneViewer && zoneViewer.style.display === "flex") return;   // don't interrupt a game
    if (document.hidden || document.querySelector(".dialog-overlay")) return;
    fixThanksBusy = true;
    try {
        const uid = cloudUser.uid, now = Date.now(), cutoff = now - FIX_THANKS_DAYS * 86400000;
        const seen = readJson(FIX_THANKS_SEEN_KEY, {}) || {};
        // Forget ones too old to show again, so the list stays small
        for (const [k, t] of Object.entries(seen)) if (!(t >= cutoff - 86400000) && k !== "fbAt") delete seen[k];
        const items = [];
        // Games: a report of mine from before the game was marked fixed
        const raw = (readJson(LIB_KEYS.statsCache, {}) || {}).raw || {};
        for (const [zk, entry] of Object.entries(raw)) {
            const fixed = Number(entry && entry.fixed) || 0, mine = Number(entry && entry.r && entry.r[uid]) || 0;
            if (!fixed || !mine || mine >= fixed || fixed < cutoff) continue;
            const key = `g:${zk}:${uid}`;
            if (seen[key] >= fixed) continue;
            const zone = typeof zoneById === "function" ? zoneById(zk.slice(1)) : null;
            seen[key] = fixed;
            if (zone) items.push({ kind: "game", name: zone.name, zone, key, at: fixed });
        }
        // "Report a problem" bug reports marked Fixed
        if (typeof cloudDb !== "undefined" && cloudDb && !(now - (Number(seen.fbAt) || 0) < FIX_FEEDBACK_EVERY_MS)) {
            seen.fbAt = now;
            try {
                const snap = await cloudDb.collection("feedback").where("uid", "==", uid).where("status", "==", "fixed").get();
                for (const d of snap.docs) {
                    const f = d.data() || {}, at = f.reviewedAt && typeof f.reviewedAt.toMillis === "function" ? f.reviewedAt.toMillis() : 0;
                    if (f.type !== "bug" || !at || at < cutoff || seen["f:" + d.id]) continue;
                    seen["f:" + d.id] = at;
                    items.push({ kind: "bug", name: String(f.title || "your report").slice(0, 80), note: String(f.note || "").slice(0, 200), key: "f:" + d.id, at });
                    // Gamble Zone tokens for it (the server checks it's really fixed, and pays once)
                    if (typeof gzEarnBug === "function") gzEarnBug(d.id).then(got => { if (got && typeof notify === "function") notify(`+${got.toLocaleString()} tokens for a report that got something fixed.`, { type: "success", duration: 7000 }); });
                }
            } catch (e) { console.warn("Couldn't check for fixed bug reports", e); }
        }
        if (items.length) {
            // Already shown on another device? (the account's list wins)
            let cloudSeen = null;
            const ref = cloudDb.collection("saves").doc(uid).collection("meta").doc("fixThanks");
            try { cloudSeen = ((await ref.get()).data() || {}).seen || {}; } catch (e) { console.warn("Couldn't read which fixes were shown", e); }
            if (cloudSeen) {
                for (const [k, t] of Object.entries(cloudSeen)) if (t >= cutoff - 86400000) seen[k] = Math.max(Number(seen[k]) || 0, Number(t) || 0);
                for (let i = items.length - 1; i >= 0; i--) if (cloudSeen[items[i].key] >= items[i].at) items.splice(i, 1);
                if (items.length) {
                    const keep = {};
                    for (const [k, t] of Object.entries(seen)) if (k !== "fbAt" && t >= cutoff - 86400000) keep[k] = t;
                    ref.set({ seen: keep }).catch(e => console.warn("Couldn't save which fixes were shown", e));
                }
            }
        }
        writeJson(FIX_THANKS_SEEN_KEY, seen);
        if (!items.length) return;
        const games = items.filter(i => i.kind === "game"), bugs = items.filter(i => i.kind === "bug");
        const quote = list => list.map(i => `"${i.name}"`).join(", ");
        const parts = [];
        if (games.length) parts.push(games.length === 1
            ? `You reported ${quote(games)} as broken, and it's fixed now.`
            : `You reported these games as broken, and they're fixed now: ${quote(games)}.`);
        if (bugs.length) parts.push(bugs.length === 1
            ? `Your problem report ${quote(bugs)} was fixed.${bugs[0].note ? ` Note from staff: ${bugs[0].note}` : ""}`
            : `Your problem reports ${quote(bugs)} were fixed.`);
        parts.push("Thank you for reporting it! It really helps make GN 2.0 better.");
        const playable = games.length === 1 ? games[0].zone : null;
        const choice = await askChoice(parts.join(" "), {
            title: items.length === 1 ? "Your report was fixed" : "Your reports were fixed",
            choices: playable ? [{ value: "ok", label: "Nice" }, { value: "play", label: "Play it", primary: true }] : [{ value: "ok", label: "Nice", primary: true }]
        });
        if (choice === "play" && playable && typeof openZone === "function") openZone(playable);
    } catch (e) {
        console.warn("Couldn't check for fixed reports", e);
    } finally {
        fixThanksBusy = false;
    }
}
setInterval(checkFixedReports, 60000);

// Remove every rating and report this account made (used by Delete account).
// The rules allow one game per write, so this writes once per game touched.
async function removeMyGameStats(uid) {
    const snap = await cloudDb.collection("gameStats").get();
    const del = firebase.firestore.FieldValue.delete();
    for (const doc of snap.docs) {
        const data = doc.data() || {};
        for (const [zk, entry] of Object.entries(data)) {
            if (!/^z-?\d+$/.test(zk) || !entry || typeof entry !== "object") continue;
            const mine = (entry.v && uid in entry.v) || (entry.r && uid in entry.r);
            if (!mine) continue;
            await doc.ref.set({ [zk]: { v: { [uid]: del }, r: { [uid]: del } }, last: { z: zk, u: uid } }, { merge: true });
        }
    }
    try { localStorage.removeItem(LIB_KEYS.statsCache); } catch {}
}

// Load cached stats immediately, then fresh ones once Firebase is ready
gameStats = summarizeStats((readJson(LIB_KEYS.statsCache, {}) || {}).raw || {});
(function waitForDb(tries) {
    if (typeof cloudDb !== "undefined" && cloudDb) return loadGameStats();
    if (tries > 0) setTimeout(() => waitForDb(tries - 1), 500);
})(40);
// Checked every minute; loadGameStats decides whether the saved copy is old enough
setInterval(() => { if (!document.hidden) loadGameStats(); }, 60000);

// Every full redraw reads favorites, play time and hidden games once instead of
// once per card (see withCardCache in app.js).
["sortZones", "applyFilters", "displayFeaturedZones", "renderPersonalRows", "refreshCards", "renderOriginalsShelf", "renderMultiplayerShelf"].forEach(name => {
    const original = window[name];
    if (typeof original !== "function") return;
    window[name] = function (...args) { return withCardCache(() => original.apply(this, args)); };
});
// Games already drawn before this file loaded (a slow download of this file, or a
// saved sort that drew them early) are missing their badges, ratings and the
// Recent and Favorites rows: sort and draw them again now
if (Array.isArray(zones) && zones.length && typeof sortZones === "function") {
    try { featuredContainer.innerHTML = ""; sortZones(); } catch (e) { console.warn("Redrawing games after library.js loaded failed", e); }
}
