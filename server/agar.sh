#!/bin/bash
# Agar Online's game server on the GN 2.0 server VM, run by update.sh once and again
# whenever this file changes:
#   - MultiOgarII (open-source Agar.io server, Apache 2.0), pinned to one commit, in ~/gn-agar
#   - kept running by pm2 as "gn-agar" on 127.0.0.1:4500 (stats on 127.0.0.1:4501)
# Players reach it as wss://data.learnresearch.org/agar/ws: server.js passes that
# WebSocket through to port 4500 (agarUpgrade), so nothing new is opened to the internet.
# The game screen is play/agar-online on the site. Logged to state/agar.log. Safe to run again.
export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.npm-global/bin:$PATH"
cd "$HOME/gn-data" || exit 1
mkdir -p state
exec >> state/agar.log 2>&1
stamp() { date "+%F %T"; }
say() { echo "$(stamp) $*"; }

REPO=https://github.com/m-byte918/MultiOgarII
COMMIT=2fa3f1277b033fe9789d0daaa8aebbba01006122   # pinned: only this exact code runs
DIR="$HOME/gn-agar"

say "== Agar Online setup starting"
command -v git >/dev/null || { sudo -n apt-get install -y git >/dev/null 2>&1 && say "installed git"; }
command -v pm2 >/dev/null || { say "pm2 is missing, can't run the game server"; exit 1; }

# ── the game server's code, at the pinned commit ──────────────────────────────
if [ "$(git -C "$DIR" rev-parse HEAD 2>/dev/null)" != "$COMMIT" ]; then
    say "getting MultiOgarII $COMMIT"
    rm -rf "$DIR.new"
    if git clone -q "$REPO" "$DIR.new" && git -C "$DIR.new" checkout -q "$COMMIT" && [ "$(git -C "$DIR.new" rev-parse HEAD)" = "$COMMIT" ]; then
        rm -rf "$DIR.old"; [ -d "$DIR" ] && mv "$DIR" "$DIR.old"; mv "$DIR.new" "$DIR"; rm -rf "$DIR.old"
    else
        say "couldn't get MultiOgarII at $COMMIT"; rm -rf "$DIR.new"; exit 1
    fi
fi
cd "$DIR" || exit 1
if [ ! -d node_modules/ws ]; then
    npm install ws@7.5.10 --ignore-scripts --no-save --no-fund --no-audit --loglevel=error && say "installed ws"
fi

# ── GN 2.0 settings ────────────────────────────────────────────────────────────
# Its built-in logins (admin/moder/user, for connections from 127.0.0.1) must go:
# through the tunnel EVERY player comes from 127.0.0.1, so anyone could type
# "/login admin" in chat. No logins at all.
echo "[]" > src/enum/userRoles.json
# Bots get ordinary-looking names instead of "Bot | 4"
cat > src/ai/botnames.txt <<'NAMES'
Blobby
Sir Chomps
Mitosis
Amoeba
Plankton
Cell Yeah
Big Cheese
Hungry
Snack Time
Jellybean
Germ
Nucleus
Spore
Gobbler
Tiny
Yeast
Vortex
Chompy
Slurp
Moon
Earth
Mars
Pluto
Sun
Bubbles
Noodle
Meatball
Pixel
Wobble
Doge
Captain
Ninja
Potato
Taco
Muffin
Biscuit
Goober
Nibbles
NAMES
sed -i '/^$/d' src/ai/botnames.txt
cat > src/gn-start.js <<'JS'
// GN 2.0's settings for MultiOgarII (written by server/agar.sh in SCHSwork/math)
const c = require("./config.js");
Object.assign(c, {
    serverPort: 4500, serverBind: "127.0.0.1",   // only server.js (the tunnel) reaches it
    serverStatsPort: 4501, serverStatsUpdate: 10,
    serverMaxConnections: 150,
    serverBots: 20,                               // bots so the map is never empty
    serverIpLimit: 0, serverMinionThreshold: 0,   // every player arrives from 127.0.0.1 (the tunnel)
    serverTracker: 0,
    serverName: "GN 2.0",
    serverWelcome1: "Welcome to Agar Online on GN 2.0!",
    serverWelcome2: "",
    serverChat: 1, serverChatAscii: 1, badWordFilter: 1,
    logVerbosity: 3, logFileVerbosity: 0          // no log files filling the disk
});
require("./index.js");
JS

# ── run it ─────────────────────────────────────────────────────────────────────
if pm2 describe gn-agar >/dev/null 2>&1; then
    pm2 restart gn-agar --update-env >/dev/null && say "restarted gn-agar"
else
    pm2 start "$DIR/src/gn-start.js" --name gn-agar --cwd "$DIR/src" --max-memory-restart 400M --time >/dev/null && say "started gn-agar"
fi
pm2 save >/dev/null
for i in 1 2 3 4 5 6; do
    sleep 3
    if curl -fs localhost:4501 >/dev/null; then say "Agar Online is up: $(curl -fs localhost:4501 | head -c 300)"; exit 0; fi
done
say "Agar Online didn't answer on 4501 after starting; last lines:"; pm2 logs gn-agar --lines 15 --nostream 2>&1 | tail -15
