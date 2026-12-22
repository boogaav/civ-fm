#!/usr/bin/env python3
"""Tell IndexNow search engines (Bing, Yandex, Seznam, Naver; ChatGPT search reads
Bing's index) which civ.fm pages are new or changed. Google does not take part:
submit sitemaps in Search Console for Google.
Usage: python3 indexnow.py [sitemap url ...]   (default: both civ.fm sitemaps)"""
import os, json, re, sys, urllib.request
KEY = "c4991723a93f2fe624b422712207c5d2"  # proven by https://civ.fm/c4991723a93f2fe624b422712207c5d2.txt
maps = sys.argv[1:] or ["https://civ.fm/sitemap.xml"] + [l.split(": ", 1)[1] for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "robots.txt")).read().splitlines() if l.startswith("Sitemap: ") and l.count("/") > 3]
urls = [u for m in maps for u in re.findall(r"<loc>(.*?)</loc>", urllib.request.urlopen(m, timeout=60).read().decode())]
assert urls and all(u.startswith("https://civ.fm/") for u in urls), "only civ.fm pages"
body = json.dumps({"host": "civ.fm", "key": KEY, "keyLocation": f"https://civ.fm/{KEY}.txt", "urlList": urls}).encode()
r = urllib.request.urlopen(urllib.request.Request("https://api.indexnow.org/indexnow", body, {"Content-Type": "application/json; charset=utf-8"}), timeout=60)
print("IndexNow:", r.status, len(urls), "urls")  # 200 or 202 = accepted
