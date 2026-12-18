# Implementation tracker
Owner of approval is Booga. Sprint 0 approved by Booga on 2026-12-18 (Vietnam time). Sprint 1 — Discover Earth is authorized. Production deployment and main merge remain prohibited. IDs map to PRD sections.

| Task | Requirement | Sprint | Description | Depends on | Acceptance | Status | Implementation | Test evidence | Commit | Limitation | Next action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| F01 | §§25,27,34 | 0 | Preserve brief and isolate work | d96c78a | Exact copy on dedicated branch | Done | PRD.md on develop/civ-platform | cmp against supplied file | 0e3d382 | Public repo | Keep version history |
| F02 | §§14,15,28 | 0 | Audit app and stores | F01 | Trace globe, APIs, data and release | Done | ARCHITECTURE.md and ADR 0001 | Clean rebuild, live smoke passed | c4b0a2e | Repository inspection only | Preserve adapters |
| F03 | §§12,28 | 0 | Define relational model | F01 | Test valid links, invalid writes and rollback | Done | db/catalog.sql and DATA_MODEL.md | Six rejections and rollback passed | e114ee5, c4b0a2e | Catalog subset executable | Validate source fields after approval |
| F04 | §§26,29 | 0 | Automate regression checks | F01 | Offline checks pass on GitHub | Done | tests and platform.yml | Five Node passes and CI 50075017822 | 0e3d382, e114ee5 | No mobile journey | Add browser parity in Sprint 1 |
| F05 | §§16–18,25,28 | 0 | Record delivery and discovery gates | F02,F03,F04 | Cover deployment, SEO, AI and security | Done | DEPLOYMENT.md, SEO_STRATEGY.md, AI_DISCOVERY.md, SECURITY.md | TEST_PLAN.md and rollback rehearsal | 6c5dfde | No staging migration | Review gates |
| F06 | §§25,31 | 0 | Founder review | F01–F05 | PR and tracker available | Done | SPRINT_0.md and this tracker | See TEST_PLAN.md | PR head | Founder approved Sprint 1 only | Proceed to D01 |
| D01 | §§6,13,28 | 1 | Verify Vietnam kite sources and reuse rights | Founder approval | Every fact attributable and dated | In progress | docs/SOURCES_VIETNAM_KITE.md | Two GeoNames records and eight merchant sites checked 2026-12-18; CC BY terms reviewed | 64e5404 | Spot coordinates and merchant reuse/confirmation pending | Verify remaining source fields |
| D02 | §§12,18,28 | 1 | Shared projection and API | D01 for public merchant data | Stable IDs and validated responses | Ready (geography and tests only) | — | — | — | Merchant data gated; no fixture publishing | Implement attributed geography and synthetic contract tests |
| D03 | §§8,16,17,28 | 1 | Globe, static directory and filters | D02 | Mobile, no-JS pages, analytics and parity pass | Backlog | — | — | — | Pending projection | Test shared IDs |
