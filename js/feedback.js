// ═════════════════════════════════════════════════════════════════════════════
// Report a problem / Suggest a feature.
// Signed-in players send reports (a broken game, a site bug, bad content…) and
// feature ideas. Each one is saved in Firestore (feedback/<id>) with the
// account that sent it. Only that account and the mods (game admins, see
// admins/<uid>) can read reports. Mods review everything in Admin Panel →
// Reports & ideas: they can confirm, mark fixed or reject reports, and approve,
// mark done or reject ideas, with a note the sender sees.
// Approved ideas show on a public ideas list where signed-in players can
// upvote them, so mods can see what people want most.
// ═════════════════════════════════════════════════════════════════════════════
const FEEDBACK_CATEGORIES = {
    game: "A game doesn't work",
    content: "Something inappropriate or harmful",
    ads: "Ads, popups or a sketchy game",
    site: "Something on the site is broken",
    account: "Account or cloud saves",
    other: "Something else"
};
const FEEDBACK_STATUS = {
    bug: {
        open: "Waiting for a mod",
        confirmed: "Confirmed, being worked on",
        fixed: "Fixed",
        rejected: "✖ Closed"
    },
    feature: {
        open: "Waiting for a mod",
        approved: "Approved, on the ideas list",
        done: "Added to the site",
        rejected: "✖ Not planned"
    }
};
const FEEDBACK_LIMIT = { count: 5, perMs: 60 * 60 * 1000 };   // per account per hour, on this device
const FEEDBACK_SENT_KEY = "gnmath-feedback-sent";

function fbTally(r, w) { if (typeof fbCount === "function") fbCount(r, w); }
function feedbackTime(f) {
    const t = f.createdAt;
    const d = t && typeof t.toDate === "function" ? t.toDate() : (t ? new Date(t) : null);
    return d && !isNaN(d) ? d : null;
}
function feedbackDate(f) { const d = feedbackTime(f); return d ? d.toLocaleDateString() : ""; }
function feedbackReady(action) {
    if (typeof FIREBASE_CONFIG === "undefined" || !FIREBASE_CONFIG || typeof cloudDb === "undefined" || !cloudDb) {
        notify("Reports and ideas need the account system, which couldn't load on this network right now.", { type: "error" });
        return false;
    }
    if (!cloudUser) {
        notify(`Sign in or create a free account to ${action}. It lets you see what the mods say back.`);
        openAccountPanel();
        return false;
    }
    if (typeof isSuspended === "function" && isSuspended()) { notify("This account is suspended, so it can't send reports or ideas.", { type: "error" }); return false; }
    return true;
}
function feedbackRateOk() {
    let sent = [];
    try { sent = JSON.parse(localStorage.getItem(FEEDBACK_SENT_KEY) || "[]"); } catch {}
    sent = sent.filter(t => Date.now() - t < FEEDBACK_LIMIT.perMs);
    return sent.length < FEEDBACK_LIMIT.count;
}
function feedbackNoteSent() {
    let sent = [];
    try { sent = JSON.parse(localStorage.getItem(FEEDBACK_SENT_KEY) || "[]"); } catch {}
    sent = sent.filter(t => Date.now() - t < FEEDBACK_LIMIT.perMs);
    sent.push(Date.now());
    try { localStorage.setItem(FEEDBACK_SENT_KEY, JSON.stringify(sent)); } catch {}
}
// Short, non-personal description of the device, to help reproduce bugs
function feedbackContext() {
    const ua = navigator.userAgent;
    const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /CrOS/.test(ua) ? "Chrome (Chromebook)" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other browser";
    const os = /CrOS/.test(ua) ? "ChromeOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
    const down = typeof mirrorDown !== "undefined" && mirrorDown.size ? ` · sources down: ${[...mirrorDown].join(", ")}` : "";
    return `${browser}${os ? " on " + os : ""} · ${screen.width}×${screen.height}${down}`.slice(0, 200);
}

// type: "bug" or "feature"; zone: the game it's about (optional)
// "Report a problem" and "Suggest a feature" open the Messages inbox with the
// form on the right (openInbox below).
function openFeedback(type = "bug", { zone = null } = {}) {
    if (!feedbackReady(type === "feature" ? "suggest a feature" : "report a problem")) return;
    if (!zone && type === "bug" && typeof zoneViewer !== "undefined" && zoneViewer.style.display === "flex" && typeof currentGameId !== "undefined") {
        zone = (typeof zones !== "undefined" ? zones : []).find(z => String(z.id) === String(currentGameId)) || null;
    }
    openInbox({ compose: type, zone });
}
// The form for a new report or idea, drawn into `root`
function drawFeedbackForm(root, type, zone) {
    const isBug = type === "bug";
    const field = (label, html, hint) => `<label class="submit-field"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ""}</label>`;
    root.innerHTML = `
        <div class="ibx-head"><button type="button" class="finder-chip ibx-back" aria-label="Back to your conversations">${gnIcon("back") || "&larr;"}</button>
            <div><h3>${isBug ? "Report a problem" : "Suggest a feature"}</h3>
            <p>${isBug
            ? "Tell the mods what went wrong. They can see your report and reply to it here."
            : "Got an idea to make GN 2.0 better? Mods review every idea, and approved ones go on the ideas board where everyone can vote."}</p></div></div>
        <form id="fb-form" class="submit-form" autocomplete="off" novalidate>
            ${isBug ? field("What kind of problem? *", `<select id="fb-cat">${Object.entries(FEEDBACK_CATEGORIES).map(([k, v]) => `<option value="${k}" ${zone && k === "game" ? "selected" : ""}>${escapeHtmlText(v)}</option>`).join("")}</select>`) : ""}
            ${isBug ? `<div id="fb-game-wrap">${field("Which game?", `<input id="fb-game" maxlength="80" list="fb-game-list" placeholder="Game name (if it's about a game)" value="${zone ? escapeHtmlText(zone.name) : ""}"><datalist id="fb-game-list"></datalist>`)}</div>` : ""}
            ${field(isBug ? "Short summary *" : "Your idea in a few words *", `<input id="fb-title" maxlength="80" required placeholder="${isBug ? "e.g. Slope freezes after 10 seconds" : "e.g. A dark-blue theme"}">`)}
            ${field(isBug ? "What happened? *" : "Tell us more", `<textarea id="fb-details" maxlength="1000" rows="4" placeholder="${isBug ? "What did you do, what did you expect, and what happened instead?" : "How would it work? Why would it help?"}"></textarea>`, isBug ? "Please don't include personal info like your full name or school." : "")}
            ${isBug ? `<label class="random-check"><input type="checkbox" id="fb-ctx" checked> Include my browser and screen size (helps fix bugs): <span class="fb-ctx-text"></span></label>` : ""}
            <p id="fb-error" class="submit-error" role="alert" hidden></p>
            <button type="submit" class="settings-button" id="fb-send">${isBug ? "Send report" : "Send idea"}</button>
        </form>`;
    const ctx = root.querySelector(".fb-ctx-text");
    if (ctx) ctx.textContent = feedbackContext();
    const list = root.querySelector("#fb-game-list");
    if (list && typeof zones !== "undefined") {
        const recent = (typeof getRecent === "function" ? getRecent() : []).map(id => zones.find(z => String(z.id) === String(id))).filter(Boolean);
        list.innerHTML = recent.slice(0, 20).map(z => `<option value="${escapeHtmlText(z.name)}">`).join("");
    }
    const cat = root.querySelector("#fb-cat");
    const syncCat = () => { const w = root.querySelector("#fb-game-wrap"); if (w) w.hidden = !["game", "ads", "content"].includes(cat.value); };
    if (cat) { cat.addEventListener("change", syncCat); syncCat(); }
    root.querySelector("#fb-form").onsubmit = e => { e.preventDefault(); sendFeedback(type, zone); };
    setTimeout(() => root.querySelector(zone ? "#fb-title" : (cat ? "#fb-cat" : "#fb-title"))?.focus(), 50);
}

// ── Messages inbox ──────────────────────────────────────────────────────────
// Left: buttons for a new report, a new idea and the ideas board, then every
// report and idea you sent (and conversations a mod started), unread ones first.
// Right: the open conversation (report, mod note and the chat), or a form.
// On a narrow screen only one side shows at a time.
let ibxItems = [], ibxActive = "";
const ibxIcon = f => f.byMod ? "chat" : f.type === "feature" ? "bulb" : "warning";
async function openInbox({ compose = "", zone = null, select = "" } = {}) {
    if (!feedbackReady(compose === "feature" ? "suggest a feature" : compose ? "report a problem" : "see your messages")) return;
    document.getElementById("popupTitle").textContent = "Messages";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = `<div class="ibx">
        <aside class="ibx-side">
            <div class="ibx-new">
                <button type="button" class="settings-button" data-new="bug">${gnIcon("warning")} Report a problem</button>
                <div class="ibx-new-row">
                    <button type="button" class="finder-chip" data-new="feature">${gnIcon("bulb")} Suggest a feature</button>
                    <button type="button" class="finder-chip" data-ideas>${gnIcon("vote")} Ideas board</button>
                </div>
            </div>
            <h4>Your conversations</h4>
            <div class="ibx-list" id="ibx-list"><p class="ibx-empty">Loading…</p></div>
        </aside>
        <section class="ibx-main" id="ibx-main"></section>
    </div>`;
    body.querySelectorAll("[data-new]").forEach(b => b.onclick = () => ibxCompose(b.dataset.new, null));
    body.querySelector("[data-ideas]").onclick = () => openIdeasBoard();
    document.getElementById("popupOverlay").style.display = "flex";
    ibxActive = "";
    if (compose) ibxCompose(compose, zone);
    await ibxLoad();
    if (select) ibxOpen(select);
    else if (!compose) {
        const first = ibxItems.find(f => Number(f.unreadP) > 0) || ibxItems[0];
        if (first) ibxOpen(first.id); else ibxCompose("bug", null);
    }
}
async function ibxLoad() {
    try {
        const snap = await cloudDb.collection("feedback").where("uid", "==", cloudUser.uid).get();
        fbTally(Math.max(1, snap.size), 0);
        const last = f => Math.max(feedbackTime(f) || 0, f.lastMsgAt && f.lastMsgAt.toMillis ? f.lastMsgAt.toMillis() : 0);
        ibxItems = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (Number(b.unreadP) > 0) - (Number(a.unreadP) > 0) || last(b) - last(a)).slice(0, 60);
    } catch (e) {
        console.warn("Couldn't load your reports", e);
        const l = document.getElementById("ibx-list");
        if (l) l.innerHTML = `<p class="ibx-empty">Couldn't load your conversations. Try again in a moment.</p>`;
        return;
    }
    ibxDrawList();
}
function ibxDrawList() {
    const box = document.getElementById("ibx-list");
    if (!box) return;
    box.innerHTML = "";
    if (!ibxItems.length) { box.innerHTML = `<p class="ibx-empty">Nothing yet. Reports and ideas you send show up here, with any replies from the mods.</p>`; return; }
    for (const f of ibxItems) {
        const unread = Number(f.unreadP) || 0;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ibx-item" + (f.id === ibxActive ? " active" : "") + (unread ? " unread" : "");
        b.dataset.id = f.id;
        const ic = gnIconEl(ibxIcon(f));
        ic.classList.add("ibx-ic", "t-" + (f.byMod ? "mod" : f.type));
        const txt = document.createElement("span");
        txt.className = "ibx-txt";
        const t = document.createElement("b");
        t.textContent = f.title;
        const sub = document.createElement("small");
        sub.textContent = [f.byMod ? "From the mods" : FEEDBACK_STATUS[f.type]?.[f.status] || f.status, feedbackDate(f)].filter(Boolean).join(" · ");
        txt.append(t, sub);
        b.append(ic, txt);
        if (unread) { const n = document.createElement("span"); n.className = "ibx-badge"; n.textContent = unread; b.appendChild(n); }
        else if (f.msgN) { const n = document.createElement("span"); n.className = "ibx-count"; n.textContent = f.msgN; n.title = `${f.msgN} message${f.msgN === 1 ? "" : "s"}`; b.appendChild(n); }
        b.onclick = () => ibxOpen(f.id);
        box.appendChild(b);
    }
}
function ibxShowMain(on) { document.querySelector(".ibx")?.classList.toggle("show-main", on); }
function ibxCompose(type, zone) {
    const main = document.getElementById("ibx-main");
    if (!main) return;
    ibxActive = "";
    ibxDrawList();
    drawFeedbackForm(main, type, zone);
    main.querySelector(".ibx-back").onclick = () => ibxShowMain(false);
    ibxShowMain(true);
}
async function ibxOpen(fid) {
    const main = document.getElementById("ibx-main");
    if (!main) return;
    let f = ibxItems.find(x => x.id === fid);
    if (!f) {
        try { const d = await cloudDb.collection("feedback").doc(fid).get(); fbTally(1, 0); if (d.exists) { f = { id: d.id, ...d.data() }; ibxItems.unshift(f); } } catch {}
        if (!f) { notify("That report isn't there any more.", { type: "error" }); return; }
    }
    ibxActive = f.id;
    ibxDrawList();
    const isBug = f.type === "bug";
    main.innerHTML = "";
    const head = document.createElement("div");
    head.className = "ibx-head";
    head.innerHTML = `<button type="button" class="finder-chip ibx-back" aria-label="Back to your conversations">${gnIcon("back") || "&larr;"}</button>`;
    const hb = document.createElement("div");
    const h = document.createElement("h3");
    h.replaceChildren(gnIconEl(ibxIcon(f)), " " + f.title);
    const chips = document.createElement("div");
    chips.className = "ibx-chips";
    const chip = (text, cls = "") => { if (!text) return; const c = document.createElement("span"); c.className = "ibx-chip " + cls; c.textContent = text; chips.appendChild(c); };
    chip(f.byMod ? "From the mods" : FEEDBACK_STATUS[f.type]?.[f.status] || f.status, "st-" + (f.byMod ? "mod" : f.status));
    if (isBug && !f.byMod) chip(FEEDBACK_CATEGORIES[f.category] || "");
    chip(f.gameName ? "Game: " + f.gameName : "");
    chip(feedbackDate(f));
    hb.append(h, chips);
    head.appendChild(hb);
    head.querySelector(".ibx-back").onclick = () => ibxShowMain(false);
    main.appendChild(head);
    if (f.details) { const p = document.createElement("p"); p.className = "ibx-details"; p.textContent = f.details; main.appendChild(p); }
    if (f.note) { const n = document.createElement("div"); n.className = "ibx-note"; n.replaceChildren(gnIconEl("shield"), Object.assign(document.createElement("span"), { textContent: "Mod note: " + f.note })); main.appendChild(n); }
    const chat = document.createElement("div");
    chat.className = "ibx-chat";
    main.appendChild(chat);
    mountReportChat(chat, f, { asMod: false });
    if (f.status === "open" && !f.byMod) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "finder-chip ibx-withdraw";
        del.textContent = "Withdraw this " + (isBug ? "report" : "idea");
        del.onclick = async () => {
            if (!(await askConfirm(`Withdraw "${f.title}"?`, { confirmText: "Withdraw", danger: true }))) return;
            try {
                if (f.msgN) await deleteChatMessages(f.id);
                await cloudDb.collection("feedback").doc(f.id).delete(); fbTally(0, 1);
                ibxItems = ibxItems.filter(x => x.id !== f.id);
                const next = ibxItems[0];
                if (next) ibxOpen(next.id); else ibxCompose("bug", null);
            } catch { notify("Couldn't withdraw it. Try again in a moment.", { type: "error" }); }
        };
        main.appendChild(del);
    }
    ibxShowMain(true);
    // Opening it marks the mods' messages read (mountReportChat); update the list after
    setTimeout(() => { if (ibxActive === f.id) ibxDrawList(); }, 1500);
    setTimeout(() => chat.querySelector("textarea")?.focus(), 80);
}

function feedbackError(msg) {
    const el = document.getElementById("fb-error");
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
}

async function sendFeedback(type, zone) {
    const val = id => (document.getElementById(id)?.value || "").trim();
    const isBug = type === "bug";
    const category = isBug ? val("fb-cat") : "idea";
    const title = val("fb-title"), details = val("fb-details");
    const gameWrap = document.getElementById("fb-game-wrap");
    const gameName = isBug && gameWrap && !gameWrap.hidden ? val("fb-game") : "";
    if (!title) return feedbackError(isBug ? "Please add a short summary." : "Please write your idea in a few words.");
    if (isBug && details.length < 5) return feedbackError("Please say what happened, so the mods can find the problem.");
    if (!feedbackRateOk()) return feedbackError("You've sent a lot in the last hour. Please wait a bit before sending more.");
    const match = gameName && typeof zones !== "undefined" ? (zone && zone.name === gameName ? zone : zones.find(z => z.name.toLowerCase() === gameName.toLowerCase())) : null;
    feedbackError("");
    const btn = document.getElementById("fb-send");
    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
        const ref = await cloudDb.collection("feedback").add({
            uid: cloudUser.uid,
            username: currentUsername().slice(0, 40),
            type,
            category,
            title: title.slice(0, 80),
            details: details.slice(0, 1000),
            gameId: match ? String(match.id).slice(0, 12) : "",
            gameName: gameName.slice(0, 80),
            context: isBug && document.getElementById("fb-ctx")?.checked ? feedbackContext() : "",
            status: "open",
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        fbTally(0, 1);
        feedbackNoteSent();
        notify(isBug ? "Thanks! Your report was sent to the mods." : "Thanks! Your idea was sent to the mods.", { type: "success" });
        if (document.getElementById("ibx-list")) { await ibxLoad(); ibxOpen(ref.id); }
        else { document.getElementById("fb-form")?.reset(); renderMyFeedback(); }
    } catch (e) {
        console.error(e);
        feedbackError("Couldn't send it: " + (typeof statsErrorText === "function" ? statsErrorText(e) : e.message || e));
    } finally {
        btn.disabled = false;
        btn.textContent = isBug ? "Send report" : "Send idea";
    }
}

// The sender's own reports and ideas, with what the mods said
async function renderMyFeedback() {
    const box = document.getElementById("fb-mine");
    if (!box || !cloudUser) return;
    try {
        const snap = await cloudDb.collection("feedback").where("uid", "==", cloudUser.uid).get();
        fbTally(Math.max(1, snap.size), 0);
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (!list.length) { box.innerHTML = ""; return; }
        list.sort((a, b) => (Number(b.unreadP) > 0) - (Number(a.unreadP) > 0) || (feedbackTime(b) || 0) - (feedbackTime(a) || 0));
        box.innerHTML = `<h4>Your reports and messages</h4>`;
        for (const f of list.slice(0, 30)) {
            const row = document.createElement("div");
            row.className = "submit-row";
            const left = document.createElement("div");
            const b = document.createElement("b");
            b.replaceChildren(gnIconEl(f.byMod ? "chat" : f.type === "feature" ? "bulb" : "warning"), " " + f.title);
            const meta = document.createElement("small");
            meta.textContent = f.byMod ? `Message from the mods${feedbackDate(f) ? " · " + feedbackDate(f) : ""}` : `${FEEDBACK_STATUS[f.type]?.[f.status] || f.status}${feedbackDate(f) ? " · " + feedbackDate(f) : ""}`;
            left.append(b, meta);
            if (f.note) {
                const note = document.createElement("small");
                note.className = "fb-mod-note";
                note.textContent = "Mod: " + f.note;
                left.appendChild(note);
            }
            row.appendChild(left);
            const unread = Number(f.unreadP) || 0;
            if (f.msgN || f.byMod || f.type === "bug") {
                const chat = document.createElement("button");
                chat.type = "button";
                chat.className = "finder-chip fb-chat-btn" + (unread ? " fb-chat-new" : "");
                chat.replaceChildren(gnIconEl("chat"), " " + (unread ? `${unread} new` : f.msgN ? `Messages (${f.msgN})` : "Message mods"));
                chat.title = unread ? "A mod messaged you about this" : "Talk to the mods about this report";
                chat.onclick = () => openReportChat(f.id);
                row.appendChild(chat);
            }
            if (f.status === "open") {
                const del = document.createElement("button");
                del.type = "button";
                del.className = "finder-chip";
                del.textContent = "Withdraw";
                del.onclick = async () => {
                    if (!(await askConfirm(`Withdraw "${f.title}"?`, { confirmText: "Withdraw", danger: true }))) return;
                    try { if (f.msgN) await deleteChatMessages(f.id); await cloudDb.collection("feedback").doc(f.id).delete(); fbTally(0, 1); renderMyFeedback(); }
                    catch { notify("Couldn't withdraw it. Try again in a moment.", { type: "error" }); }
                };
                row.appendChild(del);
            }
            box.appendChild(row);
        }
    } catch (e) {
        console.warn("Couldn't load your reports", e);
    }
}

// ── Ideas board: approved ideas everyone can vote on ────────────────────────
async function loadPublicIdeas() {
    const snap = await cloudDb.collection("feedback").where("type", "==", "feature").where("status", "in", ["approved", "done"]).get();
    fbTally(Math.max(1, snap.size), 0);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function openIdeasBoard() {
    if (!feedbackReady("vote on ideas")) return;
    document.getElementById("popupTitle").textContent = "Ideas board";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = `
        <div class="admin-tabs fb-switch" role="tablist">
            <button type="button" role="tab" data-type="bug" aria-selected="false">${gnIcon("warning")} Report a problem</button>
            <button type="button" role="tab" data-type="feature" aria-selected="false">${gnIcon("bulb")} Suggest a feature</button>
            <button type="button" role="tab" data-type="ideas" aria-selected="true">${gnIcon("vote")} Ideas board</button>
        </div>
        <p style="margin:0 0 0.75rem;color:var(--text-muted);font-size:14px;">Ideas the mods approved. Vote for the ones you want most; the most-wanted ones get looked at first.</p>
        <div id="fb-ideas" class="fb-ideas"><p style="color:var(--text-muted);font-size:13px;">Loading ideas…</p></div>`;
    body.querySelectorAll(".fb-switch button").forEach(b => b.onclick = () => { if (b.dataset.type !== "ideas") openFeedback(b.dataset.type); });
    document.getElementById("popupOverlay").style.display = "flex";
    const box = document.getElementById("fb-ideas");
    let ideas;
    try { ideas = await loadPublicIdeas(); }
    catch (e) { box.innerHTML = `<p class="submit-error">Couldn't load ideas: ${escapeHtmlText(typeof statsErrorText === "function" ? statsErrorText(e) : e.message || e)}</p>`; return; }
    if (!ideas.length) { box.innerHTML = `<p style="color:var(--text-muted);font-size:13px;">No approved ideas yet. Be the first to suggest one!</p>`; return; }
    // Votes, plus votes boosted with Gamble Zone tokens (js/gz-shop.js, server/casino.js)
    const votes = f => Object.keys(f.votes || {}).length + (Number(f.boost) || 0);
    ideas.sort((a, b) => (a.status === "done") - (b.status === "done") || votes(b) - votes(a));
    box.innerHTML = "";
    for (const f of ideas) {
        const row = document.createElement("div");
        row.className = "fb-idea" + (f.status === "done" ? " done" : "");
        const mine = !!(f.votes && f.votes[cloudUser.uid]);
        const vote = document.createElement("button");
        vote.type = "button";
        vote.className = "fb-vote" + (mine ? " on" : "");
        vote.disabled = f.status === "done";
        vote.setAttribute("aria-pressed", mine ? "true" : "false");
        vote.title = f.status === "done" ? "Already added" : mine ? "Remove your vote" : "Vote for this idea";
        vote.innerHTML = `<span aria-hidden="true">▲</span><b></b>`;
        vote.querySelector("b").textContent = votes(f);
        vote.onclick = async () => {
            vote.disabled = true;
            const path = `votes.${cloudUser.uid}`;
            try {
                await cloudDb.collection("feedback").doc(f.id).update({ [path]: mine ? firebase.firestore.FieldValue.delete() : true });
                fbTally(0, 1);
                f.votes = { ...(f.votes || {}) };
                if (mine) delete f.votes[cloudUser.uid]; else f.votes[cloudUser.uid] = true;
                openIdeasBoard();
            } catch (e) { vote.disabled = false; notify("Couldn't save your vote: " + (e.message || e), { type: "error" }); }
        };
        const text = document.createElement("div");
        const t = document.createElement("b");
        t.textContent = f.title;
        const meta = document.createElement("small");
        const who = Object.assign(document.createElement("span"), { textContent: f.username || "someone" });
        if (f.uid) who.dataset.gzUid = f.uid;   // Gamble Zone flair (js/gz-perks.js)
        meta.append(`${f.status === "done" ? "Added to the site" : "Suggested"} by `, who, feedbackDate(f) ? " · " + feedbackDate(f) : "");
        text.append(t);
        if (f.details) { const p = document.createElement("p"); p.textContent = f.details; text.appendChild(p); }
        if (f.note) { const n = document.createElement("small"); n.className = "fb-mod-note"; n.textContent = "Mod: " + f.note; text.appendChild(n); }
        text.appendChild(meta);
        if (f.status !== "done" && typeof gzApi === "function") {
            // Boost it with tokens: 5,000 a vote
            const bwrap = document.createElement("div");
            bwrap.className = "fb-boost";
            const bb = document.createElement("button");
            bb.type = "button";
            bb.className = "finder-chip";
            bb.innerHTML = `${typeof gzIco === "function" ? gzIco("coins", 14) : ""} Boost${f.boost ? ` <span class="fb-boosted">+${Number(f.boost)} boosted</span>` : ""}`;
            bb.title = "Add votes with Gamble Zone tokens (5,000 a vote)";
            const opts = document.createElement("span");
            opts.className = "fb-boost-opts";
            opts.hidden = true;
            for (const n of [1, 5, 10]) {
                const o = document.createElement("button");
                o.type = "button";
                o.className = "finder-chip";
                o.textContent = `+${n} (${(n * 5).toLocaleString()}K)`;
                o.onclick = async () => {
                    if (!(await askConfirm(`Add ${n} vote${n === 1 ? "" : "s"} to "${f.title}" for ${(n * 5000).toLocaleString()} tokens?`, { title: "Boost this idea?", confirmText: "Boost" }))) return;
                    try { const d = await gzApi("post", "boost", { fid: f.id, votes: n }); f.boost = d.boost; notify(`Boosted! You've added ${d.mine} vote${d.mine === 1 ? "" : "s"} to this idea.`, { type: "success" }); openIdeasBoard(); }
                    catch (e) { notify(e.message || String(e), { type: "error", duration: 8000 }); }
                };
                opts.appendChild(o);
            }
            bb.onclick = () => { opts.hidden = !opts.hidden; };
            bwrap.append(bb, opts);
            text.appendChild(bwrap);
        }
        row.append(vote, text);
        box.appendChild(row);
    }
    if (typeof gzDecorate === "function") gzDecorate(box);
}

// ── Mods: review reports and ideas (Admin Panel → Reports & ideas) ─────────
let modFeedbackFilter = "open";
async function renderModFeedback() {
    const box = document.getElementById("admin-feedback");
    if (!box) return;
    box.innerHTML = `
        <div class="admin-toolbar">
            <select id="fb-mod-filter" aria-label="Show">
                <option value="open">Waiting for review</option>
                <option value="replies">New replies from players</option>
                <option value="chat">Conversations</option>
                <option value="bug">All reports</option>
                <option value="feature">All ideas</option>
                <option value="active">Confirmed or approved</option>
                <option value="closed">Fixed, done or rejected</option>
                <option value="all">Everything</option>
            </select>
        </div>
        <p id="fb-mod-summary" class="admin-summary">Loading…</p>
        <div id="fb-mod-list" class="owner-panel-list fb-mod-list"></div>`;
    const sel = document.getElementById("fb-mod-filter");
    sel.value = modFeedbackFilter;
    sel.onchange = () => { modFeedbackFilter = sel.value; drawModFeedback(); };
    try {
        const snap = await cloudDb.collection("feedback").get();
        fbTally(Math.max(1, snap.size), 0);
        modFeedbackCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        updateFeedbackTabCount();
        drawModFeedback();
    } catch (e) {
        document.getElementById("fb-mod-summary").textContent = "Couldn't load reports: " + (typeof statsErrorText === "function" ? statsErrorText(e) : e.message || e) + ". Make sure the newest config/firestore.rules is published.";
    }
}
let modFeedbackCache = [];
function updateFeedbackTabCount() {
    const n = modFeedbackCache.filter(f => f.status === "open" || f.needsMod).length;
    const tab = document.querySelector('.admin-tabs button[data-tab="feedback"]');
    if (!tab) return;
    tab.querySelector(".admin-tab-count")?.remove();
    if (n) tab.insertAdjacentHTML("beforeend", ` <span class="admin-tab-count">${n}</span>`);
}
function drawModFeedback() {
    const listEl = document.getElementById("fb-mod-list");
    if (!listEl) return;
    const flt = modFeedbackFilter;
    const closed = f => ["fixed", "done", "rejected"].includes(f.status);
    const list = modFeedbackCache.filter(f =>
        flt === "all" ? true :
        flt === "open" ? f.status === "open" || f.needsMod :
        flt === "replies" ? !!f.needsMod :
        flt === "chat" ? !!(f.msgN || f.byMod) :
        flt === "bug" || flt === "feature" ? f.type === flt :
        flt === "active" ? ["confirmed", "approved"].includes(f.status) :
        closed(f));
    const votes = f => Object.keys(f.votes || {}).length;
    const lastMsg = f => (f.lastMsgAt && typeof f.lastMsgAt.toMillis === "function" ? f.lastMsgAt.toMillis() : 0);
    list.sort((a, b) => !!b.needsMod - !!a.needsMod || (a.status !== "open") - (b.status !== "open") || (flt === "chat" ? lastMsg(b) - lastMsg(a) : 0) || votes(b) - votes(a) || (feedbackTime(b) || 0) - (feedbackTime(a) || 0));
    const openN = modFeedbackCache.filter(f => f.status === "open").length;
    const replyN = modFeedbackCache.filter(f => f.needsMod).length;
    document.getElementById("fb-mod-summary").textContent =
        (() => { const nb = modFeedbackCache.filter(f => f.type === "bug").length, ni = modFeedbackCache.filter(f => f.type === "feature").length;
            return `${openN} waiting for review${replyN ? ` · ${replyN} new repl${replyN === 1 ? "y" : "ies"}` : ""} · ${nb} report${nb === 1 ? "" : "s"} · ${ni} idea${ni === 1 ? "" : "s"} in total`; })();
    listEl.innerHTML = list.length ? "" : `<p style="margin:0.25rem;color:var(--text-muted);font-size:13px;">Nothing here.</p>`;
    for (const f of list) {
        const isBug = f.type === "bug";
        const row = document.createElement("div");
        row.className = "submit-review fb-review";
        row.dataset.status = f.status;
        const head = document.createElement("div");
        const b = document.createElement("b");
        b.replaceChildren(gnIconEl(f.byMod ? "chat" : isBug ? "warning" : "bulb"), " " + f.title);
        head.appendChild(b);
        if (f.needsMod) { const nb = document.createElement("span"); nb.className = "admin-badge fb-reply-badge"; nb.textContent = "New reply"; head.appendChild(nb); }
        if (f.needsMod) row.classList.add("fb-has-reply");
        const info = document.createElement("small");
        const bits = [f.byMod ? `Conversation started by ${f.reviewedBy || "a mod"}` : isBug ? (FEEDBACK_CATEGORIES[f.category] || f.category) : "Feature idea"];
        if (f.gameName) bits.push("game: " + f.gameName + (f.gameId ? ` (#${f.gameId})` : ""));
        bits.push(`${f.byMod ? "with" : "from"} ${f.username || "?"}${feedbackDate(f) ? " on " + feedbackDate(f) : ""}`);
        if (f.msgN) bits.push(`${f.msgN} message${f.msgN === 1 ? "" : "s"}`);
        if (!isBug && votes(f)) bits.push(`▲ ${votes(f)} vote${votes(f) === 1 ? "" : "s"}`);
        info.textContent = bits.join(" · ");
        row.append(head, info);
        if (f.details) { const p = document.createElement("p"); p.textContent = f.details; row.appendChild(p); }
        if (f.context) { const c = document.createElement("small"); c.className = "fb-ctx"; c.textContent = "Device: " + f.context; row.appendChild(c); }
        const status = document.createElement("small");
        status.className = "submit-status";
        status.textContent = FEEDBACK_STATUS[f.type]?.[f.status] || f.status;
        if (f.reviewedBy) status.textContent += ` (by ${f.reviewedBy})`;
        const note = document.createElement("input");
        note.className = "submit-note";
        note.maxLength = 200;
        note.placeholder = "Note for the sender (optional, they'll see it)";
        note.value = f.note || "";
        note.setAttribute("aria-label", `Note for ${f.title}`);
        const actions = document.createElement("div");
        actions.className = "submit-actions";
        const setStatus = async st => {
            const data = { status: st, note: note.value.trim().slice(0, 200), reviewedBy: currentUsername().slice(0, 40), reviewedAt: firebase.firestore.FieldValue.serverTimestamp() };
            try {
                await cloudDb.collection("feedback").doc(f.id).update(data);
                fbTally(0, 1);
                Object.assign(f, data, { reviewedAt: new Date() });
                updateFeedbackTabCount();
                drawModFeedback();
                notify("Updated.", { type: "success" });
            } catch (e) { notify("Couldn't update it: " + (e.message || e), { type: "error" }); }
        };
        const choices = isBug
            ? [["Confirm", "confirmed"], ["Mark fixed", "fixed"], ["Reject", "rejected"], ["Reopen", "open"]]
            : [["Approve", "approved"], ["Mark done", "done"], ["Reject", "rejected"], ["Reopen", "open"]];
        // Save just the note, keeping the status (a report that's already Fixed had no
        // button left that saved it, so the note was lost and the player never saw it)
        const saveNote = document.createElement("button");
        saveNote.type = "button";
        saveNote.className = "finder-chip fb-primary";
        saveNote.textContent = "Save note";
        const noteChanged = () => note.value.trim() !== String(f.note || "").trim();
        saveNote.hidden = !noteChanged();
        note.addEventListener("input", () => { saveNote.hidden = !noteChanged(); });
        note.addEventListener("keydown", e => { if (e.key === "Enter" && noteChanged()) { e.preventDefault(); setStatus(f.status || "open"); } });
        saveNote.onclick = () => setStatus(f.status || "open");
        actions.appendChild(saveNote);
        for (const [label, st] of choices) {
            if (f.status === st || (st === "open" && f.status === "open")) continue;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "finder-chip" + (st === "confirmed" || st === "approved" ? " fb-primary" : "");
            btn.textContent = label;
            btn.onclick = () => setStatus(st);
            actions.appendChild(btn);
        }
        if (isBug && f.gameId && typeof zones !== "undefined") {
            const z = zones.find(x => String(x.id) === String(f.gameId));
            if (z) {
                const play = document.createElement("button");
                play.type = "button";
                play.className = "finder-chip";
                play.textContent = "Open game";
                play.onclick = () => { closePopup(); openZone(z); };
                actions.appendChild(play);
            }
        }
        // Messages with the sender
        const chatBox = document.createElement("div");
        chatBox.hidden = true;
        const chatBtn = document.createElement("button");
        chatBtn.type = "button";
        chatBtn.className = "finder-chip" + (f.needsMod ? " fb-primary" : "");
        const chatLabel = () => chatBtn.replaceChildren(gnIconEl("chat"), " " + (chatBox.hidden ? (f.needsMod ? "Read reply" : f.msgN ? `Messages (${f.msgN})` : `Message ${f.username || "sender"}`) : "Hide messages"));
        chatLabel();
        let stopChat = null;
        chatBtn.onclick = () => {
            chatBox.hidden = !chatBox.hidden;
            if (!chatBox.hidden) { stopChat = mountReportChat(chatBox, f, { asMod: true }); setTimeout(() => chatBox.querySelector("textarea")?.focus(), 60); }
            else if (stopChat) { stopChat(); stopChat = null; }
            chatLabel();
        };
        actions.appendChild(chatBtn);
        if (f.needsMod) {
            const done = document.createElement("button");
            done.type = "button";
            done.className = "finder-chip";
            done.textContent = "No reply needed";
            done.title = "Take it off the new replies list without answering";
            done.onclick = async () => {
                try { await cloudDb.collection("feedback").doc(f.id).update({ needsMod: false }); fbTally(0, 1); f.needsMod = false; updateFeedbackTabCount(); drawModFeedback(); }
                catch (e) { notify("Couldn't update it: " + (e.message || e), { type: "error" }); }
            };
            actions.appendChild(done);
        }
        if (f.msgN || f.byMod) {
            const lock = document.createElement("button");
            lock.type = "button";
            lock.className = "finder-chip";
            lock.textContent = f.chatClosed ? "Let them reply again" : "Close conversation";
            lock.title = f.chatClosed ? "" : "They can still read the messages but can't reply";
            lock.onclick = async () => {
                const v = !f.chatClosed;
                try { await cloudDb.collection("feedback").doc(f.id).update({ chatClosed: v, needsMod: false }); fbTally(0, 1); f.chatClosed = v; f.needsMod = false; updateFeedbackTabCount(); drawModFeedback(); }
                catch (e) { notify("Couldn't update it: " + (e.message || e), { type: "error" }); }
            };
            actions.appendChild(lock);
        }
        const del = document.createElement("button");
        del.type = "button";
        del.className = "finder-chip";
        del.textContent = "Delete";
        del.onclick = async () => {
            if (!(await askConfirm(`Delete "${f.title}"${f.msgN ? " and its messages" : ""}? The sender won't see it any more.`, { confirmText: "Delete", danger: true }))) return;
            try {
                if (f.msgN) await deleteChatMessages(f.id);
                await cloudDb.collection("feedback").doc(f.id).delete();
                fbTally(0, 1);
                modFeedbackCache = modFeedbackCache.filter(x => x !== f);
                updateFeedbackTabCount();
                drawModFeedback();
            } catch { notify("Couldn't delete it.", { type: "error" }); }
        };
        actions.appendChild(del);
        row.append(status, note, actions, chatBox);
        listEl.appendChild(row);
    }
}

// ── Messages about a report ─────────────────────────────────────────────────
// Mods and the player who sent a report can message each other about it, like
// a short chat: "Which level was it?" → "Level 3, after the boss". Any staff
// member can also start a conversation with a player (Admin → Errors, about an
// error that happened on their account).
//   feedback/<id>/msgs/<id>  { mod, by, uid, text, at }   the messages
//   feedback/<id>            msgN, lastMsgAt, needsMod (the player replied and
//                            no mod has answered), unreadP (mod messages the
//                            player hasn't opened), chatClosed, byMod
//   inbox/<player uid>       { n, at, fid, title, by }    unread for the player
//   modInbox/latest          { fid, title, by, at }       newest player reply
// The site listens to inbox/ (players) and modInbox/ (staff) live (realtime.js),
// so a new message shows up in a second or two. An open conversation listens to
// its messages live too, and stops when it's closed.
const CHAT = { maxLen: 500, perMin: 6 };
let chatSentTimes = [];
function chatMsgTime(m) {
    const t = m.at;
    const d = t && typeof t.toDate === "function" ? t.toDate() : null;
    return d && !isNaN(d) ? d : null;
}
function chatWhen(d) {
    if (!d) return "just now";
    const today = new Date().toDateString() === d.toDateString();
    return today ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function chatIsStaff() {
    return typeof isSiteMod === "function" && isSiteMod() && !(typeof isSuspended === "function" && isSuspended());
}

async function sendChatMessage(f, text, asMod) {
    text = String(text || "").trim().slice(0, CHAT.maxLen);
    if (!text) return false;
    chatSentTimes = chatSentTimes.filter(t => Date.now() - t < 60000);
    if (chatSentTimes.length >= CHAT.perMin) { notify("That's a lot of messages in a minute. Wait a moment and try again.", { type: "error" }); return false; }
    const FV = firebase.firestore.FieldValue, now = FV.serverTimestamp();
    const me = currentUsername().slice(0, 40);
    const fref = cloudDb.collection("feedback").doc(f.id);
    const b = cloudDb.batch();
    b.set(fref.collection("msgs").doc(), { mod: !!asMod, by: me, uid: cloudUser.uid, text, at: now });
    if (asMod) {
        b.update(fref, { msgN: FV.increment(1), lastMsgAt: now, needsMod: false, unreadP: FV.increment(1) });
        b.set(cloudDb.collection("inbox").doc(f.uid), { n: FV.increment(1), at: now, fid: f.id, title: String(f.title || "").slice(0, 80), by: me }, { merge: true });
    } else {
        const up = { msgN: FV.increment(1), lastMsgAt: now, needsMod: true };
        if (f.unreadP) up.unreadP = 0;
        b.update(fref, up);
        b.set(cloudDb.collection("modInbox").doc("latest"), { fid: f.id, title: String(f.title || "").slice(0, 80), by: me, at: now });
    }
    await b.commit();
    fbTally(0, 3);
    chatSentTimes.push(Date.now());
    f.msgN = (f.msgN || 0) + 1;
    if (asMod) { f.needsMod = false; f.unreadP = (f.unreadP || 0) + 1; } else { f.needsMod = true; f.unreadP = 0; }
    return true;
}

// The player opened the conversation: the mods' messages in it are read
async function markChatRead(f) {
    const n = Number(f.unreadP) || 0;
    if (!n || !cloudUser || f.uid !== cloudUser.uid) return;
    f.unreadP = 0;
    try { await cloudDb.collection("feedback").doc(f.id).update({ unreadP: 0 }); fbTally(0, 1); } catch (e) { console.warn("Couldn't mark messages read", e); }
    const box = window.gnInboxState;
    if (box && box.n > 0) {
        const left = Math.max(0, box.n - n);
        try { await cloudDb.collection("inbox").doc(cloudUser.uid).update({ n: left }); fbTally(0, 1); } catch (e) { console.warn("Couldn't update the inbox", e); }
    }
}

// Draws a conversation (messages + a box to reply) into `box`. Returns a
// function that stops listening. asMod: shown on the staff side.
function mountReportChat(box, f, { asMod = false } = {}) {
    box.classList.add("rc");
    box.innerHTML = "";
    const list = document.createElement("div");
    list.className = "rc-list";
    list.setAttribute("aria-live", "polite");
    list.innerHTML = `<p class="rc-empty">Loading messages…</p>`;
    const form = document.createElement("form");
    form.className = "rc-form";
    form.autocomplete = "off";
    const input = document.createElement("textarea");
    input.rows = 2;
    input.maxLength = CHAT.maxLen;
    input.placeholder = asMod ? `Message ${f.username || "the player"}…` : "Reply to the mods…";
    input.setAttribute("aria-label", input.placeholder);
    const send = document.createElement("button");
    send.type = "submit";
    send.className = "settings-button rc-send";
    send.textContent = "Send";
    form.append(input, send);
    const closed = !asMod && f.chatClosed;
    if (closed) {
        const n = document.createElement("p");
        n.className = "rc-empty";
        n.textContent = "The mods closed this conversation.";
        box.append(list, n);
    } else box.append(list, form);
    if (asMod) {
        const hint = document.createElement("small");
        hint.className = "rc-hint";
        hint.textContent = `${f.username || "The player"} gets a notice on the site right away (or next time they visit), and can reply here.`;
        box.appendChild(hint);
    }
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
    form.onsubmit = async e => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        send.disabled = true;
        try {
            if (await sendChatMessage(f, text, asMod)) { input.value = ""; if (asMod && typeof drawModFeedbackSoon === "function") drawModFeedbackSoon(); }
        } catch (err) {
            console.error(err);
            notify("Couldn't send it: " + (typeof statsErrorText === "function" ? statsErrorText(err) : err.message || err), { type: "error" });
        } finally { send.disabled = false; input.focus(); }
    };
    let stop = () => {};
    try {
        stop = cloudDb.collection("feedback").doc(f.id).collection("msgs").orderBy("at").limit(200).onSnapshot(snap => {
            fbTally(Math.max(1, snap.docChanges().length), 0);
            if (!box.isConnected) { stop(); return; }
            const msgs = snap.docs.map(d => d.data({ serverTimestamps: "estimate" }));
            list.innerHTML = "";
            if (!msgs.length) {
                const p = document.createElement("p");
                p.className = "rc-empty";
                p.textContent = asMod ? "No messages yet. Ask them anything about the report." : "No messages yet. A mod can message you here about this.";
                list.appendChild(p);
            }
            for (const m of msgs) {
                const mine = m.uid === cloudUser.uid;
                const row = document.createElement("div");
                row.className = "rc-msg" + (m.mod ? " rc-mod" : " rc-player") + (mine ? " rc-mine" : "");
                const who = document.createElement("small");
                who.textContent = `${m.mod ? (asMod ? m.by || "Mod" : "Mod" + (m.by ? " · " + m.by : "")) : (mine ? "You" : m.by || "Player")} · ${chatWhen(chatMsgTime(m))}`;
                const t = document.createElement("div");
                t.className = "rc-text";
                t.textContent = m.text;
                row.append(who, t);
                list.appendChild(row);
            }
            list.scrollTop = list.scrollHeight;
            if (!asMod && !document.hidden) markChatRead(f);
        }, err => {
            list.innerHTML = "";
            const p = document.createElement("p");
            p.className = "submit-error";
            p.textContent = "Couldn't load messages: " + (typeof statsErrorText === "function" ? statsErrorText(err) : err.message || err) + (asMod ? ". Make sure the newest config/firestore.rules is published." : "");
            list.appendChild(p);
        });
    } catch (e) { console.warn(e); }
    // Stop listening once it's gone from the page (popup closed, list redrawn)
    const watch = setInterval(() => {
        const overlay = document.getElementById("popupOverlay");
        if (!box.isConnected || (overlay && overlay.contains(box) && overlay.style.display !== "flex")) { clearInterval(watch); stop(); }
    }, 2000);
    return () => { clearInterval(watch); stop(); };
}

// Player: open the conversation about one of their reports
async function openReportChat(fid) {
    if (!feedbackReady("see your messages")) return;
    let f;
    try {
        const d = await cloudDb.collection("feedback").doc(fid).get();
        fbTally(1, 0);
        if (!d.exists) { notify("That report isn't there any more.", { type: "error" }); return; }
        f = { id: d.id, ...d.data() };
    } catch (e) { notify("Couldn't open the conversation: " + (e.message || e), { type: "error" }); return; }
    const asMod = f.uid !== cloudUser.uid;
    if (!asMod) { openInbox({ select: f.id }); return; }
    if (!chatIsStaff()) return;
    document.getElementById("popupTitle").textContent = f.byMod ? "Message from the mods" : "Your report";
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = "";
    const head = document.createElement("div");
    head.className = "rc-head";
    const b = document.createElement("b");
    b.replaceChildren(gnIconEl(f.byMod ? "chat" : f.type === "feature" ? "bulb" : "warning"), " " + f.title);
    const meta = document.createElement("small");
    meta.textContent = [f.byMod ? "" : FEEDBACK_STATUS[f.type]?.[f.status] || f.status, f.gameName ? "Game: " + f.gameName : "", feedbackDate(f)].filter(Boolean).join(" · ");
    head.append(b, meta);
    if (f.details) { const p = document.createElement("p"); p.textContent = f.details; head.appendChild(p); }
    if (f.note) { const n = document.createElement("small"); n.className = "fb-mod-note"; n.textContent = "Mod: " + f.note; head.appendChild(n); }
    const chat = document.createElement("div");
    const back = document.createElement("button");
    back.type = "button";
    back.className = "finder-chip rc-back";
    back.textContent = "← All your reports";
    back.onclick = () => openFeedback("bug");
    body.append(head, chat);
    if (!asMod) body.appendChild(back);
    document.getElementById("popupOverlay").style.display = "flex";
    mountReportChat(chat, f, { asMod });
    setTimeout(() => chat.querySelector("textarea")?.focus(), 80);
}

// Staff: start a conversation with a player who didn't send a report (about an
// automatic error from their account, say). Makes a report on their behalf,
// already confirmed, with the first message in it.
async function startPlayerChat({ uid, username, title, details = "", gameId = "", gameName = "", category = "other", text }) {
    if (!chatIsStaff()) { notify("Only mods and admins can message players.", { type: "error" }); return null; }
    text = String(text || "").trim().slice(0, CHAT.maxLen);
    if (!uid || !text) return null;
    const FV = firebase.firestore.FieldValue, now = FV.serverTimestamp(), me = currentUsername().slice(0, 40);
    const fref = cloudDb.collection("feedback").doc();
    const f = {
        uid, username: String(username || "").slice(0, 40), type: "bug", category, byMod: true,
        title: String(title || "A message from the mods").slice(0, 80), details: String(details).slice(0, 1000),
        gameId: String(gameId).slice(0, 12), gameName: String(gameName).slice(0, 80), context: "",
        status: "confirmed", reviewedBy: me, msgN: 1, unreadP: 1, needsMod: false
    };
    const b = cloudDb.batch();
    b.set(fref, { ...f, createdAt: now, lastMsgAt: now });
    b.set(fref.collection("msgs").doc(), { mod: true, by: me, uid: cloudUser.uid, text, at: now });
    b.set(cloudDb.collection("inbox").doc(uid), { n: FV.increment(1), at: now, fid: fref.id, title: f.title, by: me }, { merge: true });
    await b.commit();
    fbTally(0, 3);
    const made = { id: fref.id, ...f, createdAt: new Date() };
    if (typeof modFeedbackCache !== "undefined") modFeedbackCache.push(made);
    return made;
}

// Staff: find an account by username (usernames/ first, then profiles for
// accounts from before emails)
async function chatFindAccount(username) {
    const name = String(username || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) return null;
    try {
        const u = await cloudDb.collection("usernames").doc(name).get();
        fbTally(1, 0);
        if (u.exists && u.data().uid) return { uid: u.data().uid, username: name };
    } catch (e) {}
    try {
        const s = await cloudDb.collection("profiles").where("username", "==", name).limit(1).get();
        fbTally(1, 0);
        if (!s.empty) return { uid: s.docs[0].id, username: name };
    } catch (e) {}
    return null;
}

// Staff: "Message <player>" from an error report (Admin → Errors)
async function messagePlayerAbout(username, about = {}) {
    if (!chatIsStaff()) return;
    const acct = await chatFindAccount(username);
    if (!acct) { notify(`Couldn't find the account "${username}".`, { type: "error" }); return; }
    // Already talking to them about this? Open that instead
    const same = (typeof modFeedbackCache !== "undefined" ? modFeedbackCache : []).find(f => f.uid === acct.uid && f.byMod && f.title === about.title);
    if (same) { openModChat(same); return; }
    const title = about.title || "A message from the mods";
    document.getElementById("popupTitle").textContent = `Message ${acct.username}`;
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = "";
    const p = document.createElement("p");
    p.className = "rc-intro";
    p.textContent = `${acct.username} gets a notice on the site and can reply. You'll find the conversation in Admin → Reports.`;
    const tLabel = document.createElement("label");
    tLabel.className = "submit-field";
    tLabel.innerHTML = `<span>Subject (they see this)</span>`;
    const tIn = document.createElement("input");
    tIn.maxLength = 80;
    tIn.value = title.slice(0, 80);
    tLabel.appendChild(tIn);
    const mLabel = document.createElement("label");
    mLabel.className = "submit-field";
    mLabel.innerHTML = `<span>Message *</span>`;
    const mIn = document.createElement("textarea");
    mIn.rows = 4;
    mIn.maxLength = CHAT.maxLen;
    mIn.value = about.text || "";
    mLabel.appendChild(mIn);
    const go = document.createElement("button");
    go.type = "button";
    go.className = "settings-button";
    go.textContent = "Send";
    go.onclick = async () => {
        if (!mIn.value.trim()) { mIn.focus(); return; }
        go.disabled = true;
        try {
            const f = await startPlayerChat({ ...acct, title: tIn.value.trim() || title, details: about.details || "", gameId: about.gameId || "", gameName: about.gameName || "", category: about.category || "other", text: mIn.value });
            if (f) { notify(`Sent to ${acct.username}.`, { type: "success" }); openModChat(f); }
        } catch (e) {
            notify("Couldn't send it: " + (typeof statsErrorText === "function" ? statsErrorText(e) : e.message || e) + ". Make sure the newest config/firestore.rules is published.", { type: "error" });
            go.disabled = false;
        }
    };
    body.append(p, tLabel, mLabel, go);
    document.getElementById("popupOverlay").style.display = "flex";
    setTimeout(() => { mIn.focus(); mIn.setSelectionRange(mIn.value.length, mIn.value.length); }, 60);
}

// Staff: one conversation on its own in the popup (from a notice, or just started)
function openModChat(f) {
    if (!chatIsStaff()) return;
    document.getElementById("popupTitle").textContent = `Conversation with ${f.username || "a player"}`;
    const body = document.getElementById("popupBody");
    body.contentEditable = false;
    body.innerHTML = "";
    const head = document.createElement("div");
    head.className = "rc-head";
    const b = document.createElement("b");
    b.replaceChildren(gnIconEl(f.byMod ? "chat" : f.type === "feature" ? "bulb" : "warning"), " " + f.title);
    const meta = document.createElement("small");
    meta.textContent = [f.byMod ? `Started by ${f.reviewedBy || "a mod"}` : `Report from ${f.username || "?"}`, f.gameName ? "Game: " + f.gameName : "", feedbackDate(f)].filter(Boolean).join(" · ");
    head.append(b, meta);
    if (f.details) { const p = document.createElement("p"); p.textContent = f.details; head.appendChild(p); }
    const chat = document.createElement("div");
    const back = document.createElement("button");
    back.type = "button";
    back.className = "finder-chip rc-back";
    back.textContent = "Open Reports";
    back.onclick = () => {
        if (typeof modFeedbackFilter !== "undefined") modFeedbackFilter = "chat";
        Promise.resolve(openAdminPanel()).then(() => setTimeout(() => document.querySelector('.admin-tabs button[data-tab="feedback"]')?.click(), 300));
    };
    body.append(head, chat, back);
    document.getElementById("popupOverlay").style.display = "flex";
    mountReportChat(chat, f, { asMod: true });
    setTimeout(() => chat.querySelector("textarea")?.focus(), 80);
}
// Staff: open one by id (from the "new reply" notice)
async function openModChatById(fid) {
    try {
        const d = await cloudDb.collection("feedback").doc(fid).get();
        fbTally(1, 0);
        if (!d.exists) { notify("That report isn't there any more.", { type: "error" }); return; }
        const f = { id: d.id, ...d.data() };
        const i = (typeof modFeedbackCache !== "undefined" ? modFeedbackCache : []).findIndex(x => x.id === f.id);
        if (i >= 0) modFeedbackCache[i] = f;
        openModChat(f);
    } catch (e) { notify("Couldn't open it: " + (e.message || e), { type: "error" }); }
}

// Deleting a report takes its messages with it (best effort)
async function deleteChatMessages(fid) {
    try {
        const snap = await cloudDb.collection("feedback").doc(fid).collection("msgs").limit(200).get();
        if (snap.empty) return;
        fbTally(snap.size, 0);
        const b = cloudDb.batch();
        snap.docs.forEach(d => b.delete(d.ref));
        await b.commit();
        fbTally(0, snap.size);
    } catch (e) { console.warn("Couldn't delete the messages", e); }
}
let drawModFeedbackTimer = null;
function drawModFeedbackSoon() { clearTimeout(drawModFeedbackTimer); drawModFeedbackTimer = setTimeout(() => { updateFeedbackTabCount(); }, 300); }
