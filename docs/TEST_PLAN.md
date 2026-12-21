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
