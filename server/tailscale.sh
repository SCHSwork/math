#!/bin/bash
# Second address for the GN 2.0 Server (Tailscale Funnel): https://<name>.ts.net,
# reached without Cloudflare or learnresearch.org, so the server stays reachable if
# either is lost. Free. Run by update.sh until it's fully set up (state/tailscale-done).
#  1. Installs Tailscale (official installer) and starts it.
#  2. Not signed in yet: starts the sign-in and saves its link in state/tailscale.json.
#     The owner opens it from Owner Panel > Server Addresses (only the owner can see it).
#  3. Signed in: turns on Funnel for the server (port 8080). If Funnel isn't allowed on
#     the account yet, saves the link that allows it, for the Owner Panel too.
#  4. Saves the address; server.js tells the site about it.
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd "$HOME/gn-data" || exit 1
mkdir -p state
exec >> state/tailscale.log 2>&1
stamp() { date "+%F %T"; }
OUT=state/tailscale.json
save() {   # save <step> [link] [address] [note]
    printf '{"step":"%s","link":"%s","address":"%s","note":"%s","state":"%s","at":%s}\n' "$1" "$2" "$3" "$4" "$STATE" "$(date +%s)000" > "$OUT.tmp" && mv "$OUT.tmp" "$OUT"
}

if ! command -v tailscale >/dev/null; then
    echo "$(stamp) installing Tailscale"
    curl -fsSL https://tailscale.com/install.sh | sudo -n sh >/dev/null 2>&1 || { echo "$(stamp) install failed"; save failed "" "" "Tailscale couldn't be installed (needs sudo without a password)"; exit 1; }
fi
sudo -n systemctl enable --now tailscaled >/dev/null 2>&1
sleep 2
ts() { sudo -n tailscale "$@"; }
STATE=$(ts status --json 2>/dev/null | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("BackendState",""))' 2>/dev/null)

echo "$(stamp) tailscale state: ${STATE:-unknown}; $(ts status 2>&1 | grep -v https:// | head -3 | tr '\n' ' ')"
# Signed in before but disconnected (e.g. a sign-in wait that timed out): reconnect
if [ "$STATE" = "Stopped" ] || [ "$STATE" = "Starting" ]; then
    timeout 60 sudo -n tailscale up --hostname=gn-server >/dev/null 2>&1
    sleep 3
    STATE=$(ts status --json 2>/dev/null | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("BackendState",""))' 2>/dev/null)
    echo "$(stamp) after reconnecting: ${STATE:-unknown}"
fi

if [ "$STATE" != "Running" ]; then
    # Starts the sign-in (it waits for it in the background) and reads its link
    if ! pgrep -f "tailscale up" >/dev/null; then
        setsid nohup sudo -n tailscale up --hostname=gn-server >> state/tailscale-up.log 2>&1 < /dev/null &
        sleep 8
    fi
    LINK=$(ts status --json 2>/dev/null | python3 -c 'import sys,json; print(json.load(sys.stdin).get("AuthURL",""))' 2>/dev/null)
    if [[ "$LINK" =~ ^https://login\.tailscale\.com/[A-Za-z0-9/_.-]+$ ]]; then
        save signin "$LINK" "" "Open the link and sign in (Google or GitHub works) to make the free account"
        echo "$(stamp) waiting for sign-in"
    else
        save starting "" "" "Starting Tailscale"
    fi
    exit 0
fi

# Signed in. Let this user run tailscale without sudo from now on
ts set --operator="$USER" >/dev/null 2>&1
ADDR=$(tailscale status --json 2>/dev/null | python3 -c 'import sys,json; n=json.load(sys.stdin).get("Self",{}).get("DNSName","").rstrip("."); print("https://"+n if n else "")' 2>/dev/null)

if tailscale funnel status 2>/dev/null | grep -q "Funnel on"; then
    save done "" "$ADDR" ""
    touch state/tailscale-done
    echo "$(stamp) funnel on at $ADDR"
    exit 0
fi
# Turn Funnel on. If the account doesn't allow it yet, Tailscale prints a link that does
F=$(timeout 25 tailscale funnel --bg 8080 2>&1)
if tailscale funnel status 2>/dev/null | grep -q "Funnel on"; then
    save done "" "$ADDR" ""
    touch state/tailscale-done
    echo "$(stamp) funnel on at $ADDR"
else
    LINK=$(echo "$F" | grep -o 'https://login\.tailscale\.com/[A-Za-z0-9/_.?=&%-]*' | head -1)
    WHY=$(echo "$F" | grep -v 'https://' | tr -d '"\\' | tr '\n' ' ' | cut -c1-200)
    save allow "$LINK" "$ADDR" "$WHY"
    echo "$(stamp) funnel needs allowing: $(echo "$F" | tail -2 | tr '\n' ' ')"
fi
