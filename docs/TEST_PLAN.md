# Verification · 17 December 2026
From repository root with Node 22 and PostgreSQL 16 binaries on PATH, as an
unprivileged user, run the following on a clean checkout.

```sh
node --check app.js
node build_guide.mjs
node api/bake.mjs
git diff --exit-code
node --test
bash tests/schema.sh
```

At d96c78a both generators reproduced tracked outputs (133 income and 140
corporate records). Node 22.23.1 discovered zero baseline tests. The separate
live command below passed against public services. It depends on external data
and latency, so keep it outside deterministic CI.

```sh
node api/worker/smoke.mjs
```

At e114ee5 syntax and generator checks passed. Five Node tests passed covering
sitemap paths, guide metadata, REST, MCP inventory and error handling.
A temporary Unix socket cluster loaded synthetic rows, rejected missing schema
versions, invalid latitude, negative price, lowercase currency, empty intervals
and excess stock, then confirmed rollback. Local initdb required shared memory
permission. [Hosted CI passed](https://github.com/boogaav/civ-fm/actions/runs/50075017822).
No existing general lint, type or bundle command. No UI changed. Mobile,
keyboard, screen reader, load and browser journeys remain untested here.

Before Sprint 1 acceptance test globe/directory/API parity, mobile interaction,
keyboard fallback, no-JS HTML, crawl paths, stale sources and invalid filters.
Carry PRD §29 cases forward per feature. Include tenant isolation and revoked
grants before messaging, concurrent holds and replay before commerce.

## Sprint 1 · locality contract
Run node api/build_localities.mjs before the clean diff check. On 2026-12-21
all ten Node tests passed including static/Worker parity, accent handling,
bad filters, draft exclusion and validation failures. Schema rollback passed.
The new route was exercised in process only. Live smoke targets the old deployment.

## Sprint 1 · directory preview, 2026-12-21
Run node discover/build.mjs after the locality generator. Preview /discover/
from a local HTTP server rooted at the checkout. Chrome at 360px and 1280px
passed horizontal overflow, Mũi Né filtering, zero results and reset checks.
Both towns remained visible without JavaScript. Clicking the Phan Rang map
marker loaded the existing globe at 108.98858 E, 11.56432 N, zoom 8.
WebKit launch stalled with a mismatched cached browser and was stopped.
Physical phones and screen readers remain untested. All 12 Node tests and
temporary database rollback passed. CI checks generated content and ID parity.

## Town detail previews · 2026-12-21
At 3960c1c all 13 Node tests passed. Rebuilds produced no tracked diffs.
The directory suite verifies that the two reviewed towns match their visible
coordinates, source links, canonical metadata and Place JSON-LD. It also
rejects leftover town folders. Temporary PostgreSQL rollback passed.

In local Chrome at 360px and 1280px, switch to Kitesurfing and check that
only reviewed destinations appear. Switch back to All towns, search for Mũi Né,
follow the town guide, then the Phan Rang link. Both pages fit without
horizontal scroll. With JS disabled the Phan Rang page remained reachable.
The globe centered at Phan Rang at zoom 8. Basemap requests were interrupted
during the handoff or browser closure. Full tile coverage was not tested.

Listen for civ:discovery on document before page scripts run. The local test
observed vertical_select, search with a result count and town_view, without
the search text. The preview has no analytics transport or storage. Preserve
consent controls before wiring events to any remote service.

## Destination activity review · 2026-12-21
At a52ffb9 all 16 Node tests passed. The temporary database rollback and
generator parity checks passed. In local Chrome at 360 and 1280 pixels,
Kitesurfing returned two destinations. Searching Mỹ Hòa narrowed the pins
and directory to Phan Rang. Both town guides remained navigable, including
the Phan Rang link without JavaScript. The globe centered on the town at
zoom 8. Some tile requests were aborted during navigation or teardown.
No claim of full tile coverage, deployed API behavior or launch verification.

## Spot previews and publication checks · 2026-12-21
At 8de9cbe all 20 Node tests, generator parity, syntax checks and temporary
PostgreSQL rollback passed. T-004 covers synthetic school and spot exclusions.
T-005 and T-032 check both area pages against source data and structured
markup. T-006 covers area search by locality and accented name only.

In Chrome at widths 360 and 1280, follow the Phan Rang guide to My Hoa
Lagoon, the footer link to Mui Ne Beach and the breadcrumb to Mui Ne.
The local test verified both headings, spot_view, no horizontal overflow,
and the first area link with scripts disabled. The separate Phan Rang globe
check reached zoom 8. Some tile requests were interrupted during navigation
or teardown. No claim of full basemap coverage or deployed route testing.

## D05 catalog contracts · 2026-12-21

At bc06749 all 25 Node tests, script syntax checks, deterministic rebuilds
and the disposable PostgreSQL rollback passed. The local Chrome check
intercepted requests with in-memory HTML and the existing stylesheet at
360 and 1280 pixels, with JavaScript disabled. School → lesson → school
navigation passed at both widths without horizontal overflow.

T-002 and T-004 cover canonical paths, markup escaping, expiry and parent
withdrawal. T-007 uses synthetic December–February coverage, skill and
unknown-field cases. T-010 checks anonymous Worker response and rejection
paths in process. The positive result uses a synthetic catalog injected
into the query function. No approved provider records exist and no merchant
pages were written. Replace the empty-catalog assertions with approved-ID
parity checks during the first real data review.

## D06 discovery contract · 2026-12-21
At baf3c5d all 31 Node tests, generator and syntax checks, and temporary
PostgreSQL rollback passed. The Node suite compares the static contract to
the in-process Worker, exercises each filter, rejects duplicates, checks
unknown parameters and unsupported methods, and compares response fields.

Independent local checks used Swagger Parser 13.1.0 and Ajv 8.20.0 with
ajv-formats 3.0.1 installed outside the repository. The parser accepted the
document. After dereferencing, Ajv 2020 validated HTTP 200 and 400 bodies
for all four routes and the populated synthetic school and experience
responses. Both synthetic schemas rejected an injected availability field.
These external checks are separate from dependency-free CI. No live Worker
was changed or tested for this preview.

## D07 static publication · 2026-12-21
At 1c8ceeb, all 36 Node tests and the temporary PostgreSQL suite passed.
The four generators left tracked HTML, API data, robots, llms and sitemap
unchanged. Run node --test tests/index-policy.test.mjs for the focused checks.

Temporary fixtures exercise indexing, reversion to preview and removal.
Tests reject stale approvals, duplicate and unsafe paths, unlisted files,
symlinks, stale internal links, and inconsistent canonical, Open Graph,
JSON-LD or sitemap URLs. The repository check inventories discover/ and
api/v1/. It checks the current generator markup and file names only. It
cannot detect secrets inside allowed files or verify the deployed server,
CDN, crawler behavior or other repository paths.
