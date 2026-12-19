#!/bin/bash
# Runs every 5 minutes from pm2 ("gn-update", set up by i.sh), and right away when
# server.js sees a new commit on GitHub (it restarts gn-update). When server/server.js on
# GitHub (SCHSwork/math, main) changes, installs it and restarts the server.
# If the new version doesn't answer /health, the old one is put back.
export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.npm-global/bin:$PATH"
cd "$HOME/gn-data" || exit 1
mkdir -p state
exec >> state/update.log 2>&1
# Read files from the newest commit itself (raw "main" links are cached for up to
# 5 minutes, which made every change wait). git ls-remote is never cached.
SHA=$(timeout 20 git ls-remote https://github.com/SCHSwork/math refs/heads/main 2>/dev/null | cut -c1-40)
if [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]; then URL="https://raw.githubusercontent.com/SCHSwork/math/$SHA/server"
else URL="https://raw.githubusercontent.com/SCHSwork/math/main/server"; fi

stamp() { date "+%F %T"; }

# --- signed updates (begin) --------------------------------------------------
# Nothing downloaded from GitHub is installed unless server/MANIFEST (the hash of each
# file) carries a valid signature from the key below. The matching private key exists only
# as the GitHub repo secret GN_UPDATE_SIGNING_KEY, used by .github/workflows/sign-server.yml.
# So pushing a change to GitHub isn't enough for this server to run it: it has to be signed.
SIGNER_PUB="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK3E8uvMw6udHW/zASkPgv1hnGy3p8OT7Rd7Y/EHyTyt"
verify_manifest() {
    rm -f manifest.new manifest.sig.new manifest.allowed
    curl -fsSL "$URL/MANIFEST?$(date +%s)" -o manifest.new 2>/dev/null && curl -fsSL "$URL/MANIFEST.sig?$(date +%s)" -o manifest.sig.new 2>/dev/null || { echo "$(stamp) couldn't download the signed manifest"; return 1; }
    echo "gn-update $SIGNER_PUB" > manifest.allowed
    ssh-keygen -Y verify -f manifest.allowed -I gn-update -n gn-update -s manifest.sig.new < manifest.new >/dev/null 2>&1 || { echo "$(stamp) the manifest's signature is not valid, nothing installed"; return 1; }
}
# fetch <name> <outfile>: downloads server/<name>, keeps it only if its hash is in the signed manifest
fetch() {
    local want got
    want=$(awk -v f="$1" '$2==f{print $1}' manifest.new)
    [ -n "$want" ] || { echo "$(stamp) $1 isn't in the signed manifest"; return 1; }
    curl -fsSL "$URL/$1?$(date +%s)" -o "$2" 2>/dev/null || return 1
    got=$(sha256sum "$2" | cut -d' ' -f1)
    [ "$got" = "$want" ] || { echo "$(stamp) $1 doesn't match the signed manifest (likely still being signed), not installed"; rm -f "$2"; return 1; }
}
# --- signed updates (end) ----------------------------------------------------

# Keep the VM's clock right (VirtualBox clocks drift, and a wrong clock makes
# Firebase sign-ins look like they're from the future). If the clock isn't
# being synced, install chrony (a time-sync service) and step the clock now.
if [ "$(timedatectl show -p NTPSynchronized --value 2>/dev/null)" != "yes" ] && [ ! -f state/ntp-tried-$(date +%F) ]; then
    touch state/ntp-tried-$(date +%F)
    echo "$(stamp) clock not synced, fixing"
    sudo -n timedatectl set-ntp true 2>&1
    if ! command -v chronyc >/dev/null; then sudo -n apt-get install -y chrony >/dev/null 2>&1 && echo "$(stamp) installed chrony"; fi
    sudo -n systemctl enable --now chrony 2>&1
    sleep 3
    sudo -n chronyc -a makestep 2>&1
    echo "$(stamp) clock now $(date -u +%T) UTC, synced: $(timedatectl show -p NTPSynchronized --value 2>/dev/null)"
fi

# Crashes: if Ubuntu ever panics (it froze with the keyboard lights blinking),
# reboot by itself after 10 seconds instead of sitting frozen, and keep the logs
# of earlier boots so the cause can be found (journalctl -b -1).
if [ "$(sysctl -n kernel.panic 2>/dev/null)" != "10" ]; then
    printf 'kernel.panic = 10\nkernel.panic_on_oops = 1\nkernel.hung_task_panic = 0\n' | sudo -n tee /etc/sysctl.d/90-gn-autoreboot.conf >/dev/null && sudo -n sysctl -q -p /etc/sysctl.d/90-gn-autoreboot.conf && echo "$(stamp) set the VM to reboot itself after a crash"
fi
if [ ! -d /var/log/journal ]; then
    sudo -n mkdir -p /var/log/journal && sudo -n systemd-tmpfiles --create --prefix /var/log/journal >/dev/null 2>&1 && sudo -n systemctl restart systemd-journald && echo "$(stamp) kept logs across reboots"
fi
# What happened right before the last restart (saved for the server's status page)
if [ ! -f state/lastboot-$(cat /proc/sys/kernel/random/boot_id 2>/dev/null) ]; then
    rm -f state/lastboot-*; touch state/lastboot-$(cat /proc/sys/kernel/random/boot_id)
    sudo -n journalctl -b -1 -n 60 --no-pager -o short-iso 2>/dev/null > state/previous-boot.log
    sudo -n journalctl -b -1 -k -p warning --no-pager -o short-iso 2>/dev/null | tail -40 > state/previous-boot-kernel.log
    echo "$(stamp) saved the last lines from before the restart"
fi

# Drive health checks (server.js checkDrive) use smartctl
if ! command -v smartctl >/dev/null && [ ! -f state/smart-tried-$(date +%F) ]; then
    touch state/smart-tried-$(date +%F)
    sudo -n apt-get install -y --no-install-recommends smartmontools >/dev/null 2>&1 && echo "$(stamp) installed smartmontools"
fi

# Use all of the disk. When the VM's disk is made bigger (or Ubuntu left part of
# it unused, which its installer does by default), grow the partition, the LVM
# volume and the file system to fill it. Safe while running. Checked hourly.
ROOTSRC=$(findmnt -n -o SOURCE /)
if [[ "$ROOTSRC" == /dev/mapper/* ]] && [ ! -f state/grow-tried-$(date +%F-%H) ]; then
    rm -f state/grow-tried-*; touch state/grow-tried-$(date +%F-%H)
    PV=$(sudo -n pvs --noheadings -o pv_name 2>/dev/null | head -1 | tr -d ' ')
    if [ -n "$PV" ]; then
        DISK=/dev/$(lsblk -no pkname "$PV" | head -1); PART=$(echo "$PV" | grep -o '[0-9]*$')
        command -v growpart >/dev/null || sudo -n apt-get install -y cloud-guest-utils >/dev/null 2>&1
        if [ -n "$PART" ] && sudo -n growpart "$DISK" "$PART" >/dev/null 2>&1; then echo "$(stamp) partition $PV grown to fill $DISK"; fi
        sudo -n pvresize "$PV" >/dev/null 2>&1
        FREE=$(sudo -n vgs --noheadings --units b --nosuffix -o vg_free 2>/dev/null | head -1 | tr -d ' ')
        if [ "${FREE:-0}" -gt 1073741824 ]; then
            sudo -n lvextend -r -l +100%FREE "$ROOTSRC" >/dev/null 2>&1 && echo "$(stamp) disk grown: $(df -h / | awk 'NR==2{print $2" total, "$4" free"}')"
        fi
    fi
fi


# Everything below downloads and installs code, so first check the signed manifest.
if ! command -v ssh-keygen >/dev/null && [ ! -f state/openssh-tried-$(date +%F) ]; then
    touch state/openssh-tried-$(date +%F)
    sudo -n apt-get install -y --no-install-recommends openssh-client >/dev/null 2>&1 && echo "$(stamp) installed openssh-client (checks update signatures)"
fi
command -v ssh-keygen >/dev/null || { echo "$(stamp) ssh-keygen is missing, can't check update signatures, nothing installed"; exit 0; }
verify_manifest || { rm -f manifest.new manifest.sig.new manifest.allowed; exit 0; }

# The updater updates itself too (takes effect next run)
fetch update.sh update.new.sh && bash -n update.new.sh && ! cmp -s update.new.sh update.sh && { chmod +x update.new.sh; mv update.new.sh update.sh; echo "$(stamp) updater updated"; }
rm -f update.new.sh

# Minecraft hosting (AMP + Java + playit, see minecraft.sh): runs once, and again
# whenever minecraft.sh changes. In the background, so the updater isn't held up.
fetch minecraft.sh minecraft.new.sh
if [ -s minecraft.new.sh ] && bash -n minecraft.new.sh; then
    NEW=$(sha1sum minecraft.new.sh | cut -c1-12)
    if [ "$NEW" != "$(cat state/minecraft-ran 2>/dev/null)" ] && ! pgrep -f "gn-data/minecraft.sh" >/dev/null; then
        mv minecraft.new.sh minecraft.sh; chmod +x minecraft.sh; echo "$NEW" > state/minecraft-ran
        echo "$(stamp) running minecraft.sh"
        setsid nohup timeout 1800 bash "$HOME/gn-data/minecraft.sh" >/dev/null 2>&1 < /dev/null &
    fi
fi
rm -f minecraft.new.sh

# Agar Online's game server (MultiOgarII, see agar.sh): runs once, and again whenever
# agar.sh changes. In the background, so the updater isn't held up.
fetch agar.sh agar.new.sh
if [ -s agar.new.sh ] && bash -n agar.new.sh; then
    NEW=$(sha1sum agar.new.sh | cut -c1-12)
    if [ "$NEW" != "$(cat state/agar-ran 2>/dev/null)" ] && ! pgrep -f "gn-data/agar.sh" >/dev/null; then
        mv agar.new.sh agar.sh; chmod +x agar.sh; echo "$NEW" > state/agar-ran
        echo "$(stamp) running agar.sh"
        setsid nohup timeout 900 bash "$HOME/gn-data/agar.sh" >/dev/null 2>&1 < /dev/null &
    fi
fi
rm -f agar.new.sh

# The multiplayer games' servers (games.sh): once, again whenever games.sh changes, and
# again an hour after a run where something failed (state/games-retry). In the background.
fetch games.sh games.new.sh
if [ -s games.new.sh ] && bash -n games.new.sh; then
    NEW=$(sha1sum games.new.sh | cut -c1-12)
    RETRY=$(find state/games-retry -mmin +60 2>/dev/null)
    if { [ "$NEW" != "$(cat state/games-ran 2>/dev/null)" ] || [ -n "$RETRY" ]; } && ! pgrep -f "gn-data/games.sh" >/dev/null; then
        mv games.new.sh games.sh; chmod +x games.sh; echo "$NEW" > state/games-ran; rm -f state/games-retry
        echo "$(stamp) running games.sh"
        setsid nohup timeout 3600 bash "$HOME/gn-data/games.sh" >/dev/null 2>&1 < /dev/null &
    fi
fi
rm -f games.new.sh

# Second address for the server (Tailscale Funnel, see tailscale.sh): runs every time
# until it's fully set up (it waits for the owner to sign in), and again if it changes.
fetch tailscale.sh tailscale.new.sh
if [ -s tailscale.new.sh ] && bash -n tailscale.new.sh; then
    NEW=$(sha1sum tailscale.new.sh | cut -c1-12)
    if { [ "$NEW" != "$(cat state/tailscale-ran 2>/dev/null)" ] || [ ! -f state/tailscale-done ]; } && ! pgrep -f "gn-data/tailscale.sh" >/dev/null; then
        [ "$NEW" != "$(cat state/tailscale-ran 2>/dev/null)" ] && rm -f state/tailscale-done
        mv tailscale.new.sh tailscale.sh; chmod +x tailscale.sh; echo "$NEW" > state/tailscale-ran
        setsid nohup timeout 600 bash "$HOME/gn-data/tailscale.sh" >/dev/null 2>&1 < /dev/null &
    fi
fi
rm -f tailscale.new.sh

# The status page's monitor, run by server.js every 10 minutes (statusUpload)
if fetch status-monitor.mjs status-monitor.new.mjs; then
    if ! cmp -s status-monitor.new.mjs status-monitor.mjs && node --check status-monitor.new.mjs; then mv status-monitor.new.mjs status-monitor.mjs; echo "$(stamp) installed a new status-monitor.mjs"; fi
fi
rm -f status-monitor.new.mjs

fetch deps.txt deps.new.txt
if [ -s deps.new.txt ] && ! cmp -s deps.new.txt deps.txt; then
    echo "$(stamp) installing $(tr '\n' ' ' < deps.new.txt)"
    npm install $(cat deps.new.txt) --ignore-scripts --no-fund --no-audit --loglevel=error && mv deps.new.txt deps.txt
fi
rm -f deps.new.txt

# server.js and the files it loads (casino.js: Gamble Zone) go in together
fetch server.js server.new.js || { echo "$(stamp) server.js not updated (couldn't download it, or it isn't signed yet)"; exit 0; }
fetch casino.js casino.new.js || cp -f casino.js casino.new.js 2>/dev/null
if cmp -s server.new.js server.js && { [ ! -s casino.new.js ] || cmp -s casino.new.js casino.js; }; then rm -f server.new.js casino.new.js; exit 0; fi
if ! node --check server.new.js || { [ -s casino.new.js ] && ! node --check casino.new.js; }; then echo "$(stamp) new version has a syntax error, not installed"; rm -f server.new.js casino.new.js; exit 1; fi
cp server.js server.js.bak; [ -f casino.js ] && cp casino.js casino.js.bak
mv server.new.js server.js; [ -s casino.new.js ] && mv casino.new.js casino.js; rm -f casino.new.js
pm2 restart gn-data --update-env >/dev/null
for i in 1 2 3 4 5 6; do sleep 5; curl -fs localhost:8080/health >/dev/null && { echo "$(stamp) updated to $(sha1sum server.js | cut -c1-7)"; pm2 save >/dev/null; exit 0; }; done
echo "$(stamp) new version didn't start, rolling back"
cp server.js.bak server.js; [ -f casino.js.bak ] && cp casino.js.bak casino.js
pm2 restart gn-data --update-env >/dev/null
