#!/usr/bin/env python3
"""Site-wide SEO check over the built files. Run after a build; exits 1 on a blocking problem.
Usage: python3 seo_audit.py            summary + problems
       python3 seo_audit.py --json     machine-readable (for tracking over time: docs/seo/)
Checks every index.html: title, description, canonical, one h1, noindex vs sitemap,
internal links that point nowhere, structured data, and pages no other page links to."""
import collections, glob, html, json, os, re, sys, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__)); SITE = "https://civ.fm"
SKIP = ("projects/", "search/", "vendor/", "docs/", "tests/", "data/", "raw/", "node_modules/", "civic/constitutions/")
pages = {}
for f in glob.glob(os.path.join(ROOT, "**", "index.html"), recursive=True):
    rel = os.path.relpath(os.path.dirname(f), ROOT).replace(os.sep, "/")
    path = "/" if rel == "." else "/" + rel + "/"
    if path[1:].startswith(SKIP): continue
    s = open(f, encoding="utf-8", errors="replace").read()
    g = lambda rx: (m.group(1).strip() if (m := re.search(rx, s, re.I | re.S)) else "")
    pages[path] = {
        "title": html.unescape(g(r"<title>(.*?)</title>")), "desc": html.unescape(g(r'<meta name="description" content="(.*?)"')),
        "canonical": g(r'<link rel="canonical" href="(.*?)"'), "h1": len(re.findall(r"<h1[\s>]", s, re.I)),
        "noindex": bool(re.search(r'<meta name="robots" content="[^"]*noindex', s, re.I)), "moved": "http-equiv=\"refresh\"" in s,
        "ld": len(re.findall(r"application/ld\+json", s)), "words": len(re.sub(r"<script.*?</script>|<style.*?</style>|<[^>]+>", " ", s, flags=re.S).split()),
        "links": {re.sub(r"[?#].*", "", urllib.parse.urljoin(path, h)) for h in re.findall(r'href="([^"]*)"', s)
                  if not re.match(r"[a-z]+:|//|#|data:", h) and "${" not in h and "{" not in h and not re.search(r"\.(css|js|json|xml|txt|svg|png|ico)$", h)} - {""}}
sitemap = set()
for f in [os.path.join(ROOT, "sitemap.xml")] + glob.glob(os.path.join(ROOT, "*", "sitemap.xml")) + glob.glob(os.path.join(ROOT, "*", "*", "sitemap.xml")):
    sitemap |= {u.replace(SITE, "") for u in re.findall(r"<loc>(.*?)</loc>", open(f).read())}
live = {p: d for p, d in pages.items() if not d["moved"]}
inbound = collections.Counter(l for d in live.values() for l in d["links"])
P = collections.defaultdict(list)   # problem -> pages
for p, d in live.items():
    idx = not d["noindex"]
    if idx and not d["title"]: P["BLOCK no title"].append(p)
    if idx and d["canonical"] != SITE + p: P["BLOCK canonical missing or wrong"].append(p)
    if idx and p not in sitemap: P["indexable but not in a sitemap"].append(p)
    if not idx and p in sitemap: P["BLOCK noindex page listed in a sitemap"].append(p)
    if idx and not d["desc"]: P["no meta description"].append(p)
    if idx and d["h1"] != 1: P["h1 count is not 1"].append(p)
    if idx and len(d["title"]) > 65: P["title over 65 characters"].append(p)
    if idx and len(d["desc"]) > 300: P["description over 300 characters"].append(p)
    if idx and not d["ld"]: P["no structured data"].append(p)
    if idx and d["words"] < 150: P["under 150 words of text"].append(p)
    if idx and p != "/" and not inbound[p]: P["no internal link points here"].append(p)
    for l in d["links"]:
        t = l if l.endswith("/") else l
        if not (os.path.exists(os.path.join(ROOT, t.lstrip("/"))) or os.path.exists(os.path.join(ROOT, t.lstrip("/"), "index.html"))): P["BLOCK broken internal link"].append(p + " -> " + l)
for key, name in (("title", "duplicate title"), ("desc", "duplicate description")):
    seen = collections.defaultdict(list)
    for p, d in live.items():
        if d[key] and not d["noindex"]: seen[d[key]].append(p)
    for v in seen.values():
        if len(v) > 1: P[name].append(" = ".join(sorted(v)[:3]) + (" ..." if len(v) > 3 else ""))
for u in sitemap:
    if u not in live: P["BLOCK sitemap URL has no page" if u not in pages else "BLOCK sitemap lists a redirect page"].append(u)
# ---- AI-answer readiness (AEO): can an assistant find, read and quote us? ----
robots = open(os.path.join(ROOT, "robots.txt")).read(); llms = open(os.path.join(ROOT, "llms.txt")).read()
if re.search(r"User-agent:\s*(GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|PerplexityBot|Google-Extended)[\s\S]{0,80}Disallow:\s*/\s", robots, re.I): P["BLOCK robots.txt shuts out an AI crawler"].append("/robots.txt")
for f in glob.glob(os.path.join(ROOT, "*", "*", "*", "index.html")) + glob.glob(os.path.join(ROOT, "events", "*", "*", "index.html")):
    rel = "/" + os.path.relpath(os.path.dirname(f), ROOT) + "/"
    if rel not in live or live[rel]["noindex"] or not os.path.exists(os.path.join(ROOT, rel.strip("/").split("/")[0], rel.strip("/").split("/")[1], "sitemap.xml")) and not rel.startswith("/events/"): continue
    t = open(f, encoding="utf-8").read()
    if "FAQPage" not in t: P["AEO event or calendar page without FAQ markup"].append(rel)
    if not re.search(r'<p class="(lede|lead)">[^<]{60,}', t): P["AEO no direct answer paragraph at the top"].append(rel)
    if not re.search(r"20\d\d-\d\d-\d\d", t): P["AEO no visible check date"].append(rel)
for c in ["/events/", "/music/festivals/", "/sport/motorsport/", "/tech/conferences/", "/events/2027/", "/events/in/"]:
    if c not in llms: P["AEO llms.txt does not mention"].append(c)
summary = {"pages": len(live), "indexable": sum(not d["noindex"] for d in live.values()), "redirect_pages": len(pages) - len(live),
           "in_sitemaps": len(sitemap), "problems": {k: len(v) for k, v in sorted(P.items())}}
if "--json" in sys.argv: print(json.dumps({"summary": summary, "problems": P}, indent=1, ensure_ascii=False))
else:
    print(json.dumps(summary, indent=1))
    for k, v in sorted(P.items()): print(f"\n{k} ({len(v)}):", *v[:8], sep="\n  ")
sys.exit(1 if any(k.startswith("BLOCK") for k in P) else 0)
