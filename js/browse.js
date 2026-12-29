// ═════════════════════════════════════════════════════════════════════════════
// Browsing: the genre buttons above All games, and what a search that finds
// nothing shows: close matches, and "Ask for this game", which counts how many
// people want it (GN 2.0 Server, /api/want). Staff see the most wanted games in
// Admin Panel → New games. Only the name typed is sent, with the random browser
// id play counts use, and only when the button is pressed.
// ═════════════════════════════════════════════════════════════════════════════
(function () {
    // Most played kinds first. Short names, so more fit on a Chromebook's screen;
    // the Genre menu under Sort & filter still has all of them with their counts.
    const CHIPS = [["all", "All"], ["shooter", "Shooter"], ["racing", "Racing"], ["multi", "2 player"], ["platformer", "Platformer"],
        ["sports", "Sports"], ["action", "Fighting"], ["horror", "Horror"], ["puzzle", "Puzzle"], ["sandbox", "Building"], ["idle", "Clicker"],
        ["strategy", "Strategy"], ["music", "Music"], ["adventure", "Adventure"], ["arcade", "Arcade"], ["retro", "Retro"]];
    const row = document.getElementById("genreChips");
    const select = document.getElementById("genreOptions");

    function drawChips() {
        if (!row || !select) return;
        const have = new Set([...select.options].map(o => o.value));
        const list = CHIPS.filter(([id]) => have.has(id));
        row.hidden = list.length < 4;   // no genres loaded: nothing to pick
        const sig = list.map(c => c[0]).join() + "|" + select.value;
        if (row.dataset.sig === sig) return;
        row.dataset.sig = sig;
        const focused = row.contains(document.activeElement) ? document.activeElement.dataset.genre : null;
        row.replaceChildren(...list.map(([id, label]) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "genre-chip";
            b.dataset.genre = id;
            b.textContent = label;
            b.setAttribute("aria-pressed", id === select.value ? "true" : "false");
            return b;
        }));
        if (focused) row.querySelector(`[data-genre="${focused}"]`)?.focus({ preventScroll: true });
    }
    if (row && select) {
        row.addEventListener("click", e => {
            const b = e.target.closest(".genre-chip");
            if (!b) return;
            // Pressing the one that's on turns it off again
            select.value = b.dataset.genre === select.value ? "all" : b.dataset.genre;
            select.dispatchEvent(new Event("change"));
            drawChips();
        });
        select.addEventListener("change", drawChips);
        new MutationObserver(drawChips).observe(select, { childList: true });
        drawChips();
    }
    window.drawGenreChips = drawChips;

    // ── A search that finds nothing ─────────────────────────────────────────
    const ASKED_KEY = "gnmath-asked-games";
    const asked = () => { try { const a = JSON.parse(localStorage.getItem(ASKED_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
    const pairs = s => { const t = ` ${s} `, out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; };
    const isOff = z => typeof isZoneDisabled === "function" && isZoneDisabled(z.id);

    // Games with a similar name: shared letter pairs, and whole words in common
    function closest(query) {
        const q = pairs(query), words = query.split(" ").filter(w => w.length > 2);
        const seen = new Set();
        return zones.filter(z => !isOff(z) && Number(z.id) >= 0).map(z => {
            const name = normText(String(z.name).replace(/['’]/g, "")), n = pairs(name);
            let same = 0;
            for (const p of q) if (n.has(p)) same++;
            const own = name.split(" ");
            const hit = words.filter(w => own.includes(w)).length;
            return { z, name, s: 2 * same / (q.size + n.size) + hit * 0.25 };
        }).filter(x => x.s >= 0.42).sort((a, b) => b.s - a.s)
            .filter(x => !seen.has(x.name) && seen.add(x.name)).slice(0, 6).map(x => x.z);
    }

    function ask(name, key, button, note) {
        button.disabled = true;
        const thanks = () => { button.textContent = "Asked"; note.textContent = "Thanks. The people who run GN 2.0 see how many players want each game."; };
        fetch(HOME_SERVER + "/api/want", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ name, v: homeVisitorId() }) })
            .then(r => {
                if (!r.ok) throw new Error(r.status);
                try { localStorage.setItem(ASKED_KEY, JSON.stringify([...asked(), key].slice(-100))); } catch {}
                thanks();
            })
            .catch(e => {
                button.disabled = false;
                note.textContent = String(e.message) === "429" ? "That's a lot of games for one day. Try again tomorrow." : "Couldn't send it on this network right now. Try again later.";
            });
    }

    // Called by applyFilters() (js/app.js) in place of "No games match"
    window.gnEmptySearch = function (box, typed, query, filtered) {
        const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
        const wrap = el("div", "no-match");
        wrap.append(el("p", "no-match-title", `No games match "${typed}".`));
        const tokens = query.split(" ");
        // It's there, but the filters hide it
        if (filtered) {
            const n = zones.filter(z => !isOff(z) && searchScore(z, query, tokens) > 0).length;
            if (n) {
                const b = el("button", "genre-chip", `Show ${n} without filters`);
                b.type = "button";
                b.onclick = () => { const kept = searchBar.value; resetFilters(); searchBar.value = kept; applyFilters(); drawChips(); };
                wrap.append(b);
                box.replaceChildren(wrap);
                return;
            }
        }
        // It's on the list, but turned off
        const off = zones.find(z => isOff(z) && searchScore(z, query, tokens) >= 40);
        if (off) wrap.append(el("p", "no-match-note", `${off.name} is turned off right now.`));
        else if (query.length >= 3 && typeof HOME_SERVER !== "undefined" && typeof homeVisitorId === "function") {
            const line = el("div", "no-match-ask"), done = asked().includes(query);
            const b = el("button", "settings-button", done ? "Asked" : "Ask for this game");
            b.type = "button";
            b.disabled = done;
            const note = el("span", "no-match-note", done ? "You already asked for this one." : "One press counts as a vote to add it.");
            note.setAttribute("role", "status");
            b.onclick = () => ask(typed, query, b, note);
            line.append(b, note);
            wrap.append(line);
        }
        const near = closest(query);
        box.replaceChildren(wrap);
        if (near.length) {
            wrap.append(el("p", "no-match-near", "Close to that:"));
            near.forEach(z => box.append(createZoneCard(z)));
            observeLazyZoneImages("#container img.lazy-zone-img");
        }
    };
})();
