#!/usr/bin/env python3
"""A country section, map first, from the published API file:
  /vietnam/            everything on in the country: map, months, filters, weather, holidays, weekly things
  /vietnam/<month>/    what that month is like: weather, holidays, events
  /vietnam/<city>/     a city: today, this weekend, the next 30 days
Event pages (/vietnam/<event>/) come from build_events.py. Registry: places.json. Weekly things: <country>/regular.json.
Also writes <country>/events.json (the whole section as one file, for the map and for agents) and <country>/sitemap.xml.
Usage: python3 build_country.py   (after api/build_occurrences.mjs, before build_calendars.py; deterministic, uses the data date)"""
import collections, datetime as dt, html, json, math, os, re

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
def every(days): return "Every day" if len(days) == 7 else ", ".join(WD[d - 1][:3] for d in days)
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

def build(P):
    base, name, HERE = f"/{P['id']}/", P["name"], os.path.join(ROOT, P["id"])
    local = {r["slug"]: r for r in read(P["id"] + "/data.json")}
    regular = sorted(read(P["id"] + "/regular.json"), key=lambda r: (r["city"], r["name"]))
    cities = P["cities"]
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
    def page(path, title, desc, crumb, body, qa, rows, extra_ld=()):
        assert len(title) <= 65, title
        url, trail = SITE + path, [("CIV FM", "/"), ("Events", "/events/"), (name, base)] + ([(crumb, path)] if crumb else [])
        ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": a, "item": SITE + b} for i, (a, b) in enumerate(trail)]},
              {"@context": "https://schema.org", "@type": "ItemList", "name": title, "numberOfItems": len(rows), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": e["name"], "url": e["page"]} for i, e in enumerate(rows)]},
              {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in qa]}, *extra_ld]
        crumbs = '<nav class="crumbs" aria-label="Breadcrumb"><a href="/events/">Events</a><span>/</span>' + (f'<a href="{base}">{name}</a><span>/</span><span aria-current="page">{esc(crumb)}</span>' if crumb else f'<span aria-current="page">{name}</span>') + "</nav>"
        out = os.path.join(ROOT, path.strip("/")); os.makedirs(out, exist_ok=True)
        open(os.path.join(out, "index.html"), "w").write(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc[:290])}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc[:290])}">
<meta property="og:url" content="{url}">
<link rel="alternate" type="application/json" href="{SITE}{base}events.json">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
{chr(10).join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False) + '</script>' for x in ld)}
{CHROME["head"]}
</head>
<body>
{on(CHROME["nav"])}
<main>
{body.replace("__CRUMBS__", crumbs)}
<section class="sec stack"><h2>Questions</h2>{faqs(qa)}
<p class="small muted prose">Dates checked {data["retrieved"]}. "Date estimated" means we did not find it on an official page. Missing something? <a href="/feedback/?kind=missing&amp;page={path}" rel="nofollow">Tell us</a>. For AI agents: <a href="{base}events.json">this section as data</a> · <a href="/agents/">connect</a></p></section>
</main>
{on(CHROME["foot"])}
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/map.js"></script><script src="/place/country.js"></script><script src="/events/visa.js" defer></script>
<script src="/account.js" defer></script><script src="/track.js" defer></script>
</body>
</html>
""")
        pages.append(path)

    # ---- months: shared facts ----
    def at(m, *kinds): return [c["name"] for c in cities if sky(c, m) in kinds]
    def climate_line(m):
        parts = [f"{w} in {join(at(m, k))}" for k, w in (("dry", "dry"), ("some", "some rain"), ("hot", "hot, 34° or more,"), ("wet", "wet")) if at(m, k)]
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
{city_pills()}
</section>
<section class="sec tight"><div class="cview">
{themap("")}
<div class="stack" style="--g:12px">{bars}
{chips(ev)}
<div class="between" style="flex-direction:row;align-items:center"><p class="small muted" id="count" role="status">{n} events in {YEAR}</p><button class="chip" type="button" id="fClear" hidden>Show all</button></div>
<div class="list clist" id="events">{"".join(map(row, order(ev)))}</div></div>
</div></section>
<section class="sec soft stack"><h2>Is it a good time to go?</h2>{weather()}</section>
{f'<section class="sec stack"><h2>Days when {name} closes</h2><p class="small muted">Banks and offices shut on public holidays, and trains, flights and beach towns fill up.</p>{days_off(holidays)}</section>' if holidays else ""}
<section class="sec soft stack"><h2>On every week</h2><div class="list">{"".join(map(weekly, regular))}</div></section>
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
<div class="grid wxt" style="--n:{len(cities)};--g:12px">{tiles}</div>
<p class="cap muted">Usual high and low, and rain, in {M}. Averages over many years, not a forecast.</p>
</section>
{f'<section class="sec tight"><div class="cview">{themap(f"m={i + 1}")}<div class="stack" style="--g:12px"><h2>Events in {M} {YEAR}</h2>{chips(rows)}<div class="list clist" id="events">{"".join(map(row, rows))}</div></div></div></section>' if rows else ""}
{f'<section class="sec stack"><h2>Public holidays</h2>{days_off(off)}</section>' if off else ""}
<section class="sec soft stack"><h2>Compare with the rest of the year</h2>{weather(i)}<div class="between" style="flex-direction:row"><a class="btn alt" href="{base}{prev.lower()}/">← {prev}</a><a class="btn alt" href="{base}{nxt.lower()}/">{nxt} →</a></div></section>
<section class="sec stack"><div class="side"><div class="stack"><h2>By city</h2>{city_pills()}<a class="small muted" href="{base}">All of {name}</a></div>{before}</div></section>""", qa, rows)

    # ---- cities ----
    for c in cities:
        rows, reg, w = order([e for e in ev if e["in"] in (c["id"], "*")]), [r for r in regular if r["in"] == c["id"]], c["climate"]
        own = [e for e in rows if e["in"] == c["id"]]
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
        page(f"{base}{c['id']}/", next(t for t in (f"{c['name']} events {YEAR}: this weekend, this month, all year", f"{c['name']} events {YEAR}: this weekend and all year") if len(t) <= 62), f"What is on in {c['name']}, {name}: {lead}", c["name"], f"""<section class="sec stack" style="--g:16px;padding-bottom:20px">
__CRUMBS__
<h1>What’s on in {c['name']} <span class="muted" style="font-weight:400">{c['local'] if c['local'] != c['name'] else ''}</span></h1>
<p class="lead">{esc(lead)}</p>
<div class="wrap scroll" id="fWhen"><button class="chip" type="button" data-w="today">Today</button><button class="chip" type="button" data-w="weekend">This weekend</button><button class="chip" type="button" data-w="30">Next 30 days</button><button class="chip on" type="button" data-w="">All {YEAR}</button></div>
</section>
<section class="sec tight"><div class="cview">
{themap(f"c={c['id']}")}
<div class="stack" style="--g:12px"><p class="small muted" id="count" role="status">{len(rows)} events in {YEAR}, with national holidays</p>
<div class="list clist" id="events">{"".join(map(row, rows))}</div>
{f'<h2 id="weekly">On every week</h2><div class="list" id="regular">{"".join(map(weekly, reg))}</div>' if reg else ""}</div>
</div></section>
<section class="sec soft stack"><h2>When to go</h2>{year}<p class="cap muted prose">Usual daily high and rain in the month. {RULE} <a href="{esc(w['url'])}" rel="noopener nofollow">{esc(w['source'])}</a>{f" ({esc(w['station'])})" if w.get('station') else ""}.</p></section>
<section class="sec stack"><div class="side"><div class="stack"><h2>Other cities</h2>{city_pills(c)}<h2>Month by month</h2>{month_pills()}</div>{before}</div></section>""", qa, rows)

    clash = {p.strip("/").split("/")[-1] for p in pages} & set(read(P["id"] + "/pages.json"))
    assert not clash, f"an event uses the address of a month or city: {clash}"
    json.dump({"country": name, "iso3": P["iso3"], "checked": data["retrieved"], "bounds": P["bounds"], "about": f"Dated events, weekly things and monthly weather averages in {name}. 'in' is the city page an event belongs to, * means nationwide. Each event page cites its source.",
               "cities": [{"id": c["id"], "name": c["name"], "local": c["local"], "lat": c["lat"], "lng": c["lng"], "page": f"{SITE}{base}{c['id']}/", "climate": c["climate"], "verdict": [sky(c, i) for i in range(12)]} for c in cities],
               "events": ev, "regular": [{**r, "icon": TOPIC[r["topic"]]["icon"], "color": TOPIC[r["topic"]]["color"]} for r in regular]}, open(os.path.join(HERE, "events.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    open(os.path.join(HERE, "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{data['retrieved']}</lastmod></url>\n" for p in pages + [f"{base}{s}/" for s in read(P["id"] + "/pages.json")]) + "</urlset>\n")
    print(f"{P['id']}: {n} events ({sure} confirmed) in {places} places, {len(regular)} weekly, {len(pages)} pages")

for P in REG["countries"]:
    if os.path.exists(os.path.join(ROOT, P["id"], "data.json")): build(P)
