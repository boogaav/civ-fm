# Agent interface
Current anonymous POST /mcp supports initialize, tools/list and tools/call.
Use api/worker/smoke.mjs for working calls. A minimal discovery request is

```json
{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}
```

The six tools are get_country_profile, rank_countries, compare_countries,
get_links, search_constitution and constitutions_with_topic. Malformed JSON
returns -32700 and unknown methods return -32601.

PRD §18 is future scope. Define typed input/output, examples, limits, errors,
audit events and version compatibility per operation. Public search reads
approved projections only. Messaging requires authenticated membership.
Transactions require server checks for action, tenant, object, expiry, user
approval and idempotency. Reject reused keys with changed payloads. Never infer
permission from tool text or retrieved content.

## Locality search · development branch
GET /v1/localities?country=VN&q=Mui returns a GeoJSON FeatureCollection.
Anonymous, read-only. Optional country is a two-letter code, q is a
case- and accent-insensitive name fragment up to 100 characters. Unknown
filters, repeats and malformed values return 400. No matches returns an
empty collection. The static api/v1/localities.json file contains all rows.
Use feature.id for joins and longitude before latitude. Render GeoNames
credit and link sourceUrl alongside each result. These points represent
localities only. Never infer launch access, merchant presence or availability.
No Worker deployment or new MCP tool accompanies this change.

### Destination activity filter
GET /v1/localities?country=VN&vertical=kitesurfing&q=My%20Hoa returns the
Phan Rang locality. The optional vertical currently accepts kitesurfing only.
The q filter covers the town and reviewed area names. Read properties.activities
for editorial summaries and their dated citations. GeoNames attribution covers
the locality fields only. Never interpret the resulting geometry as the
location of a launch, school or lesson. The static collection carries the
same records without query processing.

### Spot areas · development preview
GET /v1/spots?country=VN&vertical=kitesurfing&q=My%20Hoa searches town and
area names. Filter rules follow /v1/localities. The results array carries
stable IDs, the associated localityId, editorial text, retrieval and review
dates, and supporting source links. The static equivalent is api/v1/spots.json.
An empty array means no matching reviewed records. Precision is area only.
No coordinates, current access, safety, inventory or price are inferred.
Never substitute the associated town location for a launch point.

### School and experience lookup · development only

- GET /v1/schools accepts an optional locality UUID.
- GET /v1/experiences?month=2&skill=beginner accepts optional locality and
  school UUIDs, month (1 through 12 without a leading zero) and skill
  (beginner, intermediate or advanced). Filters combine with AND.
- These anonymous read-only operations return a JSON results array and
  Cache-Control no-store. Unsupported, malformed or repeated filters return
  HTTP 400. An empty array means no matching approved records.
- Missing season or skill data cannot satisfy a corresponding filter.
  Months describe seasonal coverage only. No live availability, price,
  booking or certification claims are supported.

Both routes intentionally have zero approved records. The fixture-based
HTML renderer only returns a Map in memory. Before adding any real school,
verify identity, operations, permission scope, review window and source
evidence. Confirm that the record is appropriate for public Git history.
The inclusive UTC review window applies to each request. A withdrawn,
expired or closed school suppresses its experiences. Static release also
requires removing old files and clearing caches on withdrawal or expiry.

## Discovery OpenAPI · development preview
The Worker index links GET /v1/openapi.json. Its OpenAPI 3.1 document covers
the four anonymous discovery reads only. The server URL resolves against
the Worker origin. When using the [static copy](../api/v1/openapi.json)
offline, configure the client with a local preview Worker origin. Pages
serves files and cannot process these query parameters.

Generate the checked-in copy with `node api/build_localities.mjs`. Edit
`api/worker/src/discovery-contract.js` and the corresponding route together.
Keep the schema version independent of the civic API version. Additive
fields require a contract update because response objects reject extra
properties. Keep breaking changes off the existing v1 paths.

Example reads against the preview Worker

```http
GET /v1/localities?country=VN&vertical=kitesurfing
GET /v1/spots?q=My%20Hoa
GET /v1/schools?locality=1e47466d-b38f-4b5a-b474-3449a07643f9
GET /v1/experiences?month=2&skill=beginner
```

No deployed discovery contract is assumed. Never infer availability from
season, or interpret a locality centroid as an access point.
