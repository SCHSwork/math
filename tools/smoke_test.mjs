// Quick test of the site, run on every push (.github/workflows/smoke-test.yml):
// it loads, search works, a game opens, and the parts that load on demand
// (js/lazy.js, the Admin Panel) load and run without errors.
//   node tools/smoke_test.mjs      # with the site served at SITE_URL
import { launchBrowser, newContext } from "./test_browser.mjs";

const SITE = process.env.SITE_URL || "http://127.0.0.1:8080/";
const browser = await launchBrowser();
const ctx = await newContext(browser);
const page = await ctx.newPage();

// Errors from the site's own files (a game's own errors don't count)
const errors = [];
page.on("pageerror", e => { const where = String(e.stack || e.message); if (!/jsdelivr|githack|githubusercontent|blob:|about:/.test(where)) errors.push(where.slice(0, 300)); });
page.on("response", r => { if (r.status() >= 400 && r.url().startsWith(SITE)) errors.push(`HTTP ${r.status()} ${r.url()}`); });

let failed = 0;
async function step(name, fn) {
    errors.length = 0;
    try {
        await fn();
        await page.waitForTimeout(500);
        if (errors.length) throw new Error(errors.join("\n    "));
        console.log(`ok    ${name}`);
    } catch (e) {
        failed++;
        // (with the start of Playwright's call log, which says what blocked a click)
        const [msg, log = ""] = String(e.message).split("\nCall log");
        console.log(`FAIL  ${name}\n    ${msg}${log ? "\n    " + log.split("\n").filter(Boolean).slice(1, 12).join("\n    ") : ""}`);
    }
}
const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 60000 });
const cards = () => page.evaluate(() => document.querySelectorAll(".zone-item").length);

await step("the site loads with its game list", async () => {
    await page.goto(SITE, { timeout: 90000, waitUntil: "domcontentloaded" });
    await wait(() => typeof zones !== "undefined" && zones.length > 500);
    await wait(() => document.querySelectorAll(".zone-item").length > 20);
    if (await page.evaluate(() => !!window.GN_BOT)) throw new Error("got the bot page");
});

await step("search finds a game", async () => {
    // The owner's message of the day opens as a popup over the page once a day
    await page.evaluate(() => { const o = document.getElementById("popupOverlay"); if (o && o.style.display === "flex" && typeof closePopup === "function") closePopup(); });
    const before = await cards();
    await page.click("#searchBar");
    await page.keyboard.type("slope", { delay: 30 });
    await wait(n => { const c = document.querySelectorAll(".zone-item").length; return c > 0 && c !== n; }, before);
    await page.fill("#searchBar", "");
    await page.evaluate(() => filterZones());
});

await step("a search that matches no names shows related games", async () => {
    const look = q => page.evaluate(async q => {
        searchBar.value = q; filterZones();
        await new Promise(r => setTimeout(r, 3000));
        return { note: document.querySelector(".search-more h3")?.textContent || "", cards: document.querySelectorAll("#container .zone-item").length };
    }, q);
    const kind = await look("two player games"), missing = await look("fortnite"), exact = await look("retro bowl");
    await page.evaluate(() => { searchBar.value = ""; filterZones(); });
    if (kind.cards < 20) throw new Error(`"two player games" shows ${kind.cards} games`);
    if (!missing.cards || !missing.note) throw new Error(`"fortnite" shows ${missing.cards} games and the note "${missing.note}"`);
    if (exact.note || !exact.cards) throw new Error(`"retro bowl" shows ${exact.cards} games and the note "${exact.note}"`);
});

await step("Game info works without asking other sites", async () => {
    const asked = [], listen = r => { if (/api\.github\.com|data\.jsdelivr\.com/.test(r.url())) asked.push(r.url()); };
    page.on("request", listen);
    const text = await page.evaluate(async () => {
        const z = zones.find(z => Number(z.id) >= 0 && Number(z.id) < 900 && z.author && !isZoneDisabled(z.id));
        document.getElementById("zoneId").textContent = z.id;
        showZoneInfo();
        await new Promise(r => setTimeout(r, 1000));
        const t = document.getElementById("popupBody").innerText;
        closePopup();
        return t.includes(z.author) ? "" : t;
    });
    page.off("request", listen);
    if (text) throw new Error(`Game info shows: ${text.slice(0, 200)}`);
    if (asked.length) throw new Error(`Game info asked ${asked[0]}`);
});

await step("a game opens and closes", async () => {
    await page.evaluate(() => openZone(zones.find(z => /^2048$/i.test(z.name)) || zones.find(z => Number(z.id) > 0 && z.url && !z.newTab)));
    await wait(() => document.getElementById("zoneViewer").style.display === "flex");
    await wait(() => { const d = document.getElementById("zoneFrame")?.contentDocument; return d && d.body && d.body.children.length > 0; });
    errors.length = 0;   // anything so far may be the game's own
    await page.evaluate(() => closeZone());
});

await step("volume, graphics and movement keys work in a game", async () => {
    // A game page of our own, through the same steps as a real one
    await page.evaluate(async () => {
        zoneViewer.style.display = "flex";
        currentGameId = "smoke-tune";
        replaceZoneFrame();
        const html = await adaptGameToMirrors(cleanGameHtml('<!doctype html><html><head></head><body style="margin:0"><canvas id="c" style="position:absolute;inset:0"></canvas><script>const fit = () => { c.width = innerWidth; c.height = innerHeight; }; addEventListener("resize", fit); fit(); window.keys = []; addEventListener("keydown", e => keys.push(e.code), true); window.ac = new AudioContext(); const o = ac.createOscillator(); o.connect(ac.destination); o.start();<\/script></body></html>'));
        const d = zoneFrame.contentDocument;
        d.open(); d.write(html); d.close();
    });
    await page.waitForTimeout(500);
    const look = () => page.evaluate(() => { const w = zoneFrame.contentWindow, r = zoneFrame.getBoundingClientRect(); return { dots: w.c.width * w.c.height, size: [r.width, r.height].map(Math.round).join("x"), gain: w.ac.__gnMaster.gain.value, keys: w.keys.splice(0).join() }; });
    const full = await look();
    await page.evaluate(() => { openGameTune(); setGameSpeed("fast"); setGameVolume(40); setGameKeys("wasd"); });
    await page.waitForTimeout(500);
    await page.evaluate(() => { closeGameTune(); focusGame(); });
    await page.keyboard.press("w");
    const fast = await look();
    await page.evaluate(() => { setGameSpeed("full"); setGameVolume(100); setGameKeys(""); });
    await page.waitForTimeout(300);
    const back = await look();
    await page.evaluate(() => { closeZone(); for (const k of [TUNE_KEY, SPEED_KEY]) localStorage.removeItem(k); });
    const wrong = [];
    if (!(fast.dots < full.dots * 0.6) || fast.size !== full.size) wrong.push(`Faster: ${full.dots} dots at ${full.size} became ${fast.dots} at ${fast.size}`);
    if (Math.abs(fast.gain - 0.4) > 0.01) wrong.push(`volume 40% gave ${fast.gain}`);
    if (fast.keys !== "ArrowUp") wrong.push(`W as an arrow gave "${fast.keys}"`);
    if (back.dots !== full.dots || back.gain !== 1) wrong.push("Full didn't put everything back");
    if (wrong.length) throw new Error(wrong.join("; "));
});

await step("Sudoku and Four in a Row play in the normal player", async () => {
    for (const [name, game, key] of [["Sudoku", "__sudoku", "sudoku"], ["Four in a Row", "__four", "connect 4"]]) {
        const found = await page.evaluate(async q => {
            searchBar.value = q; filterZones();
            await new Promise(r => setTimeout(r, 1500));
            const first = document.querySelector("#container .zone-item")?.textContent || "";
            searchBar.value = ""; filterZones();
            return first;
        }, key);
        if (!found.includes(name)) throw new Error(`searching "${key}" shows ${found || "nothing"} first`);
        await page.evaluate(n => openZone(zones.find(z => z.name === n)), name);
        await wait(g => { try { return !!zoneFrame.contentWindow[g]; } catch (e) { return false; } }, game);
        const wrong = await page.evaluate(g => {
            const G = zoneFrame.contentWindow[g];
            if (g === "__sudoku") { const p = G.make(30), s = G.solve(p.given, 2); return s.n === 1 ? "" : `a puzzle has ${s.n} answers`; }
            const t = G.newGame(); for (const [x, p] of [[0, 1], [6, 2], [1, 1], [6, 2], [2, 1]]) G.play(t, x, p);
            return G.think(t, 2, "medium") === 3 ? "" : "the computer didn't block three in a row";
        }, game);
        await page.evaluate(() => closeZone());
        if (wrong) throw new Error(`${name}: ${wrong}`);
    }
});

// Each file loaded on demand, used the way the site does it: by calling its
// stand-in (js/lazy.js), which loads the file and then runs the real function
for (const [file, fn, args] of [["feedback", "openFeedback", []], ["submit", "openSubmitGame", []],
    ["identify", "gnShowIdentify", [{ c: "red", n: 7, until: Date.now() + 3000 }]]]) {
    await step(`js/${file}.js loads when ${fn} is used`, async () => {
        const problem = await page.evaluate(async ([fn, args]) => {
            const stub = window[fn];
            if (typeof stub !== "function") return `${fn} has no stand-in in js/lazy.js`;
            await stub(...args);
            return window[fn] === stub ? `${fn} wasn't replaced by the real one` : "";
        }, [fn, args]);
        if (problem) throw new Error(problem);
    });
}

// Every prank (js/identify.js TROLLS) does what it says, on the game list and on a
// game, then cleans up. Pranks broke quietly more than once (fullscreen, the game
// going black, inverted keys never reaching the game).
const PRANK_LOOK = t => {
    const open = document.getElementById("zoneViewer").style.display === "flex";
    let gdoc = null; try { gdoc = zoneFrame.contentDocument; } catch (e) {}
    const doc = open && gdoc ? gdoc : document, cs = doc.defaultView.getComputedStyle(doc.documentElement);
    const layers = [...document.querySelectorAll(".gn-troll"), ...(gdoc ? gdoc.querySelectorAll(".gn-troll") : [])];
    const fell = [...doc.querySelectorAll("canvas,iframe,img,button,a,.zone-item,h1,h2,p,div")].concat([...document.querySelectorAll("iframe,img,button,.zone-item")])
        .filter(e => /translateY/.test(e.style.transform || "")).length;
    return { transform: cs.transform, anim: cs.animationName, filter: cs.filter, layers: layers.length,
        bits: layers.reduce((n, l) => n + l.querySelectorAll("i").length, 0), moving: layers.some(l => l.querySelector("div[style*=translate]")),
        text: layers.map(l => l.innerText || "").join(" "), fell, sounds: window.__prankSounds || 0 };
};
const PRANK_WORKS = {
    flip: s => s.transform !== "none", mirror: s => s.transform !== "none", tiny: s => s.transform !== "none",
    spin: s => s.anim.startsWith("gnTr"), shake: s => s.anim.startsWith("gnTr"), wobble: s => s.anim.startsWith("gnTr"),
    colors: s => s.filter.includes("invert"), fart: s => s.sounds > 0, confetti: s => s.bits > 50,
    update: s => s.text.includes("Working on updates"), msg: s => s.text.includes("Smoke test"), gravity: s => s.fell > 0,
    bug: s => s.moving, runaway: s => s.text.includes("Click to keep playing"), ghostcursor: s => s.moving,
    invert: () => true, random: () => true
};
for (const where of ["the game list", "a game"]) {
    await step(`every prank works on ${where}`, async () => {
        await page.evaluate(() => {
            if (!window.__prankSounds) { const A = window.AudioContext; if (A) { const o = A.prototype.createOscillator; A.prototype.createOscillator = function () { window.__prankSounds = (window.__prankSounds || 0) + 1; return o.apply(this, arguments); }; } window.__prankSounds = 0; }
        });
        if (where === "a game") {
            // A small game page of our own in the game frame, so this doesn't depend on
            // downloading a game
            await page.evaluate(() => {
                zoneViewer.style.display = "flex";
                replaceZoneFrame();
                const d = zoneFrame.contentDocument;
                d.open(); d.write('<!doctype html><html><body style="margin:0;background:#123"><canvas width="640" height="360" style="width:100vw;height:100vh;display:block"></canvas><button>Play</button></body></html>'); d.close();
            });
            await page.evaluate(() => { const w = zoneFrame.contentWindow; w.__keys = []; w.document.addEventListener("keydown", e => w.__keys.push(e.code)); });
        }
        const names = await page.evaluate(async () => { await gnTroll("confetti"); trollUndo && trollUndo(); return TROLLS.map(x => x[0]); });
        const broken = [];
        for (const t of names) {
            await page.evaluate(t => gnTroll(t, "Smoke test", "Smoke test"), t);
            await page.waitForTimeout(t === "gravity" ? 2200 : 700);
            let ok = PRANK_WORKS[t] ? PRANK_WORKS[t](await page.evaluate(PRANK_LOOK, t)) : true;
            if (where === "a game" && (t === "invert" || t === "random")) {
                await page.evaluate(() => { zoneFrame.contentWindow.__keys.length = 0; });
                if (t === "invert") { await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(150); }
                else await page.waitForTimeout(2500);
                const keys = await page.evaluate(() => zoneFrame.contentWindow.__keys.slice());
                ok = t === "invert" ? keys[0] === "ArrowRight" : keys.length > 0;
            }
            await page.evaluate(() => trollUndo && trollUndo());
            await page.waitForTimeout(300);
            const after = await page.evaluate(PRANK_LOOK, t);
            const clean = after.layers === 0 && after.transform === "none" && !after.anim.startsWith("gnTr") && !after.filter.includes("invert") && after.fell === 0;
            if (!ok) broken.push(`${t} didn't happen`);
            if (!clean) broken.push(`${t} left something behind`);
        }
        if (where === "a game") { await page.evaluate(() => closeZone()); errors.length = 0; }   // the game's own errors
        if (broken.length) throw new Error(broken.join(", "));
    });
}

await step("the Owner Panel draws", async () => {
    const before = await page.evaluate(() => document.body.innerHTML.length);
    if (!await page.evaluate(() => typeof renderOwnerPanel === "function")) throw new Error("renderOwnerPanel has no stand-in in js/lazy.js");
    await page.evaluate(() => renderOwnerPanel());
    await wait(n => document.body.innerHTML.length > n + 3000, before);
});

await step("the Admin Panel loads", async () => {
    await page.evaluate(() => loadAdminPanel());
});

await browser.close();
console.log(failed ? `${failed} step(s) failed` : "All good");
process.exit(failed ? 1 : 0);
