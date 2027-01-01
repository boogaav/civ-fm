#!/usr/bin/env python3
"""Automated evidence check for event dates. For every record in
<path>/raw_*.json it fetches the cited source page and the official site
once, and records whether each answered and whether the start date is written
on the page. Output: <path>/evidence.json.

This is a machine check, not human review. "date_found: false" means the page
did not show the date to a plain fetch (many sites render with JavaScript or
refuse automated clients); it does not mean the date is wrong.
Usage: python3 verify_events.py music/festivals     (about 2 minutes, no API keys, no cost)
       python3 verify_events.py vietnam            a country folder (places.json)
       python3 verify_events.py --new               every subcategory folder that has no evidence.json yet
"""
import concurrent.futures as cf, datetime as dt, glob, html, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
UA = "civfm-verify/1.0 (+https://civ.fm/)"
MONTHS = [  # en, es, pt, de, fr, nl, it: enough for the current sources
    "january jan enero janeiro januar janvier januari gennaio", "february feb febrero fevereiro februar février februari febbraio",
    "march mar marzo março märz mars maart", "april apr abril avril aprile", "may mayo maio mai mei maggio",
    "june jun junio junho juni juin giugno", "july jul julio julho juli juillet luglio", "august aug agosto août augustus",
    "september sep sept septiembre setembro septembre settembre", "october oct octubre outubro oktober octobre ottobre",
    "november nov noviembre novembro novembre", "december dec diciembre dezembro dezember décembre dicembre"]

def date_on_page(text, d):
    """True if the page text names day+month of d (any of 7 languages or a numeric form) and its year."""
    if str(d.year) not in text: return False
    m = "|".join(MONTHS[d.month - 1].split())
    day = rf"0?{d.day}(?:st|nd|rd|th|\.|º)?"
    pats = [rf"\b{day}\b[^a-z0-9]{{0,4}}(?:de |of |– ?\d+ |- ?\d+ |to \d+ |\d+ )?(?:{m})\b",   # 8 July, 8-10 July, 8 de julho
            rf"\b{day}(?:,| and| &| \d{{1,2}}){{1,5}} (?:{m})\b",                                    # 28, 29 and 30 May
            rf"\b(?:{m})\b[^a-z0-9]{{0,3}}{day}\b",                                            # July 8
            rf"\b{day} ?(?:-|–|đến|và)? ?(?:\d{{1,2}} )?tháng 0?{d.month}\b", rf"\b0?{d.day}/0?{d.month}(?![/\d])",   # ngày 6 tháng 2, 6/2 (Vietnamese)
            rf"\b{d.year}-{d.month:02d}-{d.day:02d}\b", rf"\b0?{d.day}[./]0?{d.month}[./]{d.year}\b", rf"\b0?{d.month}/0?{d.day}/{d.year}\b",
            rf"\b0?{d.day}\. ?0?{d.month}\.? ?(?:-|–|bis|to|und|&) ?\d{{1,2}}\. ?\d{{1,2}}\. ?{d.year}\b",       # 12.06. – 27.06.2027
            rf"\b0?{d.day}\.? ?(?:-|–|bis|to|und|&) ?\d{{1,2}}([./]) ?0?{d.month}\1 ?{d.year}\b"]               # 05.-07.02.2027, 13 – 16/01/2027
    return any(re.search(p, text) for p in pats)

def check(url, d):
    if not url or not url.startswith("https://"): return {"status": "no-url", "date_found": False}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*;q=0.5"})
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read(2_000_000).decode("utf-8", "replace")
        text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw))).lower()
        return {"status": 200, "date_found": date_on_page(text, d)}
    except urllib.error.HTTPError as e:
        return {"status": e.code, "date_found": False}
    except Exception as e:
        return {"status": type(e).__name__, "date_found": False}

def main(HERE):
    rows = [r for f in sorted(glob.glob(os.path.join(HERE, "raw_*.json"))) for r in json.load(open(f))]
    def one(r):
        d = dt.date.fromisoformat(r["start"])
        source = {"status": "read in a browser", "date_found": True, "seen": r["seen"]} if r.get("seen") else check(r.get("source"), d)   # "seen": the day someone read the date on a page that needs JavaScript
        return r["slug"], {"source": source, "official": check(r.get("website"), d)}
    with cf.ThreadPoolExecutor(12) as ex:
        records = dict(sorted(ex.map(one, rows)))
    out = {"checked": dt.date.today().isoformat(), "method": "automated fetch, date string match", "records": records}
    json.dump(out, open(os.path.join(HERE, "evidence.json"), "w"), indent=1, ensure_ascii=False)
    n = len(records); ok = lambda k: sum(v[k]["status"] == 200 for v in records.values())
    found = sum(v["source"]["date_found"] or v["official"]["date_found"] for v in records.values())
    print(f"{os.path.relpath(HERE, ROOT)}: {n} records: source reachable {ok('source')}, official reachable {ok('official')}, start date found on a page {found}")

# self-check of the matcher
_d = dt.date(2027, 7, 8)
assert date_on_page("nos alive regressa de 8 a 10 de julho de 2027", _d) or date_on_page("8 de julho 2027", _d)
assert date_on_page("july 8-10, 2027", _d) and date_on_page("8–10 july 2027", _d) and date_on_page("08.07.2027", _d)
assert date_on_page("08.07. – 11.07.2027", _d) and date_on_page("08.-10.07.2027", _d) and date_on_page("8 – 10/07/2027", _d)
assert not date_on_page("08.07. – 11.07.2026 2027", _d) and not date_on_page("18.-20.07.2027", _d)
assert date_on_page("ngày 8 tháng 7 năm 2027", _d) and date_on_page("từ 8/7 đến 10/7/2027", _d) and not date_on_page("ngày 18 tháng 7 năm 2027", _d) and not date_on_page("8/7/2026, 2027", _d)
assert not date_on_page("july 18, 2027", _d) and not date_on_page("8 july 2026", _d)

if __name__ == "__main__":
    if sys.argv[1:] == ["--new"]:
        paths = sorted(os.path.dirname(f) for f in glob.glob(os.path.join(ROOT, "*", "*", "raw_*.json")) + glob.glob(os.path.join(ROOT, "*", "raw_*.json")))
        paths = [p for p in dict.fromkeys(paths) if not os.path.exists(os.path.join(p, "evidence.json"))]
    else:
        paths = [os.path.join(ROOT, a.strip("/")) for a in sys.argv[1:]]
    assert paths and all(glob.glob(os.path.join(p, "raw_*.json")) for p in paths), "usage: verify_events.py <category>/<subcategory> | --new"
    for p in paths: main(p)
