# Search baseline
build_guide.mjs derives guide HTML, robots, sitemap and llms.txt from explain.js
and route definitions. Twelve sitemap URLs resolve locally. robots allows /
and excludes /projects/. The guide has a canonical, description, Open Graph and
WebPage JSON-LD. The globe root has a title but lacks a canonical, description
and JSON-LD. Query-driven layers rely on JavaScript. Actual indexing is unknown.

For Sprint 1 generate linked HTML for verified destinations, spots, schools
and experiences. Use localized canonical paths and permanent redirects for
renames. Keep empty filters and duplicate permutations out of the sitemap.
Show evidence, last verification and source links in HTML. Emit structured
facts only when visible and supported. Validate status, canonical, crawl rules,
mobile rendering and no-JS navigation before requesting indexing.

## Discovery page lifecycle
The public-safe preview set consists of the directory, reviewed Vietnamese
towns and reviewed area pages. The separate approvals list in
discover/index-policy.mjs is empty. No discovery URL enters the sitemap.
The existing twelve sitemap URLs and all generated pages remain unchanged.

When a page is cleared for indexing, review its content, sources, links and
metadata. Add the specific entity ID and relative path to the approval list.
Update the preview-only test expectations for the intended release, regenerate
the guide and discovery pages, and review the resulting diff. A route change
invalidates the old pair. An unchanged route still needs editorial review
when its content changes. The policy does not perform content verification.

Withdrawing indexing means removing the pair and rebuilding. For complete
removal also withdraw the underlying record, remove related links and stale
tracked outputs, and check all projections. After an approved release verify
the former URL, API, caches and search results. The checker reports leftover
files without deleting them. Noindex is a crawler instruction. Keep private
or unapproved data out of both Git and generated files.

## Site-wide audit · 2026-12-23
Run python3 seo_audit.py after any build. It reads every built page and
fails on a missing title, a missing or wrong canonical, a broken internal
link, a noindex page in a sitemap or a sitemap entry without a page. It
reports missing descriptions, heading counts, long titles, thin pages,
pages without structured data and pages nothing links to. CI runs it.
docs/seo/baseline.json records the counts; rerun with --json to compare.

First run: 703 indexable pages, 696 in sitemaps. Found and fixed: the globe
home page had no description, canonical, heading or structured data; five
more tool pages lacked a canonical; seven cancelled-event pages were not
linked or listed; 161 titles ran past 65 characters; category hubs were
thin. After the fixes only seven map-first pages remain under 150 words.
Search performance itself needs Google Search Console and Bing Webmaster
Tools, which are the owner's accounts.

## Calendars and AI-answer checks · 2026-12-24
python3 build_calendars.py writes one page per month of 2027 and one per
country with eight or more events (33 pages), each with a direct answer, a
table grouped by section, four questions and ItemList and FAQ markup. They
are linked from /events/ and listed in events/sitemap.xml and llms.txt.

seo_audit.py now also checks what an AI assistant needs: no AI crawler shut
out in robots.txt, llms.txt naming the event sections and calendars, and on
every event and calendar page a direct answer paragraph, FAQ markup and a
visible check date. All pass. Not checked: whether assistants actually cite
the site, which needs real queries run against them.
