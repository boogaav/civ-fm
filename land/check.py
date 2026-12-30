"""Checks every country in land/data: right shape, official address, live page, proof phrase on the page. See README.md.

Usage: python3 land/check.py [ISO3 ...] [--offline]     exit code 1 if anything must be fixed
"""
import datetime, json, pathlib, sys, urllib.parse
from collections import Counter

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "immigration"))
import check as web   # same page reader and address rules as the immigration tool

PUBLIC = ["constituteproject.org", "loc.gov", "un.org", "fao.org", "unctad.org", "wto.org", "worldbank.org", "oecd.org", "coe.int"]

def shape(iso, r):
    bad, host = [], urllib.parse.urlparse(r.get("url", "")).hostname or ""
    if r.get("own") not in ("yes", "limits", "lease", "no"): bad.append("unknown `own`")
    if not 15 <= len(r.get("rule", "")) <= 170: bad.append(f"rule has {len(r.get('rule', ''))} characters, 15 to 170 allowed")
    if not r.get("source") or len(r["source"]) > 90: bad.append("source is empty or over 90 characters")
    if not web.official(host, [*PUBLIC, *r.get("hosts", {})]): bad.append(f"{host} is not an official address; use one, or explain it in hosts")
    if urllib.parse.urlparse(r.get("url", "")).path in ("", "/") and "?" not in r.get("url", ""): bad.append("url is a home page")
    if len(r.get("proof", "")) < 8 or len(r["proof"].split()) > 14: bad.append("proof must be 3 to 14 words")
    return bad

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    data, bad = {}, {}
    for f in sorted((HERE / "data").glob("*.json")):
        for iso, r in json.loads(f.read_text()).items():
            if iso in data: bad[iso] = [f"listed twice, also in {f.name}"]
            data[iso] = r
    if args: data = {k: v for k, v in data.items() if k in args}
    for iso, r in data.items():
        if b := shape(iso, r): bad[iso] = bad.get(iso, []) + b
    for iso, b in bad.items(): print(iso, *b, sep="\n   ")
    if "--offline" in sys.argv: return bool(bad)
    pages, today, count, store = web.fetch(sorted({r["url"] for r in data.values()})), datetime.date.today().isoformat(), Counter(), {}
    saved = HERE / "checked.json"
    before = json.loads(saved.read_text()) if saved.exists() else {}
    for iso, r in data.items():
        state, body = pages[r["url"]]
        if state == "ok" and web.norm(r["proof"]) not in body: state = "missing"
        day, old = today, before.get(iso, ["", "", ""])
        if state in ("blocked", "missing") and r.get("seen"): state, day = "ok", r["seen"]
        elif state == "blocked" and old[0] == "ok" and old[2] == r["url"]: state, day = "ok", old[1]   # busy today: keep the last good check and its date
        store[iso] = [state, day, r["url"]]; count[state] += 1
        if state != "ok": print(f"{state:8}{iso} {r['url']}")
    if not args: saved.write_text(json.dumps(store, ensure_ascii=False, indent=0, sort_keys=True) + "\n")
    print(len(data), "countries:", dict(count))
    return bool(bad) or "dead" in count

if __name__ == "__main__":
    sys.exit(main())
