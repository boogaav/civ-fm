#!/usr/bin/env python3
"""Cross-category calendar pages from the published API file:
  /events/2027/<month>/   everything that month       /events/in/<country>/   everything in a country (8+ events)
Plain HTML, one direct answer at the top, a table, FAQ and structured data. Writes events/sitemap.xml.
Usage: python3 build_calendars.py   (after api/build_occurrences.mjs; deterministic, uses the data date)"""
import collections, datetime as dt, html, json, os, re, shutil, unicodedata

ROOT = os.path.dirname(os.path.abspath(__file__)); SITE = "https://civ.fm"; MIN_COUNTRY = 8
data = json.load(open(os.path.join(ROOT, "api/v1/occurrences.json")))
tax = json.load(open(os.path.join(ROOT, "api/v1/taxonomy.json")))
SUB = {(c["id"], s["id"]): (c, s) for c in tax["categories"] for s in c["subcategories"]}
esc = lambda s: html.escape(str(s), quote=True)
D = dt.date.fromisoformat
ev = [o for o in data["results"] if o["status"] == "scheduled" and o.get("page") and o["end"] >= data["retrieved"]]
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
def when(o):
    s, e = D(o["start"]), D(o["end"])
    return f"{s.day} {s:%b}" if s == e else f"{s.day}–{e.day} {s:%b}" if s.month == e.month else f"{s.day} {s:%b} – {e.day} {e:%b}"
slug = lambda name: re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
SECTION = {c["name"]: f"/{c['id']}/" for c in json.load(open(os.path.join(ROOT, "places.json")))["countries"]}   # countries with their own section (build_country.py)
CHROME = json.load(open(os.path.join(ROOT, "chrome.json")))   # header, footer and style sheet shared by every page
on = lambda h: h.replace('href="/events/">', 'href="/events/" aria-current="page">')
WORLD = {c["cca2"]: c for c in json.load(open(os.path.join(ROOT, "vendor/world-countries.json")))}
def brief(cca2):   # the /country/<slug>/ page build_tools.mjs makes for this country, same slug rule as build_events.py; '' if there is none
    n = WORLD.get(cca2, {}).get("name", {}).get("common") or ""
    p = "/country/" + re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower()).strip("-") + "/"
    return p if n and os.path.isfile(os.path.join(ROOT, p.strip("/"), "index.html")) else ""
def travel(c, b):   # "Before you travel": the passport check from events/visa.js and the country brief
    return (f'<div class="card" style="padding:16px;gap:8px;max-width:560px"><div class="eyebrow">Before you travel to {esc(c)}</div>'
            f'<div id="myVisa" class="stack" style="--g:8px" data-brief="{b}"><button class="btn alt" type="button">Check with your passport</button></div>'
            f'<div class="plain prose small golist"><a href="{b}">Country guide: entry, safety, laws and money</a></div></div>')
written = []
def page(path, title, h1, answer, rows, faq, more, crumb, before=""):
    assert len(title) <= 65, title
    url = SITE + path
    ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + p} for i, (n, p) in enumerate([("CIV FM", "/"), ("Events", "/events/"), (crumb, path)])]},
          {"@context": "https://schema.org", "@type": "ItemList", "name": h1, "numberOfItems": len(rows), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": o["name"], "url": o["page"]} for i, o in enumerate(rows)]},
          {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}]
    by = collections.defaultdict(list)
    for o in rows: by[(o["category"], o["subcategory"])].append(o)
    body = "".join(f'<div class="stack" style="--g:8px"><h2><a href="{SUB[k][1]["path"]}">{esc(SUB[k][1].get("title", SUB[k][1]["name"]))}</a> <span class="muted" style="font-weight:400">· {len(v)}</span></h2><div class="list">' + "".join(
        f'<div class="li"><time datetime="{o["start"]}">{when(o)}</time><div><div class="t"><svg class="ic" style="--c:var(--{k[0]})" aria-hidden="true"><use href="/icons.svg#{SUB[k][1]["icon"]}"/></svg><a href="{esc(o["page"].replace(SITE, ""))}">{esc(o["name"])}</a>{"" if o["certainty"] == "confirmed" else "<span class=\'tag est\'>Dates not confirmed</span>"}</div><div class="p">{esc(o["place"]["name"])}, {esc(o["place"]["countryName"])}</div></div><a class="btn alt" href="{esc(o["page"].replace(SITE, ""))}">Open</a></div>' for o in v) + "</div></div>"
        for k, v in sorted(by.items(), key=lambda kv: -len(kv[1])))
    out = os.path.join(ROOT, path.strip("/")); os.makedirs(out, exist_ok=True)
    open(os.path.join(out, "index.html"), "w").write(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(answer[:290])}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(answer[:290])}">
<meta property="og:url" content="{url}">
{chr(10).join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False) + '</script>' for x in ld)}
{CHROME["head"]}
</head>
<body>
{on(CHROME["nav"])}
<main>
<section class="sec stack"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">CIV FM</a><span>/</span><a href="/events/">Events</a><span>/</span><span aria-current="page">{esc(crumb)}</span></nav>
<h1>{esc(h1)}</h1>
<p class="lead">{esc(answer)}</p>
<p class="cap muted">Dates checked {data["retrieved"]}. Each event page links to the source of its dates. Dates marked "not confirmed" were not found on an official page: they come from a listing or from past editions.</p>{before}</section>
<section class="sec line stack" id="calList" style="--g:40px"><div class="stack" style="--g:8px" role="search"><input class="search" id="calFind" style="width:100%;max-width:560px;height:48px;background:var(--bg);box-shadow:var(--lift);font-size:16px" type="search" placeholder="Find an event, city or country" aria-label="Find an event, city or country" aria-controls="calList" aria-describedby="calCount">
<p class="small muted" id="calCount" aria-live="polite"></p><p class="small muted" id="calNone" role="status" hidden>No event matches. Try a city or country, or <button class="chip" id="calClear" type="button">Clear the search</button></p></div>{body}</section>
<section class="sec soft stack"><h2>Questions</h2>
<div class="faq">{"".join(f"<details name='faq'><summary><h3>{esc(q)}</h3></summary><p>{esc(a)}</p></details>" for q, a in faq)}</div></section>
<section class="sec stack"><h2>More calendars</h2>
<div class="wrap">{more}</div>
<p class="small muted prose">The same list as data: <a href="https://civfm-api.boogaav.workers.dev/v1/occurrences">API</a> · <a href="/events/">All categories</a></p></section>
</main>
{on(CHROME["foot"])}
<script src="/track.js" defer></script><script src="/events/find.js" defer></script>{'<script src="/events/visa.js" defer></script>' if before else ''}
</body>
</html>
""")
    written.append(path)

for d in ("events/2027", "events/in"): shutil.rmtree(os.path.join(ROOT, d), ignore_errors=True)   # no stale pages
names = lambda rows, n=3: ", ".join(o["name"] for o in rows[:n])
kinds = lambda rows: ", ".join(f"{n} {SUB[k][1]['plural'] if k in SUB else 'events'} ({SUB[k][0]['name'].lower()})" for k, n in collections.Counter((o["category"], o["subcategory"]) for o in rows).most_common(3))
countries = collections.Counter(o["place"]["countryName"] for o in ev)
big = sorted(c for c, n in countries.items() if n >= MIN_COUNTRY)
month_links = "".join(f'<a class="pill" href="/events/2027/{m}/">{m.title()}</a>' for m in MONTHS)
at = lambda c: SECTION.get(c) or f"/events/in/{slug(c)}/"
country_links = "".join(f'<a class="pill" href="{at(c)}">{esc(c)}</a>' for c in big)
for i, m in enumerate(MONTHS, 1):
    first, last = dt.date(2027, i, 1), (dt.date(2027 + i // 12, i % 12 + 1, 1) - dt.timedelta(days=1))
    rows = sorted((o for o in ev if D(o["start"]) <= last and D(o["end"]) >= first), key=lambda o: o["start"])
    if not rows: continue
    M, top = m.title(), collections.Counter(o["place"]["countryName"] for o in rows).most_common(3)
    conf = sum(o["certainty"] == "confirmed" for o in rows)
    page(f"/events/2027/{m}/", f"Things to do in {M} 2027: events around the world", f"Things to do in {M} 2027, around the world",
         f"{len(rows)} major events take place in {M} 2027 across {len({o['place']['countryName'] for o in rows})} countries, including {names(rows, 4)}. {conf} have confirmed dates.", rows,
         [(f"What are the biggest events in {M} 2027?", f"Among the {len(rows)} listed: {names(rows, 6)}."),
          (f"Which countries have the most events in {M} 2027?", ", ".join(f"{c} ({n})" for c, n in top) + "."),
          (f"What kinds of events are on in {M} 2027?", kinds(rows) + "."),
          (f"Are the {M} 2027 dates confirmed?", f"{conf} of {len(rows)} are confirmed by a source we checked on {data['retrieved']}. The rest were not found on an official page and are marked.")],
         month_links + country_links, f"{M} 2027")
for c in big:
    if c in SECTION:   # the old address points at the section
        out, to = os.path.join(ROOT, "events", "in", slug(c)), SITE + SECTION[c]; os.makedirs(out)
        open(os.path.join(out, "index.html"), "w").write(f'<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="{to}"><meta http-equiv="refresh" content="0;url={to}"><p><a href="{to}">This page moved to {to}</a></p></html>\n')
        continue
    rows = sorted((o for o in ev if o["place"]["countryName"] == c), key=lambda o: o["start"])
    conf, cities = sum(o["certainty"] == "confirmed" for o in rows), collections.Counter(o["place"]["name"] for o in rows).most_common(3)
    busiest = collections.Counter(D(o["start"]).month for o in rows).most_common(1)[0]
    t = next(x for x in (f"Events in {c} 2027: festivals, sport and conferences", f"Events in {c} 2027: festivals and sport", f"Events in {c} 2027") if len(x) <= 65)
    page(f"/events/in/{slug(c)}/", t, f"Major events in {c} in 2027",
         f"{len(rows)} major events are listed in {c} for 2027, including {names(rows, 4)}. {conf} have confirmed dates; the busiest month is {MONTHS[busiest[0] - 1].title()} with {busiest[1]}.", rows,
         [(f"What major events are in {c} in 2027?", f"{len(rows)} are listed, among them {names(rows, 6)}."),
          (f"When is the best month for events in {c}?", f"{MONTHS[busiest[0] - 1].title()} has the most, with {busiest[1]} of the {len(rows)} starting then."),
          (f"Which places in {c} host the most events?", ", ".join(f"{p} ({n})" for p, n in cities) + "."),
          (f"What kinds of events does {c} host?", kinds(rows) + ".")],
         country_links + month_links, c, travel(c, b) if (b := brief(rows[0]["place"]["country"])) else "")
open(os.path.join(ROOT, "events", "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{data['retrieved']}</lastmod></url>\n" for p in written) + "</urlset>\n")
open(os.path.join(ROOT, "events", "calendars.json"), "w").write(json.dumps({"months": [p for p in written if "/2027/" in p], "countries": [[c, at(c)] for c in big]}))
print(f"calendars: {len(written)} pages ({len(big)} countries)")
