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
