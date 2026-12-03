#!/bin/bash
# The multiplayer games' servers on the GN 2.0 server VM, run by update.sh once and
# again whenever this file changes. Each game is open source, pinned to one commit,
# built here and kept running by pm2 on 127.0.0.1; server.js passes its routes on
# data.learnresearch.org through to it (GAME_ROUTES). Their game screens are on the
# site (play/drawing, play/survev, play/suroi, play/swordbattle).
#   Draw & Guess  Scribble.rs (BSD-3)      pm2 gn-draw         127.0.0.1:4510   /draw/
#   Survev        survev (GPL-3)           pm2 gn-survev-api   127.0.0.1:4520   /survev/api, /survev/team_v2
#                                          pm2 gn-survev-game  127.0.0.1:4521   /survev/ptc, matches on 4530+ (/survev/p<port>/play)
#   Suroi         suroi (GPL-3)            pm2 gn-suroi        127.0.0.1:4570   /suroi/, matches on 4571+ (/suroi/game/<n>)
#   Swordbattle   swordbattle.io (GPL-3)   pm2 gn-sword        127.0.0.1:4580   /sword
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

for g in ${GAMES:-draw survev suroi sword}; do "$g"; done
pm2 save >/dev/null
# Anything failed (a download, say): update.sh runs this again in an hour
if grep -q '"failed"' "$STATUS" 2>/dev/null; then touch "$HOME/gn-data/state/games-retry"; else rm -f "$HOME/gn-data/state/games-retry"; fi
say "== games setup done"
