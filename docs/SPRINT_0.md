# CIV.FM · Sprint 0 founder review

The existing globe and public data services can stay in place. Sprint 0 adds
regression checks and a tested relational catalog design without changing the
live application. Review develop/civ-platform against main from d96c78a.

## Demonstration and evidence
Run node --test and bash tests/schema.sh from the branch with Node 22 and
PostgreSQL 16 installed. See [test instructions](TEST_PLAN.md) for generator
and live smoke commands. Five offline tests, both generators, syntax checks,
the live REST/MCP smoke suite and schema rollback passed. See the
[tracker](DEVELOPMENT_TRACKER.md) for F01–F06, requirements and commits.

## Decisions and limits
Keep GitHub Pages, MapLibre, existing CSS and Workers. Test PostgreSQL in
isolation. Only catalog relations are executable. Other domains are designed
in [the model](DATA_MODEL.md). No production migration or new paid service.
The existing 12 sitemap routes resolve locally and the guide has WebPage
JSON-LD. The root lacks canonical and description tags. Six existing MCP
tools cover civic data. Search indexing, browser usability and traffic
capacity remain unverified. No marketplace listings, merchant registration,
booking or payment activation in this milestone.

## Founder decision
Approve Sprint 1, Discover Earth, to start with Vietnam kitesurfing source
verification. Acceptance requires matching map, directory and API data,
usable mobile filters, independently indexable destination, spot, school
and experience HTML without JavaScript, and no invented commercial facts.
Merge and production release remain separate decisions.
