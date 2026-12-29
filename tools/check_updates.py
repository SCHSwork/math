#!/usr/bin/env python3
"""Finds games that have a newer version out than the one GN 2.0 plays.

Every game is locked to a version that was checked, so a newer one never shows
up by itself. This lists them, for a person to look at; it changes no games:
  - library games whose page in the game library was replaced (868-F2 -> 868-F6),
  - GN Originals and other games copied from a GitHub repo, when that repo's
    code changed after the commit the copy was made from.
Results go to config/game-updates.json, shown in Admin Panel -> New games.
Run weekly by .github/workflows/game-updates.yml, or by hand:
    python3 tools/check_updates.py
With GITHUB_TOKEN set it asks GitHub how much changed and when; without it, it
only sees that something did.
"""
import collections, concurrent.futures as cf, datetime, json, os, pathlib, re, subprocess, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "config/game-updates.json"
TOKEN = os.environ.get("GITHUB_TOKEN", "")
# Changes to these don't make a new version of a game
NOT_GAME = re.compile(r"(^|/)(readme|license|changelog|contributing|code_of_conduct|funding|security|authors)[^/]*$|(^|/)\.(github|vscode|git)|\.(md|yml|yaml)$|(^|/)(docs?|tests?)/", re.I)

# Newer versions that were tried and don't work here, so the one the site has stays.
# A version after these is listed again without the note.
HELD = {
    "868-F6.html": "Tried Dec 29, 2026: won't start for anyone who has played an emulator game here",
    "696-fix4.html": "Tried Dec 29, 2026: uses so much memory the page crashed",
    "732-fix2.html": "Its emulator folder has ad code in it, and it only changes the emulator",
}


def get(url, headers=None):
    req = urllib.request.Request(url, headers={"User-Agent": "gn-updates", **(headers or {})})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def library():
    """Library games whose page file changed since the version the site uses."""
    pinned = collections.defaultdict(set)
    for f in json.loads((ROOT / "config/library-pinned.json").read_text())["files"]:
        m = re.match(r"(\d+)(?=[-.])", f)
        if m:
            pinned[m[1]].add(f)
    washed = json.loads((ROOT / "config/library-washed.json").read_text())["games"]
    out = []
    for z in get("https://raw.githubusercontent.com/freebuisness/assets/main/zones.json"):
        i, url = str(z.get("id")), z.get("url") or ""
        if not url.startswith("{HTML_URL}"):
            continue
        now = re.sub(r"^\{HTML_URL\}/?", "", url)
        ours = washed.get(i, {}).get("checkedFile") or washed.get(i, {}).get("file")
        if i in washed:
            # A page washed from another game's file number (911 for 915) isn't an older version
            if ours == now or not re.match(rf"{i}[-.]", ours or ""):
                continue
        elif i not in pinned or now in pinned[i]:
            continue
        out.append({"id": i, "name": str(z.get("name") or ""), "kind": "library", "have": ours or sorted(pinned[i])[-1], "new": now,
                    **({"held": HELD[now]} if now in HELD else {})})
    return out


def repo_of(g):
    m = re.match(r"https://github\.com/([\w.-]+)/([\w.-]+)", g.get("source") or "")
    return f"{m[1]}/{m[2].removesuffix('.git')}" if m else None


def check_repo(repo, sha):
    if TOKEN:
        try:
            c = get(f"https://api.github.com/repos/{repo}/compare/{sha}...HEAD", {"Authorization": "Bearer " + TOKEN})
            files = [f["filename"] for f in c.get("files", [])]
            if not c.get("ahead_by") or (files and all(NOT_GAME.search(f) for f in files)):
                return None
            last = c["commits"][-1]["commit"]["committer"]["date"][:10] if c.get("commits") else ""
            return {"new": c["commits"][-1]["sha"][:10] if c.get("commits") else "", "changes": c["ahead_by"], "last": last}
        except Exception:
            pass   # history rewritten or GitHub busy: see below whether it moved
    r = subprocess.run(["git", "ls-remote", f"https://github.com/{repo}", "HEAD"], capture_output=True, text=True, timeout=60,
                       env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    head = r.stdout.split()[0] if r.returncode == 0 and r.stdout.strip() else ""
    return {"new": head[:10]} if head and not head.startswith(sha) else None


def originals():
    games = [g for g in get("https://raw.githubusercontent.com/SCHSwork/GN-originals/main/games.json") if g.get("sourceCommit") and repo_of(g)]
    def one(g):
        try:
            n = check_repo(repo_of(g), g["sourceCommit"])
        except Exception:
            n = None
        return n and {"id": str(g["id"]), "name": g["name"], "kind": "original", "have": g["sourceCommit"][:10], **n,
                      "link": f"https://github.com/{repo_of(g)}/compare/{g['sourceCommit'][:10]}...HEAD"}
    with cf.ThreadPoolExecutor(8) as ex:
        return len(games), [x for x in ex.map(one, games) if x]


def main():
    lib = library()
    checked, orig = originals()
    orig.sort(key=lambda x: x.get("last", ""), reverse=True)
    found = lib + orig
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    since = {(g["id"], g["new"]): g.get("since") for g in old.get("games", [])}
    today = datetime.date.today().isoformat()
    for g in found:
        g["since"] = since.get((g["id"], g["new"])) or today
    OUT.write_text(json.dumps({"about": "Games with a newer version out (tools/check_updates.py)", "updated": today, "checked": checked, "games": found}, indent=1) + "\n")
    print(f"{len(found)} games have a newer version out:")
    for g in found:
        print(f"- {g['name']} ({g['id']}): {g['have']} -> {g['new']}" + (f", {g['changes']} changes, last {g.get('last')}" if g.get("changes") else ""))


if __name__ == "__main__":
    main()
