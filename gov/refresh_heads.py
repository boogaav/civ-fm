#!/usr/bin/env python3
"""Bring the head of state and head of government in civic/civic.json up to date from gov/leaders.json.

civic.json comes from the CIA World Factbook, frozen in February 2026. The CIA World Leaders directory still
changes, country by country. Where the directory's page is newer and no longer lists the Factbook's name,
the name is replaced and `leadersUpdated` records the directory's date.
Run after build_world.py or civic/build_civic.py.
"""
import difflib, json, os, re, unicodedata

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FROZEN = "2026-02-28"
PRE = r"^(?:(?:acting|interim|transition|transitional|caretaker|designated)\s+)*"
CHIEF = re.compile(PRE + r"(?:president|king|queen|emperor|sultan|amir|emir|grand duke|prince|pope|head of state)(?:$| \(| and |, (?:swiss confederation|republic))", re.I)
HEAD = re.compile(PRE + r"(?:prime minister|chancellor(?! of the)|premier|chairman, cabinet of ministers)(?:$|,| \()", re.I)

def words(s, surnames=False):
    s = unicodedata.normalize("NFKD", s.replace("’", "'")).encode("ascii", "ignore").decode()
    found = re.findall(r"[A-Z]{3,}" if surnames else r"[A-Za-z]{3,}", s.replace("ELSISI", "EL-SISI"))
    return {w.lower().replace("w", "v") for w in found} - {"iii", "viii"}

def near(a, b):  # spellings differ between the two CIA products: Anutin / Anuthin, Kasymaliyev / Kasymaliev
    return any(difflib.SequenceMatcher(None, x, y).ratio() > 0.8 for x in a for y in b)

def refresh(civic, leaders):
    changed = []
    for iso, l in leaders.items():
        c = civic.get(iso)
        if not c or l["updated"] <= FROZEN or not l["people"]: continue
        top = [p for p in l["people"] if not re.match(r"(?:deputy|vice|first vice|executive vice)", p["title"], re.I)]
        find = lambda rx: next((p for p in top if rx.match(p["title"])), None)
        for field, rx in (("chief", CHIEF), ("head", HEAD)):
            old = c.get(field) or ""
            # one person holds both offices (most presidential systems): follow the head of state
            p = find(CHIEF if field == "head" and re.match(PRE + "president", old, re.I) else rx)
            if not p or not old: continue
            before = words(old.split("(since")[0], surnames=True)
            if not before or "represented by" in old or near(before, words(p["name"])): continue
            c[field] = f'{p["title"].replace("(Acting)", "").strip()} {p["name"]}'
            if "(Acting)" in p["title"]: c[field] = "Acting " + c[field]
            c["leadersUpdated"] = l["updated"]
            changed.append((iso, field, old[:60], c[field]))
    return changed

if __name__ == "__main__":
    path = os.path.join(ROOT, "civic", "civic.json")
    raw = open(path).read(); data = json.loads(raw)
    changed = refresh(data["c"], json.load(open(os.path.join(ROOT, "gov", "leaders.json"))))
    for x in changed: print(*x, sep=" | ")
    # self-check: a second run finds nothing left to change
    assert not refresh(data["c"], json.load(open(os.path.join(ROOT, "gov", "leaders.json")))), "not stable"
    json.dump(data, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"civic/civic.json: {len(changed)} offices updated")
