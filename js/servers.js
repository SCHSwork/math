// ═════════════════════════════════════════════════════════════════════════════
// Every address the GN 2.0 Server answers at. If one stops working (its domain is
// taken down, or the tunnel behind it breaks), the site switches to the next one
// that answers, and remembers it. Add an address here once the server answers at
// it (the server itself needs no change: it accepts requests from any address).
// The first one is tried first. Loaded before app.js and by the play/ pages.
// ═════════════════════════════════════════════════════════════════════════════
var GN_SERVERS = [
    "https://data.learnresearch.org",
    "https://gn-server.tailfad7c9.ts.net"   // Tailscale Funnel: no Cloudflare or learnresearch.org involved
];
var GN_SERVER_KEY = "gn-server-addr";
// Addresses the server itself reports (its Tailscale address, /health "addrs"),
// remembered so they're still known if the listed ones are lost
var GN_SERVER_MORE_KEY = "gn-server-more";
var GN_SERVER_OK = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/;
try {
    (JSON.parse(localStorage.getItem(GN_SERVER_MORE_KEY) || "[]") || []).forEach(function (a) {
        if (typeof a === "string" && GN_SERVER_OK.test(a) && GN_SERVERS.indexOf(a) < 0) GN_SERVERS.push(a);
    });
} catch (e) {}
function gnLearnServers(addrs) {
    if (!Array.isArray(addrs)) return;
    var more = addrs.filter(function (a) { return typeof a === "string" && GN_SERVER_OK.test(a); }).slice(0, 4);
    more.forEach(function (a) { if (GN_SERVERS.indexOf(a) < 0) GN_SERVERS.push(a); });
    try { if (more.length) localStorage.setItem(GN_SERVER_MORE_KEY, JSON.stringify(more)); } catch (e) {}
}
// The address to use right now: the last one that answered, if it's still listed
function gnServerBase() {
    try { var s = localStorage.getItem(GN_SERVER_KEY); if (s && GN_SERVERS.indexOf(s) >= 0) return s; } catch (e) {}
    return GN_SERVERS[0];
}
// True for a URL on any of the server's addresses
function gnIsServerUrl(u) {
    try { return GN_SERVERS.indexOf(new URL(u).origin) >= 0; } catch (e) { return false; }
}
// Asks every address at once and keeps the first that answers. Resolves to it,
// or null if none answered (then nothing changes).
function gnPickServer() {
    if (GN_SERVERS.length < 2) return Promise.resolve(GN_SERVERS[0]);
    return new Promise(function (resolve) {
        var left = GN_SERVERS.length, done = false;
        GN_SERVERS.forEach(function (base) {
            var ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, 6000);
            fetch(base + "/health?pick=" + Date.now(), { signal: ctrl.signal, cache: "no-store" })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) {
                    if (!j || !j.ok) throw 0;
                    gnLearnServers(j.addrs);
                    if (done) return;
                    done = true;
                    try { localStorage.setItem(GN_SERVER_KEY, base); } catch (e) {}
                    resolve(base);
                })
                .catch(function () { if (--left === 0 && !done) resolve(null); })
                .finally(function () { clearTimeout(t); });
        });
    });
}
