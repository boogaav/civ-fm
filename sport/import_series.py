#!/usr/bin/env python3
"""Refresh raw_2027.json for the race series that publish one readable calendar:
sport/hyrox, sport/obstacle (Spartan, DEKA, Tough Mudder), sport/gran-fondo and sport/gravel (UCI World Series).
Facts only: names, dates, places. No text or pictures are copied. extra_2027.json in a folder holds hand-researched events and is merged in.
Usage: python3 sport/import_series.py [hyrox obstacle gran-fondo gravel]   (network; about two minutes the first time), then verify_events.py and the builds."""
import concurrent.futures as cf, datetime as dt, html, json, math, os, re, sys, time, unicodedata, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); YEAR = 2027
UA = "civfm-verify/1.0 (+https://civ.fm/)"
WORLD = json.load(open(os.path.join(HERE, "..", "vendor", "world-countries.json")))
C2, C3 = {c["cca2"]: c for c in WORLD}, {c["cca3"]: c for c in WORLD}
C3 |= {k: C3[v] for k, v in {"GER": "DEU", "SUI": "CHE", "RSA": "ZAF", "POR": "PRT", "NED": "NLD", "DEN": "DNK", "CRO": "HRV", "GRE": "GRC", "SLO": "SVN", "BUL": "BGR", "CHI": "CHL", "INA": "IDN", "UAE": "ARE", "LAT": "LVA", "MGL": "MNG"}.items()}   # the UCI writes Olympic codes
PLACES = os.path.join(HERE, "places.json"); places = json.load(open(PLACES)) if os.path.exists(PLACES) else {}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=45) as r: return r.read().decode("utf-8", "replace")
text = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()
slugify = lambda s: re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", s.replace("ø", "o").replace("ł", "l").replace("Ł", "L")).encode("ascii", "ignore").decode().lower()).strip("-")
km = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))

OWNER = {"HKG": " wd:Q148", "NLD": "/wdt:P37 wd:Q7411"}                    # Wikidata files these towns under China and the Kingdom of the Netherlands
def locate(city, iso3):
    """Town coordinates from Wikidata (CC0), kept in places.json so a place is looked up once."""
    key = f"{city}|{iso3}"
    if key not in places:
        q = f'''SELECT ?c WHERE {{ SERVICE wikibase:mwapi {{ bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search {json.dumps(city)}; mwapi:language "en". ?i wikibase:apiOutputItem mwapi:item. ?n wikibase:apiOrdinal true. }} ?i wdt:P625 ?c; wdt:P17{OWNER.get(iso3, f"/wdt:P298 {chr(34)}{iso3}{chr(34)}")}. }} ORDER BY ?n LIMIT 1'''
        for wait in (0, 5, 15):
            time.sleep(wait)
            try: b = json.loads(get("https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(q)))["results"]["bindings"]; break
            except OSError: b = None
        if b is None: return None
        m = re.match(r"Point\((\S+) (\S+)\)", b[0]["c"]["value"]) if b else None
        places[key] = [round(float(m[2]), 3), round(float(m[1]), 3)] if m else None
    return places[key]

def day(s):                                                               # "7. Jan. 2027", "14 Mar 2027"
    d, m, y = re.search(r"(\d+)\.? ([A-Z][a-z]{2})\w*\.? (\d{4})", s).groups()
    return dt.datetime.strptime(f"{d} {m} {y}", "%d %b %Y").date().isoformat()

def rec(name, city, c, start, end, topic, genres, url, source=None, note="", at=None, slug=None):
    return {"name": name, "slug": slug or slugify(name), "city": city, "country": c["name"]["common"], "iso3": c["cca3"], "lat": None, "lng": None, "start": start, "end": end or start,
            "date_status": "confirmed", "status": "scheduled", "topic": topic, "genres": genres, "capacity": None, "founded": None, "website": url, "source": source or url, "note": note, "_at": at}

# HYROX names a city, not a country
HYROX = {"Hong Kong": "HKG", "Noida": "IND", "Manchester": "GBR", "Osaka": "JPN", "Amsterdam": "NLD", "Verona": "ITA", "Toulouse": "FRA", "Auckland": "NZL", "Bilbao": "ESP", "Bangkok": "THA", "Chicago": "USA", "Basel": "CHE",
         "Cancun": "MEX", "Katowice": "POL", "Vienna": "AUT", "Phoenix": "USA", "Shanghai": "CHN", "Mechelen": "BEL", "Hanoi": "VNM", "Santiago": "CHL", "Glasgow": "GBR", "Taipei": "TWN", "Las Vegas": "USA", "Madrid": "ESP",
         "Guadalajara": "MEX", "Buenos Aires": "ARG", "Copenhagen": "DNK", "Cape Town": "ZAF", "Miami Beach": "USA", "Brisbane": "AUS", "Rotterdam": "NLD", "Houston": "USA", "Bari": "ITA", "Warsaw": "POL", "Paris": "FRA",
         "Cologne": "DEU", "Lisbon": "PRT", "Kuala Lumpur": "MYS", "Málaga": "ESP", "Nagoya": "JPN", "Helsinki": "FIN", "Monterrey": "MEX", "Ottawa": "CAN", "Atlanta": "USA", "London": "GBR", "Kraków": "POL", "Minneapolis": "USA", "São Paulo": "BRA", "Lyon": "FRA",
         "Incheon": "KOR", "San Diego": "USA", "Singapore": "SGP", "Bengaluru": "IND", "Cardiff": "GBR", "Portland": "USA", "Berlin": "DEU", "Leon": "MEX", "Rimini": "ITA", "Riga": "LVA", "New York": "USA"}
def hyrox():
    out, unknown = [], []
    for a in re.findall(r'<article class="w-grid-item.*?</article>', get("https://hyrox.com/find-my-race/"), re.S):
        u = re.search(r'post_title[^>]*><a href="([^"]+)">(.*?)</a>', a, re.S)
        dates = [day(text(x)) for x in re.findall(r"event_date_\d[^>]*>(.*?)</span></span>", a, re.S)]
        if not u or not dates or "type-youngstars" in a or not dates[0].startswith(str(YEAR)): continue
        name = text(u[2]); city = next((c for c in sorted(HYROX, key=len, reverse=True) if slugify(c) in slugify(name)), None)
        if not city: unknown.append(name); continue
        final = "World Championships" in name
        out.append(rec("HYROX World Championships" if final else f"HYROX {city}", city, C3[HYROX[city]], dates[0], dates[-1], "finals" if final else "race", ["fitness race", "indoor"], u[1],
                       note="Qualified athletes race for the world titles." if final else "Eight 1 km runs with a workout station after each; open to everyone, solo, doubles or relay."))
    if unknown: print("HYROX cities to add:", unknown)
    return out

SPARTAN = ["www", "uk", "ch", "de", "es", "it", "au", "ca", "cr", "cz", "hu", "sk", "fi", "ie", "jp", "mx", "ph", "pt", "ro", "pl", "be"]
CITY = {"St Pölten": "Sankt Pölten", "München": "Munich", "Milano": "Milan", "Lisboa": "Lisbon", "Sevilla": "Seville", "Chihibu-gun": "Chichibu", "Ciudad de México": "Mexico City", "Gradistei": "Brașov", "le dramont, Saint-Raphaël": "Saint-Raphaël", "Orešje": "Sveta Nedelja",
        "Šmartno pri Slovenj Gradcu": "Slovenj Gradec", "Nutley, East Sussex, TN22 3HW": "Uckfield", "Liverpool Waterfront": "Liverpool", "Chihibu, Chihibu-gun": "Chichibu", "Morzine Avoriaz": "Morzine", "Sainte Croix": "Sainte-Croix", "Klaistow": "Beelitz", "Glen Jean": "Fayetteville", "Fort McDowell": "Fountain Hills",
        "Sant Agustí des Vedrà": "Ibiza", "Nevegal": "Belluno", "Santa Susanna": "Santa Susanna", "Hvar, Croatia": "Hvar", "The Blue Mountains": "Collingwood", "Courtland": "Tillsonburg", "Orono": "Clarington", "Valča": "Martin", "Fort Carson": "Colorado Springs", "Glenworth Valley": "Gosford", "Peak Crossing": "Ipswich", "EKU-Platz": "Kulmbach", "Slane Castle": "Slane", "TBD - Washington DC": "Washington, D.C."}
RENAME = {"Spartan Honor Tour - Trifecta weekend": "Spartan Mexico City", "DEKA Santa Fe CDMX": "DEKA Mexico City", "DEKA Barcelona Primavera": "DEKA Barcelona (spring)", "DEKA Barcelona Otoño": "DEKA Barcelona (autumn)", "Spartan Raymond James Stadium Stadion 5K": "Spartan Stadion Tampa", "Spartan Rome, Orte": "Spartan Rome (Orte)", "Spartan Panama National Championship": "Spartan Panama", "Spartan Kralicak": "Spartan Kraličák"}
SKIP = re.compile(r"trail|hurricane|roadshow|road show|TBD|death race|snowshoe|endurance weekend|\bcamp\b|\bH3X\b|last standing", re.I)   # add-ons to another weekend, pop-ups and events without a date
# the US list stops at 50 races, so the coasts are asked for on their own
US = {"west": "where-name=California&where-longitude=-119.5&where-latitude=37.2", "east": "where-name=New+York&where-longitude=-75.5&where-latitude=42.9", "south": "where-name=Florida&where-longitude=-82.4&where-latitude=28.6"}
def obstacle():
    def one(cc):
        page = "https://www.spartan.com/en/race/find-race" + (f"?parser-where=new&where=ocd&where-country=US&where-placeType=state&where-radius=700&{US[cc]}" if cc in US else "") if cc == "www" or cc in US else f"https://{cc}.spartan.com/en/race/find-race"
        try: h = get(page)
        except OSError as e: print("skipped", page, e); return []
        rows = []
        for b in re.findall(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", h, re.S):
            try: d = json.loads(b)
            except ValueError: continue
            rows += [(page, i["item"]) for g in d.get("@graph", [d]) for i in g.get("itemListElement") or [] if isinstance(i.get("item"), dict) and "startDate" in i["item"]]
        return rows
    with cf.ThreadPoolExecutor(5) as ex: found = [x for rows in ex.map(one, [*SPARTAN, *US]) for x in rows]
    out, seen = [], set()
    for page, x in found:
        name, place = x["name"], x["location"]; a = place["address"]
        if (name, x["startDate"]) in seen or x["startDate"][5:] == "01-01" or SKIP.search(name) or not x["startDate"].startswith(str(YEAR)): continue
        seen.add((name, x["startDate"]))
        town = (a.get("addressLocality") or place["name"].split(",")[0]).replace(" - TBD", "").strip(" ,")
        c = C2[a["addressCountry"]]; mud, deka = "Mudder" in name, "DEKA" in name; final = bool(re.search("World Championship|World's Toughest", name))
        short = re.sub(r"\s+", " ", re.sub(rf"\b{YEAR}\b,?|\b(Event |Spartan |Double |Double Trifecta |Trifecta & Ultra |Trifecta |Ultrafecta )*(Event )?Weekend\b|,? ?(Spartan )?(Beast|Super|Sprint)[/, ].*$|^Spartan (?=[A-Z])|\bSpartan (Event|Sprint)\b.*$|\bat (Badlands|Lake Nona)$", "", name)).strip(" -,/")
        if final: label = "World's Toughest Mudder" if mud else "Spartan " + ("Ultra World Championship" if "Ultra" in name else "Sprint World Championship")
        elif mud: label = "Tough Mudder " + short.replace("Tough Mudder", "").strip()
        elif deka: label = "DEKA " + re.sub(r"\bDEKA\b|\bFIT\b|\bFit\b|& (Ultra|STRONG)|\+ Ultra|Trifecta|- (?=EMEA)|\b(abril|UNIVERSIDAD DE.*)", "", short).strip(" -").title().replace("Emea", "EMEA").replace("Cdmx", "CDMX").replace("Dc", "DC")
        else: label = "Spartan " + re.sub(r"^Spartan\s*|\s*Spartan$|-?Spartan ", "", short)
        label = re.sub(r"( Ultra)? TW$", "", re.sub(r"\s+", " ", label)); label = re.sub(r", Ca$", "", RENAME.get(label, label))
        if town == "TBD": town = {"DEKA Cebu": "Cebu City", "DEKA Manila": "Manila"}.get(label, town)
        kinds = [k.lower() for k in ("Trifecta", "Ultra", "Stadion", "Championship") if k.lower() in name.lower()]
        url = (x.get("url") or "").split("?")[0]
        g = place.get("geo") or {}
        out.append(rec(label, CITY.get(town, town), c, x["startDate"], x.get("endDate"), "finals" if final else "deka" if deka else "mudder" if mud else "spartan",
                       ["indoor fitness race"] if deka else ["obstacle race", "mud run"] if mud else ["obstacle race"] + kinds[:2], url or page, page if not url else url,
                       "Ten fitness zones with a 500 m run before each." if deka else "" if not (final or kinds) else "World title race." if final else "All three Spartan distances in one weekend." if "trifecta" in kinds else "",
                       [float(g["latitude"]), float(g["longitude"])] if g.get("latitude") else None))
    return out

def uci(site, topic, genres, worlds):
    out = []
    for a in re.split(r'<div class="glz-event ', get(site))[1:]:
        t = lambda p: text((re.search(p, a, re.S) or [0, ""])[1])
        when = t(r'event-date">(.*?)</div>')
        if str(YEAR) not in when: continue
        name = t(r"<h5>(.*?)</h5>").replace(f"{YEAR} ", "").replace(f" {YEAR}", ""); name = {"Seven": "Seven Gravel Race"}.get(name, name).replace("’", "'"); city = t(r'event-city">(.*?)</span>')
        parts = when.split(" - "); start = day(parts[0]); end = day(parts[-1]); final = "UCI" in name
        if not start.startswith(str(YEAR)): continue
        u = re.search(r'href="([^"]+)"', a); city = re.sub(r"\s*[(,–/].*$|(?<=\w) - .*$", "", city)
        out.append(rec(name, TOWN.get(city, city), C3[t(r"<span>(\w+)</span>")], start, end, "finals" if final else topic, genres, u[1] if u else site, site,
                       worlds if final else "European championship open to age-group riders." if "UEC" in name else "Qualifier: the top 25% of each age group earn a start at the UCI World Championships."))
    return out
TOWN = {"Otepää-Elva": "Otepää", "Lac de l'Eau d'Heure": "Froidchapelle", "Peso de Régua": "Peso da Régua", "Haute Savoie": "Thônes", "Lago Ranco": "Lago Ranco", "Hainan": "Sanya", "Castellon": "Castellón de la Plana", "Velden am Worthersee": "Velden am Wörther See", "Camboriu": "Camboriú",
        "Szklarska Poreba": "Szklarska Poręba", "Llyn Brenig": "Ruthin", "Hell’s Gate": "Naivasha", "Ulaanbatar": "Ulaanbaatar", "Bolqiere": "Bolquère", "Chätel": "Châtel", "Kami Town": "Kami", "Llucena del Cid": "Lucena del Cid", "Fayetteville-Goshen": "Fayetteville", "Timbo": "Timbó", "La Nucia": "La Nucia", "Sestriere": "Sestriere", "Cura Brochero": "Villa Cura Brochero"}

# towns that share a name with a bigger one, or that the organiser's own map puts in the wrong state
PIN = {"Spartan Virginia": [38.393, -78.77], "Cheaha Challenge Granfondo": [33.814, -85.761], "Highlands Gravel Classic": [36.063, -94.157], "HYSK Gravel Classic Yakurai": [38.572, 140.855], "Gravel Arteaga Mexico": [25.434, -100.85],
       "Granfondo Chile": [-40.318, -72.471], "Gravel Chile": [-40.318, -72.471], "Dustman": [14.023, 99.533], "Pyrénées Catalanes Gravel Tour": [42.504, 2.066]}
# listed before on another page of the site: the old address forwards here
MOVED = {"Cape Town Cycle Tour": "sport/endurance"}
SERIES = {"hyrox": hyrox, "obstacle": obstacle,
          "gran-fondo": lambda: uci("https://ucigranfondoworldseries.com/en/calendar/", "qualifier", ["road cycling", "gran fondo"], "Age-group world titles; riders qualify at the World Series events."),
          "gravel": lambda: uci("https://ucigravelworldseries.com/en/calendar/", "qualifier", ["gravel", "cycling"], "World titles for elite and age-group riders; amateurs qualify at the World Series events.")}

if __name__ == "__main__":
    for sub in sys.argv[1:] or SERIES:
        rows = SERIES[sub](); folder = os.path.join(HERE, sub)
        with cf.ThreadPoolExecutor(3) as ex: spots = list(ex.map(lambda r: locate(r["city"], r["iso3"]), rows))
        for r, p in zip(rows, spots):
            at = r.pop("_at"); pin = PIN.get(r["name"])
            if not pin and p and at and km(p, at) > 60: p = None                    # another town of that name: trust the organiser's map
            r["lat"], r["lng"] = pin or p or [round(v, 3) for v in at or (0, 0)]
            if r["name"] in MOVED: r["movedFrom"] = MOVED[r["name"]]
            if not (pin or p or at): print("  no coordinates:", r["name"], "|", r["city"], r["iso3"])
        extra = os.path.join(folder, f"extra_{YEAR}.json")
        if os.path.exists(extra): rows += json.load(open(extra))
        used = {}
        for r in sorted(rows, key=lambda r: r["start"]):                   # two races of one name: add the month
            if r["slug"] in used: r["slug"] += "-" + dt.date.fromisoformat(r["start"]).strftime("%B").lower(); r["name"] += dt.date.fromisoformat(r["start"]).strftime(" (%B)")
            assert r["slug"] not in used, r["slug"]
            used[r["slug"]] = r
        assert len(used) >= 25, f"{sub}: the calendar page has changed, check it by hand"
        json.dump(list(used.values()), open(os.path.join(folder, f"raw_{YEAR}.json"), "w"), indent=1, ensure_ascii=False)
        json.dump(dict(sorted(places.items())), open(PLACES, "w"), indent=0, ensure_ascii=False)
        print(sub, len(used), "events in", len({r["iso3"] for r in used.values()}), "countries")
