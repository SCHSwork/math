// The browser the site's own tests use (tools/check_games.mjs, tools/smoke_test.mjs).
//
// The bot check at the top of index.html shows automated browsers a math
// practice page instead of the site, so a test browser has to look like an
// ordinary one. This is done here, in the test, so the site's check stays as
// strict for everyone else. Tests also never talk to the database or the GN 2.0
// Server (at any of its addresses in js/servers.js), so they don't show up as players,
// add to play counts or send in error reports.
import { chromium } from "playwright";
import fs from "fs";

// Google Chrome when the machine has it (GitHub's runners do), like players' Chromebooks.
// Playwright's own Chromium can't play AAC audio, which Unity uses, so Unity games
// with sound (Gamble With Friends, Brawl Simulator 3D and 12 more) "crashed" in the
// check with "Unable to decode audio data" and were marked broken.
const SYSTEM_CHROME = ["/opt/google/chrome/chrome", "/usr/bin/google-chrome"].find(p => { try { return fs.existsSync(p); } catch { return false; } });

export const BLOCK = /(^|\.)(firestore\.googleapis\.com|firebase\w*\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations\.googleapis\.com|google-analytics\.com|googletagmanager\.com|learnresearch\.org|ts\.net)$/;

const SERVERS = [...fs.readFileSync(new URL("../js/servers.js", import.meta.url), "utf8").matchAll(/^\s+"(https:\/\/[^"]+)"/gm)].map(m => m[1]);
export const isServerFile = u => SERVERS.includes(u.origin) && /^\/gh\/(?!SCHSwork\/math@)/i.test(u.pathname);

// If the machine's Chrome won't start (a broken Chrome update on GitHub's side would stop
// the whole check), Playwright's own Chromium is used instead.
export async function launchBrowser() {
    const chrome = process.env.CHROME_PATH || SYSTEM_CHROME;
    if (!chrome) return launch({});
    try { return await launch({ executablePath: chrome }); }
    catch (e) {
        console.log(`::warning::Chrome didn't start (${String(e.message).split("\n")[0]}); using Playwright's Chromium`);
        return launch({});
    }
}
const launch = options => chromium.launch({
    ...options,
    // Software WebGL, so 3D games can draw without a graphics card
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
});

export async function newContext(browser, options = {}) {
    const version = browser.version().split(".")[0];
    const ctx = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        userAgent: `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 Safari/537.36`,
        ...options
    });
    await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }); });
    // GN_TEST_SCHOOL=1: like a school network that blocks githack
    const school = process.env.GN_TEST_SCHOOL === "1";
    await ctx.route(url => {
        const u = new URL(url);
        // Game files kept on the GN 2.0 Server are part of the games (some, like OMORI,
        // only play from there), and downloading them isn't counted as a play
        if (isServerFile(u)) return false;
        if (school && /(^|\.)githack\.com$/.test(u.hostname)) return true;
        return BLOCK.test(u.hostname);
    }, r => r.abort());
    return ctx;
}
