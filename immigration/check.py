"""Checks every route in immigration/data: right shape, official address, live page, proof phrase on the page.

Usage: python3 immigration/check.py [ISO3 ...] [--offline]     exit code 1 if anything must be fixed
Results go to immigration/checked.json (one key per address), which the site shows next to each link.
"""
import datetime, html, json, pathlib, re, sys, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).parent
TYPES = "free work talent jobseeker remote study youth business invest family ancestry retire protection permanent citizenship".split()
# addresses only a government can hold
GOV = re.compile(r"(^|\.)(gov|gob|gouv|gub|govt|go|gc|gv|guv|govern|government|mil)(\.[a-z]{2})$|\.gov$|\.gov\.[a-z]{2}$|(^|\.)(canada\.ca|europa\.eu|admin\.ch|overheid\.nl|bund\.de|gouvernement\.fr|gob\.es|belgium\.be|public\.lu|gov\.scot|gov\.wales)$")

def official(host, extra=()):
    host = host.lower().removeprefix("www.")
    return bool(GOV.search(host)) or any(host == h or host.endswith("." + h) for h in extra)

def norm(s):
    s = unicodedata.normalize("NFKC", html.unescape(s)).lower()
    s = re.sub(r"[‘’`´]", "'", re.sub(r"[“”„«»]", '"', re.sub(r"[‐-―]", "-", s)))
    return re.sub(r"\s+", " ", s).strip()

def text(raw):
    raw = re.sub(r"(?is)<style.*?</style>|<!--.*?-->", " ", raw)
    return norm(re.sub(r"<[^>]+>", " ", raw)) + " " + norm(re.sub(r"</?(a|b|strong|em|span|i|abbr)\b[^>]*>", "", raw))

assert official("www.gov.uk") and official("uscis.gov") and official("moj.go.jp") and official("sede.gob.es") and official("esteri.gov.it") and not official("gov-visa-help.com") and not official("visa.com") and not official("go.com")
assert norm("EU&nbsp;Blue  Card – “x”") == 'eu blue card - "x"' and "a b" in text("<p>a</p><p>b</p>")

def shape(iso, d):
    bad = []
    if d.get("iso") != iso: bad.append("iso does not match the file name")
    hosts = d.get("hosts", {})
    host = lambda u: urllib.parse.urlparse(u).hostname or ""
    if not d.get("authority", {}).get("name") or not official(host(d["authority"].get("url", "")), hosts): bad.append("authority needs a name and an official address")
    seen = set()
    for r in d.get("routes", []):
        n = r.get("name", "?")
        def say(t): bad.append(f"{n}: {t}")
        if r.get("type") not in TYPES: say(f"unknown type {r.get('type')}")
        if not r.get("who") or len(r["who"]) > 110: say("who is empty or over 110 characters")
        if not 1 <= len(r.get("needs", [])) <= 4 or any(len(x) > 90 for x in r["needs"]): say("needs 1 to 4 items of at most 90 characters")
        if r.get("leads") not in ("yes", "no", None) or r.get("status") not in ("open", "paused", "closed"): say("bad leads or status")
        if not r.get("url", "").startswith("https://") and not r.get("url", "").startswith("http://"): say("url is missing")
        elif not official(host(r["url"]), hosts): say(f"{host(r['url'])} is not a government address; use one, or explain it in hosts")
        elif urllib.parse.urlparse(r["url"]).path in ("", "/") and not urllib.parse.urlparse(r["url"]).query: say("url is a home page")
        if not 2 <= len(r.get("proof", "").split()) <= 12 and not re.search(r"[぀-ヿ一-鿿가-힣฀-๿]", r.get("proof", "")): say("proof must be 2 to 12 words")
        if (n, r.get("url")) in seen: say("listed twice")
        seen.add((n, r.get("url")))
    if len(d.get("routes", [])) < 3: bad.append("fewer than 3 routes")
    return bad

def fetch(url):
    try:
        u = urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~")
        req = urllib.request.Request(u, headers={"User-Agent": "civ-fm-link-check/1.0 (+https://civ.fm)", "Accept-Language": "en"})
        with urllib.request.urlopen(req, timeout=40) as r:
            body = r.read(6_000_000)
            if r.headers.get_content_type() == "application/pdf": return "blocked", ""  # opens, but the text cannot be read here
            page = text(body.decode(r.headers.get_content_charset() or "utf-8", "replace"))
            # an anti-robot page is not the page we asked for
            return ("blocked", "") if re.search(r"radware page|just a moment\.\.\.|incapsula|captcha-delivery|request unsuccessful", page[:3000]) else ("ok", page)
    except urllib.error.HTTPError as e:
        return ("dead" if e.code in (404, 410) else "blocked"), ""
    except Exception:
        return "blocked", ""

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    files = sorted((HERE / "data").glob("*.json"))
    data = {f.stem: json.loads(f.read_text()) for f in files if not args or f.stem in args}
    bad = {iso: b for iso, d in data.items() if (b := shape(iso, d))}
    for iso, b in bad.items(): print(iso, *b, sep="\n   ")
    if "--offline" in sys.argv: return bool(bad)
    urls = sorted({r["url"] for d in data.values() for r in d["routes"]})
    pages = dict(zip(urls, ThreadPoolExecutor(12).map(fetch, urls)))
    # with a country list, print only, so that parallel runs do not overwrite each other's results
    store = {}
    today, count = datetime.date.today().isoformat(), {}
    for iso, d in data.items():
        for r in d["routes"]:
            state, body = pages[r["url"]]
            if state == "ok" and norm(r["proof"]) not in body: state = "missing"
            store[f"{iso}|{r['name']}"] = [state, today]
            count[state] = count.get(state, 0) + 1
            if state != "ok": print(f"{state:8}{iso} {r['name']}  {r['url']}")
    if not args: (HERE / "checked.json").write_text(json.dumps(store, ensure_ascii=False, indent=0, sort_keys=True) + "\n")
    print(len(data), "countries,", sum(len(d["routes"]) for d in data.values()), "routes:", count)
    return bool(bad) or "dead" in count

if __name__ == "__main__":
    sys.exit(main())
