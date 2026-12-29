#!/usr/bin/env python3
"""Adds play-tested library games for everyone.

New library games are washed and checked by tools/wash_library_games.py and
marked "testing" in config/library-washed.json, so players can't see them.
Someone on staff plays one and presses "Works, add it" or "Broken" (js/admin.js),
which saves gameTests/<id> in Firestore. This reads those answers and:
  - "ok": removes "testing" (the game shows up for everyone) and deletes the
    answer, so the collection stays small;
  - "broken": keeps the game hidden and records who said so and why, so the
    owner and staff see it in the New games tab. Testing it again later and
    pressing "Works, add it" replaces the answer.
Run by .github/workflows/game-tests.yml every 15 minutes, with the admin key in
GOOGLE_APPLICATION_CREDENTIALS (pip install firebase-admin). Prints what it
changed and writes nothing if nothing changed.
"""
import datetime, json, os, pathlib

import firebase_admin
from firebase_admin import credentials, firestore

FILE = pathlib.Path(__file__).resolve().parent.parent / "config/library-washed.json"


def firebase_key():
    """The admin key. The saved secret has real line breaks inside its private key,
    which Google's own loader refuses ("Invalid control character"), so every run
    failed; strict=False reads it anyway, like the .mjs tools do."""
    with open(os.environ["GOOGLE_APPLICATION_CREDENTIALS"]) as f:
        key = json.loads(f.read(), strict=False)
    key["private_key"] = key["private_key"].replace("\\n", "\n")
    return credentials.Certificate(key)


def day(ts):
    try:
        return ts.date().isoformat()
    except Exception:
        return datetime.date.today().isoformat()


def main():
    firebase_admin.initialize_app(firebase_key())
    db = firestore.client()
    data = json.loads(FILE.read_text())
    games = data.get("games", {})
    added, broken, done = [], [], []
    for doc in db.collection("gameTests").stream():
        g, a = games.get(doc.id), doc.to_dict() or {}
        who = str(a.get("byName") or "someone")[:40]
        if not g or not g.get("testing"):
            # Already live (or not a washed game): just tidy up
            if a.get("status") == "ok":
                done.append(doc.reference)
            continue
        if a.get("status") == "ok":
            g.pop("testing", None)
            g.pop("broken", None)
            g["testedBy"] = who
            g["testedAt"] = day(a.get("at"))
            added.append(f"{g['name']} ({doc.id}, tested by {who})")
            done.append(doc.reference)
        elif a.get("status") == "broken":
            b = {"by": who, "note": str(a.get("note") or "")[:200], "at": day(a.get("at"))}
            if g.get("broken") != b:
                g["broken"] = b
                broken.append(f"{g['name']} ({doc.id}, by {who}" + (f": {b['note']}" if b["note"] else "") + ")")
    if added or broken:
        FILE.write_text(json.dumps(data, indent=1) + "\n")
    # Answers for games that are now live aren't needed any more
    for ref in done:
        try:
            ref.delete()
        except Exception as e:
            print(f"Couldn't delete gameTests/{ref.id}: {e}")
    lines = (["Added: " + "; ".join(added)] if added else []) + (["Marked broken: " + "; ".join(broken)] if broken else [])
    print("\n".join(lines) or "Nothing new")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"changed={'true' if added or broken else 'false'}\n")
            f.write("added=" + ", ".join(s.split(" (")[0] for s in added).replace("\n", " ") + "\n")


if __name__ == "__main__":
    main()
