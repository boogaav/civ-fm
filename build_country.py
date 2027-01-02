#!/usr/bin/env python3
"""A country section, map first, from the published API file:
  /vietnam/            everything on in the country: map, months, filters, weather, holidays, weekly things
  /vietnam/<month>/    what that month is like: weather, holidays, events
  /vietnam/<city>/     a city: today, this weekend, the next 30 days
  /vietnam/things-to-do/ and one page per thing, /vietnam/providers/ (local companies), from <country>/things.json and providers.json
  /vietnam/ask/ and /vietnam/offer/   only when the country has "offers": true in places.json: ask companies for offers, and the company's answer page (docs/REQUESTS.md; not indexed)
Event pages (/vietnam/<event>/) come from build_events.py. Registry: places.json. Weekly things: <country>/regular.json.
Also writes <country>/events.json and experiences.json (the whole section as data, for the map and for agents) and <country>/sitemap.xml.
Usage: python3 build_country.py   (after api/build_occurrences.mjs, before build_calendars.py; deterministic, uses the data date)"""
import collections, datetime as dt, html, json, math, os, re, shutil

ROOT = os.path.dirname(os.path.abspath(__file__)); SITE = "https://civ.fm"; API = "https://civfm-api.boogaav.workers.dev"; YEAR = 2027
read = lambda p: json.load(open(os.path.join(ROOT, p)))
data, tax, REG, CHROME = read("api/v1/occurrences.json"), read("api/v1/taxonomy.json"), read("places.json"), read("chrome.json")
CATS = {c["id"]: c for c in tax["categories"]}
ICON = {c["id"] + "/" + s["id"]: s["icon"] for c in tax["categories"] for s in c["subcategories"]}
COLOR = dict(re.findall(r"--(\w+):(#[0-9a-f]{6})", open(os.path.join(ROOT, "ds.css")).read()))   # the map needs the value, not the CSS name
TOPIC = {t["id"]: t for t in REG["topics"]}
esc = lambda s: html.escape(str(s if s is not None else ""), quote=True)
D = dt.date.fromisoformat
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
WD = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
on = lambda h: h.replace('href="/events/">', 'href="/events/" aria-current="page">')
ic = lambda name, c, cls="ic": f'<svg class="{cls}" style="--c:{c}" aria-hidden="true"><use href="/icons.svg#{name}"/></svg>'
def when(a, b):
    s, e = D(a), D(b)
    return f"{s.day} {s:%b}" if s == e else f"{s.day}–{e.day} {s:%b}" if (s.month, s.year) == (e.month, e.year) else f"{s.day} {s:%b} – {e.day} {e:%b}"
def every(days): return "Every day" if len(days) == 7 else f"{WD[days[0] - 1][:3]} to {WD[days[-1] - 1][:3]}" if len(days) > 2 and days == list(range(days[0], days[-1] + 1)) else ", ".join(WD[d - 1][:3] for d in days)
def join(xs): return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1] if xs else ""
def km(a, b, c, d):
    p = math.pi / 180; h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))

# One word per city and month, by a rule the page states: 200 mm of rain is wet, 34° is hot, under 100 mm is dry.
RULE = "Wet: 200 mm of rain or more in the month. Hot: usual daily high of 34° or more. Some rain: 100 to 199 mm. Dry: less."
deg = lambda x: math.floor(x + .5)   # shown and judged on the same rounded number
def sky(c, m):
    w = c["climate"]
    return "wet" if w["rain"][m] >= 200 else "hot" if deg(w["high"][m]) >= 34 else "some" if w["rain"][m] >= 100 else "dry"
SKY = {"wet": "Wet", "hot": "Hot", "some": "Some rain", "dry": "Dry"}

# The kinds of things to do: name, icon, colour
TYPES = {"day-trip": ("Day trips", "van", "sport"), "cruise": ("Cruises", "boat", "tech"), "show": ("Shows", "mask-happy", "arts"), "class": ("Classes", "student", "music"), "park": ("Theme parks", "balloon", "food"),
         "nature": ("Nature", "mountains", "green"), "culture": ("Culture", "castle-turret", "celebrations"), "food": ("Food", "fork-knife", "food"), "wellness": ("Wellness", "flower-lotus", "arts"), "water": ("Sea and water", "waves", "gatherings"), "adventure": ("Adventure", "parachute", "sport")}
TCOL = {k: "#5aa02c" if c == "green" else COLOR[c] for k, (_, _, c) in TYPES.items()}
def money(p): return "free" if not p["from"] else f"{p['from']:,.0f} {p['currency']}" if p["from"] == int(p["from"]) else f"{p['from']:,.2f} {p['currency']}"
def cost(p): return "Free" if not p["from"] else "From " + money(p)
def length(h): return None if not h else f"{h:g} hours" if h < 20 and h != 1 else "1 hour" if h == 1 else f"{round(h / 24) or 1} day{'s' if round(h / 24) > 1 else ''}"
def spans(ms):   # [11,12,1,2] -> November to February
    ms = sorted(set(ms))
    if len(ms) == 12: return "all year"
    runs = []
    for m in ms:
        if runs and m == runs[-1][1] + 1: runs[-1][1] = m
        else: runs.append([m, m])
    if len(runs) > 1 and runs[0][0] == 1 and runs[-1][1] == 12: runs[0][0] = runs.pop()[0]
    return join([MONTHS[a - 1] if a == b else f"{MONTHS[a - 1]} to {MONTHS[b - 1]}" for a, b in runs])

# Pages with a private link (index=False) load no analytics: it would record the address and what people type.
MAPJS = """<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/map.js"></script><script src="/place/country.js"></script><script src="/events/visa.js" defer></script>
<script src="/account.js" defer></script><script src="/track.js" defer></script>"""

def build(P):
    base, name, HERE = f"/{P['id']}/", P["name"], os.path.join(ROOT, P["id"])
    local = {r["slug"]: r for r in read(P["id"] + "/data.json")}
    regular = sorted(read(P["id"] + "/regular.json"), key=lambda r: (r["city"], r["name"]))
    cities = P["cities"]; spots = cities + P.get("spots", [])   # spots: places with things to do but no page
    def city_of(n, lat, lng):   # the city page an event belongs to: by name, else a place within 15 km
        return next((c["id"] for c in cities if c["name"] == n), None) or next((c["id"] for c in cities if km(lat, lng, c["lat"], c["lng"]) <= 15), "")
    ev = []
    for o in data["results"]:
        if o["place"]["country"] != P["cca2"] or o["status"] != "scheduled" or not o.get("page") or o["end"] < data["retrieved"]: continue
        x = local.get(o["slug"], {}); t = TOPIC.get(x.get("topic"), {})
        ev.append({"id": o["id"], "slug": o["slug"], "name": o["name"], **({"local": x["local"]} if x.get("local") else {}), "start": o["start"], "end": o["end"], "when": when(o["start"], o["end"]),
                   "city": o["place"]["name"], "page": o["page"], "lat": o["place"]["latitude"], "lng": o["place"]["longitude"], "category": o["category"], "kind": t.get("name") or CATS[o["category"]]["name"],
                   "icon": t.get("icon") or ICON[o["category"] + "/" + o["subcategory"]], "color": t.get("color") or COLOR[o["category"]], "confirmed": o["certainty"] == "confirmed",
                   **({"note": x["note"]} if x.get("note") else {}), **({"topic": x["topic"]} if x.get("topic") else {}), "in": "*" if o["place"]["name"] == "Nationwide" else city_of(o["place"]["name"], o["place"]["latitude"], o["place"]["longitude"])})
    # a past edition keeps its page (build_events.py) until the next dates are added; it has no live page in occurrences.json; the hub links it, so it is not orphaned
    kept = set(read(P["id"] + "/pages.json"))
    gone = sorted((o for o in data["results"] if o["place"]["country"] == P["cca2"] and o["status"] == "scheduled" and not o.get("page") and o["slug"] in kept), key=lambda o: (o["end"], o["name"]), reverse=True)
    have = lambda f: read(f"{P['id']}/{f}") if os.path.exists(os.path.join(HERE, f)) else []
    things, firms = sorted(have("things.json"), key=lambda x: ([c["name"] for c in spots].index(x["city"]), x["name"])), sorted(have("providers.json"), key=lambda x: (x["city"], x["name"]))
    for r in regular: r["in"] = city_of(r["city"], r["lat"], r["lng"])
    in_month = lambda e, m: D(e["start"]) <= (dt.date(YEAR + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1)) and D(e["end"]) >= dt.date(YEAR, m, 1)
    holidays = [e for e in ev if e.get("topic") == "holiday"]
    sure, n = sum(e["confirmed"] for e in ev), len(ev)
    places = len({e["city"] for e in ev} - {"Nationwide"})
    href = lambda e: e["page"].replace(SITE, "")
    brief = f"/country/{P['id']}/"

    # lists run by date; an exhibition that is on for months goes last, so it does not sit on top of every month
    long = lambda e: (D(e["end"]) - D(e["start"])).days > 30
    order = lambda rows, first=data["retrieved"]: sorted(rows, key=lambda e: (long(e), max(e["start"], first), e["end"], e["name"]))
    def row(e):
        where = "All of " + name if e["city"] == "Nationwide" else e["city"]
        return (f'<div class="li ev cal-box" data-s="{e["slug"]}" data-a="{e["start"]}" data-b="{e["end"]}" data-k="{e["category"]}"><time datetime="{e["start"]}">{e["when"]}</time>'
                f'<div><div class="t">{ic(e["icon"], e["color"])}<a href="{href(e)}">{esc(e["name"])}</a>{"" if e["confirmed"] else "<span class=\'tag est\'>Date estimated</span>"}{"<span class=\'tag\'>On for months</span>" if long(e) else ""}</div><div class="p">{esc(where)}{" · " + esc(e["local"]) if e.get("local") else ""}</div></div>'
                f'<button class="btn alt" data-event="{e["slug"]}" aria-label="Add {esc(e["name"])} to my calendar">Add to calendar</button><div class="cal-slot"></div><p class="cal-note" role="status"></p></div>')
    def weekly(r):
        t = TOPIC[r["topic"]]
        return (f'<div class="li wk" data-d="{"".join(map(str, r["days"]))}"><time>{every(r["days"])}</time><div><div class="t">{ic(t["icon"], t["color"])}{esc(r["name"])}</div>'
                f'<div class="p">{esc(r["city"])}{" · " + esc(r["time"]) if r.get("time") else ""}{". " + esc(r["note"]) if r.get("note") else ""}</div></div><a class="small muted" href="{esc(r["source"])}" rel="noopener nofollow">Source ↗</a></div>')
    chips = lambda rows: '<div class="wrap scroll" id="fKind"><button class="chip on" type="button" data-k="">All</button>' + "".join(
        f'<button class="chip" type="button" data-k="{k}">{ic(CATS[k]["icon"], f"var(--{k})")}{"Fairs and tech" if k == "tech" else CATS[k]["name"]} <b>{c}</b></button>' for k, c in collections.Counter(e["category"] for e in rows).most_common()) + "</div>"
    faqs = lambda qa: '<div class="faq">' + "".join(f"<details name='faq'><summary><h3>{esc(q)}</h3></summary><p>{esc(a)}</p></details>" for q, a in qa) + "</div>"
    themap = lambda scope: f'<div class="cmap"><div id="map" class="map wide" data-base="{base}" data-scope="{scope}" role="region" aria-label="Map of events"></div></div>'
    before = (f'<div class="card" style="padding:20px;gap:8px"><h3>Before you travel</h3><div id="myVisa" class="stack" style="--g:8px" data-brief="{brief}"><button class="btn alt" type="button">Check with your passport</button></div>'
              f'<div class="plain prose small golist"><a href="{brief}">Entry, safety, laws and money</a><a href="/plan/#{P["iso3"]}">Emergency numbers and risks</a><a href="/immigration/#{P["iso3"]}">Ways to live in {name}</a></div></div>')
    month_pills = lambda cur=None: '<div class="wrap">' + "".join(f'<a class="pill{" on" if i == cur else ""}" href="{base}{m.lower()}/">{m}</a>' for i, m in enumerate(MONTHS)) + "</div>"
    run = lambda e: re.sub(r"-\d{4}-\d\d$", "", e["slug"])   # the dates of a monthly series share this
    top3 = lambda rows: join(list({run(e): e["name"].split(",")[0] if run(e) != e["slug"] else e["name"] for e in rows}.values())[:3])
    city_pills = lambda cur=None: '<div class="wrap scroll">' + "".join(f'<a class="pill{" on" if c is cur else ""}" href="{base}{c["id"]}/">{ic("map-pin", "var(--ink)")}{c["name"]}</a>' for c in cities) + "</div>"
    sources = "; ".join(dict.fromkeys(f'<a href="{esc(c["climate"]["url"])}" rel="noopener nofollow">{c["name"]}</a>: {esc(c["climate"]["source"])}{" (" + esc(c["climate"]["station"]) + ")" if c["climate"].get("station") else ""}' for c in cities))
    def weather(month=None):   # the year as coloured squares, one row per city; on phones it scrolls sideways
        head = "".join(f'<th scope="col"{" class=cur" if i == month else ""}><a href="{base}{m.lower()}/">{m[:3]}</a></th>' for i, m in enumerate(MONTHS))
        body = "".join(f'<tr><th scope="row"><a href="{base}{c["id"]}/">{c["name"]}</a></th>' + "".join(f'<td class="{sky(c, i)}{" cur" if i == month else ""}" title="{c["name"]}, {MONTHS[i]}: {SKY[sky(c, i)].lower()}, high {deg(c["climate"]["high"][i])}°, {c["climate"]["rain"][i]} mm of rain on {c["climate"]["days"][i]} days"><b>{deg(c["climate"]["high"][i])}°</b><span>{SKY[sky(c, i)]}</span></td>' for i in range(12)) + "</tr>" for c in cities)
        return f'<div class="wx-box"><table class="wx"><caption class="cap muted">Usual daily high and rain. {RULE}</caption><thead><tr><td></td>{head}</tr></thead><tbody>{body}</tbody></table></div><p class="cap muted prose">Averages over many years, not a forecast. {sources}.</p>'
    def days_off(rows): return '<div class="list">' + "".join(f'<a class="li" href="{href(e)}"><time>{e["when"]}</time><div><div class="t">{esc(e["name"])}</div><div class="p">{esc(e.get("note", ""))}</div></div><span></span></a>' for e in rows) + "</div>"

    pages = []
    def page(path, title, desc, crumb, body, qa, rows, extra_ld=(), up=None, scripts="", index=True):
        assert len(title) <= 65, title
        url, trail = SITE + path, [("CIV FM", "/"), ("Events", "/events/"), (name, base)] + ([up] if up else []) + ([(crumb, path)] if crumb else [])
        ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": a, "item": SITE + b} for i, (a, b) in enumerate(trail)]},
              {"@context": "https://schema.org", "@type": "ItemList", "name": title, "numberOfItems": len(rows), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": e["name"], "url": e["page"]} for i, e in enumerate(rows)]} if rows else None,
              {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in qa]} if qa else None, *extra_ld]
        crumbs = '<nav class="crumbs" aria-label="Breadcrumb"><a href="/events/">Events</a><span>/</span>' + (f'<a href="{base}">{name}</a><span>/</span>{f"""<a href="{up[1]}">{up[0]}</a><span>/</span>""" if up else ""}<span aria-current="page">{esc(crumb)}</span>' if crumb else f'<span aria-current="page">{name}</span>') + "</nav>"
        out = os.path.join(ROOT, path.strip("/")); os.makedirs(out, exist_ok=True)
        open(os.path.join(out, "index.html"), "w").write(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc[:290])}">
{f'<link rel="canonical" href="{url}">' if index else '<meta name="robots" content="noindex">'}
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc[:290])}">
<meta property="og:url" content="{url}">
<link rel="alternate" type="application/json" href="{SITE}{base}events.json">
{'<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">' if index else ''}
{chr(10).join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False) + '</script>' for x in ld if x)}
{CHROME["head"]}
</head>
<body>
{on(CHROME["nav"])}
<main>
{body.replace("__CRUMBS__", crumbs)}
{f'<section class="sec stack"><h2>Questions</h2>{faqs(qa)}' if qa else '<section class="sec stack">'}
<p class="small muted prose">Dates checked {data["retrieved"]}. "Date estimated" means we did not find it on an official page. Missing something? <a href="/feedback/?kind=missing&amp;page={path}" rel="nofollow">Tell us</a>. For AI agents: <a href="{base}events.json">this section as data</a> · <a href="/agents/">connect</a></p></section>
</main>
{on(CHROME["foot"])}
{scripts if not index else MAPJS}
</body>
</html>
""")
        if index: pages.append(path)

    # ---- things to do and companies: shared parts ----
    todo = f"{base}things-to-do/"
    firm_of = lambda x: [f for f in firms if x["slug"] in f["does"]]
    facts = lambda x: " · ".join(filter(None, [length(x.get("hours")), (("from " if x["price"]["from"] else "") + money(x["price"])) if x.get("price") else None]))
    def thing(x):
        t = TYPES[x["type"]]
        return (f'<div class="li ev" data-s="{x["slug"]}" data-k="{x["type"]}" data-c="{city_id[x["city"]]}" data-d="{"".join(map(str, x.get("days") or []))}"><div><div class="t">{ic(t[1], TCOL[x["type"]])}<a href="{todo}{x["slug"]}/">{esc(x["name"])}</a></div>'
                f'<div class="p">{esc(x["city"])}{" · " + facts(x) if facts(x) else ""}</div><div class="p">{esc(x["note"])}</div></div></div>')
    type_pills = lambda xs: "".join(f'<a class="pill" href="{todo}#k={k}">{ic(TYPES[k][1], TCOL[k])}{TYPES[k][0]} <b>{n}</b></a>' for k, n in collections.Counter(x["type"] for x in xs).most_common())
    city_id = {c["name"]: c["id"] for c in spots}
    def far(x, c):
        d = km(x["lat"], x["lng"], c["lat"], c["lng"])
        return f"In or near {c['name']}; the exact place depends on the company" if x.get("area") else f"In {c['name']}" if d < 12 else f"About {round(d)} km from the centre of {c['name']} in a straight line; most people go from there"
    def firm(f, at=True):
        lic = f.get("licence"); ok = lic and lic.get("register")
        return (f'<div class="li firm" id="{f["slug"]}"><div><div class="t"><a href="{esc(f["website"])}" data-go="{f["slug"]}" rel="noopener nofollow">{esc(f["name"])} ↗</a>{"<span class=tag>Licence checked</span>" if ok else ""}</div>'
                f'<div class="p">{esc(f["city"])}{" · " + esc(", ".join(f["languages"])) if f.get("languages") else ""}</div><div class="p">{esc(f["note"])}</div>'
                + (f'<div class="wrap" style="margin-top:8px">{"".join(f"""<a class="pill" href="{todo}{x["slug"]}/">{esc(x["name"])}</a>""" for x in things if x["slug"] in f["does"])}</div>' if at else "")
                + (f'<div class="cap muted" style="margin-top:6px">Tour licence {esc(lic["number"])}, {"found in the <a href=" + chr(34) + "https://quanlyluhanh.vn" + chr(34) + " rel=" + chr(34) + "noopener nofollow" + chr(34) + ">public register</a>" if ok else "as stated on its own site; we could not find it in the public register"}</div>' if lic else "")
                + f'</div><a class="small muted" href="/feedback/?kind=company&amp;page={base}providers/{f["slug"]}" rel="nofollow">I run this company</a></div>')
    ask_pill = f'<a class="pill" href="{base}ask/" rel="nofollow">{ic("chats-circle", "var(--tech)")}Ask for offers</a>' if P.get("offers") else ""
    doors = f"""<div class="wrap scroll"><a class="pill" href="{base}">{ic("calendar-blank", "var(--celebrations)")}Events</a><a class="pill" href="{todo}">{ic("backpack", "var(--sport)")}Things to do</a><a class="pill" href="{base}providers/">{ic("users-three", "var(--gatherings)")}Local companies</a>{ask_pill}</div>""" if things else ""
    when_chips = f'<div class="wrap scroll" id="fWhen"><button class="chip" type="button" data-w="today">Today</button><button class="chip" type="button" data-w="weekend">This weekend</button><button class="chip" type="button" data-w="30">Next 30 days</button><button class="chip on" type="button" data-w="">All {YEAR}</button></div>'
    dates = '<div class="wrap" id="fDates"><label class="chip">From <input type="date" id="fFrom" aria-label="First day"></label><label class="chip">To <input type="date" id="fTo" aria-label="Last day"></label></div>'

    # ---- months: shared facts ----
    def at(m, *kinds): return [c["name"] for c in cities if sky(c, m) in kinds]
    def climate_line(m):
        parts = [f"{w} in {join(at(m, k))}" for k, w in (("dry", "dry"), ("some", "some rain"), ("hot", "hot, 34° or more,"), ("wet", "wet")) if at(m, k)]
        if len(at(m, "dry")) == len(cities): return f"{MONTHS[m]} is usually dry in all {len(cities)} places in this guide."
        return f"{MONTHS[m]} is usually " + "; ".join(parts) + "." if parts else ""
    best = [i for i in range(12) if len(at(i, "dry")) >= len(cities) - 1]
    tet = next((e for e in ev if e["slug"] == "tet"), None)

    # ---- hub ----
    per = [sum(in_month(e, i) for e in ev) for i in range(1, 13)]
    bars = '<div class="mbar" id="fMonth" role="group" aria-label="Month">' + "".join(f'<button type="button" data-m="{i + 1}" aria-pressed="false"><i style="height:{max(3, round(44 * c / max(per)))}px"></i><b>{c}</b>{MONTHS[i][:3]}</button>' for i, c in enumerate(per)) + "</div>"
    top = max(range(12), key=lambda i: per[i])
    lead = f"{n} dated events in {places} places, from temple festivals and lantern nights to races, concerts and trade fairs, plus {len(regular)} things on every week. {sure} dates were found on a page we cite."
    qa = [(f"When is the best time to visit {name}?", f"It depends on where you go: the north, the centre and the south have different rain seasons. {join([MONTHS[i] for i in best])} {'are' if len(best) > 1 else 'is'} dry, below 34° and under 100 mm of rain, in at least {len(cities) - 1} of the {len(cities)} cities here." if best else f"No month is dry everywhere: the north, the centre and the south have different rain seasons. Use the table to pick a city for your month.")]
    if tet: qa.append((f"When is Tet {YEAR}?", f"{tet['name']} {YEAR} is on {tet['when']} {YEAR}. {tet.get('note', '')}".strip()))
    if holidays: qa.append((f"What are the public holidays in {name} in {YEAR}?", "; ".join(f"{e['name']} ({e['when']})" for e in holidays) + "."))
    qa += [(f"Which month has the most events in {name}?", f"{MONTHS[top]}, with {per[top]} of the {n} listed events."),
           (f"What is on every week in {name}?", "; ".join(f"{r['name']} in {r['city']} ({every(r['days']).lower() if len(r['days']) == 7 else every(r['days'])})" for r in regular[:8]) + ".")]
    runs = collections.defaultdict(list)   # monthly things: one answer with every date
    for e in ev: runs[run(e)].append(e)
    series = [(f"When is {v[0]['name'].split(',')[0]} in {YEAR}?", "On " + join([e["when"] for e in v]) + f" {YEAR}.", v[0]["in"]) for v in runs.values() if len(v) > 2]
    qa += [x[:2] for x in series]
    page(base, next(t for t in (f"{name} events {YEAR}: map of festivals, holidays and sport", f"{name} events {YEAR}: map and calendar") if len(t) <= 62), f"What is on in {name} in {YEAR}: {lead}", "", f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>What’s on in {name}</h1>
<p class="lead">{lead}</p>
{doors}
{city_pills()}
</section>
<section class="sec tight"><div class="cview">
{themap("")}
<div class="stack" style="--g:12px">{when_chips}
{bars}
{dates}
{chips(ev)}
<div class="between" style="flex-direction:row;align-items:center"><p class="small muted" id="count" role="status">{n} events in {YEAR}</p><button class="chip" type="button" id="fClear" hidden>Show all</button></div>
<div class="list clist" id="events">{"".join(map(row, order(ev)))}</div></div>
</div></section>
{f'<section class="sec stack"><div class="between"><h2>Things to do on any day</h2><a class="small muted" href="{todo}">All {len(things)}</a></div><div class="wrap">{type_pills(things)}</div></section>' if things else ""}
<section class="sec soft stack"><h2>Is it a good time to go?</h2>{weather()}</section>
{f'<section class="sec stack"><h2>Days when {name} closes</h2><p class="small muted">Banks and offices shut on public holidays, and trains, flights and beach towns fill up.</p>{days_off(holidays)}</section>' if holidays else ""}
<section class="sec soft stack"><h2>On every week</h2><div class="list">{"".join(map(weekly, regular))}</div></section>
{f'<section class="sec stack"><h2>Recently ended</h2><p class="small muted">The next dates are not in this guide yet.</p><div class="list">' + "".join(f'<a class="li" href="{base}{o["slug"]}/"><time datetime="{o["end"]}">{when(o["start"], o["end"])}</time><div><div class="t">{esc(o["name"])}</div><div class="p">{esc("All of " + name if o["place"]["name"] == "Nationwide" else o["place"]["name"])}</div></div><span></span></a>' for o in gone) + "</div></section>" if gone else ""}
<section class="sec stack"><div class="side"><div class="stack"><h2>Month by month</h2>{month_pills()}</div>{before}</div></section>""", qa, ev)

    # ---- months ----
    for i, M in enumerate(MONTHS):
        rows, off = order([e for e in ev if in_month(e, i + 1)], f"{YEAR}-{i + 1:02d}-01"), [e for e in holidays if in_month(e, i + 1)]
        good = at(i, "dry")
        lead = climate_line(i) + (f" {len(rows)} events are listed for {M} {YEAR}" + (f", including {top3(rows)}." if rows else ".") if rows else f" No events are listed for {M} {YEAR} yet.")
        tiles = "".join(f'<a class="tile {sky(c, i)}" href="{base}{c["id"]}/"><span class="small muted">{c["name"]}</span><span class="num">{deg(c["climate"]["high"][i])}° <span class="muted" style="font-weight:400">/ {deg(c["climate"]["low"][i])}°</span></span><span class="small">{SKY[sky(c, i)]}</span><span class="cap muted">{c["climate"]["rain"][i]} mm on {c["climate"]["days"][i]} days</span></a>' for c in cities)
        qa = [(f"Is {M} a good time to visit {name}?", climate_line(i) + (f" For the least rain and heat, choose {join(good)}." if good else " No city in this guide is both dry and below 34° then.") + (f" Public holidays that month: {join([e['name'] for e in off])}." if off else "")),
              (f"What is the weather like in {name} in {M}?", "; ".join(f"{c['name']}: {deg(c['climate']['low'][i])} to {deg(c['climate']['high'][i])}°C, {c['climate']['rain'][i]} mm of rain on {c['climate']['days'][i]} days" for c in cities) + ". These are averages over many years."),
              (f"What is on in {name} in {M} {YEAR}?", ("; ".join(f"{e['name']} ({e['when']}, {e['city'] if e['city'] != 'Nationwide' else 'nationwide'})" for e in rows[:8]) + ".") if rows else f"We have not found dated events for {M} {YEAR} yet. Weekly markets and shows run all year.")]
        prev, nxt = MONTHS[i - 1], MONTHS[(i + 1) % 12]
        page(f"{base}{M.lower()}/", f"{name} in {M} {YEAR}: weather, events and holidays", lead, M, f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>{name} in {M}</h1>
<p class="lead">{esc(lead)}</p>
<div class="grid wxt" style="--n:{min(6, len(cities))};--g:12px">{tiles}</div>
<p class="cap muted">Usual high and low, and rain, in {M}. Averages over many years, not a forecast.</p>
</section>
{f'<section class="sec tight"><div class="cview">{themap(f"m={i + 1}")}<div class="stack" style="--g:12px"><h2>Events in {M} {YEAR}</h2>{chips(rows)}<div class="list clist" id="events">{"".join(map(row, rows))}</div></div></div></section>' if rows else ""}
{f'<section class="sec stack"><h2>Public holidays</h2>{days_off(off)}</section>' if off else ""}
<section class="sec soft stack"><h2>Compare with the rest of the year</h2>{weather(i)}<div class="between" style="flex-direction:row"><a class="btn alt" href="{base}{prev.lower()}/">← {prev}</a><a class="btn alt" href="{base}{nxt.lower()}/">{nxt} →</a></div></section>
<section class="sec stack"><div class="side"><div class="stack"><h2>By city</h2>{city_pills()}<a class="small muted" href="{base}">All of {name}</a></div>{before}</div></section>""", qa, rows)

    # ---- cities ----
    years = {}
    for c in cities:
        rows, reg, w = order([e for e in ev if e["in"] in (c["id"], "*")]), [r for r in regular if r["in"] == c["id"]], c["climate"]
        own = [e for e in rows if e["in"] == c["id"]]
        do = [x for x in things if x["city"] == c["name"]]
        dry = [MONTHS[i] for i in range(12) if sky(c, i) == "dry"]; wet = [MONTHS[i] for i in range(12) if sky(c, i) == "wet"]
        lead = f"{len(own)} dated events in {c['name']} in {YEAR}" + (f", including {top3(own)}" if own else "") + (f", and {len(reg)} thing{'s' if len(reg) != 1 else ''} on every week" if reg else "") + "."
        wkd = [r for r in reg if set(r["days"]) & {5, 6, 7}]
        say = lambda r: f"{r['name']} ({every(r['days'])}{', ' + r['time'] if r.get('time') else ''})"
        qa = [(f"What is on in {c['name']} this weekend?", (("Regular on Friday, Saturday or Sunday: " + "; ".join(map(say, wkd)) + ". ") if wkd else "") + "Choose “This weekend” above for the dated events of the coming weekend."),
              (f"When is the best time to visit {c['name']}?", (f"{join(dry)} {'are' if len(dry) > 1 else 'is'} the driest: under 100 mm of rain and a usual high below 34°." if dry else "No month is both dry and below 34°.") + (f" {join(wet)} {'are' if len(wet) > 1 else 'is'} wet, with 200 mm or more." if wet else "")),
              (f"What events are in {c['name']} in {YEAR}?", ("; ".join(f"{e['name']} ({e['when']})" for e in own[:8]) + ".") if own else "We have not found dated events yet.")]
        qa += [x[:2] for x in series if x[2] == c["id"]]
        top = max(w["rain"])
        year = '<div class="cyear">' + "".join(f'<a class="{sky(c, i)}" href="{base}{m.lower()}/"><b>{deg(w["high"][i])}°</b><i style="height:{max(3, round(64 * w["rain"][i] / top))}px"></i><span>{m[:3]}</span><small>{w["rain"][i]} mm</small></a>' for i, m in enumerate(MONTHS)) + "</div>"
        years[c["id"]] = year
        page(f"{base}{c['id']}/", next(t for t in (f"{c['name']} events {YEAR}: this weekend, this month, all year", f"{c['name']} events {YEAR}: this weekend and all year") if len(t) <= 62), f"What is on in {c['name']}, {name}: {lead}", c["name"], f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>What’s on in {c['name']} <span class="muted" style="font-weight:400">{c['local'] if c['local'] != c['name'] else ''}</span></h1>
<p class="lead">{esc(lead)}</p>
{when_chips}
</section>
<section class="sec tight"><div class="cview">
{themap(f"c={c['id']}")}
<div class="stack" style="--g:12px">{chips(rows) if len({e["category"] for e in rows}) > 1 else ""}<p class="small muted" id="count" role="status">{len(rows)} events in {YEAR}, with national holidays</p>
<div class="list clist" id="events">{"".join(map(row, rows))}</div>
{f'<h2 id="weekly">On every week</h2><div class="list" id="regular">{"".join(map(weekly, reg))}</div>' if reg else ""}</div>
</div></section>
{f'<section class="sec stack"><div class="between"><h2>Things to do in {c["name"]}</h2><a class="small muted" href="{todo}#c={c["id"]}">On the map</a></div><div class="list clist one">{"".join(map(thing, do))}</div></section>' if do else ""}
<section class="sec soft stack"><h2>When to go</h2>{year}<p class="cap muted prose">Usual daily high and rain in the month. {RULE} <a href="{esc(w['url'])}" rel="noopener nofollow">{esc(w['source'])}</a>{f" ({esc(w['station'])})" if w.get('station') else ""}.</p></section>
<section class="sec stack"><div class="side"><div class="stack"><h2>Other cities</h2>{city_pills(c)}<h2>Month by month</h2>{month_pills()}</div>{before}</div></section>""", qa, rows)

    # ---- things to do, companies, ask, offer ----
    if things:
        shutil.rmtree(os.path.join(HERE, "things-to-do"), ignore_errors=True)   # a renamed or dropped thing leaves no page behind
        assert all(x["type"] in TYPES and x["city"] in city_id for x in things) and len({x["slug"] for x in things}) == len(things)
        assert all(d in {x["slug"] for x in things} for f in firms for d in f["does"]), "a company names an unknown thing"
        for x in things: x["page"] = f"{SITE}{todo}{x['slug']}/"
        lead = f"{len(things)} things to do in {len({x['city'] for x in things})} places, with prices, opening days and where to book. Add your dates to see the events on at the same time."
        tchips = '<div class="wrap scroll" id="fKind"><button class="chip on" type="button" data-k="">All</button>' + "".join(f'<button class="chip" type="button" data-k="{k}">{ic(TYPES[k][1], TCOL[k])}{TYPES[k][0]} <b>{n}</b></button>' for k, n in collections.Counter(x["type"] for x in things).most_common()) + "</div>"
        pick = '<label class="chip">Where <select id="fCity" aria-label="City"><option value="">Anywhere</option>' + "".join(f'<option value="{c["id"]}">{c["name"]}</option>' for c in spots if any(x["city"] == c["name"] for x in things)) + "</select></label>"
        qa = [(f"What can you do in {name}?", "By kind: " + "; ".join(f"{TYPES[k][0].lower()} ({', '.join(x['name'] for x in things if x['type'] == k)[:160].rsplit(',', 1)[0]})" for k, _ in collections.Counter(x["type"] for x in things).most_common(5)) + "."),
              ("Does CIV FM sell tickets?", "No. Each page links to the official booking page where there is one. Otherwise we link to local companies. You book and pay with them directly."),
              ("How do you choose the companies?", "They run these things themselves or as a local operator, and have their own website. Where a tour licence is needed, we look for its number in Vietnam's public register. Nobody pays to be listed.")]
        page(todo, f"Things to do in {name}: prices, times and where to book", lead, "Things to do", f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>Things to do in {name}</h1>
<p class="lead">{lead}</p>
{doors}
</section>
<section class="sec tight"><div class="cview">
<div class="cmap"><div id="map" class="map wide" data-base="{base}" data-scope="" data-kind="things" role="region" aria-label="Map of things to do"></div></div>
<div class="stack" style="--g:12px"><div class="wrap">{pick}{dates}</div>
{tchips}
<div class="between" style="flex-direction:row;align-items:center"><p class="small muted" id="count" role="status">{len(things)} things to do</p><button class="chip" type="button" id="fClear" hidden>Show all</button></div>
<div id="also" class="stack" style="--g:8px" hidden></div>
<div class="list clist one" id="events">{"".join(map(thing, things))}</div></div>
</div></section>""", qa, things)

        for x in things:
            c = next(c for c in spots if c["id"] == city_id[x["city"]]); t = TYPES[x["type"]]; by = firm_of(x); p = x.get("price")
            near = sorted((y for y in things if y is not x), key=lambda y: km(x["lat"], x["lng"], y["lat"], y["lng"]))[:4]
            soon = order([e for e in ev if e["in"] == c["id"] and not long(e)])[:4]
            opens = " · ".join(filter(None, [every(x["days"]) if x.get("days") else None, x.get("open")]))
            fact = lambda k, v: f'<div><dt class="small muted">{k}</dt><dd>{v}</dd></div>' if v else ""
            lead = x["note"] + (f" {cost(p)} ({p['what']})." if p else "")
            when_ = f"Best from {spans(x['months'])}, according to the page we cite." if x.get("months") and len(set(x["months"])) < 12 else ""
            qa = ([(f"How much is {x['name']}?", f"{cost(p)}: {p['what']}. Checked {data['retrieved']}; prices change, so look at the official page before you go.")] if p else []) + [
                (f"When is {x['name']} open?", f"{every(x['days']) if x.get('days') else 'Days are not stated on the page we read'}{', ' + x['open'] if x.get('open') else ''}." + (" " + when_ if when_ else ""))] * bool(opens or when_) + [
                (f"Where is {x['name']}?", f"{far(x, c)}.")]
            ld = {"@context": "https://schema.org", "@type": "TouristAttraction", "name": x["name"], **({"alternateName": x["local"]} if x.get("local") else {}), "description": x["note"], "url": x["page"], **({"sameAs": x["website"]} if x.get("website") else {}),
                  "geo": {"@type": "GeoCoordinates", "latitude": x["lat"], "longitude": x["lng"]}, "address": {"@type": "PostalAddress", "addressLocality": x["city"], "addressCountry": P["cca2"]}}
            # the main button leaves for the place that takes the booking; track.js counts data-go links as "go_out"
            out = lambda url, who, text: f'<a class="btn" href="{esc(url)}" data-go="{who}" rel="noopener nofollow">{text} ↗</a>'
            go = (out(x["book"], x["slug"], "Official booking") if x.get("book") else out(x["website"], x["slug"], "Official site") if x.get("website")
                  else out(by[0].get("booking") or by[0]["website"], by[0]["slug"], f"Go to {esc(by[0]['name'])}") if len(by) == 1 else '<a class="btn" href="#companies">Choose a company</a>' if by else "")
            title = next(a for a in (f"{x['name']}, {x['city']}: price, hours and how to book", f"{x['name']}: price, hours and how to book", f"{x['name']}: price and hours", x["name"]) if len(a) <= 62)
            page(f"{todo}{x['slug']}/", title, f"{x['name']} in {x['city']}, {name}. {lead}", x["name"], f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<div class="eyebrow">{ic(t[1], TCOL[x["type"]])}{t[0]} · {esc(x["city"])}</div>
<h1>{esc(x["name"])} <span class="muted" style="font-weight:400">{esc(x["local"]) if x.get("local") and x["local"] != x["name"] else ""}</span></h1>
<p class="lead">{esc(x["note"])}</p>
<div class="wrap">{go}{f'<a class="btn alt" href="{base}ask/?x={x["slug"]}" rel="nofollow">Ask local companies</a>' if P.get("offers") else ""}</div>
</section>
<section class="sec tight"><div class="cview"><div class="cmap"><div id="map" class="map wide" data-base="{base}" data-scope="x={x["slug"]}" data-kind="things" role="region" aria-label="Map"></div></div>
<div class="stack"><dl class="facts2">{fact("Price", f"{cost(p)}<br><span class='small muted'>{esc(p['what'])}</span>" if p else "See the official page")}{fact("Time needed", length(x.get("hours")))}{fact("Open", opens)}{fact("Best months", spans(x["months"]) if x.get("months") else None)}</dl>
<p class="cap muted">Checked {data["retrieved"]}: <a href="{esc(x["source"])}" rel="noopener nofollow">source ↗</a>{f' · <a href="{esc(p["source"])}" rel="noopener nofollow">price from {p["source"].split("/")[2].removeprefix("www.")} ↗</a>' if p else ""}</p>
{f'<h2 id="companies">Companies that run it</h2><div class="list">{"".join(firm(f, False) for f in by)}</div>' if by else ""}
<h2>Close by</h2><div class="list clist one">{"".join(map(thing, near))}</div></div></div></section>
{f'<section class="sec soft stack"><h2>Weather in {c["name"]}</h2>{years[c["id"]]}<p class="cap muted prose">Usual daily high and rain in the month. {RULE}</p></section>' if c["id"] in years else ""}
{f'<section class="sec stack"><div class="between"><h2>Also on in {c["name"]}</h2><a class="small muted" href="{base}{c["id"]}/">All events</a></div><div class="list clist">{"".join(map(row, soon))}</div></section>' if soon else ""}""", qa, [], (ld,), up=("Things to do", todo))

        checked = sum(bool((f.get("licence") or {}).get("register")) for f in firms)
        page(f"{base}providers/", f"Local tour companies in {name}, licences checked", f"{len(firms)} local companies that run tours, classes and trips in {name}, each with its own website. {checked} tour licences found in the public register.", "Local companies", f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>Local companies in {name}</h1>
<p class="lead">{len(firms)} companies with their own website. For {checked} we found the tour licence in Vietnam’s public register. Nobody pays to be here.</p>
{doors}
</section>
<section class="sec tight stack">{"".join(f'<h2>{c["name"]}</h2><div class="list">{"".join(firm(f) for f in firms if f["city"] == c["name"])}</div>' for c in spots if any(f["city"] == c["name"] for f in firms))}</section>""",
             [("Is a listing a recommendation?", "No. It means the company exists, has its own site and says it runs these trips. We have not travelled with them."),
              (f"What does “licence checked” mean?", f"Companies that sell package tours to foreign visitors in {name} need a licence. We looked the number up in the public register at quanlyluhanh.vn on {data['retrieved']}. Cooking schools, theatres and parks do not need one."),
              ("How do I add or correct my company?", "Press “I run this company” or write to us from the Contact page. It is free.")], [])

        for d in ("ask", "offer"): shutil.rmtree(os.path.join(HERE, d), ignore_errors=True)
        if P.get("offers"):
          page(f"{base}ask/", f"Ask local companies in {name} for an offer", f"Say what you want to do in {name} and get offers from local companies.", "Ask for offers", f"""<section class="sec stack" style="max-width:800px;margin:0 auto" id="ask" data-base="{base}">
__CRUMBS__
<h1>Ask for offers</h1>
<p class="lead">Say what you want. Local companies answer, you choose.</p>
<form class="fb" id="askForm">
<label for="a-x">What would you like to do?</label><select id="a-x" name="experience"><option value="">Something else</option>{"".join(f'<optgroup label="{c["name"]}">' + "".join(f'<option value="{x["slug"]}">{esc(x["name"])}</option>' for x in things if x["city"] == c["name"]) + "</optgroup>" for c in spots if any(x["city"] == c["name"] for x in things))}</select>
<div id="a-other"><label for="a-w">Describe it</label><input id="a-w" name="what" maxlength="200" placeholder="A cooking class with a market visit"><label for="a-c">City</label><select id="a-c" name="city">{"".join(f'<option>{c["name"]}</option>' for c in spots)}</select></div>
<div class="two"><div><label for="a-d">Date</label><input id="a-d" name="date" type="date" required></div><div><label for="a-p">People</label><input id="a-p" name="people" type="number" min="1" max="50" value="2" required></div></div>
<label for="a-n">Anything they should know? <span class="muted">(optional)</span></label><textarea id="a-n" name="needs" rows="3" maxlength="500" placeholder="One vegetarian, two children, pick-up in the old town"></textarea>
<div class="two"><div><label for="a-l">Language <span class="muted">(optional)</span></label><input id="a-l" name="language" maxlength="60" placeholder="English"></div><div><label for="a-b">Budget <span class="muted">(optional)</span></label><input id="a-b" name="budget" maxlength="60" placeholder="$30 a person"></div></div>
<input class="fb-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<div class="acts"><button class="btn">Ask for offers</button><span class="small" id="a-s" role="status"></span></div>
<p class="cap muted">This is a trial: a person passes your request on, so answers can take a day or two, and some companies may not answer. Nothing is booked or paid here. Please leave out names, passport and card details. Requests are deleted 30 days after your date.</p></form>
<div id="askView" class="stack" hidden></div></section>""", [], [], scripts='<script src="/place/ask.js" defer></script>', index=False)
          page(f"{base}offer/", "Answer a request", "For companies: read a traveller's request and answer it.", "Answer a request", f"""<section class="sec stack" style="max-width:800px;margin:0 auto" id="offer" data-base="{base}">
__CRUMBS__
<h1>A traveller is asking <span class="muted" style="font-weight:400">Khách đang hỏi</span></h1>
<div id="offerView" class="stack"><p class="lead" role="status">Loading… / Đang tải…</p></div></section>""", [], [], scripts='<script src="/place/ask.js" defer></script>', index=False)
        json.dump({"country": name, "iso3": P["iso3"], "checked": data["retrieved"], "bounds": P["bounds"], "about": f"Things to do on most days in {name} and the local companies that run them. Prices are the lowest we read, with the page they came from. licence.register true means the number was found in the public register.",
                   "types": {k: v[0] for k, v in TYPES.items()}, "cities": [{"id": c["id"], "name": c["name"], "lat": c["lat"], "lng": c["lng"]} for c in spots],
                   "experiences": [{**x, "in": city_id[x["city"]], "icon": TYPES[x["type"]][1], "color": TCOL[x["type"]]} for x in things], "providers": firms}, open(os.path.join(HERE, "experiences.json"), "w"), ensure_ascii=False, separators=(",", ":"))

    clash = {p.strip("/").split("/")[-1] for p in pages} & set(read(P["id"] + "/pages.json"))
    assert not clash, f"an event uses the address of a month or city: {clash}"
    json.dump({"country": name, "iso3": P["iso3"], "checked": data["retrieved"], "bounds": P["bounds"], "about": f"Dated events, weekly things and monthly weather averages in {name}. 'in' is the city page an event belongs to, * means nationwide. Each event page cites its source.",
               "cities": [{"id": c["id"], "name": c["name"], "local": c["local"], "lat": c["lat"], "lng": c["lng"], "page": f"{SITE}{base}{c['id']}/", "climate": c["climate"], "verdict": [sky(c, i) for i in range(12)]} for c in cities],
               "events": ev, "regular": [{**r, "icon": TOPIC[r["topic"]]["icon"], "color": TOPIC[r["topic"]]["color"]} for r in regular]}, open(os.path.join(HERE, "events.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    open(os.path.join(HERE, "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{data['retrieved']}</lastmod></url>\n" for p in pages + [f"{base}{s}/" for s in read(P["id"] + "/pages.json")]) + "</urlset>\n")
    print(f"{P['id']}: {n} events ({sure} confirmed) in {places} places, {len(regular)} weekly, {len(things)} things to do, {len(firms)} companies, {len(pages)} pages")

for P in REG["countries"]:
    if os.path.exists(os.path.join(ROOT, P["id"], "data.json")): build(P)
