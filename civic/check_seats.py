"""Adds the official size of the house to every party record in parties.json.

Some party lists mix two houses or miss parties, so their sum is not the size of the
chamber. Pages draw the seats only where `ok` is true: the sum is within 3% (or 3 seats)
of the number of seats in the CIA World Factbook.

Usage: python3 civic/check_seats.py   (from the repo root; reads the Factbook JSON on GitHub)
"""
import json, re, urllib.request
from concurrent.futures import ThreadPoolExecutor

RAW = "https://raw.githubusercontent.com/factbook/factbook.json/master/"
ALIAS = {"Burma": "MMR", "Congo, Democratic Republic of the": "COD", "Congo, Republic of the": "COG", "Cote d'Ivoire": "CIV", "Virgin Islands": "VIR",
         "Czechia": "CZE", "Bahamas, The": "BHS", "Gambia, The": "GMB", "Turkey (Turkiye)": "TUR", "Korea, North": "PRK", "Korea, South": "KOR", "DRC": "COD", "Congo (Brazzaville)": "COG", "US": "USA"}

def get(url):
    return json.load(urllib.request.urlopen(url, timeout=60))

def seats(text):
    m = re.search(r"\d[\d,]*", text or "")
    return int(m[0].replace(",", "")) if m else None

def close(total, size):
    return abs(total - size) <= max(3, size * .03)

assert seats("577 (all directly elected)") == 577 and not close(915, 577) and close(630, 630) and close(533, 543)

def main():
    civic = json.load(open("civic/civic.json"))["c"]
    data = json.load(open("civic/parties.json"))
    iso = {c["name"].lower(): k for k, c in civic.items()}
    paths = [t["path"] for t in get("https://api.github.com/repos/factbook/factbook.json/git/trees/master?recursive=1")["tree"] if re.match(r"^[a-z-]+/[a-z]{2}\.json$", t["path"])]
    size = {}
    for g in ThreadPoolExecutor(16).map(lambda p: get(RAW + p).get("Government", {}), paths):
        n = g.get("Country name", {})
        names = [n.get(f"conventional {k} form", {}).get("text", "") for k in ("short", "long")]
        code = next((ALIAS.get(x) or iso.get(x.lower()) for x in names if ALIAS.get(x) or iso.get(x.lower())), None)
        house = g.get("Legislative branch - lower chamber") or g.get("Legislative branch") or {}
        s = seats(house.get("number of seats", {}).get("text"))
        if code and s: size[code] = s
    for k, p in data["c"].items():
        p["seats"] = size.get(k)
        p["ok"] = bool(size.get(k) and close(p["total"], size[k]))
    json.dump(data, open("civic/parties.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("ok", sum(p["ok"] for p in data["c"].values()), "of", len(data["c"]))
    print("different:", [(k, p["total"], p["seats"]) for k, p in data["c"].items() if p["seats"] and not p["ok"]])
    print("no official count:", [k for k, p in data["c"].items() if not p["seats"]])

if __name__ == "__main__":
    main()
