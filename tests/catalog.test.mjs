import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker/src/index.js";
import {compileCatalog, searchCatalog} from "../api/worker/src/catalog.js";
import {catalogPages} from "../discover/catalog.mjs";

const today = "2026-12-21";
const source = (...fields) => [{
  label: "Test source", url: "https://example.invalid/evidence", basis: "permission",
  supports: ["name", "vertical", "localityId", ...fields]
}];
const school = {
  kind: "school", id: "00000000-0000-4000-8000-000000000101", name: "Fixture & School",
  slug: "test-school", localityId: "1e47466d-b38f-4b5a-b474-3449a07643f9",
  status: "reviewed", publication: "approved", operations: "active", identity: "confirmed",
  vertical: "kitesurfing", sources: source(), retrieved: "2026-12-18",
  reviewed: "2026-12-19", reviewThrough: "2026-12-31"
};
const lesson = {
  ...school, kind: "experience", id: "00000000-0000-4000-8000-000000000102",
  slug: "test-lesson", schoolId: school.id, name: "Test lesson", months: [12, 1, 2],
  skills: ["beginner"], sources: source("schoolId", "months", "skills")
};
const rows = [school, lesson];
const query = (params, items = rows) => searchCatalog("experiences",
  new URLSearchParams(params), compileCatalog(items, today)).results;

test("T-002 linked previews use canonical URLs and agree with structured data", () => {
  const pages = catalogPages(rows, today);
  assert.equal(pages.size, 2);
  const provider = pages.get("schools/test-school/");
  const service = pages.get("experiences/test-lesson/");
  assert.match(provider, /Fixture &amp; School/);
  assert.ok(provider.includes('href="../../experiences/test-lesson/"'));
  assert.ok(service.includes('href="../../schools/test-school/"'));
  assert.ok(service.includes("December, January, February"));
  for (const [path, page] of pages) {
    const url = "https://civ.fm/discover/" + path;
    const schema = JSON.parse(page.match(/application\/ld\+json">(.+)<\/script>/)[1]);
    assert.equal(schema.url, url);
    assert.ok(page.includes('rel="canonical" href="' + url + '"'));
    assert.ok(page.includes('content="noindex,follow"'));
    assert.ok(!schema.offers);
    assert.ok(page.includes("Price and availability are unconfirmed."));
  }
});

test("T-004 school withdrawal, closure, expiry or missing review suppresses child records", () => {
  for (const patch of [{publication: "revoked"}, {operations: "closed"}, {identity: "pending"},
    {reviewed: "2026-12-22"}, {reviewThrough: "2026-12-20"}, {reviewThrough: undefined}]) {
    const items = [{...school, ...patch}, lesson];
    assert.equal(catalogPages(items, today).size, 0);
    assert.deepEqual(query("", items), []);
  }
  assert.equal(catalogPages([school, {...lesson, status: "draft"}], today).size, 1);
  assert.equal(catalogPages(rows, "2027-01-01").size, 0);
  assert.equal(catalogPages(rows, "2026-12-31").size, 2);
});

test("T-007 season and skill compose without treating unknowns as matches", () => {
  assert.equal(query({month: "2", skill: "beginner", locality: school.localityId, school: school.id}).length, 1);
  assert.deepEqual(query("month=4&skill=beginner"), []);
  assert.deepEqual(query("month=12&skill=advanced"), []);
  const unknown = [school, {...lesson, months: undefined, skills: undefined, sources: source("schoolId")}];
  assert.equal(query("", unknown).length, 1);
  assert.deepEqual(query("month=1", unknown), []);
  assert.deepEqual(query("skill=beginner", unknown), []);
  for (const patch of [{skills: ["expert"]}, {months: [0]}, {months: [2,2]},
    {sources: source("schoolId")}, {localityId: "wrong"}, {id: school.id}])
    assert.throws(() => compileCatalog([school, {...lesson, ...patch}], today));
});

test("unapproved fields and markup stay out of results and executable HTML", () => {
  const unsafe = [school, {...lesson, name: "</script><script>attack()</script>", price: 1,
    availability: true, note: "private text"}];
  const html = catalogPages(unsafe, today).get("experiences/test-lesson/");
  assert.doesNotMatch(html, /<script>attack|private text/);
  const [record] = query("", unsafe);
  for (const field of ["price", "availability", "note"]) assert.ok(!(field in record));
});

test("T-010 anonymous Worker routes expose only approved results and reject ambiguous filters", async () => {
  const get = path => worker.fetch(new Request("https://local.invalid/v1/" + path), {});
  for (const path of ["schools", "experiences", "experiences?month=12&skill=beginner"]) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {results: []});
  }
  assert.equal(catalogPages().size, 0);
  for (const path of ["schools?month=1", "experiences?month=1&month=2", "experiences?month=13",
    "experiences?skill=", "experiences?available=true", "schools?locality=unknown"])
    assert.equal((await get(path)).status, 400);
});

test("populated school and experience contracts cover only projected fields", async () => {
  const {discoveryContract} = await import("../api/worker/src/discovery-contract.js");
  const {schemas} = discoveryContract.components;
  const {schools, experiences} = compileCatalog(rows, today);
  for (const [schema, record] of [[schemas.School, schools[0]], [schemas.Experience, experiences[0]],
    [schemas.ProviderSource, experiences[0].sources[0]]]) {
    assert.deepEqual(Object.keys(record).sort(), Object.keys(schema.properties).sort());
    for (const key of schema.required) assert.ok(Object.hasOwn(record, key));
  }
  assert.ok(!schemas.Experience.required.includes("months"));
  assert.ok(!schemas.Experience.required.includes("skills"));
});
