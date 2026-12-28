#!/usr/bin/env python3
"""Refresh sport/utmb/raw_2027.json from the official UTMB World Series calendar and each event's own site.
Facts only: names, dates, places, distances. No text or pictures are copied.
Usage: python3 sport/utmb/import.py   (network; about a minute), then verify_events.py and pipeline.sh"""
import concurrent.futures as cf, datetime as dt, json, os, re, time, unicodedata, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", "..")
CALENDAR, YEAR = "https://utmb.world/utmb-world-series-events", 2027
W = {c["cca2"]: c for c in json.load(open(os.path.join(ROOT, "vendor", "world-countries.json")))}
# the calendar names some places by venue, region or in capitals; the town is what a traveller needs
CITY = {"vietnamhighlands": "Da Lat", "arcofattrition": "Perranporth", "tarawera": "Rotorua", "jujuy": "Jujuy", "istria": "Umag", "desertrats": "Fruita", "tenerife": "Puerto de la Cruz",
        "canyons": "Auburn", "uta": "Katoomba", "eryri": "Llanberis", "rothrock": "State College", "chattanooga": "Chattanooga", "mozart": "Fuschl am See", "laketoba": "Samosir", "kagaspa": "Yamanaka Onsen",
        "torrencial": "Valdivia", "whistler": "Whistler", "valdaran": "Vielha", "piut": "Ischgl", "speedgoat": "Sandy", "gauja": "Cēsis", "borealys": "Mont-Tremblant", "aspensnowmass": "Snowmass",
        "malaysia": "Taiping", "kackar": "Ayder", "snowbasin": "Ogden", "skylinescotland": "Fort William", "grindstone": "Mount Solon", "kodiak": "Big Bear Lake", "bariloche": "Bariloche", "kosciuszko": "Thredbo",
        "montblanc": "Chamonix", "chiangmai": "Chiang Mai", "pacifictrails": "Santa Ynez Valley", "mallorca": "Sóller", "transjeju": "Seogwipo", "nice": "Nice", "oman": "Al Hamra",  "saint-jacques": "Le Puy-en-Velay",
        "mrww": "Gressoney-Saint-Jean", "wildstrubel": "Crans-Montana", "stubai": "Neustift im Stubaital", "montsaintmichel": "Granville"}
SKIP = {"ext-western100"}                                                  # not a UTMB race: it has its own page under endurance
KEEP = {"montblanc": "utmb-mont-blanc", "lavaredo": "lavaredo-ultra-trail", "tarawera": "tarawera-ultra-trail"}  # had a page in endurance: same slug, old address forwards

def props(url):
    req = urllib.request.Request(url, headers={"User-Agent": "civfm-verify/1.0 (+https://civ.fm/)"})
    with urllib.request.urlopen(req, timeout=60) as r: page = r.read().decode("utf-8", "replace")
    return json.loads(re.search(r'__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S).group(1))["props"]["pageProps"]
def find(o, test):
    if isinstance(o, dict):
        if test(o): yield o
        o = list(o.values())
    for v in o if isinstance(o, list) else []: yield from find(v, test)
clean = lambda s: re.sub(r"\s+", " ", re.sub(r"[®™]|^(2026 Warhorse|2027|HOKA|JD|La Sportiva) ", "", s or "")).strip()
day = lambda s: dt.datetime.strptime(re.sub(r"(\d)(st|nd|rd|th)", r"\1", s), "%d %B %Y").date() if s else None

def record(e):
    site = props(e["url"]); time.sleep(.5)
    race = lambda o: "startDate" in o and "details" in o and "name" in o
    found = {r["id"]: r for r in find(site.get("slices", []), race)} or {r["id"]: r for r in find(props(e["url"].rstrip("/") + "/races").get("slices", []), race)}
    races = []
    for r in found.values():
        s = {x["name"]: x["value"] for x in (r["details"].get("statsUp") or []) + (r["details"].get("statsDown") or [])}
        races.append({"name": clean(r["name"]), "date": str(day(r["startDate"]) or "") or None, "km": s.get("distance"), "climb": s.get("elevationGain"), "stones": s.get("runningStones")})
    start, end = e["dateBegin"], e["dateEnd"]
    if not start: ds = sorted(r["date"] for r in races if r["date"]); start, end = ds[0], ds[-1]
    a, b = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    known, last = a.year == YEAR, a.year
    if not known:                                                          # same weekend as the last edition, marked as an estimate
        a, b = a + dt.timedelta(364 * (YEAR - a.year)), b + dt.timedelta(364 * (YEAR - b.year))
        for r in races: r["date"] = None
    races.sort(key=lambda r: -(r["km"] or 0))
    kms, c, name = [r["km"] for r in races if r["km"]], W[e["countryCode"]], clean(e["title"]).replace("BARILOCHE", "Bariloche")
    final, major = e["isFinal"], e["isMajor"]
    note = ("Home of the UTMB World Series Finals. " if final else "One of the UTMB World Series Majors. " if major else "") + (f"Races from {min(kms):g} to {max(kms):g} km. " if len(kms) > 1 else "") + \
           ("" if known else f"The {YEAR} dates are not announced; the {last} edition was in {dt.date.fromisoformat(start):%B}.")
    plain = unicodedata.normalize("NFD", name.removesuffix(" by UTMB")).encode("ascii", "ignore").decode().lower()
    slug = KEEP.get(e["tenant"]) or re.sub(r"[^a-z0-9]+", "-", plain).strip("-")
    return {"name": name, "slug": slug, "city": CITY.get(e["tenant"], clean(e["placeName"])), "country": c["name"]["common"], "iso3": c["cca3"], "lat": round(e["latitude"], 3), "lng": round(e["longitude"], 3),
            "start": str(a), "end": str(b), "date_status": "confirmed" if known else "estimated", "status": "scheduled", "topic": "finals" if final else "major" if major else "event",
            "genres": ["trail running", "ultramarathon"] if any(k > 42.2 for k in kms) or not kms else ["trail running"], "capacity": None, "founded": None, "website": e["url"], "source": e["url"], "note": note.strip(),
            "races": races, **({"movedFrom": "sport/endurance"} if e["tenant"] in KEEP else {})}

if __name__ == "__main__":
    cal = next(s for s in props(CALENDAR)["slices"] if s["type"] == "eventsWorldMap")["data"]["events"]
    with cf.ThreadPoolExecutor(4) as ex: rows = sorted(ex.map(record, [e for e in cal if e["tenant"] not in SKIP]), key=lambda r: r["start"])
    assert len(rows) > 50 and len({r["slug"] for r in rows}) == len(rows), "the calendar page has changed: check it by hand"
    json.dump(rows, open(os.path.join(HERE, f"raw_{YEAR}.json"), "w"), indent=1, ensure_ascii=False)
    print(len(rows), "events,", sum(r["date_status"] == "confirmed" for r in rows), "with announced dates,", sum(len(r["races"]) for r in rows), "races")
