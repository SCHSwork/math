// ═════════════════════════════════════════════════════════════════════════════
// "Find screen" (Admin Panel → Sessions): to tell which computer in the room is
// which session (same Chromebooks, same network), an admin can light up that
// session's screen. For 30 seconds it gets a thick glowing border in a color
// and a big "Screen 47", which the admin also sees next to the session, so
// they can walk around and spot it. The game keeps working underneath.
//
// The admin writes identify/<session id> { c: color, n: number, until, by, at };
// realtime.js listens to this session's doc and calls gnShowIdentify().
// ═════════════════════════════════════════════════════════════════════════════
const IDENTIFY_COLORS = {
    red: ["Red", "#ef4444"], orange: ["Orange", "#f97316"], yellow: ["Yellow", "#facc15"], green: ["Green", "#22c55e"],
    cyan: ["Light blue", "#22d3ee"], blue: ["Blue", "#3b82f6"], purple: ["Purple", "#a855f7"], pink: ["Pink", "#ec4899"]
};
const IDENTIFY_MS = 30000;

let identifyTimer = null;
function gnHideIdentify() {
    clearTimeout(identifyTimer);
    document.querySelectorAll(".gn-identify").forEach(el => el.remove());
    try {
        const f = typeof zoneFrame !== "undefined" && zoneFrame && zoneFrame.contentDocument;
        if (f) f.querySelectorAll(".gn-identify").forEach(el => el.remove());
    } catch {}
}
function gnShowIdentify({ c, n, until }) {
    const col = IDENTIFY_COLORS[c];
    const left = Math.min(IDENTIFY_MS + 5000, (until || 0) - Date.now());
    if (!col || !(n >= 1 && n <= 99) || left <= 0) return;
    gnHideIdentify();
    const [name, hex] = col;
    const dark = c === "yellow" || c === "cyan";
    const build = doc => {
        const el = doc.createElement("div");
        el.className = "gn-identify";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        // Inline styles: this may go inside a game page, where the site's CSS isn't
        el.style.cssText = `position:fixed;inset:0;z-index:2147483646;pointer-events:none;box-shadow:inset 0 0 0 14px ${hex}, inset 0 0 60px 18px ${hex}88;` +
            `animation:gnIdPulse 1s ease-in-out infinite;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;`;
        el.innerHTML = `<style>@keyframes gnIdPulse{50%{opacity:.55}}@media (prefers-reduced-motion:reduce){.gn-identify{animation:none!important}}</style>` +
            `<div style="position:absolute;left:50%;top:28px;transform:translateX(-50%);display:flex;align-items:center;gap:16px;padding:14px 26px 14px 18px;border-radius:20px;` +
            `background:${hex};color:${dark ? "#111" : "#fff"};box-shadow:0 12px 40px rgba(0,0,0,.45);white-space:nowrap;">` +
            `<span style="font-size:64px;font-weight:900;line-height:1;font-variant-numeric:tabular-nums;">${n}</span>` +
            `<span style="display:flex;flex-direction:column;gap:2px;"><b style="font-size:22px;">${name} screen ${n}</b>` +
            `<span style="font-size:14px;opacity:.85;">A mod is finding this computer. Nothing's wrong.</span></span></div>`;
        return el;
    };
    document.body.appendChild(build(document));
    // A game in fullscreen covers the page, so it goes inside the game too
    try {
        const fs = document.fullscreenElement || document.webkitFullscreenElement;
        if (fs && fs.tagName === "IFRAME" && fs.contentDocument) fs.contentDocument.documentElement.appendChild(build(fs.contentDocument));
        else if (fs && fs !== document.documentElement) fs.appendChild(build(document));
    } catch {}
    identifyTimer = setTimeout(gnHideIdentify, left);
}

// ── Jumpscare (just for fun; Admin Panel → Sessions, or a bought Jumpscare) ──
// A ghoul face rushes at the screen, shakes hard and keeps creeping closer,
// with a real recorded scream at the same instant. It flashes red once and
// inverted once, well under the safe limit for people sensitive to flashing
// lights (no more than 3 a second).
// pic: a picture link the admin added (Admin Panel → Sessions → Jumpscare
// pictures); one of the built-in faces (SCARE_BANK, drawn for GN 2.0 and kept
// in assets/scare/) if it's empty or doesn't load.
// The sound (scareAudio): one of five screams (CC0 recordings from OpenGameArt,
// each mixed with an impact and a deep hit, loud from the first instant), the
// error "ding" when the fake error box shows up, and a short shriek with the
// last inverted flash. The sound made by the browser (scareSynth) is only the
// fallback if a recording didn't load.
// (Now only the fallback, and the error "ding"; the scream is a recording, see scareAudio)
function scareSynth(delayMs, dingMs = -1, subMs = -1, shared = null) {
    try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C && !shared) return;
        const ctx = shared || new C();
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        if (delayMs < 0) delayMs = 0;
        const hitOn = !(dingMs >= 0 && delayMs === 0 && subMs < 0 && shared);   // a ding alone plays no hit
        const t0 = ctx.currentTime, hit = t0 + delayMs / 1000, len = 2.1;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10; limiter.knee.value = 4; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.15;
        const master = ctx.createGain(); master.gain.value = 1.4;
        master.connect(limiter); limiter.connect(ctx.destination);
        const env = (g, at, peak, hold, end) => {
            g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.012);
            g.gain.setValueAtTime(peak, at + hold); g.gain.exponentialRampToValueAtTime(0.0001, at + end);
        };
        const noiseBuf = secs => { const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
        const shaper = amt => { const s = ctx.createWaveShaper(), c = new Float32Array(4096); for (let i = 0; i < c.length; i++) { const x = i / 2048 - 1; c[i] = Math.tanh(x * amt); } s.curve = c; s.oversample = "4x"; return s; };
        // Error ding
        if (dingMs >= 0) {
            const td = t0 + dingMs / 1000;
            [[880, 0], [660, 0.12]].forEach(([f, off]) => {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.type = "sine"; o.frequency.value = f; env(g, td + off, 0.16, 0.02, 0.35);
                o.connect(g); g.connect(ctx.destination); o.start(td + off); o.stop(td + off + 0.4);
            });
        }
        // Last flash: a short, harsh shriek
        if (subMs >= 0) {
            const ts = t0 + subMs / 1000, d = shaper(6), g = ctx.createGain();
            env(g, ts, 0.7, 0.08, 0.3); d.connect(g); g.connect(master);
            [1870, 1990, 2650].forEach(f => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(f, ts); o.frequency.exponentialRampToValueAtTime(f * 0.7, ts + 0.3); o.connect(d); o.start(ts); o.stop(ts + 0.32); });
        }
        if (!hitOn) return;
        // Boom
        {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = "sine"; o.frequency.setValueAtTime(95, hit); o.frequency.exponentialRampToValueAtTime(28, hit + 0.9);
            env(g, hit, 1.2, 0.05, 1.1); o.connect(g); g.connect(master); o.start(hit); o.stop(hit + 1.2);
            const n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
            n.buffer = noiseBuf(0.5); lp.type = "lowpass"; lp.frequency.value = 400; env(ng, hit, 0.9, 0.02, 0.45);
            n.connect(lp); lp.connect(ng); ng.connect(master); n.start(hit);
        }
        // Stinger: a clashing chord (half-steps rubbing) with fast tremolo
        {
            const dist = shaper(3), bus = ctx.createGain(), bp = ctx.createBiquadFilter();
            bp.type = "bandpass"; bp.frequency.value = 1400; bp.Q.value = 0.5;
            env(bus, hit, 0.35, 0.5, 1.9); dist.connect(bp); bp.connect(bus); bus.connect(master);
            const trem = ctx.createOscillator(), tg = ctx.createGain(); trem.frequency.value = 13; tg.gain.value = 0.4; trem.connect(tg); tg.connect(bus.gain); trem.start(hit); trem.stop(hit + len);
            [277.2, 293.7, 392, 415.3, 554.4, 587.3].forEach((f, i) => {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.type = i % 2 ? "square" : "sawtooth"; o.frequency.setValueAtTime(f, hit); o.frequency.linearRampToValueAtTime(f * 0.94, hit + len);
                g.gain.value = 0.16; o.connect(g); g.connect(dist); o.start(hit); o.stop(hit + len);
            });
        }
        // Scream: rough voice through "AAAH" formants, pitch jumping up with wild vibrato
        {
            const formants = [[800, 6, 1], [1150, 7, 0.7], [2900, 9, 0.45], [3400, 10, 0.3]];
            const voiceBus = ctx.createGain(), dist = shaper(5);
            env(voiceBus, hit + 0.02, 1, len * 0.55, len);
            voiceBus.connect(dist); dist.connect(master);
            const k = 0.85 + Math.random() * 0.35;   // a different voice each time
            [0, 7].forEach(cents => {
                const src = ctx.createOscillator(); src.type = "sawtooth";
                const f = (x) => x * k * Math.pow(2, cents / 1200);
                src.frequency.setValueAtTime(f(320), hit); src.frequency.exponentialRampToValueAtTime(f(980), hit + 0.12);
                src.frequency.exponentialRampToValueAtTime(f(820), hit + 0.9); src.frequency.exponentialRampToValueAtTime(f(520), hit + len);
                const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 7.5 + Math.random() * 2; vg.gain.value = f(60); vib.connect(vg); vg.connect(src.frequency);
                const jit = ctx.createBufferSource(), jg = ctx.createGain(), jl = ctx.createBiquadFilter();   // a ragged, unsteady throat
                jit.buffer = noiseBuf(len); jl.type = "lowpass"; jl.frequency.value = 40; jg.gain.value = f(120); jit.connect(jl); jl.connect(jg); jg.connect(src.frequency);
                formants.forEach(([ff, q, amp]) => {
                    const bp = ctx.createBiquadFilter(), g = ctx.createGain();
                    bp.type = "bandpass"; bp.frequency.value = ff * (0.95 + Math.random() * 0.1); bp.Q.value = q; g.gain.value = amp * 2.2;
                    src.connect(bp); bp.connect(g); g.connect(voiceBus);
                });
                // breath in the scream
                const br = ctx.createBufferSource(), bb = ctx.createBiquadFilter(), bg = ctx.createGain();
                br.buffer = noiseBuf(len); bb.type = "bandpass"; bb.frequency.value = 1800; bb.Q.value = 0.8; bg.gain.value = 0.35;
                br.connect(bb); bb.connect(bg); bg.connect(voiceBus);
                [src, vib, jit, br].forEach(n => { n.start(hit); n.stop(hit + len); });
            });
            // Metallic shriek on top
            const sh = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), sg = ctx.createGain();
            sh.type = "sine"; sh.frequency.setValueAtTime(3100 * k, hit); sh.frequency.exponentialRampToValueAtTime(2300 * k, hit + len);
            mod.frequency.value = 437; mg.gain.value = 1800; mod.connect(mg); mg.connect(sh.frequency);
            env(sg, hit, 0.18, 0.4, 1.4); sh.connect(sg); sg.connect(master);
            [sh, mod].forEach(n => { n.start(hit); n.stop(hit + len); });
        }
        if (!shared) setTimeout(() => ctx.close().catch(() => {}), Math.max(delayMs + (len + 0.5) * 1000, subMs + 800));
    } catch (e) { console.warn("Jumpscare sound failed", e); }
}
// Built-in pictures: public-domain paintings (from Wikimedia Commons), kept on
// the site itself in assets/scare/ so they load wherever GN 2.0 loads. (They used
// to be linked from Wikimedia, which now refuses pictures at sizes it doesn't
// offer, so every jumpscare showed only black.) A jumpscare with no picture link
// gets one of these, picked on the player's own side.
// pos: which part of the picture to fill the screen with.
const SCARE_BANK = [
    ["Ghoul", "ghoul1.jpg"], ["Ghoul (crooked)", "ghoul2.jpg"], ["Ghoul (wide mouth)", "ghoul3.jpg"]
].map(([title, file]) => ({ title, url: new URL("assets/scare/" + file, location.href).href }));
// The built-in faces are drawn on black, so they're shown whole (top of the head
// to the chin); a picture someone added fills the screen instead
function scareFit(url) { return SCARE_BANK.some(x => x.url === url) ? "object-fit:contain;object-position:50% 50%;background:#000" : "object-fit:cover;object-position:50% 35%"; }
// Real recorded screams (CC0 recordings from OpenGameArt, mixed with an impact
// and a deep hit), one picked at random, and a short shriek for the last flash
const SCARE_SCREAMS = [1, 2, 3, 4, 5].map(n => new URL(`assets/scare/scream${n}.mp3`, location.href).href);
const SCARE_SHRIEK = new URL("assets/scare/shriek.mp3", location.href).href;
const scareBufs = new Map();   // decoded once per page
// The jumpscare's sound: loads while the fake crash plays, then each part is
// played at the exact moment its picture shows (hit() with the face, shriek()
// with the last flash). Falls back to the sound made by the browser if the
// recording didn't load in time.
function scareAudio() {
    let ctx = null;
    try { const C = window.AudioContext || window.webkitAudioContext; if (C) { ctx = new C(); if (ctx.state === "suspended") ctx.resume().catch(() => {}); } } catch {}
    const load = url => {
        if (!ctx) return Promise.reject();
        if (scareBufs.has(url)) return Promise.resolve(scareBufs.get(url));
        return fetch(url).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { scareBufs.set(url, buf); return buf; });
    };
    let scream = null, shriek = null;
    load(SCARE_SCREAMS[Math.floor(Math.random() * SCARE_SCREAMS.length)]).then(b => { scream = b; }).catch(() => {});
    load(SCARE_SHRIEK).then(b => { shriek = b; }).catch(() => {});
    const play = buf => { const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 1; src.buffer = buf; src.connect(g); g.connect(ctx.destination); src.start(); };
    return {
        ding() { if (ctx) try { scareSynth(-1, 0, -1, ctx); } catch {} },
        hit() { if (!ctx) return; if (scream) play(scream); else try { scareSynth(0, -1, -1, ctx); } catch {} },
        shriek() { if (ctx && shriek) try { play(shriek); } catch {} },
        done() { if (ctx) setTimeout(() => ctx.close().catch(() => {}), 2500); }
    };
}

// How it goes: their game freezes (it's paused, so it really stops), then a
// red error bar blinks at the top and a "not responding" box pops up with a
// ding, so they lean in to read it… and somewhere in the middle of reading,
// with no warning at all (no black screen, no sound first, a different moment
// every time), the picture is suddenly right there, filling the screen (no zoom, it just appears),
// too close, and stays there frozen (it only twitches, like a broken film),
// with one red flash and the scream.
// Cut to black, and when they think it's over, it flashes once more,
// inverted. After that the game carries on.
// mode "sneaky": no crash either. Nothing happens at first, their game keeps
// going, and at a random moment 4–14 seconds later the picture hits with no
// warning (the picture loads meanwhile).
// mode "instant" skips all of that: the picture is just there, a moment
// later (so it has a chance to load).
const SCARE_FREEZE_MS = 800, SCARE_BOX_MS = 1500;
// The hit comes at a random moment while they're reading the box (no warning)
function gnJumpscare(pic, mode) {
    const sneaky = mode === "sneaky", instant = mode === "instant" || sneaky;
    const SCARE_WAIT_MS = sneaky ? 4000 + Math.floor(Math.random() * 10000) : 0;
    const SCARE_HIT_MS = sneaky ? 0 : instant ? 350 : SCARE_BOX_MS + 1400 + Math.floor(Math.random() * 2600),
        SCARE_CUT_MS = SCARE_HIT_MS + 1700, SCARE_SUB_MS = SCARE_CUT_MS + 550, SCARE_END_MS = SCARE_SUB_MS + 350;
    // The picture: the one sent, or a built-in one; plus a built-in backup in
    // case it doesn't load
    const bank = SCARE_BANK.map(b => b.url), pickBank = not => { const l = bank.filter(u => u !== not); return l[Math.floor(Math.random() * l.length)] || bank[0]; };
    // A link from an older page to the old Wikimedia copies: use our own copy
    const linkOk = typeof pic === "string" && /^https:\/\/[^\s"'<>]+$/.test(pic) && !/(^|\.)wikimedia\.org\//.test(pic.replace(/^https:\/\//, ""));
    let okPic = linkOk ? pic : pickBank("");
    const backup = pickBank(okPic);
    const uid = "gs" + Math.random().toString(36).slice(2, 8);
    let gameName = "";
    try { if (getComputedStyle(zoneViewer).display !== "none") gameName = (document.getElementById("zoneName").textContent || "").trim(); } catch {}
    const appName = gameName || "This page";
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    // Start loading the picture now, during the fake crash
    let picReady = false, backupReady = false;
    { const pre = new Image(); pre.referrerPolicy = "no-referrer"; pre.onload = () => { picReady = true; }; pre.src = okPic; }
    { const pre = new Image(); pre.referrerPolicy = "no-referrer"; pre.onload = () => { backupReady = true; }; pre.src = backup; }
    const snd = scareAudio();
    const go = () => {
    // Freeze the game for real
    let gw = null;
    try { if (typeof zoneFrame !== "undefined" && zoneFrame && !zoneFrame.__retiring) gw = zoneFrame.contentWindow; } catch {}
    try { if (gw && gw.__gnPause) gw.__gnPause(true); } catch {}
    try { if (gw && gw.__gnSetMuted) gw.__gnSetMuted(true); } catch {}
    const build = doc => {
        const el = doc.createElement("div");
        el.className = "gn-scare";
        el.setAttribute("aria-hidden", "true");
        el.style.cssText = "position:fixed;inset:0;z-index:2147483647;overflow:hidden;pointer-events:auto;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;";
        const artOf = u => `<img alt="" referrerpolicy="no-referrer" src="${esc(u)}" style="width:100%;height:100%;${scareFit(u)};">`;
        const code = "0x" + (0x887A0000 + Math.floor(Math.random() * 16)).toString(16).toUpperCase();
        el.innerHTML = `<style>
#${uid}{position:absolute;inset:0;}
#${uid} .bar{position:absolute;left:0;right:0;top:0;display:none;align-items:center;gap:12px;padding:12px 18px;background:#b00020;color:#fff;font-size:15px;font-weight:600;box-shadow:0 4px 20px rgba(0,0,0,.4);}
#${uid}.err .bar{display:flex;animation:${uid}blink .5s steps(1) infinite;}
@keyframes ${uid}blink{0%{background:#b00020}50%{background:#5c0011}}
#${uid} .dim{position:absolute;inset:0;background:rgba(0,0,0,0);transition:background .4s;}
#${uid}.box .dim{background:rgba(0,0,0,.35);}
#${uid} .dlg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(.96);width:min(440px,90vw);display:none;background:#f3f3f3;color:#1b1b1b;border:1px solid #9a9a9a;box-shadow:0 18px 60px rgba(0,0,0,.5);border-radius:8px;overflow:hidden;cursor:default;}
#${uid}.box .dlg{display:block;animation:${uid}pop .14s ease-out forwards;}
@keyframes ${uid}pop{to{transform:translate(-50%,-50%) scale(1)}}
#${uid} .dlg .tt{padding:9px 14px;font-size:12px;background:#fff;border-bottom:1px solid #ddd;color:#444;}
#${uid} .dlg .bd{display:flex;gap:14px;padding:18px 18px 8px;font-size:14px;line-height:1.45;}
#${uid} .dlg .ic{flex:none;width:34px;height:34px;border-radius:50%;background:#c42b1c;color:#fff;display:grid;place-items:center;font-weight:800;font-size:20px;}
#${uid} .dlg .bt{display:flex;justify-content:flex-end;gap:8px;padding:12px 16px 16px;}
#${uid} .dlg button{font:inherit;font-size:13px;padding:6px 18px;border-radius:4px;border:1px solid #8a8a8a;background:#fdfdfd;color:#111;cursor:default;}
#${uid} .dlg button.p{background:#0067c0;border-color:#0067c0;color:#fff;}
#${uid} .spin{display:inline-block;width:12px;height:12px;border:2px solid #999;border-top-color:transparent;border-radius:50%;animation:${uid}sp 1s linear infinite;vertical-align:-2px;margin-right:6px;}
@keyframes ${uid}sp{to{transform:rotate(360deg)}}
#${uid} .black{position:absolute;inset:0;background:#000;display:none;}
#${uid}.go .black, #${uid}.cut .black, #${uid}.sub .black{display:block;}
#${uid}.go .bar, #${uid}.go .dlg, #${uid}.cut .bar, #${uid}.cut .dlg, #${uid}.sub .bar, #${uid}.sub .dlg{display:none;}
#${uid} .hit{position:absolute;inset:0;display:none;place-items:center;overflow:hidden;cursor:none;}
#${uid}.go .hit, #${uid}.sub .hit{display:grid;}
#${uid} .mv{position:absolute;inset:0;display:grid;place-items:center;transform:scale(.3);}
#${uid}.go .hit{animation:${uid}shake .42s steps(1) infinite;}
#${uid}.go .mv{opacity:1;filter:contrast(1.4) brightness(1.15);animation:${uid}rush .11s cubic-bezier(.6,0,1,.6) forwards, ${uid}creep 1.6s linear .11s forwards;}
@keyframes ${uid}rush{from{transform:scale(.35)}to{transform:scale(1.3)}}
@keyframes ${uid}creep{from{transform:scale(1.3)}to{transform:scale(1.75)}}
@keyframes ${uid}shake{0%{translate:0 0;rotate:0deg}8%{translate:-22px 14px;rotate:-1.2deg}16%{translate:18px -18px;rotate:1deg}25%{translate:-12px -10px;rotate:.4deg}33%{translate:24px 12px;rotate:-.8deg}41%{translate:-20px 4px;rotate:1.3deg}50%{translate:8px 20px;rotate:-.3deg}58%{translate:-16px -20px;rotate:.9deg}66%{translate:20px 6px;rotate:-1.1deg}75%{translate:-8px 16px;rotate:.5deg}83%{translate:14px -12px;rotate:-.6deg}91%{translate:-24px -4px;rotate:1deg}}
#${uid}.sub .mv{opacity:1;animation:none;transform:scale(1.85);filter:invert(1) contrast(1.8) brightness(1.1);}
#${uid} .layer{position:absolute;inset:0;display:grid;place-items:center;}
#${uid} .layer > *{position:absolute;inset:0;width:100%;height:100%;}
#${uid} .r, #${uid} .c{mix-blend-mode:screen;opacity:0;}
#${uid} .r{filter:sepia(1) saturate(8) hue-rotate(-40deg);--dx:-26px;}
#${uid} .c{filter:sepia(1) saturate(6) hue-rotate(140deg);--dx:26px;}
#${uid}.go .r, #${uid}.go .c{animation:${uid}spl .35s steps(1) forwards;}
@keyframes ${uid}spl{0%,30%{opacity:.75;translate:var(--dx) 0}31%,100%{opacity:.12;translate:calc(var(--dx) / 6) 0}}
#${uid} .grain{position:absolute;inset:-50%;opacity:.28;mix-blend-mode:overlay;display:none;animation:${uid}grain .12s steps(3) infinite;}
#${uid}.go .grain{display:block;}
@keyframes ${uid}grain{0%{transform:translate(0,0)}33%{transform:translate(-5%,3%)}66%{transform:translate(4%,-4%)}100%{transform:translate(-2%,5%)}}
#${uid} .vig{position:absolute;inset:0;display:none;background:radial-gradient(ellipse at center, transparent 50%, rgba(60,0,0,.6) 85%, #000 100%);}
#${uid}.go .vig{display:block;}
#${uid} .red{position:absolute;inset:0;background:#e00000;opacity:0;mix-blend-mode:multiply;}
#${uid}.go .red{animation:${uid}red 1s linear forwards;}
@keyframes ${uid}red{0%,9%{opacity:.85}24%,100%{opacity:0}}
#${uid}.cut .grain, #${uid}.cut .vig, #${uid}.cut .red{display:none;}
</style>
<svg width="0" height="0" style="position:absolute"><defs>
 <filter id="${uid}f" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="${Math.floor(Math.random() * 99)}" result="w"><animate attributeName="baseFrequency" values="0.012;0.02;0.009;0.016" dur="0.5s" repeatCount="indefinite"/></feTurbulence><feDisplacementMap in="SourceGraphic" in2="w" scale="14" xChannelSelector="R" yChannelSelector="G"/></filter>
 <filter id="${uid}n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.2"/></filter>
</defs></svg>
<div id="${uid}">
  <div class="dim"></div>
  <div class="bar"><span style="font-size:20px;line-height:1">&#9888;</span><span>Error: ${esc(appName)} stopped responding (WebGL context lost, ${code}). Unsaved progress may be lost.</span></div>
  <div class="dlg"><div class="tt">${esc(appName)}</div>
    <div class="bd"><div class="ic">!</div><div><b>${esc(appName)} isn't responding</b><br>You can wait for it to respond or reload it. Reloading may lose unsaved progress.<br><span style="color:#555;font-size:12.5px"><span class="spin"></span>Waiting for the game…</span></div></div>
    <div class="bt"><button type="button">Wait</button><button type="button" class="p">Reload</button></div></div>
  <div class="black"></div>
  <div class="hit"><div class="mv"><div class="layer m">${artOf(okPic)}</div><div class="layer r">${artOf(okPic)}</div><div class="layer c">${artOf(okPic)}</div></div></div>
  <svg class="grain" width="200%" height="200%"><rect width="100%" height="100%" filter="url(#${uid}n)"/></svg>
  <div class="vig"></div><div class="red"></div>
</div>`;
        doc.documentElement.appendChild(el);
        const useBackup = () => el.querySelectorAll(".hit .layer").forEach(l => { l.innerHTML = artOf(backup); });
        el.querySelectorAll(".hit img").forEach(img => { img.onerror = () => { if (okPic !== backup) { okPic = backup; useBackup(); } }; });
        const st = el.querySelector("#" + uid);
        if (!instant) {
            setTimeout(() => st.classList.add("err"), SCARE_FREEZE_MS);
            setTimeout(() => { st.classList.add("box"); snd.ding(); }, SCARE_BOX_MS);
        }
        // Never hit with nothing to show (that was just a black screen): wait up to
        // 3 more seconds for a picture; the built-in one is on this site, so it's quick
        const hit = (waited = 0) => {
            if (!picReady && !backupReady && waited < 3000) { setTimeout(() => hit(waited + 150), 150); return; }
            if (!picReady && backupReady && okPic !== backup) { okPic = backup; useBackup(); }
            st.classList.add("go");
            snd.hit();
            later();
        };
        setTimeout(() => hit(), SCARE_HIT_MS);
        // The rest follows the hit (later if it waited for the picture)
        const later = () => {
            setTimeout(() => { st.classList.remove("go"); st.classList.add("cut"); }, SCARE_CUT_MS - SCARE_HIT_MS);
            setTimeout(() => { st.classList.remove("cut"); st.classList.add("sub"); snd.shriek(); }, SCARE_SUB_MS - SCARE_HIT_MS);
            setTimeout(() => { st.classList.remove("sub"); st.classList.add("cut"); }, SCARE_SUB_MS + 90 - SCARE_HIT_MS);
            setTimeout(() => { el.style.transition = "opacity .3s"; el.style.opacity = "0"; setTimeout(() => el.remove(), 350); snd.done(); }, SCARE_END_MS - SCARE_HIT_MS);
        };
        return el;
    };
    try {
        const fs = document.fullscreenElement || document.webkitFullscreenElement;
        if (fs && fs.tagName === "IFRAME" && fs.contentDocument) build(fs.contentDocument);
        else if (fs && fs !== document.documentElement) fs.appendChild(build(document));
        else build(document);
    } catch { build(document); }
    // The game carries on afterwards
    setTimeout(() => {
        try { if (gw && gw.__gnPause) gw.__gnPause(false); } catch {}
        try { if (gw && gw.__gnSetMuted) gw.__gnSetMuted(!!(window.__gnmathMuted && window.__gnmathMuted())); } catch {}
    }, SCARE_END_MS + 300);
    };
    if (!SCARE_WAIT_MS) { go(); return; }
    // Sneaky: hit once the wait is over and a picture is loaded (up to 5 s more)
    let tries = 0;
    const when = () => { if (!picReady && !backupReady && tries++ < 10) setTimeout(when, 500); else go(); };
    setTimeout(when, SCARE_WAIT_MS);
}

// ── Pranks (just for fun; Admin Panel → Sessions, or the Pranks ability) ────
// An admin writes identify/<session id> { k: "troll", t: which prank, x: text
// for a message }. Everything undoes itself after a few seconds and the game
// keeps running. Nothing flashes.
// [id, button label, icon, how long (ms), what it does (shown to the admin)]
const TROLLS = [
    ["flip",     "Upside down", "dice",  15000, "Turns their whole screen upside down for 15 seconds"],
    ["mirror",   "Mirror",      "eye",   20000, "Flips their screen left to right for 20 seconds"],
    ["spin",     "Spin",        "dice",   3000, "Spins their screen around 3 times"],
    ["shake",    "Earthquake",  "bolt",   6000, "Shakes their screen for 6 seconds"],
    ["wobble",   "Wobble",      "ghost", 15000, "Makes their screen sway and go blurry for 15 seconds"],
    ["tiny",     "Shrink",      "eye",   15000, "Shrinks the whole site to a tiny box for 15 seconds"],
    ["colors",   "Weird colors","palette",20000, "Swaps every color on their screen for 20 seconds"],
    ["fart",     "Fart sound",  "ghost",   1500, "Plays a fart sound"],
    ["confetti", "Confetti",    "bulb",   4000, "Drops confetti on their screen"],
    ["update",   "Fake update", "download",12000, "A fake \"installing updates\" screen for about 12 seconds, then \"Just kidding.\""],
    ["msg",      "Message",     "bulb",  15000, "Pops up a message you type (140 letters max)"],
    ["gravity",  "Gravity",     "bolt",   9000, "Everything on their screen falls down and piles up, then floats back"],
    ["bug",      "Bug crawl",   "ghost", 16000, "A bug crawls across their screen (they can click it to squish it)"],
    ["runaway",  "Running button","dice", 30000, "Covers the game with a \"Click to keep playing\" button that runs away from their mouse a few times"],
    ["ghostcursor","Ghost cursor","eye",  20000, "A second, fake mouse pointer wanders around their screen for 20 seconds"],
    ["invert",   "Inverted controls","game",25000, "Swaps left/right and up/down (arrows and WASD) in their game for 25 seconds"],
    ["random",   "Random inputs","game",  20000, "Presses random keys and clicks in their game for 20 seconds"]
];
let trollUndo = null;
// Returns "ok", or "locked" when a controls prank can't reach the game (from another site)
function gnTroll(t, text, by) {
    const def = TROLLS.find(x => x[0] === t);
    if (!def) return "ok";
    // Every prank does what was picked. (Computers set to "reduce motion", which
    // most school Chromebooks, VMs and remote desktops are, used to get Upside down
    // in place of every moving prank, so most pranks came out as Upside down.)
    if (trollUndo) { try { trollUndo(); } catch {} trollUndo = null; }
    const ms = def[3];
    if (!document.getElementById("gn-troll-css")) {
        const st = document.createElement("style");
        st.id = "gn-troll-css";
        st.textContent = `
@keyframes gnTrSpin{to{transform:rotate(1080deg)}}
@keyframes gnTrShake{0%,100%{transform:translate(0,0)}10%{transform:translate(-14px,6px) rotate(-1deg)}20%{transform:translate(12px,-8px) rotate(1deg)}30%{transform:translate(-10px,10px)}40%{transform:translate(14px,4px) rotate(-1deg)}50%{transform:translate(-8px,-10px) rotate(1deg)}60%{transform:translate(10px,8px)}70%{transform:translate(-12px,-4px) rotate(-1deg)}80%{transform:translate(8px,10px)}90%{transform:translate(-6px,-6px)}}
@keyframes gnTrWobble{0%,100%{transform:rotate(0) skewX(0);filter:blur(0)}25%{transform:rotate(3deg) skewX(6deg);filter:blur(2px)}50%{transform:rotate(0) skewX(0);filter:blur(1px)}75%{transform:rotate(-3deg) skewX(-6deg);filter:blur(2px)}}
@keyframes gnTrFall{to{transform:translateY(110vh) rotate(720deg)}}
@keyframes gnTrBar{from{width:0}to{width:100%}}
html.gn-tr-flip{transform:rotate(180deg);transition:transform .6s}
html.gn-tr-mirror{transform:scaleX(-1);transition:transform .6s}
html.gn-tr-spin{animation:gnTrSpin 3s ease-in-out}
html.gn-tr-shake{animation:gnTrShake .5s linear 12}
html.gn-tr-wobble{animation:gnTrWobble 3s ease-in-out 5}
html.gn-tr-tiny{transform:scale(.3);transition:transform .8s;transform-origin:50% 50%;overflow:hidden}
html.gn-tr-colors{filter:invert(1) hue-rotate(180deg) saturate(3)}
@media (prefers-reduced-motion:reduce){html.gn-tr-flip,html.gn-tr-mirror,html.gn-tr-tiny{transition:none}}
html.gn-tr-flip body,html.gn-tr-mirror body,html.gn-tr-spin body,html.gn-tr-shake body,html.gn-tr-wobble body,html.gn-tr-tiny body{min-height:100vh}`;
        document.head.appendChild(st);
    }
    const root = document.documentElement;
    const timers = [];
    const layers = [];
    const cleanups = [];
    // A game in fullscreen is drawn above the site, so it gets the effect itself.
    // The browser keeps the fullscreen element itself from moving (transform: none
    // !important), so Upside down, Spin, Earthquake... did nothing there. They go on
    // the game's own page instead (the site's Fullscreen button makes the game's
    // frame fullscreen), or on what's inside another fullscreen element.
    let fs = null;
    try { fs = document.fullscreenElement || document.webkitFullscreenElement; } catch {}
    // A game from another site (partner games, multiplayer games on the GN 2.0 Server's
    // address) can't be changed from here. In fullscreen nothing could move it, so
    // pranks that move the screen take it out of fullscreen first; on the page, its
    // frame itself moves. Controls pranks can't reach it: reported as "locked".
    const gameOpen = typeof zoneViewer !== "undefined" && zoneViewer && zoneViewer.style.display === "flex";
    const lockedGame = gameOpen && typeof zoneFrame !== "undefined" && zoneFrame && trollGameWindows().length < 2;
    let result = "ok";
    if (lockedGame && fs && ["flip", "mirror", "spin", "shake", "wobble", "tiny", "colors", "gravity"].includes(t)) {
        try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {}
        fs = null;
    }
    if (lockedGame && (t === "invert" || t === "random")) result = "locked";
    // Where overlays go: the page, or inside a fullscreen game
    let hostDoc = document, hostEl = document.body, classTarget = root;
    try {
        if (fs && fs.tagName === "IFRAME" && fs.contentDocument && fs.contentDocument.documentElement) {
            hostDoc = fs.contentDocument; hostEl = hostDoc.documentElement; classTarget = hostEl;
        } else if (fs && fs !== root) { hostEl = fs; classTarget = fs.firstElementChild || fs; }
        else {
            // A game open on the page: the game itself flips, spins, shakes... Done to the
            // whole site, the game went black (Mirror) or blew up huge (Earthquake), and
            // Upside down / Shrink turned around the middle of the long games list, so the
            // screen went blank.
            // (the game's frame stays on the page, hidden, when no game is open)
            const g = gameOpen ? trollGameWindows()[1] : null;
            if (g && g.document && g.document.documentElement) classTarget = g.document.documentElement;
            else if (lockedGame) classTarget = zoneFrame;
        }
    } catch {}
    const ownCss = classTarget === classTarget.ownerDocument.documentElement;
    // On the site itself: turn around the middle of what's on screen, not of the whole page
    if (classTarget === root) root.style.transformOrigin = `50% ${Math.round(scrollY + innerHeight / 2)}px`;
    for (const d of new Set([hostDoc, classTarget.ownerDocument])) {
        if (d === document || d.getElementById("gn-troll-css")) continue;
        try { const c = d.createElement("style"); c.id = "gn-troll-css"; c.textContent = document.getElementById("gn-troll-css").textContent; (d.head || d.documentElement).appendChild(c); layers.push(c); } catch {}
    }
    const layer = css => { const el = hostDoc.createElement("div"); el.className = "gn-troll"; el.style.cssText = "position:fixed;inset:0;z-index:2147483645;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" + css; hostEl.appendChild(el); layers.push(el); return el; };
    const done = () => {
        timers.forEach(clearTimeout);
        cleanups.splice(0).forEach(f => { try { f(); } catch {} });
        classTarget.classList.remove("gn-tr-" + t);
        if (classTarget === root) root.style.transformOrigin = "";
        if (!ownCss) { classTarget.style.transform = ""; classTarget.style.filter = ""; classTarget.style.animation = ""; }
        layers.forEach(el => el.remove());
        if (trollUndo === done) trollUndo = null;
    };
    trollUndo = done;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    if (["flip", "mirror", "spin", "shake", "wobble", "tiny", "colors"].includes(t)) {
        // The page's (or the game page's) <html>: its CSS rules do it
        if (ownCss) classTarget.classList.add("gn-tr-" + t);
        else {
            // The page's CSS rules are for <html>; copy them onto the fullscreen game
            const css = { flip: ["rotate(180deg)"], mirror: ["scaleX(-1)"], tiny: ["scale(.3)"] }[t];
            if (css) classTarget.style.transform = css[0];
            else if (t === "colors") classTarget.style.filter = "invert(1) hue-rotate(180deg) saturate(3)";
            else classTarget.style.animation = { spin: "gnTrSpin 3s ease-in-out", shake: "gnTrShake .5s linear 12", wobble: "gnTrWobble 3s ease-in-out 5" }[t];
        }
    } else if (t === "fart") {
        trollFart();
    } else if (t === "confetti") {
        const box = layer("pointer-events:none;overflow:hidden;");
        const cols = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#22d3ee", "#3b82f6", "#a855f7", "#ec4899"];
        let html = "";
        for (let i = 0; i < 140; i++) {
            const w = 6 + Math.random() * 8, d = 1.8 + Math.random() * 2, delay = Math.random() * 1.2;
            html += `<i style="position:absolute;top:-20px;left:${Math.random() * 100}%;width:${w}px;height:${w * 0.45}px;background:${cols[i % cols.length]};border-radius:2px;animation:gnTrFall ${d}s ${delay}s linear forwards;"></i>`;
        }
        box.innerHTML = html;
    } else if (t === "update") {
        const box = layer("background:#0b5fa5;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;cursor:wait;text-align:center;");
        box.innerHTML = `<div style="width:46px;height:46px;border:5px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:gnTrSpin 9s linear infinite;"></div>
            <div style="font-size:30px;font-weight:300;">Working on updates <span class="gn-tr-pct">0</span>%</div>
            <div style="font-size:17px;opacity:.85;">Don't turn off your computer. This might take a while.</div>
            <div style="width:min(420px,70vw);height:6px;background:rgba(255,255,255,.25);border-radius:3px;overflow:hidden;"><div style="height:100%;background:#fff;animation:gnTrBar ${ms - 2500}ms linear forwards;"></div></div>`;
        const pct = box.querySelector(".gn-tr-pct");
        const start = Date.now();
        const tick = () => { const p = Math.min(100, Math.floor((Date.now() - start) / (ms - 2500) * 100)); pct.textContent = p; if (p < 100) timers.push(setTimeout(tick, 120 + Math.random() * 400)); };
        tick();
        timers.push(setTimeout(() => { box.innerHTML = `<div style="font-size:40px;font-weight:300;">Just kidding.</div><div style="font-size:17px;opacity:.85;">Nothing was installed.</div>`; box.style.cursor = "default"; }, ms - 2500));
    } else if (t === "msg") {
        const words = String(text || "").trim().slice(0, 140);
        if (!words) { done(); return result; }
        const box = layer("background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;");
        box.innerHTML = `<div role="alertdialog" aria-live="assertive" style="max-width:min(520px,88vw);background:#111827;color:#fff;border-radius:18px;padding:22px 26px;box-shadow:0 20px 60px rgba(0,0,0,.6);text-align:center;">
            <div style="font-size:13px;opacity:.7;margin-bottom:8px;">Message from ${esc(String(by || "an admin").slice(0, 40))}</div>
            <div style="font-size:24px;font-weight:700;line-height:1.3;word-wrap:break-word;">${esc(words)}</div>
            <button type="button" style="margin-top:18px;padding:8px 22px;border:0;border-radius:999px;background:#3b82f6;color:#fff;font-size:15px;font-weight:700;cursor:pointer;">OK</button></div>`;
        box.querySelector("button").onclick = done;
    } else if (t === "gravity") {
        cleanups.push(trollGravity(hostDoc));
    } else if (t === "bug") {
        cleanups.push(trollBug(layer("pointer-events:none;overflow:hidden;"), ms));
    } else if (t === "runaway") {
        trollRunaway(layer("background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;"), done);
    } else if (t === "ghostcursor") {
        cleanups.push(trollGhostCursor(layer("pointer-events:none;overflow:hidden;")));
    } else if (t === "invert" || t === "random") {
        cleanups.push(t === "invert" ? trollInvertKeys() : trollRandomInputs());
    }
    timers.push(setTimeout(done, ms));
    return result;
}

// The open game's window (same site, so its keys can be caught), if any
function trollGameWindows() {
    const out = [window];
    try {
        const f = typeof zoneFrame !== "undefined" && zoneFrame && !zoneFrame.__retiring && !(zoneFrame.dataset && zoneFrame.dataset.partner) ? zoneFrame : null;
        const w = f && f.contentWindow;
        if (w && w.document) out.push(w);
    } catch {}
    return out;
}
// A made-up key press the game can't tell from a real one
const TROLL_KEYS = {
    ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39], ArrowUp: ["ArrowUp", 38], ArrowDown: ["ArrowDown", 40],
    KeyA: ["a", 65], KeyD: ["d", 68], KeyW: ["w", 87], KeyS: ["s", 83], Space: [" ", 32]
};
const trollFaked = new WeakSet();
function trollKey(win, type, code, target) {
    const [key, kc] = TROLL_KEYS[code];
    let ev;
    try { ev = new win.KeyboardEvent(type, { key, code, keyCode: kc, which: kc, bubbles: true, cancelable: true, composed: true }); }
    catch { return; }
    try { Object.defineProperty(ev, "keyCode", { get: () => kc }); Object.defineProperty(ev, "which", { get: () => kc }); } catch {}
    trollFaked.add(ev);
    try { (target || win.document.activeElement || win.document.body || win.document).dispatchEvent(ev); } catch {}
}
// Left ↔ right and up ↔ down, for the arrows and WASD
function trollInvertKeys() {
    const swap = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft", ArrowUp: "ArrowDown", ArrowDown: "ArrowUp", KeyA: "KeyD", KeyD: "KeyA", KeyW: "KeyS", KeyS: "KeyW" };
    const offs = [];
    for (const win of trollGameWindows()) {
        const h = e => {
            if (trollFaked.has(e) || !swap[e.code]) return;
            // Text boxes on the site still type normally
            const tg = e.target;
            if (win === window && tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
            e.stopImmediatePropagation(); e.preventDefault();
            // Pressed while the site had the keyboard (after clicking the game's top bar,
            // say): the swapped key goes into the game, which gets the keyboard back.
            // Sent to the site, it never reached the game.
            const game = win === window ? trollGameWindows()[1] : null;
            if (game) { trollKey(game, e.type, swap[e.code]); try { zoneFrame.focus(); game.focus(); } catch {} return; }
            trollKey(win, e.type, swap[e.code], tg);
        };
        try {
            win.addEventListener("keydown", h, true); win.addEventListener("keyup", h, true);
            offs.push(() => { win.removeEventListener("keydown", h, true); win.removeEventListener("keyup", h, true); });
        } catch {}
    }
    return () => offs.forEach(f => f());
}
// Random key taps and clicks in the game (only while a game is open)
function trollRandomInputs() {
    const wins = trollGameWindows();
    const win = wins[1];
    if (!win) return () => {};
    const codes = Object.keys(TROLL_KEYS);
    let stop = false;
    const held = new Set();
    const step = () => {
        if (stop) return;
        try {
            if (Math.random() < 0.75) {
                const code = codes[Math.floor(Math.random() * codes.length)];
                trollKey(win, "keydown", code); held.add(code);
                setTimeout(() => { trollKey(win, "keyup", code); held.delete(code); }, 80 + Math.random() * 350);
            } else {
                const d = win.document, x = Math.random() * win.innerWidth, y = Math.random() * win.innerHeight;
                const el = d.elementFromPoint(x, y) || d.body;
                const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, view: win };
                for (const ty of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
                    const C = ty.startsWith("pointer") ? win.PointerEvent || win.MouseEvent : win.MouseEvent;
                    el.dispatchEvent(new C(ty, ty.endsWith("up") || ty === "click" ? { ...o, buttons: 0 } : o));
                }
            }
        } catch {}
        setTimeout(step, 250 + Math.random() * 650);
    };
    step();
    return () => { stop = true; held.forEach(c => trollKey(win, "keyup", c)); };
}
// Things on the page drop to the bottom (bouncing and tilting), then float back
// (doc: the page, or a fullscreen game's own page, where the game's canvas falls)
function trollGravity(doc = document) {
    const win = doc.defaultView || window;
    const H = win.innerHeight, picked = [];
    const sel = "img,button,a,h1,h2,h3,h4,p,input,select,iframe,canvas,svg,li,label,.zone-item,[class*=card]";
    const all = [...(doc.body || doc.documentElement).querySelectorAll(sel)].filter(el => !el.closest(".gn-troll,.gn-identify"));
    for (const el of all) {
        if (picked.length >= 220) break;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > win.innerWidth) continue;
        if (picked.some(p => p.contains(el) || el.contains(p))) continue;
        if (win.getComputedStyle(el).display === "inline" && !/^(IMG|BUTTON|INPUT|SELECT|IFRAME|CANVAS|svg)$/i.test(el.tagName)) continue;
        picked.push(el);
    }
    const saved = picked.map(el => [el, el.style.transition, el.style.transform]);
    picked.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        // Something that fills the screen (a fullscreen game) has nowhere to fall to,
        // so it drops most of the way out of view instead
        const drop = r.height > H * 0.6 ? H * (0.65 + Math.random() * 0.15) : Math.max(0, H - r.bottom - Math.random() * 30);
        el.style.transition = `transform ${0.9 + Math.random() * 0.6}s cubic-bezier(.5,0,.75,1.35) ${(i % 30) * 0.03 + Math.random() * 0.4}s`;
        // Keeps the element's own transform (games often center their canvas with one)
        el.style.transform = `translateY(${drop}px) rotate(${(Math.random() - 0.5) * 50}deg) ${el.style.transform || ""}`.trim();
    });
    // Float back up a little before it's over
    const back = setTimeout(() => saved.forEach(([el]) => { el.style.transition = "transform 1.2s ease-in-out"; el.style.transform = ""; }), 7000);
    return () => { clearTimeout(back); saved.forEach(([el, tr, tf]) => { el.style.transition = tr; el.style.transform = tf; }); };
}
// A bug (our own drawing) that wanders across; click it to squish it
function trollBug(box, ms) {
    const doc = box.ownerDocument, win = doc.defaultView || window;
    const bug = doc.createElement("div");
    bug.style.cssText = "position:absolute;left:0;top:0;width:54px;height:54px;pointer-events:auto;cursor:pointer;will-change:transform;";
    bug.innerHTML = `<svg viewBox="0 0 60 60" width="54" height="54" aria-hidden="true"><g stroke="#2a1608" stroke-width="2.4" stroke-linecap="round" fill="none" class="legs">
        <path d="M22 24 10 16M22 30 7 30M22 36 10 44M38 24 50 16M38 30 53 30M38 36 50 44"/></g>
        <path d="M30 6c-2 0-4-4-8-5M30 6c2 0 4-4 8-5" stroke="#2a1608" stroke-width="1.6" fill="none"/>
        <ellipse cx="30" cy="34" rx="10" ry="17" fill="#5b3214"/><ellipse cx="30" cy="34" rx="10" ry="17" fill="url(#gnbugsh)"/>
        <circle cx="30" cy="13" r="6.5" fill="#3a1f0b"/><path d="M30 20v31" stroke="#2a1608" stroke-width="1.2"/>
        <defs><radialGradient id="gnbugsh" cx="40%" cy="30%" r="70%"><stop offset="0" stop-color="#a2683a" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs></svg>`;
    box.appendChild(bug);
    const W = win.innerWidth, Hh = win.innerHeight;
    // Start off one edge, wander, leave off another
    let x = Math.random() < 0.5 ? -60 : W + 60, y = Math.random() * Hh * 0.8 + Hh * 0.1;
    let ang = x < 0 ? 0 : Math.PI, turn = 0, alive = true, last = performance.now(), wiggle = 0;
    const legs = bug.querySelector(".legs");
    let raf = 0;
    const frame = now => {
        if (!alive) return;
        const dt = Math.min(50, now - last); last = now;
        turn += (Math.random() - 0.5) * 0.02; turn *= 0.97;
        ang += turn;
        // Steer back toward the middle when it nears an edge
        const cx = W / 2 - x, cy = Hh / 2 - y;
        if (x > 40 && x < W - 40 && (y < 40 || y > Hh - 40)) ang += Math.sign(Math.sin(Math.atan2(cy, cx) - ang)) * 0.04;
        const sp = 0.12 + (Math.sin(now / 400) + 1) * 0.06;
        x += Math.cos(ang) * sp * dt; y += Math.sin(ang) * sp * dt;
        wiggle += dt;
        legs.setAttribute("transform", `rotate(${Math.sin(wiggle / 45) * 6} 30 30)`);
        bug.style.transform = `translate(${x - 27}px,${y - 27}px) rotate(${ang * 180 / Math.PI + 90}deg)`;
        raf = win.requestAnimationFrame(frame);
    };
    raf = win.requestAnimationFrame(frame);
    bug.addEventListener("pointerdown", e => {
        e.preventDefault(); e.stopPropagation();
        alive = false;
        bug.style.cursor = "default";
        bug.innerHTML = `<svg viewBox="0 0 60 60" width="54" height="54" aria-hidden="true"><path d="M30 14c6 0 9 6 15 5s7 9 2 13 2 10-4 12-8 7-13 4-10 2-12-4-9-6-6-11-3-10 3-14 9-5 16-5Z" fill="#4a2a10"/><path d="M14 20l-6-5M46 18l7-4M10 40l-7 3M50 42l7 4" stroke="#2a1608" stroke-width="2.4" stroke-linecap="round"/></svg>`;
        setTimeout(() => { bug.style.transition = "opacity 1.2s"; bug.style.opacity = "0"; }, 900);
    });
    return () => { alive = false; try { win.cancelAnimationFrame(raf); } catch {} };
}
// "Click to keep playing", but the button dodges the mouse a few times
function trollRunaway(box, done) {
    const doc = box.ownerDocument, win = doc.defaultView || window;
    box.style.display = "block";
    const card = doc.createElement("div");
    card.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#111827;color:#fff;border-radius:18px;padding:20px 26px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6);font-size:20px;font-weight:700;transition:left .18s ease-out,top .18s ease-out;";
    card.innerHTML = `<div style="margin-bottom:14px;">Game paused</div><button type="button" style="padding:10px 26px;border:0;border-radius:999px;background:#22c55e;color:#06260f;font-size:17px;font-weight:800;cursor:pointer;">Click to keep playing</button>`;
    box.appendChild(card);
    let dodges = 4 + Math.floor(Math.random() * 4), lastMove = 0;
    const btn = card.querySelector("button");
    const move = () => {
        const W = win.innerWidth, H = win.innerHeight, r = card.getBoundingClientRect();
        const nx = r.width / 2 + 20 + Math.random() * Math.max(1, W - r.width - 40), ny = r.height / 2 + 20 + Math.random() * Math.max(1, H - r.height - 40);
        card.style.left = nx + "px"; card.style.top = ny + "px";
        lastMove = Date.now();
    };
    const near = e => {
        if (dodges <= 0 || Date.now() - lastMove < 220) return false;
        const r = btn.getBoundingClientRect();
        const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
        return Math.hypot(dx, dy) < 70;
    };
    box.addEventListener("pointermove", e => { if (near(e)) { dodges--; move(); } });
    btn.addEventListener("pointerdown", e => { if (dodges > 0) { e.preventDefault(); dodges--; move(); } });
    btn.addEventListener("click", () => {
        if (dodges > 0) return;
        done();
    });
}
// A second mouse pointer that drifts around and "clicks" now and then
function trollGhostCursor(box) {
    const doc = box.ownerDocument, win = doc.defaultView || window;
    const cur = doc.createElement("div");
    cur.style.cssText = "position:absolute;left:0;top:0;width:22px;height:32px;will-change:transform;";
    cur.innerHTML = `<svg viewBox="0 0 22 32" width="22" height="32" aria-hidden="true"><path d="M2 2v24l6-6 4 10 4-2-4-10h8Z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    box.appendChild(cur);
    let x = win.innerWidth * Math.random(), y = win.innerHeight * Math.random(), tx = x, ty = y, raf = 0, alive = true, next = 0;
    const frame = now => {
        if (!alive) return;
        if (now > next) {
            tx = 30 + Math.random() * (win.innerWidth - 60); ty = 30 + Math.random() * (win.innerHeight - 60);
            next = now + 700 + Math.random() * 1800;
            // A little click ring where it was
            if (Math.random() < 0.5) {
                const ring = doc.createElement("div");
                ring.style.cssText = `position:absolute;left:${x - 10}px;top:${y - 10}px;width:20px;height:20px;border:2px solid rgba(255,255,255,.9);border-radius:50%;transition:transform .4s ease-out,opacity .4s;`;
                box.appendChild(ring);
                win.requestAnimationFrame(() => { ring.style.transform = "scale(2.2)"; ring.style.opacity = "0"; });
                setTimeout(() => ring.remove(), 450);
            }
        }
        x += (tx - x) * 0.06 + (Math.random() - 0.5) * 1.5; y += (ty - y) * 0.06 + (Math.random() - 0.5) * 1.5;
        cur.style.transform = `translate(${x}px,${y}px)`;
        raf = win.requestAnimationFrame(frame);
    };
    raf = win.requestAnimationFrame(frame);
    return () => { alive = false; try { win.cancelAnimationFrame(raf); } catch {} };
}
function trollFart() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ac = new AC();
        if (ac.state === "suspended") ac.resume();
        const now = ac.currentTime, len = 0.9 + Math.random() * 0.5;
        const osc = ac.createOscillator(), lfo = ac.createOscillator(), lfoGain = ac.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(95 + Math.random() * 25, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + len);
        lfo.frequency.setValueAtTime(18 + Math.random() * 10, now);
        lfoGain.gain.value = 22;
        lfo.connect(lfoGain).connect(osc.frequency);
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = 420; lp.Q.value = 4;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.7, now + 0.05);
        g.gain.setValueAtTime(0.7, now + len * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, now + len);
        osc.connect(lp).connect(g).connect(ac.destination);
        osc.start(now); lfo.start(now); osc.stop(now + len + 0.05); lfo.stop(now + len + 0.05);
        setTimeout(() => ac.close().catch(() => {}), (len + 0.5) * 1000);
    } catch (e) { console.warn("Fart sound failed", e); }
}
