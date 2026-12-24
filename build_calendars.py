#!/usr/bin/env python3
"""Cross-category calendar pages from the published API file:
  /events/2027/<month>/   everything that month       /events/in/<country>/   everything in a country (8+ events)
Plain HTML, one direct answer at the top, a table, FAQ and structured data. Writes events/sitemap.xml.
Usage: python3 build_calendars.py   (after api/build_occurrences.mjs; deterministic, uses the data date)"""
import collections, datetime as dt, html, json, os, re, shutil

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
STYLE = "body{margin:0 auto;max-width:980px;padding:28px 20px 60px;font:17px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;background:#fff}a{color:#0a58ca}nav a{margin-right:14px}h1{font-size:34px;line-height:1.15;margin:18px 0 8px}h2{font-size:21px;margin:32px 0 8px}.lead{font-size:19px;color:#333}.small{color:#556;font-size:14px}table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:7px 8px 7px 0;border-bottom:1px solid #e6e6ea;vertical-align:top}td:first-child{white-space:nowrap;color:#556}.est{font-size:11px;font-weight:600;color:#8a5a00;border:1px solid currentColor;border-radius:3px;padding:0 4px}.pills a{display:inline-block;border:1px solid #d0d0d6;border-radius:999px;padding:3px 11px;margin:0 6px 6px 0;font-size:14px;text-decoration:none;color:#111}"
written = []
def page(path, title, h1, answer, rows, faq, more, crumb):
    assert len(title) <= 65, title
    url = SITE + path
    ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + p} for i, (n, p) in enumerate([("CIV FM", "/"), ("Events", "/events/"), (crumb, path)])]},
          {"@context": "https://schema.org", "@type": "ItemList", "name": h1, "numberOfItems": len(rows), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": o["name"], "url": o["page"]} for i, o in enumerate(rows)]},
          {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}]
    by = collections.defaultdict(list)
    for o in rows: by[(o["category"], o["subcategory"])].append(o)
    body = "".join(f'<h2><a href="{SUB[k][1]["path"]}">{esc(SUB[k][1].get("title", SUB[k][1]["name"]))}</a></h2><table>' + "".join(
        f'<tr><td>{when(o)}</td><td><a href="{esc(o["page"].replace(SITE, ""))}">{esc(o["name"])}</a>{"" if o["certainty"] == "confirmed" else " <span class=est>dates not confirmed</span>"}</td><td>{esc(o["place"]["name"])}, {esc(o["place"]["countryName"])}</td></tr>' for o in v) + "</table>"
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
<style>{STYLE}</style>
</head>
<body>
<nav><a href="/"><b>CIV FM</b></a><a href="/events/">Events</a></nav>
<h1>{esc(h1)}</h1>
<p class="lead">{esc(answer)}</p>
<p class="small">Dates checked {data["retrieved"]}. Each event page links to the source of its dates. Dates marked "not confirmed" are projected from past editions.</p>
{body}
<h2>Questions</h2>
{"".join(f"<h3>{esc(q)}</h3><p>{esc(a)}</p>" for q, a in faq)}
<h2>More calendars</h2>
<p class="pills">{more}</p>
<p class="small">The same list as data: <a href="https://civfm-api.boogaav.workers.dev/v1/occurrences">API</a> · <a href="/events/">All categories</a></p>
<script src="/track.js" defer></script>
</body>
</html>
""")
    written.append(path)

for d in ("events/2027", "events/in"): shutil.rmtree(os.path.join(ROOT, d), ignore_errors=True)   # no stale pages
names = lambda rows, n=3: ", ".join(o["name"] for o in rows[:n])
kinds = lambda rows: ", ".join(f"{n} {SUB[k][1]['plural'] if k in SUB else 'events'} ({SUB[k][0]['name'].lower()})" for k, n in collections.Counter((o["category"], o["subcategory"]) for o in rows).most_common(3))
countries = collections.Counter(o["place"]["countryName"] for o in ev)
big = sorted(c for c, n in countries.items() if n >= MIN_COUNTRY)
month_links = "".join(f'<a href="/events/2027/{m}/">{m.title()}</a>' for m in MONTHS)
country_links = "".join(f'<a href="/events/in/{slug(c)}/">{esc(c)}</a>' for c in big)
for i, m in enumerate(MONTHS, 1):
    first, last = dt.date(2027, i, 1), (dt.date(2027 + i // 12, i % 12 + 1, 1) - dt.timedelta(days=1))
    rows = sorted((o for o in ev if D(o["start"]) <= last and D(o["end"]) >= first), key=lambda o: o["start"])
    if not rows: continue
    M, top = m.title(), collections.Counter(o["place"]["countryName"] for o in rows).most_common(3)
    conf = sum(o["certainty"] == "confirmed" for o in rows)
    page(f"/events/2027/{m}/", f"Events in {M} 2027: festivals, sport and more worldwide", f"What is on around the world in {M} 2027",
         f"{len(rows)} major events take place in {M} 2027 across {len({o['place']['countryName'] for o in rows})} countries, including {names(rows, 4)}. {conf} have confirmed dates.", rows,
         [(f"What are the biggest events in {M} 2027?", f"Among the {len(rows)} listed: {names(rows, 6)}."),
          (f"Which countries have the most events in {M} 2027?", ", ".join(f"{c} ({n})" for c, n in top) + "."),
          (f"What kinds of events are on in {M} 2027?", kinds(rows) + "."),
          (f"Are the {M} 2027 dates confirmed?", f"{conf} of {len(rows)} are confirmed by a source we checked on {data['retrieved']}. The rest are estimated from past editions and marked.")],
         month_links + country_links, f"{M} 2027")
for c in big:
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
         country_links + month_links, c)
open(os.path.join(ROOT, "events", "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{data['retrieved']}</lastmod></url>\n" for p in written) + "</urlset>\n")
open(os.path.join(ROOT, "events", "calendars.json"), "w").write(json.dumps({"months": [p for p in written if "/2027/" in p], "countries": [[c, f"/events/in/{slug(c)}/"] for c in big]}))
print(f"calendars: {len(written)} pages ({len(big)} countries)")
