"""Checks every route in immigration/data: right shape, official address, live page, proof phrase on the page.

Usage: python3 immigration/check.py [ISO3 ...] [--offline]     exit code 1 if anything must be fixed
Results go to immigration/checked.json (one key per address), which the site shows next to each link.
"""
import collections, datetime, html, json, pathlib, re, shutil, subprocess, sys, tempfile, time, unicodedata, urllib.error, urllib.parse, urllib.request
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

def lane(urls):
    """One site, one page after another. After two failures in a row the rest of that site is left for a person."""
    out, failed = {}, 0
    for u in urls:
        got = visit(u) if failed < 2 else ("retry", "")
        if got[0] == "retry" and failed < 2:
            time.sleep(3); got = visit(u)
        failed = failed + 1 if got[0] == "retry" else 0
        out[u] = ("blocked", "") if got[0] == "retry" else got
    return out

def fetch(urls):
    """At most two visits at a time per site."""
    sites = collections.defaultdict(list)
    for u in urls: sites[urllib.parse.urlparse(u).hostname].append(u)
    lanes = [s[i::2] for s in sites.values() for i in (0, 1) if s[i::2]]
    pages = {}
    for got in ThreadPoolExecutor(64).map(lane, lanes): pages.update(got)
    return pages

AGENT = "civ-fm-link-check/1.0 (+https://civ.fm)"

def pdf(body):
    """Text of a PDF through macOS PDFKit; on another system PDF routes show as missing."""
    if not shutil.which("osascript"): return ""
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(body); f.flush()
        js = "ObjC.import('PDFKit');function run(a){return $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(a[0])).string.js}"
        return norm(subprocess.run(["osascript", "-l", "JavaScript", "-e", js, f.name], capture_output=True, text=True).stdout)

def visit(url):
    try:
        u = urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~")
        req = urllib.request.Request(u, headers={"User-Agent": AGENT, "Accept-Language": "en"})
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read(6_000_000)
            page = pdf(body) if body[:5] == b"%PDF-" else text(body.decode(r.headers.get_content_charset() or "utf-8", "replace"))
            # an anti-robot page is not the page we asked for
            return ("blocked", "") if re.search(r"radware page|just a moment\.\.\.|incapsula|captcha-delivery|request unsuccessful|request access|access denied", page[:3000]) else ("ok", page)
    except urllib.error.HTTPError as e:
        return ("dead" if e.code in (404, 410) else "retry" if e.code == 429 or e.code >= 500 else "blocked"), ""
    except urllib.error.URLError as e:
        if "CERTIFICATE_VERIFY" not in str(e): return "retry", ""
        # curl uses the computer's own list of authorities, which knows more of them; it still refuses a bad certificate
        got = subprocess.run(["curl", "-sfL", "--max-time", "15", "-A", AGENT, "--", u], capture_output=True)
        return ("blocked", "") if got.returncode else ("ok", pdf(got.stdout) if got.stdout[:5] == b"%PDF-" else text(got.stdout.decode("utf-8", "replace")))
    except Exception:  # time-outs and dropped connections
        return "retry", ""

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    files = sorted((HERE / "data").glob("*.json"))
    data = {f.stem: json.loads(f.read_text()) for f in files if not args or f.stem in args}
    bad = {iso: b for iso, d in data.items() if (b := shape(iso, d))}
    for iso, b in bad.items(): print(iso, *b, sep="\n   ")
    if "--offline" in sys.argv: return bool(bad)
    urls = sorted({r["url"] for d in data.values() for r in d["routes"]})
    pages = fetch(urls)
    # with a country list, print only, so that parallel runs do not overwrite each other's results
    store, saved = {}, HERE / "checked.json"
    before = json.loads(saved.read_text()) if saved.exists() else {}
    today, count = datetime.date.today().isoformat(), {}
    recent = (datetime.date.today() - datetime.timedelta(days=60)).isoformat()
    for iso, d in data.items():
        for r in d["routes"]:
            state, body = pages[r["url"]]
            if state == "ok" and norm(r["proof"]) not in body: state = "missing"
            old = before.get(f"{iso}|{r['name']}", ["", "", ""])
            # `seen`: a person opened the page in a browser on that day and compared every field
            if state in ("blocked", "missing") and r.get("seen"): state, day = "seen", r["seen"]
            # a site that is busy today keeps its last good check, with the date of that check
            elif state == "blocked" and old[0] == "ok" and old[1] >= recent and old[2:] == [r["url"]]: state, day = "earlier", old[1]
            else: day = today
            store[f"{iso}|{r['name']}"] = ["ok" if state in ("seen", "earlier") else state, day, r["url"]]
            count[state] = count.get(state, 0) + 1
            if state not in ("ok", "seen", "earlier"): print(f"{state:8}{iso} {r['name']}  {r['url']}")
    if not args: saved.write_text(json.dumps(store, ensure_ascii=False, indent=0, sort_keys=True) + "\n")
    print(len(data), "countries,", sum(len(d["routes"]) for d in data.values()), "routes:", count)
    return bool(bad) or "dead" in count

if __name__ == "__main__":
    sys.exit(main())
