#!/usr/bin/env python3
"""Build one subcategory of dated events: the hub (globe + 12-month timeline +
cards) and one static page per event, all plain HTML so search engines and AI
crawlers read them without running JavaScript.

Usage:  python3 build_events.py music/festivals
        python3 build_events.py --all          every "events" subcategory in the taxonomy
Input:  <path>/raw_*.json (see docs/EVENT_RESEARCH.md), api/v1/taxonomy.json
        (wording, colour and window for the subcategory), plan/plan.json, vendor/world-countries.json
Output: <path>/index.html, <path>/<slug>/index.html, <path>/data.json, <path>/sitemap.xml
"""
import datetime as dt, glob, html, json, math, os, re, subprocess, sys, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
TAX = json.load(open(os.path.join(ROOT, "api", "v1", "taxonomy.json")))
SUBS = {c["id"] + "/" + s["id"]: (c, s) for c in TAX["categories"] for s in c["subcategories"] if s["kind"] == "events"}
if sys.argv[1:] == ["--all"]:
    for path in SUBS:
        if glob.glob(os.path.join(ROOT, path, "raw_*.json")): subprocess.run([sys.executable, __file__, path], check=True)
    sys.exit()
PATH = (sys.argv[1:] or [""])[0].strip("/")
assert PATH in SUBS, "usage: build_events.py <category>/<subcategory>, one of: " + ", ".join(SUBS)
CATEGORY, CFG = SUBS[PATH]
CAT, SUB, P = CATEGORY["id"], CFG["id"], "/" + PATH
N, NS, T, TAGS, SCHEMA = CFG["noun"], CFG["plural"], CFG["title"], CFG.get("tagsLabel", "Type"), CFG.get("schema", "Event")
NSC, TL, TL1 = NS[0].upper() + NS[1:], T[0].lower() + T[1:], CFG.get("titleOne", N)
HERE = os.path.join(ROOT, PATH)
SITE = "https://civ.fm"
TODAY = dt.date.today()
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
PLAN = json.load(open(os.path.join(ROOT, "plan", "plan.json")))
live = [r for r in rows if r.get("status") not in ("cancelled", "uncertain") and r["_e"] >= max(TODAY, WIN_START) and r["_s"] <= WIN_END]
live.sort(key=lambda r: (r["_s"], r["name"]))
off = [r for r in rows if r not in live]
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
conf = lambda r: r.get("date_status") == "confirmed" and (SEEN is None or "year" not in CFG or r["slug"] in SEEN)

GENRE_COL = [("electronic", "#7a5cd6"), ("edm", "#7a5cd6"), ("techno", "#7a5cd6"), ("dance", "#7a5cd6"), ("metal", "#c43c3c"), ("rock", "#e8590c"),
             ("jazz", "#d9a21b"), ("folk", "#5aa02c"), ("country", "#5aa02c"), ("hip", "#c2417a"), ("rap", "#c2417a"), ("pop", "#2f6fdf")]
def colour(r):
    g = " ".join(r.get("genres") or []).lower()
    if TOPICS: return TOPICS[r["topic"]]["color"]
    return next((c for k, c in GENRE_COL if k in g), "#2aa5b8") if PATH == "music/festivals" else CFG.get("color", "#2aa5b8")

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
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>__EMOJI__</text></svg>">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/sun.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
{ld}
<style>
:root {{ --bg:#fff; --surface:#f7f7f8; --ink:#0d0d0d; --body:#353740; --muted:#6e6e80; --faint:#acacbe; --rule:#ececf1; --sans:"Inter",-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",sans-serif; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font-family:var(--sans); font-size:16px; line-height:1.55; -webkit-font-smoothing:antialiased; }}
a {{ color:inherit; }}
.bar {{ display:flex; justify-content:space-between; align-items:center; max-width:1100px; margin:0 auto; padding:20px 16px; }}
.bar a {{ text-decoration:none; }} .bar b {{ font-weight:600; }} .bar nav {{ display:flex; gap:22px; font-size:14px; color:var(--muted); }}
main {{ max-width:1100px; margin:0 auto; padding:8px 16px 80px; }}
h1 {{ font-size:clamp(30px,5.4vw,48px); line-height:1.08; letter-spacing:-.03em; font-weight:600; margin:14px 0 10px; }}
h2 {{ font-size:25px; letter-spacing:-.02em; font-weight:600; margin:44px 0 6px; }}
h3 {{ font-size:17px; margin:22px 0 4px; }}
.lede {{ font-size:18px; color:var(--body); max-width:760px; margin:0 0 20px; }}
.sub {{ color:var(--muted); margin:0 0 14px; max-width:760px; }}
.crumb {{ font-size:13px; color:var(--muted); }} .crumb a {{ color:var(--muted); }}
.pill {{ display:inline-block; font-size:12px; font-weight:600; border-radius:999px; padding:2px 10px; background:var(--surface); color:var(--muted); }}
.pill.ok {{ background:#e6f6ef; color:#0e7a55; }} .pill.est {{ background:#fdf6e3; color:#8a6a00; }} .pill.off {{ background:#fdecea; color:#c43c3c; }}
#map {{ height:640px; background:#e9ecef; border-radius:14px; overflow:hidden; border:1px solid var(--rule); }}
.big {{ display:grid; grid-template-columns:repeat(4,1fr); gap:12px; }}
.stat {{ background:var(--surface); border-radius:14px; padding:14px 16px; }} .stat b {{ display:block; font-size:22px; letter-spacing:-.02em; }} .stat span {{ font-size:13px; color:var(--muted); }}
table {{ width:100%; border-collapse:collapse; font-size:15px; }} th, td {{ text-align:left; padding:8px 6px; border-bottom:1px solid var(--rule); vertical-align:top; }} th {{ width:190px; color:var(--muted); font-weight:500; }}
.cards {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:12px; }}
.card {{ border:1px solid var(--rule); border-radius:14px; padding:14px 16px; background:#fff; cursor:pointer; scroll-margin-top:80px; border-left:4px solid var(--c,#2aa5b8); }}
.card:hover, .card.on {{ border-color:var(--ink); border-left-color:var(--c); box-shadow:0 2px 14px rgba(0,0,0,.06); }}
.card h3 {{ margin:0 0 2px; font-size:17px; }} .card h3 a {{ text-decoration:none; }} .card h3 a:hover {{ text-decoration:underline; }}
.card .d {{ font-weight:600; font-size:14px; }} .card .w {{ color:var(--muted); font-size:14px; }} .card .g {{ color:var(--faint); font-size:12.5px; margin-top:4px; }}
.stage {{ position:relative; }}
.tl {{ position:absolute; left:12px; right:12px; bottom:12px; background:rgba(255,255,255,.92); backdrop-filter:blur(12px); border:1px solid var(--rule); border-radius:14px; padding:10px 12px 6px; box-shadow:0 6px 24px rgba(0,0,0,.08); }}
.tl-top {{ display:flex; align-items:center; gap:10px; }}
.tl-top button {{ flex:none; width:36px; height:36px; border-radius:50%; border:1px solid var(--rule); background:#fff; font-size:20px; line-height:1; cursor:pointer; }} .tl-top button:hover {{ background:var(--surface); }}
.tl-now {{ flex:1; min-width:0; font-size:15px; line-height:1.25; }} .tl-now b {{ display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }} .tl-now span {{ color:var(--muted); font-size:13px; }}
.tl-open {{ flex:none; font-size:13px; font-weight:600; background:var(--ink); color:#fff; border-radius:999px; padding:7px 13px; text-decoration:none; }}
.tl-scroll {{ overflow-x:auto; margin-top:4px; scrollbar-width:thin; }} .tl-in {{ width:200%; }}
.tl-track {{ position:relative; height:54px; margin-top:6px; background:repeating-linear-gradient(to right, transparent 0, transparent calc(100%/12 - 1px), var(--rule) calc(100%/12 - 1px), var(--rule) calc(100%/12)); }}
.tl-months {{ display:grid; grid-template-columns:repeat(12,1fr); font-size:11px; color:var(--muted); font-weight:600; }} .tl-months span {{ padding-left:4px; }}
.gb[hidden], .card[hidden] {{ display:none; }}
.gb {{ position:absolute; top:24px; height:20px; min-width:4px; border-radius:4px; opacity:.55; cursor:pointer; }} .gb.est {{ opacity:.25; }} .gb.on {{ opacity:1; outline:2px solid var(--ink); outline-offset:1px; z-index:2; }}
.now {{ position:absolute; top:18px; bottom:0; width:2px; background:#c43c3c; pointer-events:none; }}
.tl-cur {{ position:absolute; top:14px; bottom:-4px; width:3px; margin-left:-1px; background:var(--ink); border-radius:2px; pointer-events:none; z-index:3; }}
#tl {{ width:100%; margin:6px 0 0; accent-color:var(--ink); }}
.filters {{ display:flex; gap:6px; flex-wrap:wrap; margin:0 0 12px; }} .filters button {{ font:500 13px var(--sans); border:1px solid var(--rule); background:#fff; border-radius:999px; padding:6px 13px; cursor:pointer; }} .filters button small {{ color:var(--faint); }} .filters button.on small {{ color:#ccc; }} .filters button.on {{ background:var(--ink); color:#fff; border-color:var(--ink); }}
.cal-box {{ margin:22px 0 10px; }} .cal {{ display:block; width:100%; max-width:520px; font:600 21px var(--sans); color:#fff; background:var(--ink); border:0; border-radius:16px; padding:20px 24px; cursor:pointer; }} .cal:hover {{ opacity:.88; }} .cal:focus-visible {{ outline:3px solid #2f6fdf; outline-offset:3px; }} .cal.ok {{ background:#0e7a55; }} .cal:disabled {{ opacity:.6; }} .cal-slot {{ margin-top:10px; }} .cal-note {{ margin:8px 0 0; font-size:15px; }} .cal-alt {{ margin:6px 0 0; font-size:13px; color:var(--muted); }} .cta.alt {{ background:#fff; color:var(--ink); border:1px solid var(--ink); }}
.cta {{ display:inline-block; background:var(--ink); color:#fff; border-radius:999px; padding:10px 18px; font-weight:500; font-size:14px; text-decoration:none; }}
.faq h3 {{ margin-top:18px; }} .faq p {{ margin:4px 0 0; color:var(--body); max-width:760px; }}
footer {{ max-width:1100px; margin:0 auto; padding:24px 16px 48px; color:var(--muted); font-size:13px; border-top:1px solid var(--rule); line-height:1.6; }}
@media (max-width:720px) {{ .tl-in {{ width:400%; }} .tl-open {{ display:none; }} .big {{ grid-template-columns:1fr 1fr; }} th {{ width:120px; }} #map {{ height:340px; }} }}
</style>
</head>
<body>
<header class="bar"><a href="/"><b>CIV FM</b></a><nav>__NAV__<a href="/calendar/">My calendar</a><a href="/">Globe</a></nav></header>
"""
FOOT = """<footer>CIV FM is an independent guide and is not affiliated with any event listed. Dates marked "estimated" are not yet announced by the organiser and are projected from previous editions: always confirm on the official site before booking. Dates checked {today}. Country safety and emergency data: INFORM Risk Index and Wikidata. <a href="__P__/">All __NS__</a> · <a href="/">CIV FM globe</a></footer>
<script src="https://booga-sdk.boogaav.workers.dev/v1.js" data-app="civfm" defer></script>
<script src="/account.js" defer></script>
<script src="/track.js" defer></script>
</body></html>
"""
HEAD = HEAD.replace("__NAV__", f'<a href="{CATEGORY["path"]}">{CATEGORY["name"]}</a><a href="{P}/">{CFG["name"]}</a>').replace("__EMOJI__", CFG.get("emoji", "📍"))
FOOT = FOOT.replace("__P__", P).replace("__NS__", NS)
ld = lambda o: '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False) + "</script>"
status_pill = lambda r: ('<span class="pill off">cancelled</span>' if r.get("status") == "cancelled" else '<span class="pill ok">dates confirmed</span>' if conf(r) else '<span class="pill est">dates estimated</span>')

def gcal(r):
    q = {"action": "TEMPLATE", "text": f"{r['name']} {r['_s'].year}", "dates": f"{r['_s']:%Y%m%d}/{r['_e'] + dt.timedelta(days=1):%Y%m%d}",
         "location": f"{r['city']}, {r['country']}", "details": f"{SITE}{P}/{r['slug']}/"}
    return "https://calendar.google.com/calendar/render?" + urllib.parse.urlencode(q)

# ---------- one page per {N} ----------
def page(r):
    y, c = r["_s"].year, W.get(r.get("iso3"), {})
    cname = r["country"]
    near = sorted((x for x in live if x is not r), key=lambda x: km(r, x))[:5]
    clash = [x for x in live if x is not r and x["_s"] <= r["_e"] and x["_e"] >= r["_s"]][:8]
    same_country = [x for x in live if x is not r and x.get("iso3") == r.get("iso3")][:8]
    bigger = sorted((x for x in live if x.get("capacity")), key=lambda x: -x["capacity"])
    rank = bigger.index(r) + 1 if r in bigger else None
    nums = (PLAN.get(r.get("iso3")) or {}).get("n") or []
    cur = next(iter((c.get("currencies") or {}).items()), None)
    cancelled = r.get("status") == "cancelled"
    until = (r["_s"] - TODAY).days
    when = f"{span(r, True)}" + ("" if conf(r) else " (estimated, not yet officially announced)")
    answer = (f"{r['name']} is not taking place as planned. {r.get('note', '')}" if cancelled else
              f"{r['name']} {y} takes place on {when} in {r['city']}, {cname}. It runs for {days(r)} day{'s' if days(r) != 1 else ''}"
              + (f" and holds about {r['capacity']:,} people a day" if r.get("capacity") else "") + ".")
    faq = [(f"When is {r['name']} {y}?", f"{r['name']} {y} is on {when}." + ("" if conf(r) else f" The organiser has not announced the dates yet; this estimate follows the {N}'s usual calendar slot.")),
           (f"Where is {r['name']} held?", f"{r['name']} is held in {r['city']}, {cname}, at latitude {r['lat']:.3f}, longitude {r['lng']:.3f}."),
           (f"Are the {r['name']} {y} dates confirmed?", "Yes, the organiser has announced them." if conf(r) else "Not yet. They are estimated from previous editions and will be updated when the organiser announces them.")]
    if r.get("capacity"): faq.append((f"How big is {r['name']}?", f"About {r['capacity']:,} people a day" + (f", which makes it number {rank} of the {len(bigger)} {NS} in this guide with a known capacity." if rank else ".")))
    if clash: faq.append((f"Which {NS} are on at the same time as {r['name']}?", ", ".join(f"{x['name']} ({x['city']}, {span(x)})" for x in clash[:5]) + "."))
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
    li = lambda x, extra="": f'<li><a href="{P}/{x["slug"]}/">{esc(x["name"])}</a> · {esc(x["city"])}, {esc(x["country"])} · {span(x)}{extra}</li>'
    tr = lambda k, v: f"<tr><th>{k}</th><td>{v}</td></tr>" if v else ""
    title = next(t for t in (f"{r['name']} {y}: dates, location and travel guide", f"{r['name']} {y}: dates and location", f"{r['name']} {y}") if len(t) <= 60 or t.endswith(str(y)))
    desc = (answer + f" Map, nearby {NS}, what else is on that weekend, and local emergency numbers.")[:300]
    h = HEAD.format(title=esc(title), desc=esc(desc), url=url, ld="\n".join(lds))
    h += f"""<main>
<p class="crumb"><a href="{P}/">{T}</a> › {esc(cname)}</p>
<h1>{esc(r['name'])} {y}</h1>
<p class="lede">{esc(answer)}</p>
<p>{status_pill(r)} {' '.join(f'<span class="pill">{esc(g)}</span>' for g in r.get('genres') or [])}</p>
<div class="big" style="margin:18px 0">
  <div class="stat"><b>{span(r)}</b><span>{'confirmed dates' if conf(r) else 'estimated dates'}</span></div>
  <div class="stat"><b>{esc(r['city'])}</b><span>{esc(cname)} {c.get('flag', '')}</span></div>
  <div class="stat"><b>{f"{r['capacity']:,}" if r.get('capacity') else r.get('founded') or f"{days(r)} day{'s' if days(r) != 1 else ''}"}</b><span>{'people a day' if r.get('capacity') else 'first held' if r.get('founded') else 'long'}</span></div>
  <div class="stat"><b>{'—' if cancelled else (f'{until} days' if until > 0 else 'on now')}</b><span>{'until it starts' if until > 0 else ''}</span></div>
</div>
{'' if cancelled else f'''<div class="cal-box"><button class="cal" data-event="{esc(r["slug"])}" data-gcal="{esc(gcal(r))}">＋ Add to my calendar</button><div class="cal-slot"></div><p class="cal-note" role="status" aria-live="polite"></p>
<p class="cal-alt">No account needed: <a href="{esc(gcal(r))}" target="_blank" rel="noopener nofollow">Google Calendar</a></p></div>'''}
{f'''<p><a class="cta alt" href="{esc(r["website"])}" rel="noopener nofollow">Official site and tickets ↗</a></p>''' if r.get("website") else ""}
<h2>Where {esc(r['name'])} takes place</h2>
<p class="sub">{esc(r['city'])}, {esc(cname)}. Other {NS} in this guide are shown as small dots.</p>
<div id="map"></div>
<h2>Key facts</h2>
<table>
{tr('Dates', span(r, True) + ('' if conf(r) else ' (estimated)'))}{tr('Length', f"{days(r)} day{'s' if days(r) != 1 else ''}")}{tr('Location', f"{esc(r['city'])}, {esc(cname)}")}
{tr(TAGS, esc(', '.join(r.get('genres') or [])))}{tr('Daily capacity', f"{r['capacity']:,}" if r.get('capacity') else '')}{tr('First held', r.get('founded') or '')}
{tr('Good to know', esc(r.get('note') or ''))}{tr('Local currency', esc(f"{cur[1].get('name')} ({cur[0]})") if cur else '')}{tr('Emergency numbers', esc(' · '.join(nums[:4])) if nums else '')}
{tr('Official site', f'<a href="{esc(r.get("website"))}" rel="noopener nofollow">{esc(re.sub(r"^https?://(www[.])?|/$", "", r.get("website") or ""))}</a>' if r.get('website') else '')}
{tr('Dates source', f'<a href="{esc(r.get("source"))}" rel="noopener nofollow">where we checked</a>, {TODAY.isoformat()}' if r.get('source') else '')}
</table>
<h2>Before you travel to {esc(cname)}</h2>
<p class="sub">From the rest of CIV FM, for {esc(cname)}:</p>
<p><a href="/passport/#{esc(r.get('iso3', ''))}">Do you need a visa?</a> · <a href="/plan/#{esc(r.get('iso3', ''))}">Safety and what to do in an emergency</a> · <a href="/gov/#{esc(r.get('iso3', ''))}">Who governs {esc(cname)}</a> · <a href="/?ch=earth&c={esc(r.get('iso3', ''))}">Weather and air right now</a></p>
{f'<h2>On the same dates</h2><p class="sub">{NSC} that overlap with {esc(r["name"])}.</p><ul>' + ''.join(li(x) for x in clash) + '</ul>' if clash else ''}
<h2>Nearest {NS}</h2><ul>{''.join(li(x, f" · {km(r, x):,.0f} km away") for x in near)}</ul>
{f'<h2>More {NS} in {esc(cname)}</h2><ul>' + ''.join(li(x) for x in same_country) + '</ul>' if same_country else ''}
<h2>Questions</h2>
<div class="faq">{''.join(f'<h3>{esc(q)}</h3><p>{esc(a)}</p>' for q, a in faq)}</div>
</main>
<script>
const m = new maplibregl.Map({{ container: "map", style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json", center: [{r['lng']}, {r['lat']}], zoom: 8, attributionControl: {{ compact: true }}, cooperativeGestures: true }});
m.on("load", async () => {{
  const all = await fetch("{P}/data.json").then((r) => r.json());
  m.addSource("f", {{ type: "geojson", data: {{ type: "FeatureCollection", features: all.map((f) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [f.lng, f.lat] }}, properties: f }})) }} }});
  m.addLayer({{ id: "o", type: "circle", source: "f", filter: ["!=", ["get", "slug"], {json.dumps(r['slug'])}], paint: {{ "circle-radius": 5, "circle-color": "#6e6e80", "circle-opacity": .6, "circle-stroke-color": "#fff", "circle-stroke-width": 1 }} }});
  m.addLayer({{ id: "me", type: "circle", source: "f", filter: ["==", ["get", "slug"], {json.dumps(r['slug'])}], paint: {{ "circle-radius": 11, "circle-color": {json.dumps(colour(r))}, "circle-stroke-color": "#fff", "circle-stroke-width": 3 }} }});
  m.on("click", "o", (e) => (location.href = "{P}/" + e.features[0].properties.slug + "/"));
  m.on("mouseenter", "o", () => (m.getCanvas().style.cursor = "pointer")); m.on("mouseleave", "o", () => (m.getCanvas().style.cursor = ""));
}});
</script>
""" + FOOT.format(today=TODAY.isoformat())
    os.makedirs(os.path.join(HERE, r["slug"]), exist_ok=True)
    open(os.path.join(HERE, r["slug"], "index.html"), "w").write(h)

for r in live + [x for x in off if x.get("status") == "cancelled"]:
    page(r)

# ---------- hub ----------
total = (WIN_END - WIN_START).days + 1
pos = lambda d: max(0, min(100, (d - WIN_START).days / total * 100))
months = [(WIN_START.month - 1 + i) % 12 for i in range(12)]
rows_html = "".join(
    f'<i class="gb{"" if conf(r) else " est"}" data-s="{r["slug"]}" data-r="{region(r)}" data-m="{r["_s"].month}" data-t="{r.get("topic", "")}" title="{esc(r["name"])} · {span(r)}" style="left:{pos(r["_s"]):.2f}%;width:{max(.5, pos(r["_e"] + dt.timedelta(days=1)) - pos(r["_s"])):.2f}%;background:{colour(r)};color:{colour(r)}"></i>'
    for r in live)
cards = "".join(
    f'<article class="card" id="f-{r["slug"]}" data-s="{r["slug"]}" data-r="{region(r)}" data-m="{r["_s"].month}" data-t="{r.get("topic", "")}" style="--c:{colour(r)}"><h3><a href="{P}/{r["slug"]}/">{esc(r["name"])} {r["_s"].year}</a></h3>'
    f'<div class="d">{span(r)} {"" if conf(r) else "<span class=\'pill est\'>est.</span>"}</div><div class="w">{esc(r["city"])}, {esc(r["country"])} {W.get(r.get("iso3"), {}).get("flag", "")}</div>'
    f'<div class="g">{esc(" · ".join(r.get("genres") or []))}{f" · {r["capacity"]:,}/day" if r.get("capacity") else ""}</div></article>'
    for r in live)
n_conf, countries = sum(conf(r) for r in live), len({r.get("iso3") for r in live})
first, last = MON[WIN_START.month - 1] + f" {WIN_START.year}", MON[WIN_END.month - 1] + f" {WIN_END.year}"
title = next(t for t in (f"{T} {WIN_END.year}: world map and 12-month calendar", f"{T} {WIN_END.year}: map and calendar") if len(t) <= 62 or t.endswith("map and calendar"))
desc = f"{len(live)} major {TL} in {countries} countries from {first} to {last}, on a world map and a month-by-month timeline, with dates, places and which are officially confirmed."
hub_ld = [ld({"@context": "https://schema.org", "@type": "ItemList", "name": title, "numberOfItems": len(live),
              "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": f"{r['name']} {r['_s'].year}", "url": f"{SITE}{P}/{r['slug']}/"} for i, r in enumerate(live)]})]
hub = HEAD.format(title=esc(title), desc=esc(desc), url=SITE + P + "/", ld="\n".join(hub_ld)) + f"""<main>
<h1>{T} around the world, {first} to {last}</h1>
<p class="lede">{len(live)} major {NS} in {countries} countries, on one map and one calendar. {n_conf} have dates confirmed by the organiser; the rest are estimated from past editions and marked. Tap a dot, a bar or a card: all three are linked.</p>
{('<div class="filters" id="fTopic"><button class="on" data-t="">All topics</button>' + ''.join(f'<button data-t="{k}"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:{t["color"]};margin-right:6px"></i>{esc(t["name"])} <small>{sum(r["topic"] == k for r in live)}</small></button>' for k, t in TOPICS.items() if any(r["topic"] == k for r in live)) + '</div>') if TOPICS else ''}
<div class="filters" id="fRegion"><button class="on" data-r="">Everywhere</button>{''.join(f'<button data-r="{k}">{n} <small>{sum(region(r) == k for r in live)}</small></button>' for k, n in REGIONS if any(region(r) == k for r in live))}</div>
<div class="filters" id="filters"><button class="on" data-m="0">Any month</button>{''.join(f'<button data-m="{m + 1}">{MON[m]}</button>' for m in months)}</div>
<div class="stage">
<div id="map"></div>
<div class="tl">
  <div class="tl-top"><button id="tlPrev" aria-label="Previous {N}">‹</button><div class="tl-now"><b id="tlName">Drag the bar or press › to travel through the year</b><span id="tlWhen"></span></div><a id="tlOpen" class="tl-open" hidden>Open guide →</a><button id="tlNext" aria-label="Next {N}">›</button></div>
  <div class="tl-scroll" id="tlScroll"><div class="tl-in">
    <div class="tl-track"><div class="tl-months">{''.join(f'<span>{MON[m]}</span>' for m in months)}</div>{rows_html}<div class="now" style="left:{pos(TODAY):.2f}%"></div><div class="tl-cur" id="tlCur"></div></div>
    <input id="tl" type="range" min="0" max="{total - 1}" value="{(TODAY - WIN_START).days}" aria-label="Date in the next 12 months">
  </div></div>
</div>
</div>
<p class="sub" style="margin-top:10px">Six months show at a time: scroll the line sideways for the rest. Solid bars are confirmed dates, faded ones are estimates, the red line is today.</p>
<h2>Every {N}</h2>
<p class="sub" id="count"></p>
<div class="cards" id="cards">{cards}</div>
{('<h2>Not happening this year</h2><ul>' + ''.join(f'<li>{f"""<a href="{P}/{x["slug"]}/">{esc(x["name"])}</a>""" if x.get("status") == "cancelled" else esc(x["name"])} ({esc(x["city"])}, {esc(x["country"])}): {esc(x.get("note") or x.get("status") or "")}</li>' for x in off if x.get("status") in ("cancelled", "uncertain")) + '</ul>') if any(x.get("status") in ("cancelled", "uncertain") for x in off) else ''}
<h2>Questions</h2>
<div class="faq">
<h3>What is the biggest {TL1} in this list?</h3><p>{(lambda b: f"By daily capacity, {b['name']} in {b['city']}, {b['country']}, with about {b['capacity']:,} people a day." if b else "Capacity figures are not available.")(max((r for r in live if r.get('capacity')), key=lambda r: r['capacity'], default=None))}</p>
<h3>Which month has the most {NS}?</h3><p>{(lambda m: f"{dt.date(2000, m[0], 1).strftime('%B')}, with {m[1]} of the {len(live)} {NS} starting that month.")(max(((mm, sum(r['_s'].month == mm for r in live)) for mm in range(1, 13)), key=lambda x: x[1]))}</p>
<h3>How reliable are the dates?</h3><p>Dates marked confirmed were announced by the organiser and checked on {TODAY.isoformat()}. Estimated dates follow each {N}'s usual weekend and change once the organiser announces them. Each {N} page links to its source.</p>
</div>
</main>
<script>
const map = new maplibregl.Map({{ container: "map", style: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json", center: [10, 30], zoom: 1.5, attributionControl: false, cooperativeGestures: true }});
let pick = () => {{}}, ALL = [];
map.on("style.load", () => map.setProjection({{ type: "globe" }}));
map.addControl(new maplibregl.AttributionControl({{ compact: true }}), "top-right");
map.on("load", async () => {{
  const all = (ALL = await fetch("data.json").then((r) => r.json()));
  addSunShade(map, 0.16);
  map.addSource("f", {{ type: "geojson", data: {{ type: "FeatureCollection", features: all.map((f) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [f.lng, f.lat] }}, properties: f }})) }} }});
  map.addLayer({{ id: "f", type: "circle", source: "f", paint: {{ "circle-radius": ["case", ["==", ["get", "slug"], ""], 12, 6], "circle-color": ["get", "color"], "circle-opacity": .85, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 }} }});
  const pop = new maplibregl.Popup({{ closeButton: false, offset: 10 }});
  const show = (f) => pop.setLngLat([f.lng, f.lat]).setHTML(`<b>${{f.name}}</b><br>${{f.when}}<br>${{f.city}}, ${{f.country}}<br><a href="{P}/${{f.slug}}/">Open guide →</a>`).addTo(map);
  map.on("mouseenter", "f", () => (map.getCanvas().style.cursor = "pointer")); map.on("mouseleave", "f", () => (map.getCanvas().style.cursor = ""));
  map.on("click", "f", (e) => select(e.features[0].properties.slug, "map"));
  pick = (slug, from) => {{
    const f = all.find((x) => x.slug === slug); if (!f) return;
    map.setPaintProperty("f", "circle-radius", ["case", ["==", ["get", "slug"], slug], 12, 6]);
    if (from !== "map") map.easeTo({{ center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 2.6), duration: 700, padding: {{ bottom: 170 }} }});
  }};
}});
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
document.querySelectorAll(".card").forEach((c) => (c.onclick = (e) => {{ if (e.target.tagName !== "A") {{ select(c.dataset.s, "card"); document.getElementById("map").scrollIntoView({{ behavior: "smooth", block: "center" }}); }} }}));
// filters: region and month narrow the globe, the timeline and the cards together
const F = {{ r: "", m: "0", t: "" }};
const ok = (f) => (!F.r || f.region === F.r) && (F.m === "0" || String(f.month) === F.m) && (!F.t || f.topic === F.t);
function applyFilters() {{
  const vis = ALL.filter(ok), set = new Set(vis.map((f) => f.slug));
  document.querySelectorAll(".gb, .card").forEach((e) => (e.hidden = !set.has(e.dataset.s)));
  if (map.getLayer("f")) map.setFilter("f", ["in", ["get", "slug"], ["literal", [...set]]]);
  document.getElementById("count").textContent = `${{vis.length}} {N}${{vis.length === 1 ? "" : "s"}} shown`;
  if (vis.length && map.getLayer("f")) {{
    const b = new maplibregl.LngLatBounds(); vis.forEach((f) => b.extend([f.lng, f.lat]));
    F.r || F.m !== "0" || F.t ? map.fitBounds(b, {{ padding: {{ top: 60, left: 60, right: 60, bottom: 200 }}, maxZoom: 4.5, duration: 800 }}) : map.easeTo({{ center: [10, 30], zoom: 1.5, duration: 800 }});
    const sc = document.getElementById("tlScroll"); sc.scrollTo({{ left: Math.max(0, (dayOf(vis[0].start) / {total}) * sc.scrollWidth - 40), behavior: "smooth" }});
  }}
}}
const bind = (sel, key, attr) => document.querySelectorAll(sel + " button").forEach((b) => (b.onclick = () => {{
  document.querySelectorAll(sel + " button").forEach((x) => x.classList.toggle("on", x === b)); F[key] = b.dataset[attr]; applyFilters();
}}));
bind("#fRegion", "r", "r"); bind("#filters", "m", "m"); bind("#fTopic", "t", "t");
map.on("load", () => setTimeout(applyFilters, 600));
</script>
""" + FOOT.format(today=TODAY.isoformat())
open(os.path.join(HERE, "index.html"), "w").write(hub)

json.dump([{"category": CAT, "subcategory": SUB, "slug": r["slug"], "name": r["name"], "city": r["city"], "country": r["country"], "iso3": r.get("iso3"), "lat": r["lat"], "lng": r["lng"],
            "start": r["start"], "end": r["end"], **({"topic": r["topic"]} if TOPICS else {}), "region": region(r), "month": r["_s"].month, "when": span(r), "confirmed": conf(r), "genres": r.get("genres") or [], "capacity": r.get("capacity"),
            "website": r.get("website"), "note": r.get("note"), "source": r.get("source"), "founded": r.get("founded"), "color": colour(r)} for r in live], open(os.path.join(HERE, "data.json"), "w"), ensure_ascii=False, separators=(",", ":"))
open(os.path.join(HERE, "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    f"  <url><loc>{SITE}{P}/</loc><lastmod>{TODAY}</lastmod></url>\n" +
    "".join(f"  <url><loc>{SITE}{P}/{r['slug']}/</loc><lastmod>{TODAY}</lastmod></url>\n" for r in live + [x for x in off if x.get("status") == "cancelled"]) + "</urlset>\n")
print(f"{PATH}: {len(live)} live ({n_conf} confirmed), {len(off)} outside the window or off, {countries} countries")

# Old addresses keep working: a page that points browsers and search engines at the new one.
def moved(old_dir, new_url):
    os.makedirs(old_dir, exist_ok=True)
    open(os.path.join(old_dir, "index.html"), "w").write(f'<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="{new_url}"><meta http-equiv="refresh" content="0;url={new_url}"><p><a href="{new_url}">This page moved to {new_url}</a></p></html>\n')
if CFG.get("movedFrom"):
    OLD = os.path.join(ROOT, CFG["movedFrom"])
    moved(OLD, SITE + P + "/")
    for r in live: moved(os.path.join(OLD, r["slug"]), f"{SITE}{P}/{r['slug']}/")
