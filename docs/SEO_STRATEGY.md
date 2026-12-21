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
