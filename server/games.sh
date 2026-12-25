#!/bin/bash
# The multiplayer games' servers on the GN 2.0 server VM, run by update.sh once and
# again whenever this file changes. Each game is open source, pinned to one commit,
# built here and kept running by pm2 on 127.0.0.1; server.js passes its routes on
# data.learnresearch.org through to it (GAME_ROUTES). Their game screens are on the
# site (play/drawing, play/shellshockers, GN Originals).
#   Draw & Guess  Scribble.rs (BSD-3)      pm2 gn-draw         127.0.0.1:4510   /draw/
#   Survev        survev (GPL-3)           pm2 gn-survev-api   127.0.0.1:4520   /survev/api, /survev/team_v2
#                                          pm2 gn-survev-game  127.0.0.1:4521   /survev/ptc, matches on 4530+ (/survev/p<port>/play)
#   Suroi         suroi (GPL-3)            pm2 gn-suroi        127.0.0.1:4570   /suroi/, matches on 4571+ (/suroi/game/<n>)
#   Swordbattle   swordbattle.io (GPL-3)   pm2 gn-sword        127.0.0.1:4580   /sword
#   Shell Shockers LegacyShell (fan remake)  pm2 gn-shell-services 127.0.0.1:4590   /shell/svc
#                                          pm2 gn-shell-game   127.0.0.1:4591   /shell/game
#                                          pm2 gn-shell-web    127.0.0.1:4592   /shell/
#   Poly Track verifier (headless game)    pm2 gn-polytrack-verifier            checks GN 2.0 leaderboard runs
# Everyone arrives through the tunnel and whole schools share one IP, so per-IP limits
# are off or raised, and every built-in staff login (known passwords) is removed.
# Logged to state/games.log, status in state/games.json. Safe to run again: a game
# already built at its pinned commit is only restarted.
export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.npm-global/bin:$PATH"
cd "$HOME/gn-data" || exit 1
mkdir -p state
exec >> state/games.log 2>&1
say() { echo "$(date "+%F %T") $*"; }

G="$HOME/gn-games"
TOOLS="$G/tools"
mkdir -p "$G" "$TOOLS"
STATUS="$HOME/gn-data/state/games.json"
note() {   # note <game> <ok|failed|...> <text>
    node -e '
const fs = require("fs"), [f, g, st, txt] = process.argv.slice(1);
let s = {}; try { s = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
s[g] = { status: st, note: txt, at: Date.now() };
fs.writeFileSync(f, JSON.stringify(s, null, 1));' "$STATUS" "$1" "$2" "$3"
    say "[$1] $2: $3"
}

say "== games setup starting"
command -v pm2 >/dev/null || { say "pm2 is missing"; exit 1; }
command -v git >/dev/null || sudo -n apt-get install -y git >/dev/null 2>&1

# ── secrets, made once and kept (only this machine knows them) ─────────────────
SECRETS="$G/secrets.env"
if [ ! -s "$SECRETS" ]; then
    { for k in SURVEV_API_KEY SURVEV_IP_SECRET SWORD_SERVER_SECRET SWORD_MODERATION_SECRET; do
        echo "$k=$(node -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')"; done; } > "$SECRETS"
    chmod 600 "$SECRETS"
fi
. "$SECRETS"

# ── build tools: pnpm, Bun (baseline build) and Yarn from npm (pinned), Go from go.dev (pinned + checked) ──
TOOLS_SPEC="pnpm@12.23.0 @oven/bun-linux-x64-baseline@1.3.14 yarn@1.22.22"
if [ "$(cat "$TOOLS/.spec" 2>/dev/null)" != "$TOOLS_SPEC" ]; then
    say "installing $TOOLS_SPEC"
    (cd "$TOOLS" && [ -f package.json ] || echo '{"private":true}' > package.json
     npm install --no-fund --no-audit --loglevel=error $TOOLS_SPEC) && echo "$TOOLS_SPEC" > "$TOOLS/.spec"
fi
export PATH="$TOOLS/node_modules/.bin:$PATH"
# Bun's "baseline" build: the regular one needs AVX2, which this VM's CPU doesn't offer (it crashed)
BUN="$TOOLS/node_modules/@oven/bun-linux-x64-baseline/bin/bun"
GO_VER=go1.27.4
GO_SHA=7226736c2339719cda28fbf3a54d71aa63bcefe376e98cef00034268dab24840
if [ ! -x "$TOOLS/go/bin/go" ] || [ "$("$TOOLS/go/bin/go" env GOVERSION 2>/dev/null)" != "$GO_VER" ]; then
    say "installing $GO_VER"
    curl -fsSL "https://go.dev/dl/$GO_VER.linux-amd64.tar.gz" -o "$TOOLS/go.tgz" \
      && echo "$GO_SHA  $TOOLS/go.tgz" | sha256sum -c --quiet \
      && rm -rf "$TOOLS/go" && tar -xzf "$TOOLS/go.tgz" -C "$TOOLS" || say "Go download failed or didn't match its checksum"
    rm -f "$TOOLS/go.tgz"
fi
export GOTOOLCHAIN=local GOPATH="$TOOLS/gopath" GOCACHE="$TOOLS/gocache"

# get <dir> <repo> <commit>: the repo at exactly that commit (returns 0 if it was already there)
get() {
    local dir="$1" repo="$2" commit="$3"
    [ "$(git -C "$dir" rev-parse HEAD 2>/dev/null)" = "$commit" ] && [ -f "$dir/.gn-built" ] && return 0
    rm -rf "$dir" && mkdir -p "$dir" && git -C "$dir" init -q && git -C "$dir" remote add origin "https://github.com/$repo" \
      && git -C "$dir" fetch -q --depth 1 origin "$commit" && git -C "$dir" checkout -q FETCH_HEAD \
      && [ "$(git -C "$dir" rev-parse HEAD)" = "$commit" ] || { rm -rf "$dir"; return 2; }
    return 1
}
# edit <file> <from> <to>: replace text exactly once, or fail (so a patch never silently misses)
edit() {
    node -e '
const fs = require("fs"), [f, a, b] = process.argv.slice(1);
const s = fs.readFileSync(f, "utf8");
if (s.split(a).length !== 2) { console.error("patch did not apply: " + f); process.exit(1); }
fs.writeFileSync(f, s.replace(a, () => b));' "$1" "$2" "$3"
}
# run <pm2 name> <cwd> <memory cap> <command...> (env comes from the caller)
run() {
    local name="$1" cwd="$2" mem="$3"; shift 3
    pm2 delete "$name" >/dev/null 2>&1
    pm2 start --name "$name" --cwd "$cwd" --max-memory-restart "$mem" --time --update-env "$@" >/dev/null
}
up() {   # up <port> <path>: answers within ~30s?
    for i in $(seq 1 15); do sleep 2; curl -fs -o /dev/null "http://127.0.0.1:$1$2" && return 0; done; return 1
}

# ── Draw & Guess: Scribble.rs ──────────────────────────────────────────────────
draw() {
    local D="$G/scribble"; get "$D" scribble-rs/scribble.rs 1bda7ed8b880bb598dede5096c0e2f3f58abe0b8; local r=$?
    [ $r = 2 ] && { note draw failed "couldn't get the code"; return; }
    if [ $r = 1 ]; then
        # Its game cookies must work inside the GN player (another site's frame): SameSite=None; Partitioned
        sed -i 's/SameSite: http.SameSiteStrictMode,/SameSite: http.SameSiteNoneMode, Secure: true, Partitioned: true,/' "$D/internal/api/v1.go"
        [ "$(grep -c 'Partitioned: true' "$D/internal/api/v1.go")" = 2 ] || { note draw failed "cookie patch didn't apply"; return; }
        (cd "$D" && "$TOOLS/go/bin/go" build -o scribblers ./cmd/scribblers) || { note draw failed "build failed"; return; }
        touch "$D/.gn-built"
    fi
    ROOT_PATH=draw PORT=4510 NETWORK_ADDRESS=127.0.0.1 ROOT_URL=https://data.learnresearch.org \
    LOBBY_SETTING_DEFAULTS_CLIENTS_PER_IP_LIMIT=24 LOBBY_SETTING_DEFAULTS_PUBLIC=true \
      run gn-draw "$D" 200M "$D/scribblers"
    up 4510 /draw/v1/stats && note draw ok "running on 4510" || note draw failed "didn't answer on 4510"
}

# ── Survev (surviv.io) ─────────────────────────────────────────────────────────
survev() {
    local D="$G/survev"; get "$D" survev/survev 20894f4a9aa63afbe759a821c1d51d7ec52d3445; local r=$?
    [ $r = 2 ] && { note survev failed "couldn't get the code"; return; }
    cat > "$D/survev-config.hjson" <<EOF
{
  apiServer: { host: "127.0.0.1", port: 4520, proxyIPHeader: "cf-connecting-ip" }
  gameServer: { host: "127.0.0.1", port: 4521, apiServerUrl: "http://127.0.0.1:4520", thisRegion: "gn", firstGamePort: 4530, maxGames: 6, proxyIPHeader: "cf-connecting-ip" }
  regions: { gn: { https: true, address: "data.learnresearch.org/survev", l10n: "index-north-america" } }
  proxies: { default: { apiUrl: "https://data.learnresearch.org/survev" } }
  database: { enabled: false }
  rateLimitsEnabled: false
  secrets: { SURVEV_API_KEY: "$SURVEV_API_KEY", SURVEV_IP_SECRET: "$SURVEV_IP_SECRET" }
}
EOF
    chmod 600 "$D/survev-config.hjson"
    if [ $r = 1 ]; then
        # Matches are reached by path through the one tunnel address (.../p<port>/play), and the
        # API server talks to the game server directly instead of out through the tunnel
        edit "$D/server/src/gameServer.ts" '        const gamePortUrl = new URL(mainPortUrl.toString());
        gamePortUrl.port = game.port.toString();' '        if (process.env.GN_PATH_PORTS) {
            return [`${protocol}://${this.region.address}/p${game.port}/play`];
        }
        const gamePortUrl = new URL(mainPortUrl.toString());
        gamePortUrl.port = game.port.toString();' || { note survev failed "patch 1 didn't apply"; return; }
        edit "$D/server/src/api/apiServer.ts" '        const url = `http${this.data.https ? "s" : ""}://${this.data.address}/${endPoint}`;' '        const url = process.env.GN_GAME_SERVER_URL
            ? `${process.env.GN_GAME_SERVER_URL}/${endPoint}`
            : `http${this.data.https ? "s" : ""}://${this.data.address}/${endPoint}`;' || { note survev failed "patch 2 didn't apply"; return; }
        (cd "$D" && pnpm install --frozen-lockfile --config.confirmModulesPurge=false) || { note survev failed "install failed"; return; }
        (cd "$D/server" && ./node_modules/.bin/rolldown -c rolldown.config.ts) || { note survev failed "build failed"; return; }
        touch "$D/.gn-built"
    fi
    NODE_ENV=production GN_GAME_SERVER_URL=http://127.0.0.1:4521 run gn-survev-api "$D/server" 500M --node-args="--enable-source-maps" dist/index.js
    NODE_ENV=production GN_PATH_PORTS=1 run gn-survev-game "$D/server" 900M --node-args="--enable-source-maps" dist/gameServer.js
    up 4520 "/api/site_info?language=en" && note survev ok "running on 4520/4521" || note survev failed "didn't answer on 4520"
}

# ── Suroi ──────────────────────────────────────────────────────────────────────
suroi() {
    local D="$G/suroi"; get "$D" HasangerGames/suroi bdea05766a31a6a8a14665125c8c116626784d52; local r=$?
    [ $r = 2 ] && { note suroi failed "couldn't get the code"; return; }
    # No roles at all: its example config has staff logins whose passwords are their names
    cat > "$D/server/config.json" <<'EOF'
{
    "$schema": "config.schema.json",
    "hostname": "127.0.0.1",
    "port": 4570,
    "map": "normal",
    "teamMode": "solo",
    "spawn": { "mode": "default" },
    "maxPlayersPerGame": 60,
    "maxGames": 3,
    "ipHeader": "CF-Connecting-IP",
    "roles": {}
}
EOF
    if [ $r = 1 ]; then
        # No install scripts: they're for building the game screen (done for the site), not the server
        (cd "$D" && "$BUN" install --frozen-lockfile --ignore-scripts) || { note suroi failed "install failed"; return; }
        touch "$D/.gn-built"
    fi
    NODE_ENV=production run gn-suroi "$D/server" 900M --interpreter none "$BUN" -- .
    up 4570 /api/serverInfo && note suroi ok "running on 4570" || note suroi failed "didn't answer on 4570"
}

# ── Swordbattle.io ─────────────────────────────────────────────────────────────
sword() {
    local D="$G/swordbattle"; get "$D" codergautam/swordbattle.io 66c85009f648271f2437703d39a6d26dafcf8f8b; local r=$?
    [ $r = 2 ] && { note sword failed "couldn't get the code"; return; }
    if [ $r = 1 ]; then
        edit "$D/server/src/index.js" "app.listen('0.0.0.0', config.port," "app.listen(process.env.BIND_HOST || '0.0.0.0', config.port," || { note sword failed "patch didn't apply"; return; }
        (cd "$D/server" && yarn install --frozen-lockfile --ignore-engines --non-interactive) || { note sword failed "install failed"; return; }
        touch "$D/.gn-built"
    fi
    # Its accounts server isn't run: logging in just says it's unavailable; play works without it
    BIND_HOST=127.0.0.1 PORT=4580 SERVER_SECRET="$SWORD_SERVER_SECRET" MODERATION_SECRET="$SWORD_MODERATION_SECRET" API_ENDPOINT=http://127.0.0.1:9 \
      run gn-sword "$D/server" 600M src/index.js
    up 4580 /serverinfo && note sword ok "running on 4580" || note sword failed "didn't answer on 4580"
}

# ── Shell Shockers: LegacyShell (fan-made remake of the 2019 version, 0.17.0) ───
# Three programs: services (item and map data), the game itself, and its web page.
# No player accounts: sign-in, sign-up, the shop and every staff or database command are
# refused for anyone coming in from outside. Its own self-updating isn't used.
shellshock() {
    local D="$G/legacyshell" p x; get "$D" onlypuppy7/LegacyShell 5d9cafafecfedc9bc148a26f8789502832a411de; local r=$?
    [ $r = 2 ] && { note shell failed "couldn't get the code"; return; }
    if [ $r = 1 ]; then
        # Only the add-ons the game needs (the rest are turned off by a leading _, as it does itself)
        for p in "$D"/plugins_default/*/; do
            x=$(basename "$p")
            case "$x" in _*|legacyshellcore|modernmapblocks|modernshellguns|modernshellhats|modernshellstamps|healthpackitem|legacysettings|legacythemes|deadinternet|lagcompensation) ;;
                *) mv "$D/plugins_default/$x" "$D/plugins_default/_$x" ;; esac
        done
        sed -i '/legacyanalytics/d' "$D/plugins_default/legacyshellcore/dependencies.js"
        # Only reachable through server.js, never straight from the network
        edit "$D/server-client/start-client.js" 'app.listen(port);' 'app.listen(port, "127.0.0.1");' \
          && edit "$D/server-game/start-game.js" 'new WebSocketServer({ port: port })' 'new WebSocketServer({ port: port, host: "127.0.0.1", maxPayload: 262144 })' \
          && edit "$D/server-services/start-services.js" 'new WebSocketServer({ port: port })' 'new WebSocketServer({ port: port, host: "127.0.0.1" })' \
          && edit "$D/server-services/start-services.js" "                    let cmdType = 'regular';" "                    // GN 2.0: players (through the tunnel) can only read public data
                    if (req.headers['cf-connecting-ip'] && (msg.auth_key || !['checkBalance', 'getUpgrade', 'preview'].includes(msg.cmd)))
                        return ws.send(JSON.stringify({ error: 'Not available on GN 2.0' }));
                    let cmdType = 'regular';" \
          && edit "$D/server-client/start-client.js" 'buildWiki(); //' '//' \
          || { note shell failed "a patch didn't apply"; return; }
        find "$D/server-client/src/client-static" "$D/plugins_default" -name '*.css' -exec sed -i -E "s#url\((['\"]?)/(img|sounds?|themes|includes|fonts)/#url(\1/shell/\2/#g" {} +
        mkdir -p "$D/plugins/gn"
        cat > "$D/plugins/gn/index.js" <<'EOF'
// GN 2.0's add-on for LegacyShell: works under /shell/, no accounts, and bots so
// public matches are never empty.
export const PluginMeta = { identifier: "gn", name: "GN 2.0", author: "GN 2.0", version: "1.0.0",
    descriptionShort: "Path, no accounts, bots", descriptionLong: "Path, no accounts, bots", legacyShellVersion: 673 };
const TOTAL = Number(process.env.GN_SHELL_FILL || 6);   // players + bots in a public match
const NAMES = ["Bot Sunny", "Bot Scramble", "Bot Poach", "Bot Benedict", "Bot Yolko", "Bot Omelet", "Bot Frittata"];
const SKILLS = ["easy", "easy", "normal", "normal", "easy", "hard", "normal"];
const prefix = s => s.replace(/(["'`(])\/(img|includes|themes|sounds?|libs|models|src|maps)\//g, "$1/shell/$2/");
export class Plugin {
    constructor(plugins) {
        if (plugins.type === "client") {
            plugins.on("client:onStartServer", ({ app }) => {
                app.use((req, res, next) => {
                    if (/^\/(sql|admin|editor|wiki|discord|closed)(\/|$)/.test(req.path)) return res.status(404).end();
                    // Cloudflare keeps the files, so they don't all come over the home connection
                    if (/\.(js|css|png|jpe?g|webp|svg|gif|mp3|ogg|wav|woff2?|babylon|manifest|zip|json)$/.test(req.path) && !/servicesInfo/.test(req.path)) {
                        const set = res.setHeader.bind(res);
                        res.setHeader = (k, v) => set(k, /^cache-control$/i.test(k) ? "public, max-age=86400" : v);
                        set("Cache-Control", "public, max-age=86400");
                    }
                    next();
                });
            });
            // Whichever address the page was opened on is where the game server is
            plugins.on("client:serversJs", ({ code }) => {
                code.serversJs = `var debug = false, gnWs = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
var servicesServer = gnWs + "/shell/svc";
var servers = [{ name: "GN 2.0", nameDisplay: "GN 2.0", address: location.host + "/shell/game", id: 0 }];`;
            });
            plugins.on("client:replacementsAfter", ({ code }) => { code.sourceJs = prefix(code.sourceJs); });
            plugins.on("client:htmlContent", ({ code }) => {
                code.htmlContent = prefix(code.htmlContent)
                    .replace(/<link[^>]+(cdn\.firebase\.com)[^>]*>/g, "")
                    .replace("</head>", "<style>#login,#sociallinks,#houseAd_300x250,[onclick*='openLoginDialog'],[onclick*='showFeedbackForm'],[onclick*='showConfig'],a[href*='/editor'],a[href*='/wiki'],a[href*='/discord']{display:none!important}</style></head>");
            });
        }
        if (plugins.type === "game") plugins.on("game:metaLoop", ({ this: room }) => { fill(room).catch(e => console.error("gn bots", e)); });
    }
}
const rooms = new WeakMap();
async function fill(room) {
    if (!TOTAL || !room.clients_by_id) return;
    const [{ DeadInternetBot }, { default: Comm }] = await Promise.all([import("../../plugins_default/deadinternet/index.js"), import("#comm")]);
    if (room.joinType !== undefined ? room.joinType !== Comm.Code.joinPublicGame : room.info?.joinType !== Comm.Code.joinPublicGame) return;
    let st = rooms.get(room);
    if (!st) rooms.set(room, st = { bots: [], busy: false, n: 0 });
    if (st.busy) return;
    st.busy = true;
    try {
        st.bots = st.bots.filter(b => !b.removed);
        const mine = new Set(st.bots.map(b => b.client));
        let people = 0;
        room.clients_by_id.forEach(c => { if (c && !mine.has(c)) people++; });
        for (const b of st.bots) if (b.player) b.player.lastActivity = Date.now();   // never idle
        const want = people ? Math.max(0, TOTAL - people) : 0;
        if (st.bots.length > want) st.bots.pop().remove();
        else if (st.bots.length < want) {
            const i = st.n++ % NAMES.length;
            const bot = new DeadInternetBot(room, { combat: { difficulty: SKILLS[i], nickname: NAMES[i] } });
            st.bots.push(bot);
            await bot.init(); bot.startCombatAI();
        }
    } finally { st.busy = false; }
}
EOF
        (cd "$D" && npm ci --no-fund --no-audit --loglevel=error && node src/scripts/init.js -y >/dev/null 2>&1) || { note shell failed "install failed"; return; }
        local C="$D/store/config"
        sed -i 's/^verbose:.*/verbose: false/; s/^devlogs:.*/devlogs: false/' "$C/all.yaml"
        sed -i 's/^port:.*/port: 4590/; s/max_count: .*/max_count: 100000/' "$C/services.yaml"
        sed -i 's/^port:.*/port: 4591/; s#^services_server:.*#services_server: "ws://127.0.0.1:4590"#' "$C/game.yaml"
        sed -i 's/^port:.*/port: 4592/; s#^sync_server:.*#sync_server: "ws://127.0.0.1:4590"#; s#^this_url:.*#this_url: "data.learnresearch.org/shell/"#' "$C/client.yaml"
        # Its shrinking step breaks the script (the 3D engine lands inside an expression), so it's off
        sed -i 's#^servicesURL:.*#servicesURL: "wss://data.learnresearch.org/shell/svc"#; s/^minify:.*/minify: false/' "$C/distributed_client.yaml"
        chmod -R go-rwx "$D/store"
        touch "$D/.gn-built"
    fi
    run gn-shell-services "$D" 400M server-services/run-services.js
    sleep 6
    run gn-shell-game "$D" 1200M server-game/run-game.js
    run gn-shell-web "$D" 1200M server-client/run-client.js
    up 4592 / || up 4592 / || { note shell failed "its page didn't start on 4592"; return; }
    note shell ok "running on 4590/4591/4592"
}

# ── Poly Track verifier (GN 2.0 leaderboard, see server.js "Poly Track leaderboard") ──
# The game's own Verifier screen in a headless browser: it replays pending leaderboard
# runs with the real physics and marks them Verified or Invalid. Playwright (pinned) with
# its own Chromium; WebGL in software since the VM has no GPU. The game's files are served
# to it on 127.0.0.1:4600 only. Status in state/polytrack-verifier.json.
ptverify() {
    local D="$G/polytrack-verifier" SPEC="playwright-core@1.66.0"
    mkdir -p "$D"
    if [ "$(cat "$D/.spec" 2>/dev/null)" != "$SPEC" ]; then
        (cd "$D" && { [ -f package.json ] || echo '{"private":true}' > package.json; } && npm install --no-fund --no-audit --loglevel=error "$SPEC") || { note ptverify failed "couldn't install $SPEC"; return; }
        echo "$SPEC" > "$D/.spec"
    fi
    export PLAYWRIGHT_BROWSERS_PATH="$D/browsers"
    # the libraries Chromium needs (once), then Chromium itself
    if [ ! -f "$D/.deps" ]; then
        sudo -n env PATH="$PATH" node "$D/node_modules/playwright-core/cli.js" install-deps chromium >/dev/null 2>&1 && touch "$D/.deps" || say "[ptverify] couldn't install Chromium's system libraries (needs sudo); trying anyway"
    fi
    node "$D/node_modules/playwright-core/cli.js" install chromium >/dev/null 2>&1 || { note ptverify failed "couldn't download Chromium"; return; }
    # The game itself: only games/polytrack from GN Originals, at the commit the site plays
    # (update this with app.js's Poly Track pin when the game changes)
    local GD="$D/game" GC=c3f8843f0c989ad153c28dbb1f3a5ca220ab3d5f
    if [ "$(git -C "$GD" rev-parse HEAD 2>/dev/null)" != "$GC" ] || [ ! -f "$GD/games/polytrack/index.html" ]; then
        rm -rf "$GD" && mkdir -p "$GD" && git -C "$GD" init -q && git -C "$GD" remote add origin https://github.com/SCHSwork/GN-originals \
          && git -C "$GD" sparse-checkout set --no-cone /games/polytrack/ \
          && git -C "$GD" fetch -q --depth 1 --filter=blob:none origin "$GC" && git -C "$GD" checkout -q FETCH_HEAD \
          && [ -f "$GD/games/polytrack/index.html" ] || { rm -rf "$GD"; note ptverify failed "couldn't get the game files"; return; }
    fi
    cat > "$D/verifier.js" <<'GNJS'
// Poly Track verifier for the GN 2.0 leaderboard (server.js "Poly Track leaderboard").
// Opens the game in a headless browser as a verifier and leaves its Verifier screen
// running: the game itself replays each pending run with the real physics and reports
// Verified or Invalid, exactly as Kodub's own verifiers do for the official leaderboard.
// Written and started by games.sh (pm2 gn-polytrack-verifier). Status in
// state/polytrack-verifier.json, so the server's status pages can show it.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const http = require("http");
const { chromium } = require("playwright-core");

const STATE = process.env.GN_STATE || path.join(process.env.HOME, "gn-data", "state");
// The game's own files (GN Originals games/polytrack, put here by games.sh), served on
// 127.0.0.1 only, so the verifier doesn't depend on a CDN
const GAME_DIR = process.env.GAME_DIR || path.join(__dirname, "game", "games", "polytrack");
const GAME_PORT = Number(process.env.GAME_PORT || 4600);
const GAME_URL = process.env.GAME_URL || `http://127.0.0.1:${GAME_PORT}/index.html`;
const RELOAD_EVERY = 6 * 3600 * 1000;   // a fresh page now and then, in case anything leaks
const STATUS_FILE = path.join(STATE, "polytrack-verifier.json");
const VERIFIERS = path.join(STATE, "polytrack-verifiers.json");
const TOKEN_FILE = path.join(STATE, "polytrack-verifier-token");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
function status(o) {
    try { fs.writeFileSync(STATUS_FILE + ".tmp", JSON.stringify(Object.assign({ at: Date.now() }, o))); fs.renameSync(STATUS_FILE + ".tmp", STATUS_FILE); } catch {}
}

// This verifier's own Poly Track player token (made once), listed as a verifier by its hash
let token = "";
try { token = fs.readFileSync(TOKEN_FILE, "utf8").trim(); } catch {}
if (!/^[0-9a-f]{64}$/.test(token)) { token = crypto.randomBytes(32).toString("hex"); fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 }); }
const hash = crypto.createHash("sha256").update(token).digest("hex");
let list = [];
try { list = JSON.parse(fs.readFileSync(VERIFIERS, "utf8")); } catch {}
if (!Array.isArray(list)) list = [];
if (!list.includes(hash)) { list.push(hash); fs.writeFileSync(VERIFIERS, JSON.stringify(list)); log("added this verifier to", VERIFIERS); }

const PROFILE = JSON.stringify({ token, nickname: "GN Verifier", countryCode: null, carStyle: "", isVerifier: true });

async function buttons(page) {
    return page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.getClientRects().length).map(b => b.innerText.trim().replace(/\s+/g, " ")).filter(Boolean));
}
async function press(page, text) {
    return page.evaluate(t => {
        const b = [...document.querySelectorAll("button")].filter(b => b.getClientRects().length).find(b => b.innerText.trim().replace(/\s+/g, " ").startsWith(t));
        if (!b) return false;
        b.click(); return true;
    }, text);
}

async function openGame(page) {
    await page.goto(GAME_URL, { waitUntil: "load", timeout: 120000 });
}

async function session(browser) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
    // This browser's Poly Track profile: the verifier token, set before the game reads it
    await ctx.addInitScript(p => {
        try { localStorage.setItem("polytrack_v5_prod_user_slot", "0"); localStorage.setItem("polytrack_v5_prod_user_0", p); } catch {}
    }, PROFILE);
    const page = await ctx.newPage();
    let errors = 0, lastErr = "";
    page.on("pageerror", e => { errors++; lastErr = String(e).slice(0, 200); if (errors < 20) log("page error:", lastErr); });
    page.on("console", m => { if (m.type() === "error") lastErr = m.text().slice(0, 200); });
    try {
        await openGame(page);
        // Get to the main menu (the first visit can open the tutorial / a track list)
        // (a fresh browser starts in the tutorial: leave it with Exit). The menu has to show
        // the Verifier button on two checks in a row, so nothing is still loading over it.
        let found = false, steady = 0;
        for (let i = 0; i < 60 && !found; i++) {
            await sleep(3000);
            const bs = await buttons(page).catch(() => []);
            if (bs.includes("Exit")) { await press(page, "Exit"); steady = 0; }
            else if (bs.includes("Back")) { await press(page, "Back"); steady = 0; }
            else if (bs.includes("Verifier")) { if (++steady >= 2) found = true; }
            else if (bs.includes("Play")) { steady = 0; if (i == 25) await openGame(page); }   // menu without the button: the server hasn't said "verifier" yet
            else { steady = 0; await page.keyboard.press("Escape").catch(() => {}); }
        }
        if (!found) {
            const text = await page.evaluate(() => document.body.innerText).catch(() => "");
            const bs = await buttons(page).catch(() => []);
            const gl = await page.evaluate(() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } }).catch(() => null);
            throw new Error("the Verifier button never appeared. WebGL: " + gl + ". Buttons: " + bs.join(", ").slice(0, 200) + ". Page: " + text.replace(/\s+/g, " ").slice(0, 300) + (lastErr ? ". Last page error: " + lastErr : ""));
        }
        await press(page, "Verifier");
        await sleep(5000);
        if (!/being verified/i.test(await page.evaluate(() => document.body.innerText).catch(() => ""))) throw new Error("the Verifier screen didn't open");
        log("verifier running");
        const started = Date.now();
        while (Date.now() - started < RELOAD_EVERY) {
            await sleep(30000);
            const text = await page.evaluate(() => document.body.innerText).catch(() => "");
            if (!/being verified/i.test(text)) throw new Error("the Verifier screen closed: " + text.slice(0, 300).replace(/\s+/g, " "));
            const num = re => { const m = text.match(re); return m ? Number(m[1]) : null; };
            status({ running: true, since: started, verified: num(/Recordings verified:\s*(\d+)/), invalid: num(/Invalid recordings found:\s*(\d+)/), remaining: num(/Total estimated remaining:\s*(\d+)/), errors });
        }
    } finally {
        await ctx.close().catch(() => {});
    }
}

if (!process.env.GAME_URL) {
    const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".track": "text/plain" };
    const root = path.resolve(GAME_DIR);
    http.createServer((req, res) => {
        const p = path.resolve(root, "." + decodeURIComponent((req.url || "/").split("?")[0]));
        if (!p.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
        fs.readFile(p, (err, data) => {
            if (err) { res.writeHead(404); return res.end(); }
            res.writeHead(200, { "Content-Type": TYPES[path.extname(p).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
            res.end(data);
        });
    }).listen(GAME_PORT, "127.0.0.1", () => log("serving the game from", root, "on", GAME_PORT));
}

const launch = () => chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || undefined,
    // No GPU on the server: WebGL in software. The game needs it to start.
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio", "--no-first-run", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
});
(async () => {
    let browser = null;
    for (;;) {
        try {
            if (!browser || !browser.isConnected()) { await browser?.close().catch(() => {}); browser = await launch(); }
            await session(browser); log("fresh page");
        } catch (e) { log("problem:", e.message); status({ running: false, error: e.message }); await sleep(120000); }
    }
})().catch(e => { log("fatal:", e.message); status({ running: false, error: e.message }); process.exit(1); });
GNJS
    PLAYWRIGHT_BROWSERS_PATH="$D/browsers" GN_STATE="$HOME/gn-data/state" run gn-polytrack-verifier "$D" 900M verifier.js
    # It takes a minute or two to load the game and open the Verifier screen
    local i
    for i in $(seq 1 30); do
        sleep 10
        grep -q '"running":true' "$HOME/gn-data/state/polytrack-verifier.json" 2>/dev/null && { note ptverify ok "Verifier screen running"; return; }
    done
    note ptverify failed "the Verifier screen didn't start: $(grep -o '"error":"[^"]*' "$HOME/gn-data/state/polytrack-verifier.json" 2>/dev/null | cut -c10-200)"
}

for g in ${GAMES:-draw survev suroi sword shellshock ptverify}; do "$g"; done
pm2 save >/dev/null
# Anything failed (a download, say): update.sh runs this again in an hour
if grep -q '"failed"' "$STATUS" 2>/dev/null; then touch "$HOME/gn-data/state/games-retry"; else rm -f "$HOME/gn-data/state/games-retry"; fi
say "== games setup done"
