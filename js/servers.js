// ═════════════════════════════════════════════════════════════════════════════
// Every address the GN 2.0 Server answers at. If one stops working (its domain is
// taken down, or the tunnel behind it breaks), the site switches to the next one
// that answers, and remembers it. Add an address here once the server answers at
// it (the server itself needs no change: it accepts requests from any address).
// The first one is tried first. Loaded before app.js and by the play/ pages.
// ═════════════════════════════════════════════════════════════════════════════
var GN_SERVERS = [
    "https://data.learnresearch.org"
];
var GN_SERVER_KEY = "gn-server-addr";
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
                    if (done || !j || !j.ok) throw 0;
                    done = true;
                    try { localStorage.setItem(GN_SERVER_KEY, base); } catch (e) {}
                    resolve(base);
                })
                .catch(function () { if (--left === 0 && !done) resolve(null); })
                .finally(function () { clearTimeout(t); });
        });
    });
}
