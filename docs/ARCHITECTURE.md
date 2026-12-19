# Repository audit · 17 December 2026

At inspection GitHub had only main, no PRs returned across all states and a clean
checkout at d96c78a. Six recent snapshot refreshes followed fbc40cc (browser
smoke), c298249 (Searchlight UI) and 35daf13 (US history). Pages 50003381363
and feeds 50003339858 succeeded. Neither exercised marketplace contracts.

## Existing paths

- index.html loads MapLibre GL 5.6.0 from unpkg and classic scripts. app.js
  sets globe projection, pauses rotation on interaction and selects a point
  by click or geolocation. The dial switches Earth, Body, Home, Money, State,
  Mind and Future layers. HERE cards resolve country and local context.
  place/place.js registers a channel, uses GeoJSON feature state and region
  lookup. Reuse that pattern and style.css for overlays. Preserve ch/sub/c
  deep links and keep passion selection separate from civic channels.
- explain.js feeds build_guide.mjs. Static assets plus remote feeds power the
  browser. No package manifest, bundler or root type checker. Node bakes tax
  data. Python produces regional data and search snapshots.
- api/worker/src/index.js joins published files and a PROXY service binding.
  proxy/src/index.js caches upstream feeds. gov/relay handles Ukraine requests.
  civic/atlas/api uses D1 constitutions, sections, topics, section_topics,
  sections_fts and similarity. search/refresh.py writes daily SQLite snapshots
  keyed by market, source and captured_at, then publishes rolling history.
  Neither store models merchants. This audit inspected repository definitions,
  without reading private production rows.
- Searchlight is a US trends dashboard with history and watchlists. Its search
  intent differs from inventory discovery. Reuse its browser smoke pattern.
  track.js is an existing analytics integration point. Measure consent and
  event coverage before adding marketplace events.

## Target boundary

One marketplace codebase with identity, atlas, catalog, discovery, messaging,
agents and commerce modules. Catalog owns offers and inventory. Discovery
projects approved records into static HTML, map features and versioned JSON
using the same IDs and revision. REST and MCP adapters call shared domain
operations. Only commerce may commit a hold or booking. No new runtime yet.

Main risks are shared mutable browser globals, CDN dependence, Worker upstream
latency, drift between generated files and sources, and snapshot churn on main.
Isolate new adapters, preserve cached fallbacks, diff generators in CI and
review snapshot changes separately. See adr/0001-foundation.md.
