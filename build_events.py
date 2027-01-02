#!/usr/bin/env python3
"""Build one subcategory of dated events: the hub (globe + 12-month timeline +
cards) and one static page per event, all plain HTML so search engines and AI
crawlers read them without running JavaScript.

Usage:  python3 build_events.py music/festivals
        python3 build_events.py vietnam        the local events of a country in places.json (its hub: build_country.py)
        python3 build_events.py --all          every "events" subcategory in the taxonomy and every country
Input:  <path>/raw_*.json (see docs/EVENT_RESEARCH.md), api/v1/taxonomy.json
        (wording, colour and window for the subcategory), plan/plan.json, vendor/world-countries.json
Output: <path>/index.html, <path>/<slug>/index.html, <path>/data.json, <path>/sitemap.xml
"""
import datetime as dt, glob, html, json, math, os, re, subprocess, sys, unicodedata

ROOT = os.path.dirname(os.path.abspath(__file__))
TAX = json.load(open(os.path.join(ROOT, "api", "v1", "taxonomy.json")))
SUBS = {c["id"] + "/" + s["id"]: (c, s) for c in TAX["categories"] for s in c["subcategories"] if s["kind"] == "events"}
# a country section holds its local events on topics from places.json; each topic says which subcategory the record belongs to
PLACES = json.load(open(os.path.join(ROOT, "places.json")))
for c in PLACES["countries"]:
    SUBS[c["id"]] = ({"id": c["id"], "name": c["name"], "path": f"/{c['id']}/"}, {"id": c["id"], "name": c["name"], "title": f"Events in {c['name']}", "noun": "event", "plural": "events",
                     "icon": "map-pin", "scene": c["scene"], "year": 2027, "topics": PLACES["topics"], "place": True})
if sys.argv[1:] == ["--all"]:
    for path in SUBS:
        if glob.glob(os.path.join(ROOT, path, "raw_*.json")): subprocess.run([sys.executable, __file__, path], check=True)
    sys.exit()
PATH = (sys.argv[1:] or [""])[0].strip("/")
assert PATH in SUBS, "usage: build_events.py <category>/<subcategory> or <country>, one of: " + ", ".join(SUBS)
CATEGORY, CFG = SUBS[PATH]
CAT, SUB, P = CATEGORY["id"], CFG["id"], "/" + PATH
N, NS, T, TAGS, SCHEMA = CFG["noun"], CFG["plural"], CFG["title"], CFG.get("tagsLabel", "Type"), CFG.get("schema", "Event")
NSC, TL, TL1 = NS[0].upper() + NS[1:], T[0].lower() + T[1:], CFG.get("titleOne", N)
HERE = os.path.join(ROOT, PATH)
SITE = "https://civ.fm"
API = "https://civfm-api.boogaav.workers.dev"
SERIES = json.load(open(os.path.join(HERE, "series.json"))) if os.path.exists(os.path.join(HERE, "series.json")) else {}   # copy for a named race series: questions and source line
TODAY = dt.date.today()   # what is still ahead, and the timeline; never a claim about when dates were checked
CHECKED = dt.date.fromisoformat(json.load(open(os.path.join(HERE, "evidence.json")))["checked"])   # when verify_events.py last looked
WIN_START = dt.date(CFG['year'], 1, 1) if CFG.get('year', 0) > TODAY.year else TODAY.replace(day=1)   # a named year until it begins, then rolling
WIN_END = (WIN_START.replace(year=WIN_START.year + 1) - dt.timedelta(days=1))  # 12 whole months
esc = lambda s: html.escape(str(s if s is not None else ""), quote=True)

# ---------- load and validate ----------
SOFT = ("parklife", "benic", "mysteryland", "afrikaburn", "exit", "ultra europe", "pukkelpop", "osheaga", "shambhala", "outside lands", "movement", "all points east")
TOPICS = {t["id"]: t for t in CFG.get("topics", [])}   # a section's standard topic list; every record must name one
rows, seen = [], set()
for f in sorted(glob.glob(os.path.join(HERE, "raw_*.json"))):
    for r in json.load(open(f)):
        try:
            r["slug"] = re.sub(r"[^a-z0-9]+", "-", r["slug"].lower()).strip("-")
            r["_s"], r["_e"] = dt.date.fromisoformat(r["start"]), dt.date.fromisoformat(r["end"])
            float(r["lat"]); float(r["lng"])
            if TOPICS: r["genres"] = [TOPICS[r["topic"]]["name"].lower()] + [g for g in r.get("genres") or [] if g != TOPICS[r["topic"]]["name"].lower()]
        except Exception as e:
            print("skip (bad record):", r.get("name"), e); continue
        # confirmed only by listings, not an official page we could read: show as estimated until checked
        if any(k in r["name"].lower() for k in SOFT): r["date_status"] = "estimated"
        if r["slug"] in seen or r["_e"] < r["_s"] or not (-90 <= r["lat"] <= 90 and -180 <= r["lng"] <= 180):
            print("skip (duplicate or impossible):", r["name"]); continue
        seen.add(r["slug"]); rows.append(r)

W = {c["cca3"]: c for c in json.load(open(os.path.join(ROOT, "vendor", "world-countries.json")))}
def brief(c):   # the /country/<slug>/ page build_tools.mjs makes for this country, same slug rule; '' if there is none
    n = (c.get("name") or {}).get("common") or ""
    p = "/country/" + re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower()).strip("-") + "/"
    return p if n and os.path.isfile(os.path.join(ROOT, p.strip("/"), "index.html")) else ""
PLACE = next((c for c in PLACES["countries"] if c["id"] == PATH), None) if "place" in CFG else None
def more_here(r):   # a country section's city page and month page for the event: the city by name, else within 15 km (build_country.py's rule); links only to pages that exist
    if not PLACE:   # other sections: the worldwide page for the event's month (build_guide.mjs writes /events/<year>/<month>/)
        m = r["_s"].strftime("%B")
        h = f"/events/{r['_s'].year}/{m.lower()}/"
        return f'<a class="small" style="font-weight:500" href="{h}">More events worldwide in {m} {r["_s"].year} →</a>' if os.path.isfile(os.path.join(ROOT, h.strip("/"), "index.html")) else ""
    city = None if r["city"] == "Nationwide" else next((c for c in PLACE["cities"] if c["name"] == r["city"]), None) or next((c for c in PLACE["cities"] if km(r, c) <= 15), None)
    month = dt.date(CFG["year"], r["_s"].month, 1).strftime("%B") if r["_s"].year == CFG["year"] else ""
    out = ([(f"/{PATH}/{city['id']}/", f"What else is on in {city['name']}")] if city else []) + ([(f"/{PATH}/{month.lower()}/", f"{CFG['name']} in {month}: weather and events")] if month else [])
    return "".join(f'<a class="small" style="font-weight:500" href="{h}">{esc(t)} →</a>' for h, t in out if os.path.isfile(os.path.join(ROOT, h.strip("/"), "index.html")))
PLAN = json.load(open(os.path.join(ROOT, "plan", "plan.json")))
live = [r for r in rows if r.get("status") not in ("cancelled", "uncertain") and r["_e"] >= max(TODAY, WIN_START) and r["_s"] <= WIN_END]
live.sort(key=lambda r: (r["_s"], r["name"]))
off = [r for r in rows if r not in live]
ended = [r for r in off if r.get("status") not in ("cancelled", "uncertain") and r["_e"] < TODAY]   # a past edition keeps its page, marked as over, until the next dates are added
assert len(live) >= 10, f"only {len(live)} {NS} in the window"

def region(r):
    c = W.get(r.get("iso3"), {})
    reg, sub = c.get("region"), c.get("subregion") or ""
    if reg == "Europe": return "europe"
    if sub == "North America": return "na"
    if reg == "Americas": return "latam"
    if reg == "Africa" or sub == "Western Asia": return "mea"
    if reg == "Asia": return "asia"
    return "oceania"
REGIONS = [("europe", "Europe"), ("na", "US & Canada"), ("latam", "Latin America"), ("asia", "Asia"), ("oceania", "Oceania"), ("mea", "Africa & Middle East")]

def km(a, b):
    p = math.pi / 180
    h = math.sin((b["lat"] - a["lat"]) * p / 2) ** 2 + math.cos(a["lat"] * p) * math.cos(b["lat"] * p) * math.sin((b["lng"] - a["lng"]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))

MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
def span(r, long=False):
    s, e = r["_s"], r["_e"]
    m = (lambda d: d.strftime("%B")) if long else (lambda d: MON[d.month - 1])
    if s == e: return f"{s.day} {m(s)} {s.year}"
    if s.month == e.month: return f"{s.day}–{e.day} {m(s)} {s.year}"
    if s.year == e.year: return f"{s.day} {m(s)} – {e.day} {m(e)} {s.year}"
    return f"{s.day} {m(s)} {s.year} – {e.day} {m(e)} {e.year}"
days = lambda r: (r["_e"] - r["_s"]).days + 1
# For the researched-in-bulk sections a date counts as confirmed only when our own fetch
# found it on the cited page or the official site (verify_events.py). Run that first.
_ev = os.path.join(HERE, "evidence.json")
SEEN = {k for k, v in json.load(open(_ev))["records"].items() if v["source"]["date_found"] or v["official"]["date_found"]} if os.path.exists(_ev) else None
def site(r):                                                              # the page the date was actually found on
    v = json.load(open(_ev))["records"].get(r["slug"]) if os.path.exists(_ev) else None
    return re.sub(r"^https?://(www\.)?|/.*$", "", r["source"] if not v or v["source"]["date_found"] or not r.get("website") else r["website"])
conf = lambda r: r.get("date_status") == "confirmed" and (SEEN is None or "year" not in CFG or r["slug"] in SEEN)

GENRE_COL = [("electronic", "#7a5cd6"), ("edm", "#7a5cd6"), ("techno", "#7a5cd6"), ("dance", "#7a5cd6"), ("metal", "#c43c3c"), ("rock", "#e8590c"),
             ("jazz", "#d9a21b"), ("folk", "#5aa02c"), ("country", "#5aa02c"), ("hip", "#c2417a"), ("rap", "#c2417a"), ("pop", "#2f6fdf")]
def colour(r):
    g = " ".join(r.get("genres") or []).lower()
    if TOPICS: return TOPICS[r["topic"]]["color"]
    return next((c for k, c in GENRE_COL if k in g), "#2aa5b8") if PATH == "music/festivals" else CFG.get("color", "#2aa5b8")

# pictures: one icon per section (some topics have their own), one banner scene per section, both tinted by the colour above
icon = lambda r: TOPICS.get(r.get("topic"), {}).get("icon", CFG["icon"])
ic = lambda name, c, cls="ic": f'<svg class="{cls}" style="--c:{c}" aria-hidden="true"><use href="/icons.svg#{name}"/></svg>'
SCENE = f'<svg class="scene" aria-hidden="true"><use href="/scenes.svg#{CFG["scene"]}"/></svg>'

CHROME = json.load(open(os.path.join(ROOT, "chrome.json")))   # header, footer and style sheet shared by every page
HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:type" content="website">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
__HEAD__
{ld}
</head>
<body>
__NAV__
"""
FOOT = """<section class="sec tight line"><p class="cap muted" style="max-width:860px">Dates marked "estimated" were not found on an official page yet; they come from a listing or from previous editions: always confirm on the official site before booking. Dates checked {today}. Country safety and emergency data: INFORM Risk Index and Wikidata. <a href="__P__/">All __NS__</a></p></section>
__FOOT__
<script src="https://booga-sdk.boogaav.workers.dev/v1.js" data-app="civfm" defer></script>
<script src="/account.js" defer></script>
<script src="/track.js" defer></script>
</body></html>
"""
on = lambda h: h.replace('href="/events/">', 'href="/events/" aria-current="page">')
HEAD = HEAD.replace("__HEAD__", CHROME["head"]).replace("__NAV__", on(CHROME["nav"]))
FOOT = FOOT.replace("__FOOT__", on(CHROME["foot"])).replace("__P__", P).replace("__NS__", NS)
crumbs = lambda *a: '<nav class="crumbs" aria-label="Breadcrumb">' + "".join(f'<a href="{h}">{esc(t)}</a><span>/</span>' if h else f'<span aria-current="page">{esc(t)}</span>' for t, h in a) + "</nav>"
ld = lambda o: '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False) + "</script>"
status_pill = lambda r: ('<span class="tag bad">Cancelled</span>' if r.get("status") == "cancelled" else '<span class="tag new">Ended</span>' if r in ended else '<span class="tag">Dates confirmed</span>' if conf(r) else '<span class="tag est">Dates estimated</span>')

# an exhibition open from last autumn to this summer is searched under this year
named = lambda r: CFG["year"] if "year" in CFG and r["_s"].year < CFG["year"] <= r["_e"].year and days(r) > 60 else r["_s"].year
def race_table(r):
    races = r.get("races") or []
    if not races: return ""
    cell = lambda v, unit="": f"{v:,g}{unit}" if v else "—"
    d = lambda x: (lambda q: f"{q:%a} {q.day} {q:%b}")(dt.date.fromisoformat(x["date"])) if x["date"] else "—"
    return (f"<h2>Races and distances</h2>" + ("" if conf(r) else '<p class="small muted">From the last edition. The new programme may differ.</p>') +
            '<div style="overflow-x:auto"><table class="kv races"><thead><tr><th>Race</th><th>Distance</th><th>Climb</th><th>Start</th><th>Running Stones</th></tr></thead><tbody>' +
            "".join(f"<tr><th>{esc(x['name'])}</th><td>{cell(x['km'], ' km')}</td><td>{cell(x['climb'], ' m')}</td><td>{d(x)}</td><td>{cell(x['stones'])}</td></tr>" for x in races) + "</tbody></table></div>")

# something that repeats in the year (slug ends in -2027-05) lists all its dates on each page
stem = lambda r: re.sub(r"-\d{4}-\d\d$", "", r["slug"])
def repeats(r):
    same = [x for x in rows if x["slug"] != r["slug"] and stem(x) == stem(r) != r["slug"]]
    if not same: return ""
    return f'<h2>All dates in {r["_s"].year}</h2><div class="wrap">' + "".join(f'<a class="pill{" on" if x is r else ""}" href="{P}/{x["slug"]}/">{x["_s"]:%a} {x["_s"].day} {x["_s"]:%b}</a>' for x in sorted(same + [r], key=lambda x: x["_s"])) + "</div>"

SIX, TRIP_KM = dt.timedelta(weeks=6), 1500   # "nearby within six weeks": dates overlap the event ± 6 weeks, no further than this
# ---------- one page per {N} ----------
def page(r):
    y, c = named(r), W.get(r.get("iso3"), {})
    sky = any("eclipse" in g for g in r.get("genres") or [])   # nobody announces an eclipse
    cname = r["country"]
    where = cname if r["city"] == "Nationwide" else f"{r['city']}, {cname}"
    near = sorted((x for x in live if x is not r), key=lambda x: km(r, x))[:5]
    trip = sorted((x for x in live if x is not r and x not in near and x["_s"] <= r["_e"] + SIX and x["_e"] >= r["_s"] - SIX and km(r, x) <= TRIP_KM), key=lambda x: km(r, x))[:3]   # worth adding to the same trip, beyond the nearest few
    clash = [x for x in live if x is not r and x["_s"] <= r["_e"] and x["_e"] >= r["_s"]][:8]
    same_country = [x for x in live if x is not r and x.get("iso3") == r.get("iso3") and x not in near and x not in trip][:8]   # leave out what the lists above already show
    bigger = sorted((x for x in live if x.get("capacity")), key=lambda x: -x["capacity"])
    rank = bigger.index(r) + 1 if r in bigger else None
    nums = (PLAN.get(r.get("iso3")) or {}).get("n") or []
    cur = next(iter((c.get("currencies") or {}).items()), None)
    cancelled, over = r.get("status") == "cancelled", r in ended
    stop = cancelled or over   # nothing left to add to a calendar or count down to
    until = (r["_s"] - CHECKED).days
    when = f"{span(r, True)}" + ("" if conf(r) else " (not confirmed yet)")
    answer = (f"{r['name']} is not taking place as planned. {r.get('note', '')}" if cancelled else
              f"{r['name']} {y} took place on {when} in {where}. The next dates are not in this guide yet." if over else
              f"{r['name']} {y} takes place on {when} in {where}. It runs for {days(r)} day{'s' if days(r) != 1 else ''}"
              + (f" and holds about {r['capacity']:,} people a day" if r.get("capacity") else "") + ".")
    faq = [(f"When is {r['name']} {y}?", f"{r['name']} {y} {'was' if over else 'is'} on {when}." + ("" if conf(r) else f" We have not found this date on an official page yet; it comes from a listing or from the {N}'s usual calendar slot.")),
           (f"Where is {r['name']} held?", f"{r['name']} is observed across {cname}." if r["city"] == "Nationwide" else f"{r['name']} is held in {r['city']}, {cname}, at latitude {r['lat']:.3f}, longitude {r['lng']:.3f}."),
           (f"Are the {r['name']} {y} dates confirmed?", "Yes. The date of an eclipse is calculated by astronomers years ahead and does not change." if sky else f"Yes. They are published on {site(r)}, checked on {CHECKED}." if conf(r) else "Not yet. They come from a listing or from previous editions, and we update them once an official page shows them.")]
    if r.get("capacity"): faq.append((f"How big is {r['name']}?", f"About {r['capacity']:,} people a day" + (f", which makes it number {rank} of the {len(bigger)} {NS} in this guide with a known capacity." if rank else ".")))
    if clash: faq.append((f"Which {NS} are on at the same time as {r['name']}?", ", ".join(f"{x['name']} ({x['city']}, {span(x)})" for x in clash[:5]) + "."))
    races, kms = r.get("races") or [], [x["km"] for x in r.get("races") or [] if x["km"]]
    if kms: faq.append((f"What distances can you run at {r['name']}?", "; ".join(f"{x['name']} ({x['km']:g} km" + (f", {x['climb']:,} m of climbing" if x["climb"] else "") + ")" for x in races if x["km"]) + "." + ("" if conf(r) else " This is the programme of the last edition.")))
    if any(x["stones"] for x in races): faq.append((f"Is {r['name']} a Running Stones race?", "Yes. Finishing earns Running Stones, which you need to enter the UTMB Mont-Blanc lottery: " + ", ".join(f"{x['name']} {x['stones']}" for x in races if x["stones"]) + "."))
    if nums: faq.append((f"What is the emergency number in {cname}?", f"In {cname} call {' or '.join(nums[:3])}. 112 also works from most mobile phones."))
    url = f"{SITE}{P}/{r['slug']}/"
    lds = [ld({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
              {"@type": "ListItem", "position": 1, "name": "CIV FM", "item": SITE + "/"}, {"@type": "ListItem", "position": 2, "name": T, "item": SITE + P + "/"},
              {"@type": "ListItem", "position": 3, "name": r["name"], "item": url}]}),
           ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]})]
    if conf(r):  # Event markup only for dates the organiser has announced
        lds.append(ld({"@context": "https://schema.org", "@type": SCHEMA, "name": f"{r['name']} {y}", "startDate": r["start"], "endDate": r["end"],
                       "eventStatus": "https://schema.org/EventCancelled" if cancelled else "https://schema.org/EventScheduled",
                       "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode", "url": url, "sameAs": r.get("website"),
                       "location": {"@type": "Place", "name": r["city"], "address": {"@type": "PostalAddress", "addressLocality": r["city"], "addressCountry": c.get("cca2", cname)},
                                    "geo": {"@type": "GeoCoordinates", "latitude": r["lat"], "longitude": r["lng"]}},
                       **({"maximumAttendeeCapacity": r["capacity"]} if r.get("capacity") else {})}))
    li = lambda x, extra="": f'<div class="li"><time datetime="{x["start"]}">{span(x)}</time><div><div class="t">{ic(icon(x), colour(x))}<a href="{P}/{x["slug"]}/">{esc(x["name"])}</a>{"" if conf(x) else "<span class=\'tag est\'>Date estimated</span>"}</div><div class="p">{esc(x["city"])}, {esc(x["country"])}{extra}</div></div><a class="btn alt" href="{P}/{x["slug"]}/">Open</a></div>'
    erow = lambda x: f'<a class="erow" href="{P}/{x["slug"]}/">{ic(icon(x), colour(x))}<div>{esc(x["name"])}<span>{span(x)} · {esc(x["city"])}</span></div></a>'
    fact = lambda k, v, sub="": f'<div class="fact"><span class="small muted">{k}</span><span class="num">{v}</span><span class="small muted">{sub}</span></div>'
    tr = lambda k, v: f"<tr><th>{k}</th><td>{v}</td></tr>" if v else ""
    title = next(t for t in (*((f"{r['name']} {y}: dates, distances and map",) if kms else ()), f"{r['name']} {y}: dates, location and travel guide", f"{r['name']} {y}: dates and location", f"{r['name']} {y}") if len(t) <= 60 or t.endswith(str(y)))
    desc = (answer + (f" {len(races)} races, {min(kms):g} to {max(kms):g} km." if len(kms) > 1 else "") + f" Map, nearby {NS}, what else is on that weekend, and local emergency numbers.")[:300]
    h = HEAD.format(title=esc(title), desc=esc(desc), url=url, ld="\n".join(lds) + f'\n<link rel="alternate" type="application/json" href="{API}/v1/occurrences{P}/{r["slug"]}">\n<link rel="alternate" type="text/calendar" href="{API}/v1/occurrences{P}/{r["slug"]}.ics">')
    h += f"""<main>
<section class="sec stack" style="padding-bottom:20px">
{crumbs(("Events", "/events/"), *([] if "place" in CFG else [(CATEGORY["name"], CATEGORY["path"])]), (CFG["name"], P + "/"), (r["name"], ""))}
<div class="banner art" style="--c:{colour(r)}">{SCENE}{ic(icon(r), colour(r), "ic lg")}
<div class="eyebrow">{esc(CFG["name"])}</div>
<h1>{esc(r['name'])} {y}</h1>
<div class="meta"><span>{ic("calendar-blank", colour(r))}{span(r)}{"" if conf(r) or cancelled else " (estimated)"}</span><span>{ic("map-pin", colour(r))}{esc(r['city'])}, {esc(cname)} {c.get('flag', '')}</span></div></div></section>
<section class="sec side"><div class="stack">
<p class="lead">{esc(answer)}</p>
<div class="wrap">{status_pill(r)} {' '.join(f'<span class="tag new">{esc(g)}</span>' for g in r.get('genres') or [])}</div>{f'<a class="small" style="font-weight:500" href="{P}/">Every {N} still ahead →</a>' if over else ''}
<div class="grid" style="--n:4;--g:24px">
{fact('Length', f"{days(r)} day{'s' if days(r) != 1 else ''}")}
{fact('People a day', f"{r['capacity']:,}") if r.get('capacity') else ''}{fact('First held', r['founded']) if r.get('founded') else ''}
{fact('Starts in', 'Ended' if over else '—' if cancelled else f'<span id="until">{until} days</span>', '' if stop else f'<span id="untilNote">as of {CHECKED.isoformat()}</span>')}
</div>
{'' if stop else f'''<div class="cal-box"><button class="btn big" data-event="{esc(r["slug"])}">Add to calendar</button>{f"""<a class="btn alt big" href="{esc(r["website"])}" rel="noopener nofollow">{"NASA eclipse page" if sky else "Official site and tickets"} ↗</a>""" if r.get("website") else ""}<button class="btn alt big" type="button" id="share">Share</button><div class="cal-slot"></div><p class="cal-note" role="status" aria-live="polite"></p></div>'''}
{'' if conf(r) or stop else '<div class="note">We have not found these dates on an official page yet. They come from a listing or from past editions. If you add this event, your calendar updates when the date is confirmed.</div>'}
{race_table(r)}{repeats(r)}
<h2>Key facts</h2>
<table class="kv">
{tr('Local name', esc(r.get('local') or ''))}{tr('Dates', span(r, True) + ('' if conf(r) else ' (estimated)'))}{tr('Length', f"{days(r)} day{'s' if days(r) != 1 else ''}")}{tr('Location', f"{esc(r['city'])}, {esc(cname)}")}
{tr('Lunar date', esc(r.get('lunar') or ''))}{tr(TAGS, esc(', '.join(r.get('genres') or [])))}{tr('Daily capacity', f"{r['capacity']:,}" if r.get('capacity') else '')}{tr('First held', r.get('founded') or '')}
{tr('Good to know', esc(r.get('note') or ''))}{tr('Local currency', esc(f"{cur[1].get('name')} ({cur[0]})") if cur else '')}{tr('Emergency numbers', esc(' · '.join(nums[:4])) if nums else '')}
{tr('Official site', f'<a href="{esc(r.get("website"))}" rel="noopener nofollow">{esc(re.sub(r"^https?://(www[.])?|/$", "", r.get("website") or ""))}</a>' if r.get('website') else '')}
{tr('Dates source', f'<a href="{esc(r.get("source"))}" rel="noopener nofollow">where we checked</a>, {CHECKED.isoformat()}' if r.get('source') else '')}
</table>
</div>
<aside class="stack" style="--g:16px">
<div class="card" style="padding:16px;gap:12px"><div class="eyebrow">Where on Earth</div><h3>{esc(r['city'])}, {esc(cname)}</h3><div id="map" class="map small"></div><p class="cap muted">Other {NS} in this guide are the small dots.</p><a class="btn alt" href="https://www.openstreetmap.org/?mlat={r['lat']:.4f}&amp;mlon={r['lng']:.4f}#map=12/{r['lat']:.4f}/{r['lng']:.4f}" rel="noopener nofollow" id="openmap">Open {esc(r['city'])} in a full map ↗</a>{more_here(r)}</div>
<div class="card" style="padding:16px;gap:8px"><div class="eyebrow">See something wrong or missing?</div><a class="btn alt" href="/feedback/?kind=wrong&amp;page={P}/{r['slug']}/" rel="nofollow">Tell us</a></div>
{f'<div class="card" style="padding:16px;gap:8px"><div class="eyebrow">On the same dates</div>' + ''.join(erow(x) for x in clash[:5]) + '</div>' if clash else ''}
<div class="card" style="padding:16px;gap:8px"><div class="eyebrow">Before you travel to {esc(cname)}</div>{f'<div id="myVisa" class="stack" style="--g:8px" data-brief="{brief(c)}"><button class="btn alt" type="button">Check with your passport</button></div>' if brief(c) else ''}<div class="plain prose small golist">{f'<a href="{brief(c)}">Country guide: entry, safety, laws and money</a>' if brief(c) else ''}<a href="/passport/#{esc(r.get('iso3', ''))}">Do you need a visa?</a><a href="/plan/#{esc(r.get('iso3', ''))}">Safety and what to do in an emergency</a><a href="/gov/#{esc(r.get('iso3', ''))}">Who governs {esc(cname)}</a><a href="/globe/?ch=earth&c={esc(r.get('iso3', ''))}">Weather and air right now</a></div></div>
</aside></section>
<section class="sec soft stack"><h2>Nearest {NS}</h2><div class="list">{''.join(li(x, f" · {km(r, x):,.0f} km away") for x in near)}</div></section>
{f'<section class="sec stack" id="trip"><h2>Also nearby, within six weeks</h2><p class="small muted">More {NS} within {TRIP_KM:,} km of {esc(r["city"])} that are on up to six weeks before or after. They could fit into the same trip.</p><div class="list">' + ''.join(li(x, f" · {km(r, x):,.0f} km away") for x in trip) + '</div></section>' if trip else ''}
{f'<section class="sec stack"><h2>More {NS} in {esc(cname)}</h2><div class="list">' + ''.join(li(x) for x in same_country) + '</div></section>' if same_country else ''}
<section class="sec line stack"><h2>Questions</h2>
<div class="faq">{''.join(f'<details name="faq"><summary><h3>{esc(q)}</h3></summary><p>{esc(a)}</p></details>' for q, a in faq)}</div></section>
</main>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/sun.js"></script><script src="/map.js"></script><script src="/events/visa.js" defer></script>
<script>
{'' if stop else f"""{{ const day = new Date().toLocaleDateString("en-CA"), n = Math.round((Date.parse("{r['start']}") - Date.parse(day)) / 864e5);
  document.getElementById("until").textContent = n > 0 ? n + (n === 1 ? " day" : " days") : day <= "{r['end']}" ? "On now" : "Ended"; document.getElementById("untilNote").textContent = ""; }}"""}
{'' if stop else """// phones hide the address bar, so a friend who might come along gets the guide through a button
document.getElementById("share").onclick = async (e) => {
  const b = e.currentTarget, url = location.href.split("#")[0];
  if (navigator.share) try { await navigator.share({ title: document.title, text: document.querySelector("h1").textContent, url }); return; } catch (err) { if (err.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch (err) { prompt("Copy this link", url); }
  setTimeout(() => { b.textContent = "Share"; }, 2000);
};"""}
const m = new maplibregl.Map({{ container: "map", style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json", center: [{r['lng']}, {r['lat']}], zoom: 8, attributionControl: {{ compact: true }}, cooperativeGestures: true }});
m.on("load", async () => {{
  const all = await fetch("{P}/data.json").then((r) => r.json());
  m.addSource("f", {{ type: "geojson", data: {{ type: "FeatureCollection", features: all.map((f) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [f.lng, f.lat] }}, properties: f }})) }} }});
  m.addLayer({{ id: "o", type: "circle", source: "f", filter: ["!=", ["get", "slug"], {json.dumps(r['slug'])}], paint: {{ "circle-radius": 5, "circle-color": "#6e6e80", "circle-opacity": .6, "circle-stroke-color": "#fff", "circle-stroke-width": 1 }} }});
  m.addLayer({{ id: "me", type: "circle", source: "f", filter: ["==", ["get", "slug"], {json.dumps(r['slug'])}], paint: {{ "circle-radius": 11, "circle-color": {json.dumps(colour(r))}, "circle-stroke-color": "#fff", "circle-stroke-width": 3 }} }});
  civCard(m, "o", (slug) => civItem(all.find((f) => f.slug === slug), "{P}", {json.dumps(CFG["name"])}));
}});
</script>
""" + FOOT.format(today=CHECKED.isoformat())
    os.makedirs(os.path.join(HERE, r["slug"]), exist_ok=True)
    open(os.path.join(HERE, r["slug"], "index.html"), "w").write(h)

for r in live + [x for x in off if x.get("status") == "cancelled"] + ended:
    page(r)

json.dump([{"category": CAT, "subcategory": SUB, "slug": r["slug"], "name": r["name"], "city": r["city"], "country": r["country"], "iso3": r.get("iso3"), "lat": r["lat"], "lng": r["lng"],
            "start": r["start"], "end": r["end"], **({"topic": r["topic"]} if TOPICS else {}), "region": region(r), "month": r["_s"].month, "when": span(r), "confirmed": conf(r), "genres": r.get("genres") or [], "capacity": r.get("capacity"),
            "website": r.get("website"), "note": r.get("note"), "source": r.get("source"), "founded": r.get("founded"), "color": colour(r), "icon": icon(r), **({"local": r.get("local"), "lunar": r.get("lunar")} if "place" in CFG else {})} for r in live], open(os.path.join(HERE, "data.json"), "w"), ensure_ascii=False, separators=(",", ":"))
n_conf, countries = sum(conf(r) for r in live), len({r.get("iso3") for r in live})
if "place" in CFG:   # the country hub, its city and month pages and the sitemap come from build_country.py
    json.dump([r["slug"] for r in live + [x for x in off if x.get("status") == "cancelled"] + ended], open(os.path.join(HERE, "pages.json"), "w"))
    print(f"{PATH}: {len(live)} live ({n_conf} confirmed), {len(off)} outside the window or off"); sys.exit()

# ---------- hub ----------
total = (WIN_END - WIN_START).days + 1
pos = lambda d: max(0, min(100, (d - WIN_START).days / total * 100))
months = [(WIN_START.month - 1 + i) % 12 for i in range(12)]
rows_html = "".join(
    f'<i class="gb{"" if conf(r) else " est"}" data-s="{r["slug"]}" data-r="{region(r)}" data-m="{r["_s"].month}" data-t="{r.get("topic", "")}" title="{esc(r["name"])} · {span(r)}" style="left:{pos(r["_s"]):.2f}%;width:{max(.5, pos(r["_e"] + dt.timedelta(days=1)) - pos(r["_s"])):.2f}%;background:{colour(r)};color:{colour(r)}"></i>'
    for r in live)
cards = "".join(
    f'<article class="card pick" id="f-{r["slug"]}" data-s="{r["slug"]}" data-r="{region(r)}" data-m="{r["_s"].month}" data-t="{r.get("topic", "")}" data-c="{esc(r.get("iso3") or "")}">'
    f'<div class="top"><span class="eyebrow">{ic(icon(r), colour(r), "ic lg")}<span>{esc((r.get("genres") or [N])[0])}</span></span>{"" if conf(r) else "<span class=\'tag est\'>Date estimated</span>"}</div>'
    f'<h3><a href="{P}/{r["slug"]}/">{esc(r["name"])} {named(r)}</a></h3><div class="small muted">{esc(r["city"])}, {esc(r["country"])} {W.get(r.get("iso3"), {}).get("flag", "")}</div>'
    f'<div class="small" style="font-weight:500;margin-top:4px">{span(r)}</div><div class="cap faint">{esc(" · ".join((r.get("genres") or [])[1:]))}{f" · {r["capacity"]:,}/day" if r.get("capacity") else ""}</div>'
    f'<div class="acts cal-box"><button class="btn alt" data-event="{esc(r["slug"])}">Add to calendar</button><div class="cal-slot"></div><p class="cal-note" role="status"></p></div></article>'
    for r in live)
first, last = MON[WIN_START.month - 1] + f" {WIN_START.year}", MON[WIN_END.month - 1] + f" {WIN_END.year}"
title = next(t for t in (f"{T} {WIN_END.year}: world map and 12-month calendar", f"{T} {WIN_END.year}: map and calendar") if len(t) <= 62 or t.endswith("map and calendar"))
desc = f"{len(live)} {SERIES['name'] + ' ' + NS if SERIES else 'major ' + TL} in {countries} countries from {first} to {last}{SERIES.get('with', ',')} on a world map and a month-by-month timeline, with dates, places and which are officially confirmed."
hub_ld = [ld({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": t, "item": SITE + h}
    for i, (t, h) in enumerate([("CIV FM", "/"), ("Events", "/events/"), (CATEGORY["name"], CATEGORY["path"]), (CFG["name"], P + "/")])]}),
  ld({"@context": "https://schema.org", "@type": "ItemList", "name": title, "numberOfItems": len(live),
              "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": f"{r['name']} {named(r)}", "url": f"{SITE}{P}/{r['slug']}/"} for i, r in enumerate(live)]})]
big = max((r for r in live if r.get("capacity")), key=lambda r: r["capacity"], default=None)
biggest = f'''<details name="faq"><summary><h3>What is the biggest {TL1} in this list?</h3></summary><p>By daily capacity, {big["name"]} in {big["city"]}, {big["country"]}, with about {big["capacity"]:,} people a day.</p></details>
''' if big else ""
# a series or community with a series.json gets its own section: every event by country, and the questions people search for
series = ""
if SERIES:
    by, eu, name = {}, [r for r in live if region(r) == "europe"], SERIES["name"]
    for r in live: by.setdefault(r["country"], []).append(r)
    link = lambda r: f'<a href="{P}/{r["slug"]}/">{esc(r["name"])}</a>'
    listed = lambda t: "; ".join(f"{r['name']} ({r['city']}, {r['country']}, {span(r)}{'' if conf(r) else ', estimated'})" for r in live if r.get("topic") == t)
    qa = [(f"When is {name} {WIN_END.year}?", f"The calendar runs from {span(live[0], True)} ({live[0]['name']}, {live[0]['country']}) to {span(live[-1], True)} ({live[-1]['name']}, {live[-1]['country']}): {len(live)} events in {countries} countries. {n_conf} have announced their dates.")] + \
         [(q["q"].replace("{year}", str(WIN_END.year)), listed(q["topic"]) + "." if "topic" in q else q["a"]) for q in SERIES["qa"] if "a" in q or listed(q["topic"])] + \
         ([(f"Which {name} {NS} are in Europe in {WIN_END.year}?", f"{len(eu)} of the {len(live)}: " + ", ".join(f"{c} ({n})" for c, n in sorted(((c, len([r for r in v if r in eu])) for c, v in by.items()), key=lambda x: (-x[1], x[0])) if n) + ".")] if eu else [])
    hub_ld.append(ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in qa]}))
    series = f"""<section class="sec stack" id="countries"><div class="between"><h2>{esc(name)} by country</h2><span class="small muted">{countries} countries</span></div>
<div class="cols">{"".join(f'<div class="card" style="padding:20px;gap:8px"><h3>{W[v[0]["iso3"]].get("flag", "")} {esc(c)} <span class="muted" style="font-weight:400">{len(v)}</span></h3>' + "".join(f'<div class="small">{link(r)}<br><span class="muted">{span(r)}{"" if conf(r) else " · estimated"} · {esc(r["city"])}</span></div>' for r in v) + "</div>" for c, v in sorted(by.items(), key=lambda x: (-len(x[1]), x[0])))}</div></section>
<section class="sec line stack"><h2>{esc(name)} {WIN_END.year}: questions</h2><div class="faq">{"".join(f'<details name="faq"><summary><h3>{esc(q)}</h3></summary><p>{esc(a)}</p></details>' for q, a in qa)}</div>
<p class="small muted">{SERIES["source"]}</p></section>
"""
hub = HEAD.format(title=esc(title), desc=esc(desc), url=SITE + P + "/", ld="\n".join(hub_ld)) + f"""<main>
<section class="sec stack">
{crumbs(("CIV FM", "/"), ("Events", "/events/"), (CATEGORY["name"], CATEGORY["path"]), (CFG["name"], ""))}
<div class="banner art" style="--c:{CFG.get("color", f"var(--{CAT})")}">{SCENE}{ic(CFG["icon"], CFG.get("color", f"var(--{CAT})"), "ic lg")}
<div class="eyebrow">{esc(CATEGORY["name"])} · {first} to {last}</div>
<h1>{CFG.get("h1") or f"{T} around the world, {first} to {last}"}</h1></div>
<p class="lead">{len(live)} {"" if series else "major "}{NS} in {countries} countries, on one map and one calendar. {n_conf} have dates we found on the cited page; the rest are estimates and marked. Tap a dot, a bar or a card: all three are linked.</p>
<div class="grid" style="--n:3;max-width:720px"><div class="fact"><span class="num">{len(live)}</span><span class="small muted">{NS} listed</span></div><div class="fact"><span class="num">{n_conf}</span><span class="small muted">with confirmed dates</span></div><div class="fact"><span class="num">{countries}</span><span class="small muted">countries</span></div></div>
{('<div class="wrap scroll" id="fTopic"><button class="chip on" data-t="">All</button>' + ''.join(f'<button class="chip" data-t="{k}">{ic(t.get("icon", CFG["icon"]), t["color"])}{esc(t["name"])} <b>{sum(r["topic"] == k for r in live)}</b></button>' for k, t in TOPICS.items() if any(r["topic"] == k for r in live)) + '</div>') if TOPICS else ''}
<input class="search" id="fFind" style="width:100%;max-width:560px;height:48px;background:var(--bg);box-shadow:var(--lift);font-size:16px" type="search" placeholder="Find a {N}, city or country" aria-label="Find a {N}, city or country" aria-controls="cards">
<p class="small muted" id="fNone" role="status" hidden>No {N} matches. Try a city or country, or <button class="chip" id="fClear" type="button">Clear the filters</button></p>
<div class="wrap scroll" id="fRegion"><button class="chip on" data-r="">Everywhere</button>{''.join(f'<button class="chip" data-r="{k}">{n} <b>{sum(region(r) == k for r in live)}</b></button>' for k, n in REGIONS if any(region(r) == k for r in live))}</div>
<div class="wrap scroll" id="filters"><button class="chip on" data-m="0">Any month</button>{''.join(f'<button class="chip" data-m="{m + 1}">{MON[m]}</button>' for m in months)}</div>
<div class="stage">
<div id="map" class="map wide"></div>
<div class="tl">
  <div class="tl-top"><button id="tlPrev" aria-label="Previous {N}">‹</button><div class="tl-now"><b id="tlName">Drag the bar or press › to travel through the year</b><span id="tlWhen"></span></div><a id="tlOpen" class="btn" hidden>Open guide →</a><button id="tlNext" aria-label="Next {N}">›</button></div>
  <div class="tl-scroll" id="tlScroll"><div class="tl-in">
    <div class="tl-track"><div class="tl-months">{''.join(f'<span>{MON[m]}</span>' for m in months)}</div>{rows_html}<div class="now" style="left:{pos(TODAY):.2f}%"></div><div class="tl-cur" id="tlCur"></div></div>
    <input id="tl" type="range" min="0" max="{total - 1}" value="{(TODAY - WIN_START).days}" aria-label="Date in the next 12 months">
  </div></div>
</div>
</div>
<p class="cap muted">Six months show at a time: scroll the line sideways for the rest. Solid bars are confirmed dates, faded ones are estimates, the red line is today.</p>
</section>
<section class="sec soft stack"><div class="between"><h2>Every {N}</h2><div class="wrap" style="align-items:center"><span class="small muted" id="count"></span><button class="chip" id="fNear" type="button" aria-pressed="false" aria-controls="cards">Nearest first</button><button class="chip" id="fVisa" type="button" aria-controls="cards">Visa for your passport</button></div></div>
<div class="cards" id="cards">{cards}</div>
{('<h3>Cancelled or not announced yet</h3><ul class="prose">' + ''.join(f'<li>{f"""<a href="{P}/{x["slug"]}/">{esc(x["name"])}</a>""" if x.get("status") == "cancelled" or x in ended else esc(x["name"])} ({esc(x["city"])}, {esc(x["country"])}): {esc(f"the {named(x)} edition has ended, and the next dates are not in this guide yet" if x in ended else x.get("note") or x.get("status") or "")}</li>' for x in off if x.get("status") in ("cancelled", "uncertain") or x in ended) + '</ul>') if ended or any(x.get("status") in ("cancelled", "uncertain") for x in off) else ''}
</section>
{series}<section class="sec stack"><h2>{"About this list" if series else "Questions"}</h2>
<div class="faq">
{biggest}<details name="faq"><summary><h3>Which month has the most {NS}?</h3></summary><p>{(lambda m: f"{dt.date(2000, m[0], 1).strftime('%B')}, with {m[1]} of the {len(live)} {NS} starting that month.")(max(((mm, sum(r['_s'].month == mm for r in live)) for mm in range(1, 13)), key=lambda x: x[1]))}</p></details>
<details name="faq"><summary><h3>How reliable are the dates?</h3></summary><p>Confirmed dates were found on an official page or a named source, checked on {CHECKED.isoformat()}. Estimated dates were not found on an official page: they come from a listing or from past editions and may change. Each {N} page links to its source.</p></details>
</div></section>
</main>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/sun.js"></script><script src="/map.js"></script><script src="/events/visa.js" defer></script>
<script>
// the timeline, filters and cards get their data without waiting for the map, which may load late or not at all (no WebGL)
let pick = () => {{}}, closeCard = () => {{}}, ALL = [], map = null;
const data = fetch("data.json").then((r) => r.json()).then((a) => (ALL = a));
try {{ map = new maplibregl.Map({{ container: "map", style: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json", center: [10, 30], zoom: 1.5, attributionControl: false, cooperativeGestures: true }}); }}
catch (e) {{ document.getElementById("map").hidden = true; document.querySelector(".tl").style.position = "static"; }}
if (map) {{
map.on("style.load", () => map.setProjection({{ type: "globe" }}));
map.addControl(new maplibregl.AttributionControl({{ compact: true }}), "top-right");
map.on("load", async () => {{
  const all = await data;
  addSunShade(map, 0.16);
  map.addSource("f", {{ type: "geojson", data: {{ type: "FeatureCollection", features: all.map((f) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [f.lng, f.lat] }}, properties: f }})) }} }});
  map.addLayer({{ id: "f", type: "circle", source: "f", paint: {{ "circle-radius": ["case", ["==", ["get", "slug"], ""], 12, 6], "circle-color": ["get", "color"], "circle-opacity": .85, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 }} }});
  closeCard = civCard(map, "f", (slug) => civItem(all.find((f) => f.slug === slug), "{P}", {json.dumps(CFG["name"])}), (slug) => select(slug, "map")).close;
  pick = (slug, from) => {{
    const f = all.find((x) => x.slug === slug); if (!f) return;
    map.setPaintProperty("f", "circle-radius", ["case", ["==", ["get", "slug"], slug], 12, 6]);
    if (from !== "map") closeCard();
    if (from !== "map") map.easeTo({{ center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 2.6), duration: 700, padding: {{ bottom: 170 }} }});
  }};
}});
}}
// one selection drives the globe, the timeline and the cards
const tl = document.getElementById("tl"), DAY = 864e5, T0 = Date.parse("{WIN_START.isoformat()}");
const dayOf = (iso) => Math.round((Date.parse(iso) - T0) / DAY);
const cursor = (d) => (document.getElementById("tlCur").style.left = (d / {total}) * 100 + "%");
function select(slug, from) {{
  document.querySelectorAll(".on[data-s]").forEach((e) => e.classList.remove("on"));
  const bar = document.querySelector(`.gb[data-s="${{slug}}"]`), card = document.getElementById("f-" + slug), f = ALL.find((x) => x.slug === slug);
  bar && bar.classList.add("on"); card && card.classList.add("on");
  if (f) {{
    document.getElementById("tlName").textContent = f.name; document.getElementById("tlWhen").textContent = `${{f.when}} · ${{f.city}}, ${{f.country}}`;
    const o = document.getElementById("tlOpen"); o.hidden = false; o.href = "{P}/" + f.slug + "/";
    if (from !== "time") {{ tl.value = dayOf(f.start); cursor(+tl.value); }}
    const sc = document.getElementById("tlScroll"), x = (+tl.value / {total}) * sc.scrollWidth;
    if (x < sc.scrollLeft + 40 || x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollTo({{ left: x - sc.clientWidth / 3, behavior: "smooth" }});
  }}
  pick(slug, from);
}}
// moving the bar: the {N} on that date, else the next one to start
tl.addEventListener("input", () => {{
  const d = +tl.value; cursor(d);
  const V = ALL.filter(ok), on = V.filter((f) => dayOf(f.start) <= d && d <= dayOf(f.end));
  const f = on.sort((a, b) => (b.capacity || 0) - (a.capacity || 0))[0] || V.find((x) => dayOf(x.start) >= d) || V[V.length - 1];
  if (f && !document.querySelector(`.gb.on[data-s="${{f.slug}}"]`)) select(f.slug, "time");
}});
cursor(+tl.value);
const step = (n) => {{
  const V = ALL.filter(ok), cur = document.querySelector(".gb.on"), i = cur ? V.findIndex((f) => f.slug === cur.dataset.s) : (n > 0 ? -1 : 0);
  const f = V[Math.max(0, Math.min(V.length - 1, i + n))]; if (f) select(f.slug, "step");
}};
document.getElementById("tlPrev").onclick = () => step(-1); document.getElementById("tlNext").onclick = () => step(1);
document.querySelectorAll(".gb").forEach((b) => (b.onclick = () => select(b.dataset.s, "bar")));
document.querySelectorAll(".card").forEach((c) => (c.onclick = (e) => {{ if (!e.target.closest("a, .cal-box")) {{ select(c.dataset.s, "card"); document.getElementById("map").scrollIntoView({{ behavior: "smooth", block: "center" }}); }} }}));
// filters: region and month narrow the globe, the timeline and the cards together
// the search box matches name, city, country and type, ignoring case and accents
const F = {{ r: "", m: "0", t: "", q: "" }}, plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ok = (f) => (!F.r || f.region === F.r) && (F.m === "0" || String(f.month) === F.m) && (!F.t || f.topic === F.t) && (!F.q || plain([f.name, f.city, f.country, ...(f.genres || [])].join(" ")).includes(F.q));
function applyFilters() {{
  const vis = ALL.filter(ok), set = new Set(vis.map((f) => f.slug));
  document.querySelectorAll(".gb, .card").forEach((e) => (e.hidden = !set.has(e.dataset.s)));
  closeCard();
  if (map && map.getLayer("f")) map.setFilter("f", ["in", ["get", "slug"], ["literal", [...set]]]);
  document.getElementById("count").textContent = `${{vis.length}} {N}${{vis.length === 1 ? "" : "s"}} shown`;
  document.getElementById("fNone").hidden = vis.length > 0;
  keep();
  if (vis.length && map && map.getLayer("f")) {{
    const b = new maplibregl.LngLatBounds(); vis.forEach((f) => b.extend([f.lng, f.lat]));
    F.r || F.m !== "0" || F.t || F.q ? map.fitBounds(b, {{ padding: {{ top: 60, left: 60, right: 60, bottom: 200 }}, maxZoom: 4.5, duration: 800 }}) : map.easeTo({{ center: [10, 30], zoom: 1.5, duration: 800 }});
    const sc = document.getElementById("tlScroll"); sc.scrollTo({{ left: Math.max(0, (dayOf(vis[0].start) / {total}) * sc.scrollWidth - 40), behavior: "smooth" }});
  }}
}}
const bind = (sel, key, attr) => document.querySelectorAll(sel + " button").forEach((b) => (b.onclick = () => {{
  document.querySelectorAll(sel + " button").forEach((x) => x.classList.toggle("on", x === b)); F[key] = b.dataset[attr]; data.then(applyFilters);
}}));
bind("#fRegion", "r", "r"); bind("#filters", "m", "m"); bind("#fTopic", "t", "t");
let typing, Q = ""; document.getElementById("fFind").addEventListener("input", (e) => {{ clearTimeout(typing); typing = setTimeout(() => {{ Q = e.target.value.trim(); F.q = plain(Q); data.then(applyFilters); }}, 200); }});
// nothing matches: one tap puts back the full calendar
document.getElementById("fClear").onclick = () => {{
  clearTimeout(typing); Q = ""; Object.assign(F, {{ r: "", m: "0", t: "", q: "" }}); document.getElementById("fFind").value = "";
  ["#fRegion", "#filters", "#fTopic"].forEach((sel) => document.querySelectorAll(sel + " button").forEach((x, i) => x.classList.toggle("on", !i)));
  data.then(applyFilters);
}};
// the address keeps the search, the chips and the passport (#q=lisbon&r=europe&m=7&p=IND), so a filtered calendar can be shared or bookmarked
const L = globalThis.location, H = globalThis.history;
function keep() {{
  if (!L || !H) return;
  const p = new URLSearchParams(); if (Q) p.set("q", Q); if (F.t) p.set("t", F.t); if (F.r) p.set("r", F.r); if (F.m !== "0") p.set("m", F.m);
  const pass = new URLSearchParams(L.hash.slice(1)).get("p"); if (/^[A-Z]{{3}}$/.test(pass || "")) p.set("p", pass); // the passport chosen in events/visa.js stays
  const h = String(p) ? "#" + p : ""; if (h !== L.hash) H.replaceState(null, "", L.pathname + L.search + h);
}}
if (L && L.hash.length > 1) {{
  const p = new URLSearchParams(L.hash.slice(1));
  [["#fRegion", "r"], ["#filters", "m"], ["#fTopic", "t"]].forEach(([sel, key]) => {{
    const bs = [...document.querySelectorAll(sel + " button")], b = bs.find((x) => x.dataset[key] === p.get(key));
    if (b) {{ bs.forEach((x) => x.classList.toggle("on", x === b)); F[key] = b.dataset[key]; const c = b.parentNode; c.scrollLeft += b.getBoundingClientRect().left - c.getBoundingClientRect().left - 40; }}
  }});
  if (p.get("q")) {{ Q = p.get("q").trim(); F.q = plain(Q); document.getElementById("fFind").value = Q; }}
}}
// nearest first: the browser's location stays on this page; the cards sort by distance and say how far each one is
const km = (a, b, c, d) => {{ const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(Math.min(1, x))); }};
function nearest(lat, lng) {{ return ALL.map((f) => ({{ slug: f.slug, km: km(lat, lng, f.lat, f.lng) }})).sort((a, b) => a.km - b.km); }}
function away(k) {{ return k < 50 ? "Near you" : `About ${{(k < 1000 ? Math.round(k / 10) * 10 : Math.round(k / 100) * 100).toLocaleString("en")}} km away`; }}
let here = null, byDate = null;
const near = document.getElementById("fNear"), box = document.getElementById("cards");
function sortNear(on) {{
  byDate ??= [...box.children];
  const d = on ? new Map(nearest(here.lat, here.lng).map((x) => [x.slug, x.km])) : null;
  (on ? [...byDate].sort((a, b) => d.get(a.dataset.s) - d.get(b.dataset.s)) : byDate).forEach((c) => {{
    let t = c.querySelector(".km"); if (on && !t) t = c.appendChild(Object.assign(document.createElement("div"), {{ className: "cap muted km" }}));
    if (t) {{ t.hidden = !on; if (on) t.textContent = away(d.get(c.dataset.s)); }}
    box.appendChild(c);
  }});
  near.classList.toggle("on", on); near.setAttribute("aria-pressed", String(on)); near.textContent = "Nearest first";
}}
near.onclick = () => {{
  if (near.getAttribute("aria-pressed") === "true") return sortNear(false);
  if (here) return sortNear(true);
  const geo = globalThis.navigator && navigator.geolocation;
  if (!geo) return void (near.textContent = "Location not available");
  near.textContent = "Finding you…";
  geo.getCurrentPosition((p) => data.then(() => {{ here = {{ lat: p.coords.latitude, lng: p.coords.longitude }}; sortNear(true); }}),
    () => (near.textContent = "Location not shared: try again"), {{ timeout: 15000, maximumAge: 6e5 }});
}};
if (map) map.on("load", () => setTimeout(applyFilters, 600)); else data.then(applyFilters);
</script>
""" + FOOT.format(today=CHECKED.isoformat())
open(os.path.join(HERE, "index.html"), "w").write(hub)

open(os.path.join(HERE, "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    f"  <url><loc>{SITE}{P}/</loc><lastmod>{CHECKED}</lastmod></url>\n" +
    "".join(f"  <url><loc>{SITE}{P}/{r['slug']}/</loc><lastmod>{CHECKED}</lastmod></url>\n" for r in live + [x for x in off if x.get("status") == "cancelled"] + ended) + "</urlset>\n")
print(f"{PATH}: {len(live)} live ({n_conf} confirmed), {len(off)} outside the window or off, {countries} countries")

# Old addresses keep working: a page that points browsers and search engines at the new one.
def moved(old_dir, new_url):
    os.makedirs(old_dir, exist_ok=True)
    open(os.path.join(old_dir, "index.html"), "w").write(f'<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="{new_url}"><meta http-equiv="refresh" content="0;url={new_url}"><p><a href="{new_url}">This page moved to {new_url}</a></p></html>\n')
for r in live:   # an event that moved between sections keeps its old address
    if r.get("movedFrom"): moved(os.path.join(ROOT, r["movedFrom"], r["slug"]), f"{SITE}{P}/{r['slug']}/")
if CFG.get("movedFrom"):
    OLD = os.path.join(ROOT, CFG["movedFrom"])
    moved(OLD, SITE + P + "/")
    for r in live: moved(os.path.join(OLD, r["slug"]), f"{SITE}{P}/{r['slug']}/")
