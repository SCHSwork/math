// ════════════════════════════════════════════════════════════════════════════
// The token shop and profile cards on GN 2.0 (loaded when first opened).
// Tokens are won in Gamble Zone (play/gamblezone); the GN 2.0 Server keeps them
// and everything bought (server/casino.js). Here players spend them without
// going to Gamble Zone:
//   Profile    icon, frame, banner, showcase slots, and which games to show off
//   Site look  Gamble Zone exclusive scenes, colors, cursors, golden cards, VIP
//   Abilities  Jumpscares, Pranks and Shields
//   Gifts      send tokens to a friend (daily limits on the server)
//   More       longer Save Rewind, boosting ideas, priority game requests
// openProfileCard(uid) shows anyone's card (clicking a name on the site).
// openPlayers() lists who's on now and finds anyone by username.
// ════════════════════════════════════════════════════════════════════════════
let tshState = null;   // { shop, me }
const TSH_TABS = [["earn", "Earn", "trophy"], ["profile", "Profile", "user"], ["look", "Site look", "palette"], ["abilities", "Abilities", "bolt"], ["gifts", "Gifts", "gift"], ["more", "More", "sparkle"]];
const tshFmt = n => Math.floor(n).toLocaleString();
const tshWhen = t => new Date(t).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
const tshShort = n => n >= 1e6 ? (n / 1e6).toString().replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toString().replace(/\.0$/, "") + "K" : String(n);

async function openTokenShop(tab = "profile", opts = {}) {
    if (typeof cloudUser === "undefined" || !cloudUser) { notify("Sign in to use tokens."); openAccountPanel(); return; }
    document.getElementById("popupTitle").textContent = "Shop";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = `<div class="tsh">
        <div class="tsh-top">
            <div class="tsh-bal">${gzIco("coins", 26)}<span><b id="tsh-bal">…</b><small>tokens</small></span></div>
            <p>Earn tokens by playing games (see Earn) or win them in Gamble Zone, then spend them here. They're free and just for fun.</p>
            <a class="settings-button tsh-play" href="play/gamblezone/" target="_blank">${gnIcon("dice")} Play for tokens</a>
        </div>
        <nav class="tsh-tabs" role="tablist">${TSH_TABS.map(([k, l, i]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}">${gnIcon(i)}<span>${l}</span></button>`).join("")}</nav>
        <div id="tsh-main" class="tsh-main"><p class="tsh-note">Loading…</p></div>
    </div>`;
    document.getElementById("popupOverlay").style.display = "flex";
    body.querySelectorAll(".tsh-tabs button").forEach(b => b.onclick = () => tshTab(b.dataset.tab));
    document.activeElement?.blur?.();
    try { tshState = await gzApi("get", "me"); }
    catch (e) { document.getElementById("tsh-main").innerHTML = `<p class="tsh-note">Couldn't reach the shop: ${escapeHtmlText(e.message || String(e))}</p>`; return; }
    tshTab(tab, opts);
}
function tshMe() { return tshState.me; }
function tshTab(tab, opts = {}) {
    document.querySelectorAll(".tsh-tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    const bal = document.getElementById("tsh-bal");
    if (bal) bal.textContent = tshFmt(tshMe().bal);
    const main = document.getElementById("tsh-main");
    if (!main) return;
    main.innerHTML = "";
    ({ earn: tshEarn, profile: tshProfile, look: tshLook, abilities: tshAbilities, gifts: tshGifts, more: tshMore })[tab](main, opts);
}
const tshItems = slot => tshState.shop.filter(i => i.slot === slot);
const TSH_CONS = ["ability", "shield", "rewind", "boost"];   // bought again and again (adds uses or time)
const tshOwns = i => i.price === 0 || tshMe().inv.includes(i.slot + ":" + i.id);
// Buy (or switch to) an item, then redraw the tab
async function tshBuy(i, tab) {
    const owned = tshOwns(i) && !TSH_CONS.includes(i.slot);
    try {
        if (owned) await gzApi("post", "equip", { slot: i.slot, id: i.id });
        else {
            if (tshMe().bal < i.price) { notify(`You need ${tshFmt(i.price - tshMe().bal)} more tokens for that.`, { type: "error" }); return; }
            if (i.price >= 50000 && !(await askConfirm(`Buy ${i.name} for ${tshFmt(i.price)} tokens?`, { title: "Buy it?", confirmText: "Buy" }))) return;
            const d = await gzApi("post", "buy", { slot: i.slot, id: i.id });
            if (d.ability) notify(d.ability.kind === "1" ? `Bought! You have ${d.ability.uses} to use.` : `Bought! Yours until ${new Date(d.ability.until).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}.`,
                { type: "success", duration: 9000, action: { label: "Use now", onClick: () => tshUseNow() } });
            else if (d.shieldUntil) notify(`Shielded until ${new Date(d.shieldUntil).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}.`, { type: "success" });
            else if (d.boost) notify(d.boost.kind === "glow" ? `Your name glows until ${tshWhen(d.boost.until)}.` : `You're in the Spotlight until ${tshWhen(d.boost.until)}.`,
                d.boost.kind === "spot" ? { type: "success", duration: 9000, action: { label: "See it", onClick: () => openPlayers() } } : { type: "success" });
            else if (d.rewindUntil) notify(`Save Rewind keeps 7 days until ${new Date(d.rewindUntil).toLocaleDateString()}.`, { type: "success" });
            else notify(`Bought ${i.name}!`, { type: "success" });
            if (i.slot === "site" && typeof gzRefresh === "function") gzRefresh();
            // Don't wait for the live update: Account -> Abilities should have it now
            if (d.ability && typeof loadMyPerks === "function") loadMyPerks(cloudUser, true).then(() => { if (typeof rentChanged === "function") rentChanged(); });
        }
        tshState = await gzApi("get", "me");
        tshTab(tab);
        gzFlairCache.delete(cloudUser.uid);
    } catch (e) { notify("Couldn't do that: " + (e.message || e), { type: "error" }); }
}
function tshItemEl(i, tab, preview, { equipped = false, note = "" } = {}) {
    const own = tshOwns(i), cons = TSH_CONS.includes(i.slot);
    const el = document.createElement("div");
    el.className = "tsh-item" + (equipped ? " on" : "") + (own && !cons ? " own" : "");
    const label = equipped ? "In use" : own && !cons ? (["site"].includes(i.slot) ? "Owned" : "Use") : i.price ? tshShort(i.price) : "Free";
    el.innerHTML = `<div class="tsh-pv">${preview}</div><b>${escapeHtmlText(i.name)}</b>${note ? `<small>${note}</small>` : ""}
        <button type="button" class="tsh-btn ${equipped ? "on" : own && !cons ? "own" : "buy"}" ${equipped ? "disabled" : ""}>${!own || cons ? gzIco("coins", 14) : ""}${label}</button>`;
    const btn = el.querySelector("button");
    if (i.slot === "site" && own) btn.onclick = () => { closePopup(); if (typeof openSettingsPanel === "function") { openSettingsPanel(); setTimeout(() => document.getElementById("gz-perks")?.scrollIntoView({ block: "center" }), 300); } };
    else if (!equipped) btn.onclick = () => tshBuy(i, tab);
    if (!own && tshMe().bal < i.price) el.classList.add("short");
    return el;
}
function tshSection(main, title, hint, items) {
    const h = document.createElement("h4");
    h.className = "tsh-h";
    h.textContent = title;
    main.appendChild(h);
    if (hint) { const p = document.createElement("p"); p.className = "tsh-note"; p.innerHTML = hint; main.appendChild(p); }
    const grid = document.createElement("div");
    grid.className = "tsh-grid";
    items.forEach(x => grid.appendChild(x));
    main.appendChild(grid);
    return grid;
}

// ── Profile ──────────────────────────────────────────────────────────────────
function tshProfile(main) {
    const me = tshMe(), look = me.look || {};
    const wrap = document.createElement("div");
    wrap.className = "tsh-profile";
    wrap.innerHTML = `<div class="tsh-preview">${gzCardHtml({ ...look, name: me.name, showcase: me.showcase, bal: me.bal })}
        <button type="button" class="finder-chip" id="tsh-show">${gnIcon("star")} Pick showcase games (${me.showSlots} slot${me.showSlots === 1 ? "" : "s"})</button></div>`;
    main.appendChild(wrap);
    gzCardGames(wrap);
    wrap.querySelector("#tsh-show").onclick = () => tshPickShowcase();
    const eq = me.eq || {};
    tshSection(main, "Profile picture", "Shows on your profile card and next to your name around GN 2.0.",
        tshItems("picon").map(i => tshItemEl(i, "profile", gzAvatar(i.v, "none", 44), { equipped: eq.picon === i.id || (!eq.picon && i.id === "user") })));
    tshSection(main, "Frame", "", tshItems("frame").map(i => tshItemEl(i, "profile", gzAvatar(look.picon || "user", i.v, 44), { equipped: (eq.frame || "none") === i.id })));
    tshSection(main, "Banner", "", tshItems("banner").map(i => tshItemEl(i, "profile", `<span class="gz-banner bn-${i.v}"></span>`, { equipped: (eq.banner || "default") === i.id })));
    const nameIs = v => v === "rainbow" ? ` class="tsh-name gz-rainbow-name"` : ` class="tsh-name"` + (/^#[0-9a-f]{3,8}$/i.test(v || "") ? ` style="color:${v}"` : "");
    tshSection(main, "Name color", "Your name's color on your card and next to your name around GN 2.0.",
        tshItems("namecolor").map(i => tshItemEl(i, "profile", `<b${nameIs(i.v)}>${escapeHtmlText(me.name || "Name")}</b>`, { equipped: (eq.namecolor || "none") === i.id })));
    tshSection(main, "Title", "A tag shown after your name.",
        tshItems("title").map(i => tshItemEl(i, "profile", i.v ? `<span class="gz-title">${escapeHtmlText(i.v)}</span>` : `<span class="tsh-note" style="margin:0">None</span>`, { equipped: (eq.title || "none") === i.id })));
    tshSection(main, "Showcase slots", "Show off up to three favorite games on your card.", tshItems("showcase").map(i => tshItemEl(i, "profile", `<span class="tsh-slots">${Array.from({ length: Number(i.v) }, () => "<i></i>").join("")}</span>`)));
}
// Choose the games on your card: from your favorites and recent games
function tshPickShowcase() {
    const me = tshMe(), max = me.showSlots;
    const ids = [...new Set([...(me.showcase || []), ...(typeof getFavorites === "function" ? getFavorites() : []), ...(typeof getRecent === "function" ? getRecent() : [])].map(String))];
    const games = ids.map(id => (typeof zones !== "undefined" ? zones : []).find(z => String(z.id) === id)).filter(Boolean).slice(0, 40);
    const main = document.getElementById("tsh-main");
    main.innerHTML = `<h4 class="tsh-h">Pick up to ${max} game${max === 1 ? "" : "s"} for your card</h4><p class="tsh-note">From your favorites and recently played games.${max < 3 ? " Buy more showcase slots in Profile." : ""}</p>`;
    if (!games.length) { main.insertAdjacentHTML("beforeend", `<p class="tsh-note">Play or favorite a few games first.</p>`); }
    const chosen = new Set((me.showcase || []).map(String));
    const grid = document.createElement("div");
    grid.className = "tsh-games";
    for (const z of games) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "tsh-game" + (chosen.has(String(z.id)) ? " on" : "");
        const img = document.createElement("img");
        img.alt = ""; img.loading = "lazy";
        if (typeof setCoverImage === "function") setCoverImage(img, z.cover, false);
        const n = document.createElement("span"); n.textContent = z.name;
        b.append(img, n);
        b.onclick = () => {
            const id = String(z.id);
            if (chosen.has(id)) chosen.delete(id);
            else { if (chosen.size >= max) { notify(`You have ${max} slot${max === 1 ? "" : "s"}. Take one off first, or buy another slot.`); return; } chosen.add(id); }
            b.classList.toggle("on", chosen.has(id));
        };
        grid.appendChild(b);
    }
    main.appendChild(grid);
    const row = document.createElement("div");
    row.className = "tsh-row";
    row.innerHTML = `<button type="button" class="settings-button" id="tsh-save">Save</button><button type="button" class="finder-chip" id="tsh-cancel">Cancel</button>`;
    main.appendChild(row);
    row.querySelector("#tsh-cancel").onclick = () => tshTab("profile");
    row.querySelector("#tsh-save").onclick = async () => {
        try { await gzApi("post", "profile/showcase", { games: [...chosen] }); tshState = await gzApi("get", "me"); notify("Showcase saved.", { type: "success" }); tshTab("profile"); }
        catch (e) { notify("Couldn't save it: " + (e.message || e), { type: "error" }); }
    };
}

// ── Site look (Gamble Zone exclusives) ───────────────────────────────────────
function tshLook(main) {
    const perk = id => (typeof GZ_PERKS !== "undefined" ? GZ_PERKS : []).find(p => p.v === (tshState.shop.find(i => i.slot === "site" && i.id === id) || {}).v) || {};
    tshSection(main, "Site look", "Unlocked for good. Owned ones are turned on in Settings → Colors → Gamble Zone exclusives (the button takes you there).",
        tshItems("site").map(i => { const pk = perk(i.id), k = String(i.v).split(":")[0];
            return tshItemEl(i, "look", `<span class="tsh-swatch sw-${k} sw-${String(i.v).replace(/[^a-z]/g, "-")}">${gnIcon({ scene: "palette", theme: "palette", cursor: "sparkle", cards: "star", vip: "crown" }[k] || "sparkle")}</span>`, { note: escapeHtmlText(pk.note || "") }); }));
}

// ── Earn: every way to get tokens besides Gamble Zone, and what came in ──────
function tshEarn(main) {
    const me = tshMe(), e = me.earn || {};
    const perMin = e.perMin || 100, cap = e.playCap || 6000, today = Math.min(cap, e.playToday || 0);
    const pt = Array.isArray(e.pt) ? e.pt : [[1, 5000], [3, 2000], [10, 500]];
    const box = document.createElement("div");
    box.className = "tsh-earn";
    const way = (icon, title, pay, text) => `<div class="tsh-way">${gnIcon(icon)}<div><b>${title}</b> <span class="tsh-pay">${pay}</span><p>${text}</p></div></div>`;
    box.innerHTML = `
        <div class="tsh-play">
            <div class="tsh-play-top"><b>Playing games today</b><span>${tshFmt(today)} / ${tshFmt(cap)}</span></div>
            <div class="tsh-bar"><i style="width:${Math.round(today / cap * 100)}%"></i></div>
            <p class="tsh-note">${today >= cap ? "That's all for playing today. It starts again tomorrow." : `${tshFmt(perMin)} tokens for every minute you play, while the game's tab is the one you're using.`}</p>
        </div>
        ${way("game", "Play games", `${tshFmt(perMin)} a minute`, `Up to ${tshFmt(cap)} tokens a day. Only counts while you're signed in and the game is open in front.`)}
        ${way("sparkle", "Try new games", `${tshFmt(e.newGame || 300)} each`, "The first time you play a game added in the last 2 weeks (the New tab).")}
        ${way("bug", "Report broken games", `${tshFmt(e.report || 2000)} each`, "When a game you reported as broken, or a problem you reported, gets fixed by staff.")}
        ${way("trophy", "Poly Track leaderboard", `up to ${tshFmt(pt[0][1])}`, `A verified time in a track's top 10 on GN 2.0's leaderboard: ${pt.slice().reverse().map(([top, a]) => `${top === 1 ? "#1" : "top " + top} ${tshFmt(a)}`).join(", ")}. Moving up pays the difference.`)}
        ${way("dice", "Gamble Zone", "it's a gamble", "Win (or lose) tokens on the games in Gamble Zone.")}`;
    main.appendChild(box);
    const log = (e.log || []).slice(0, 8);
    if (log.length) {
        const h = document.createElement("h4"); h.className = "tsh-h"; h.textContent = "Recently earned"; main.appendChild(h);
        const ul = document.createElement("div"); ul.className = "tsh-log";
        ul.innerHTML = log.map(l => `<div><span>${escapeHtmlText(l.note || "Earned")}</span><b>+${tshFmt(l.a)}</b><small>${typeof plAgo === "function" ? plAgo(l.at) : ""}</small></div>`).join("");
        main.appendChild(ul);
    }
}

// ── Abilities and Shields ────────────────────────────────────────────────────
// Straight to Account → Abilities (with what was just bought loaded first)
async function tshUseNow() {
    if (typeof loadMyPerks === "function") await loadMyPerks(cloudUser, true);
    if (typeof rentChanged === "function") rentChanged();
    openAbilitiesPanel();
}
function tshAbilities(main) {
    if (typeof myPerks === "function" && myPerks()) {
        const go = document.createElement("button");
        go.type = "button"; go.className = "settings-button tsh-use";
        go.innerHTML = `${gnIcon("bolt")} Use your abilities`;
        go.onclick = () => tshUseNow();
        main.appendChild(go);
    }
    tshSection(main, "Abilities", "Use them on other players in Account → Abilities. One use is used up; a 24-hour pass works again after a wait. Someone who was just hit can't be hit again for 5 minutes.",
        tshItems("ability").map(i => tshItemEl(i, "abilities", `<span class="tsh-ab ${i.v.startsWith("scare") ? "scare" : "troll"}">${gnIcon(i.v.startsWith("scare") ? "ghost" : "dice")}<small>${i.v.endsWith("day") ? "24h" : "1 use"}</small></span>`)));
    tshSection(main, "Shield", "Other players' Jumpscares and Pranks can't reach you while it lasts. Buying more adds time.",
        tshItems("shield").map(i => tshItemEl(i, "abilities", `<span class="tsh-ab shield">${gnIcon("shield")}<small>${({ 60: "1 hour", 1440: "24 hours", 10080: "7 days" })[i.v] || ""}</small></span>`)));
}

// ── Gifts ────────────────────────────────────────────────────────────────────
async function tshGifts(main, opts = {}) {
    main.innerHTML = `<h4 class="tsh-h">Send tokens to a friend</h4>
        <p class="tsh-note" id="tsh-gift-limits">Checking your limits…</p>
        <form class="tsh-gift" id="tsh-gift" autocomplete="off">
            <label class="submit-field"><span>Their username</span><input id="tsh-gift-to" maxlength="20" spellcheck="false" data-lpignore="true" value="${escapeHtmlText(opts.to || "")}"></label>
            <label class="submit-field"><span>Tokens</span><input id="tsh-gift-n" type="number" min="100" step="100" placeholder="At least 100"></label>
            <label class="submit-field"><span>Note (optional, they'll see it)</span><input id="tsh-gift-note" maxlength="80"></label>
            <button type="submit" class="settings-button">${gnIcon("gift")} Send</button>
        </form>
        <p class="tsh-note">They get a pop-up in Gamble Zone saying who sent them tokens. To keep things fair, you can send up to 250,000 tokens a day, and each player can get up to 500,000 a day in gifts.</p>`;
    // Found before asking the server: the player can open another tab of the shop while it answers
    const limits = main.querySelector("#tsh-gift-limits"), form = main.querySelector("#tsh-gift");
    try {
        const l = await gzApi("get", "gift/limits");
        limits.textContent = l.canSend
            ? `You can send ${tshFmt(l.sendLeft)} more tokens today.`
            : l.bets < l.minBets ? `You can send gifts after ${l.minBets} bets in Gamble Zone (you've made ${l.bets}).` : `You can send gifts from ${new Date(l.readyAt).toLocaleDateString([], { month: "long", day: "numeric" })} (3 days after you first played Gamble Zone).`;
    } catch (e) { limits.textContent = ""; }
    form.onsubmit = async e => {
        e.preventDefault();
        const to = document.getElementById("tsh-gift-to").value.trim(), n = Math.floor(Number(document.getElementById("tsh-gift-n").value));
        if (!to || !n) { notify("Fill in who and how many.", { type: "error" }); return; }
        if (!(await askConfirm(`Send ${tshFmt(n)} tokens to ${to}?`, { title: "Send tokens?", confirmText: "Send" }))) return;
        try {
            const d = await gzApi("post", "gift", { to, amount: n, note: document.getElementById("tsh-gift-note").value });
            notify(`Sent ${tshFmt(n)} tokens to ${d.to}.`, { type: "success" });
            tshState = await gzApi("get", "me");
            tshTab("gifts");
        } catch (err) { notify(err.message || String(err), { type: "error", duration: 8000 }); }
    };
    if (opts.to) setTimeout(() => document.getElementById("tsh-gift-n")?.focus(), 50);
}

// ── More: Save Rewind, boosting ideas, priority requests ─────────────────────
function tshMore(main) {
    const me = tshMe();
    tshSection(main, "Fun extras", [
        me.glowUntil > Date.now() ? `Your name glows until <b>${tshWhen(me.glowUntil)}</b>.` : "Make your name glow everywhere it shows on GN 2.0.",
        me.spotUntil > Date.now() ? `You're in the Spotlight until <b>${tshWhen(me.spotUntil)}</b>.` : "The Spotlight puts you at the top of the Players list for everyone to see.",
        "Buying more adds time."].join(" "),
        tshItems("boost").map(i => tshItemEl(i, "more", i.v.startsWith("glow")
            ? `<b class="tsh-name gz-glow"${me.look && /^#/.test(me.look.namecolor || "") ? ` style="color:${me.look.namecolor}"` : ""}>${escapeHtmlText(me.name || "Name")}</b>`
            : `<span class="gz-spot">${gnIcon("star")} Spotlight</span>`)));
    tshSection(main, "Save Rewind", me.rewindUntil > Date.now()
        ? `Your hourly save snapshots are kept <b>7 days</b> until ${new Date(me.rewindUntil).toLocaleDateString([], { month: "long", day: "numeric" })}. Buying more adds 30 days.`
        : "Save Rewind keeps an hourly snapshot of your game progress for 48 hours. This keeps them for 7 days, for 30 days.",
        tshItems("rewind").map(i => tshItemEl(i, "more", `<span class="tsh-ab rewind">${gnIcon("history")}<small>7 days</small></span>`)));
    const box = document.createElement("div");
    box.className = "tsh-cards";
    box.innerHTML = `
        <div class="tsh-card">${gnIcon("vote")}<b>Boost an idea</b><p>Push an idea up the ideas board: 5,000 tokens a vote (up to 20 of yours on one idea).</p><button type="button" class="finder-chip" id="tsh-ideas">Open the ideas board</button></div>
        <div class="tsh-card">${gnIcon("upload")}<b>Priority game request</b><p>Put a game you sent in at the top of the staff's list: 25,000 tokens. Staff still decide.</p><button type="button" class="finder-chip" id="tsh-sub">Send in a game</button></div>
        <div class="tsh-card">${gnIcon("gift")}<b>Gifts</b><p>Send tokens to a friend.</p><button type="button" class="finder-chip" id="tsh-gift-go">Send tokens</button></div>`;
    main.appendChild(box);
    box.querySelector("#tsh-ideas").onclick = () => openIdeasBoard();
    box.querySelector("#tsh-sub").onclick = () => openSubmitGame();
    box.querySelector("#tsh-gift-go").onclick = () => tshTab("gifts");
}

// ── Profile cards ────────────────────────────────────────────────────────────
// p: { name, namecolor, title, vip, picon, frame, banner, showcase, rank, best, bal }
function gzCardHtml(p) {
    const glow = p.glow ? " gz-glow" : "";
    const nc = p.namecolor === "rainbow" ? ` class="gz-rainbow-name${glow}"` : (/^#[0-9a-f]{3,8}$/i.test(p.namecolor || "") ? ` style="color:${p.namecolor}"` : "") + (glow ? ` class="${glow.trim()}"` : "");
    const stats = [p.rank ? `#${p.rank} richest` : "", typeof p.bal === "number" ? `${tshFmt(p.bal)} tokens` : "", p.best ? `biggest win ${tshFmt(p.best)}` : ""].filter(Boolean);
    return `<div class="gz-card">
        <div class="gz-banner bn-${/^[a-z]+$/.test(p.banner || "") ? p.banner : "default"}"></div>
        <div class="gz-card-body">
            ${gzAvatar(p.picon || "", p.frame || "none", 76, p.name)}
            <div class="gz-card-name"><b${nc}>${escapeHtmlText(p.name || "Player")}</b>${p.vip ? `<span class="gz-vip" title="VIP">${gnIcon("crown")}</span>` : ""}</div>
            ${p.title ? `<span class="gz-title">${escapeHtmlText(p.title)}</span>` : ""}
            ${p.spot ? `<span class="gz-spot">${gnIcon("star")} In the Spotlight</span>` : ""}
            ${stats.length ? `<small class="gz-card-stats">${stats.join(" · ")}</small>` : ""}
            <div class="gz-card-games" data-games="${escapeHtmlText((p.showcase || []).join(","))}"></div>
        </div></div>`;
}
// Fill in the showcase games (covers and names) in a drawn card
function gzCardGames(root) {
    root.querySelectorAll(".gz-card-games").forEach(box => {
        const ids = (box.dataset.games || "").split(",").filter(Boolean);
        box.innerHTML = "";
        for (const id of ids) {
            const z = (typeof zones !== "undefined" ? zones : []).find(x => String(x.id) === id);
            if (!z) continue;
            const b = document.createElement("button");
            b.type = "button";
            b.className = "gz-card-game";
            b.title = "Play " + z.name;
            const img = document.createElement("img");
            img.alt = "";
            if (typeof setCoverImage === "function") setCoverImage(img, z.cover, false);
            const n = document.createElement("span"); n.textContent = z.name;
            b.append(img, n);
            b.onclick = () => { closePopup(); openZone(z); };
            box.appendChild(b);
        }
        if (!box.children.length) box.remove();
    });
}
async function openProfileCard(uid, nameHint = "", opts = {}) {
    document.getElementById("popupTitle").textContent = "Profile";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = `<div class="gz-card-pop"><p class="tsh-note">Loading…</p></div>`;
    document.getElementById("popupOverlay").style.display = "flex";
    let p = null, on = null;
    await Promise.all([
        fetch(GZ_API + "profile/" + encodeURIComponent(uid)).then(r => r.json()).then(j => { p = j; }).catch(() => {}),
        fetch(PLAYERS_API + "/" + encodeURIComponent(uid), { cache: "no-store" }).then(r => r.json()).then(j => { on = j && j.exists ? j : null; }).catch(() => {})
    ]);
    if (!body.querySelector(".gz-card-pop")) return;   // closed or replaced meanwhile
    const mine = typeof cloudUser !== "undefined" && cloudUser && cloudUser.uid === uid;
    const name = (p && p.name) || (on && on.name) || String(nameHint || "").trim() || "Player";
    const box = body.querySelector(".gz-card-pop");
    box.innerHTML = gzCardHtml(p && p.exists ? p : { name });
    gzCardGames(box);
    // Online now (and what they're playing), or when they were last on
    const st = on ? plStatus(on) : "";
    if (st) box.querySelector(".gz-card-name")?.insertAdjacentHTML("afterend", `<small class="pl-status${on.on ? " on" : ""}">${escapeHtmlText(st)}</small>`);
    if (opts.back) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "finder-chip pl-back";
        b.innerHTML = `${gnIcon("back")} All players`;
        b.onclick = () => opts.back();
        box.prepend(b);
    }
    const row = document.createElement("div");
    row.className = "tsh-row";
    if (mine) row.innerHTML = `<button type="button" class="settings-button">${gnIcon("palette")} Edit my profile</button>`;
    else if (typeof cloudUser !== "undefined" && cloudUser) row.innerHTML = `<button type="button" class="settings-button">${gnIcon("gift")} Send ${escapeHtmlText(name)} tokens</button>`;
    row.querySelector("button")?.addEventListener("click", () => mine ? openTokenShop("profile") : openTokenShop("gifts", { to: name }));
    if (row.children.length) box.appendChild(row);
    if (!(p && p.exists)) box.insertAdjacentHTML("beforeend", `<p class="tsh-note" style="text-align:center">${mine ? "Play Gamble Zone to win tokens and make your card your own." : "They haven't set up their card yet."}</p>`);
}

// ── Players ──────────────────────────────────────────────────────────────────
// Who's on GN 2.0 now, who was on today, and a search for anyone by username.
// From the GN 2.0 Server (/api/players): no Firebase reads.
const PLAYERS_API = GZ_API.replace(/\/api\/gz\/$/, "/api/players");
function plAgo(t) {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
    const d = Math.floor(h / 24);
    return d < 30 ? `${d} day${d === 1 ? "" : "s"} ago` : new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
}
function plGameName(g) {
    const z = g && typeof zones !== "undefined" ? zones.find(x => String(x.id) === String(g)) : null;
    return z ? z.name : "";
}
function plStatus(p) {
    if (p.on) { const g = plGameName(p.g); return g ? `Playing ${g}` : "Online now"; }
    return p.seen ? `Last on ${plAgo(p.seen)}` : "";
}
let plState = { q: "", timer: 0, seq: 0 };
async function openPlayers(q = "") {
    document.getElementById("popupTitle").textContent = "Players";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = `<div class="pl">
        <label class="pl-search">${gnIcon("search")}<input id="pl-q" type="search" maxlength="20" placeholder="Find a player by username" spellcheck="false" autocomplete="off" data-lpignore="true"></label>
        <div id="pl-list" class="pl-list"><p class="tsh-note">Loading…</p></div>
    </div>`;
    document.getElementById("popupOverlay").style.display = "flex";
    const input = document.getElementById("pl-q");
    input.value = q;
    input.oninput = () => { clearTimeout(plState.timer); plState.timer = setTimeout(() => plLoad(input.value), 250); };
    plLoad(q);
    if (!q) setTimeout(() => input.focus({ preventScroll: true }), 50);
}
async function plLoad(q) {
    q = String(q || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    plState.q = q;
    const seq = ++plState.seq, list = document.getElementById("pl-list");
    if (!list) return;
    let d;
    try {
        const r = await fetch(PLAYERS_API + (q ? "?q=" + encodeURIComponent(q) : ""), { cache: "no-store" });
        if (!r.ok) throw new Error("status " + r.status);
        d = await r.json();
    } catch (e) {
        if (seq === plState.seq) list.innerHTML = `<p class="tsh-note">Couldn't load players right now. Try again in a moment.</p>`;
        return;
    }
    if (seq !== plState.seq || !document.getElementById("pl-list")) return;
    list.innerHTML = "";
    const me = typeof cloudUser !== "undefined" && cloudUser ? cloudUser.uid : "";
    const section = (title, rows, empty) => {
        const h = document.createElement("h4"); h.className = "tsh-h"; h.textContent = title; list.appendChild(h);
        if (!rows.length) { const p = document.createElement("p"); p.className = "tsh-note"; p.textContent = empty; list.appendChild(p); return; }
        const box = document.createElement("div"); box.className = "pl-rows";
        for (const p of rows) box.appendChild(plRow(p, p.uid === me));
        list.appendChild(box);
    };
    if (q) section("Results", d.results || [], `Nobody called "${q}" has been on GN 2.0 yet.`);
    else {
        if (d.spotlight && d.spotlight.length) {
            section("In the Spotlight", d.spotlight, "");
            list.querySelectorAll(".pl-rows:last-of-type .pl-row").forEach(r => r.classList.add("spot"));
        }
        section(`Online now${d.online && d.online.length ? ` (${d.online.length})` : ""}`, d.online || [], "Nobody signed in is on right now.");
        section("On today", d.recent || [], "Nobody else has been on today.");
    }
    plFlair(list);
}
function plRow(p, mine) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pl-row" + (p.on ? " on" : "");
    b.dataset.uid = p.uid;
    b.innerHTML = `<span class="pl-av">${gzAvatar("", "none", 36, p.name)}</span>
        <span class="pl-who"><b>${escapeHtmlText(p.name)}${mine ? " <small>(you)</small>" : ""}</b><small>${escapeHtmlText(plStatus(p) || "")}</small></span>
        ${p.on ? `<span class="pl-dot" title="Online now"></span>` : ""}`;
    b.onclick = () => openProfileCard(p.uid, p.name, { back: () => openPlayers(plState.q) });
    return b;
}
// Their picture, frame, name color, VIP and title, the same as anywhere on the site
async function plFlair(root) {
    const rows = [...root.querySelectorAll(".pl-row")];
    if (!rows.length || typeof gzFlairFor !== "function") return;
    const flair = await gzFlairFor(rows.map(r => r.dataset.uid));
    for (const r of rows) {
        const f = flair.get(r.dataset.uid);
        if (!f) continue;
        const name = r.querySelector(".pl-who b");
        if (f.picon && typeof GZ_PICONS !== "undefined" && GZ_PICONS[f.picon]) r.querySelector(".pl-av").innerHTML = gzAvatar(f.picon, f.frame, 36);
        if (f.namecolor === "rainbow") name.classList.add("gz-rainbow-name");
        else if (/^#[0-9a-f]{3,8}$/i.test(f.namecolor || "")) name.style.color = f.namecolor;
        if (f.glow) name.classList.add("gz-glow");
        if (f.vip) name.insertAdjacentHTML("beforeend", `<span class="gz-vip" title="VIP">${gnIcon("crown")}</span>`);
        if (f.title) name.insertAdjacentHTML("afterend", `<span class="gz-title">${escapeHtmlText(f.title)}</span>`);
    }
}
