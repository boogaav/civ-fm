import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import worker from "../api/worker/src/index.js";
import {localities} from "../api/worker/src/localities.js";
import {projectListings} from "../api/worker/src/publication.js";

const towns = localities.features;
const get = query => worker.fetch(new Request("https://local.invalid/v1/spots" + query), {});
const data = JSON.parse(readFileSync("api/v1/spots.json", "utf8"));

test("T-006 area search preserves geographic context without claiming launch positions", async () => {
  assert.deepEqual(await (await get("")).json(), data);
  for (const [q, area] of [["Mỹ Hòa", "My Hoa Lagoon"], ["Mũi Né", "Mui Ne Beach"], ["Phan Rang", "My Hoa Lagoon"]]) {
    const {results} = await (await get("?country=VN&vertical=kitesurfing&q=" + encodeURIComponent(q))).json();
    assert.equal(results.length, 1);
    assert.equal(results[0].name, area);
    assert.equal(results[0].precision, "area");
    assert.ok(towns.some(t => t.id === results[0].localityId));
    for (const key of ["geometry", "coordinates", "availability", "price", "launch", "school"])
      assert.ok(!(key in results[0]));
  }
  assert.deepEqual(await (await get("?country=TH")).json(), {results: []});
  assert.equal((await get("?available=true")).status, 400);
  assert.equal((await get("?q=a&q=b")).status, 400);
});

test("T-005 and T-032 static area guides match the API, with no stale pages", () => {
  assert.deepEqual(readdirSync("discover/spots").sort(), data.results.map(s => s.slug).sort());
  for (const spot of data.results) {
    const path = "discover/spots/" + spot.slug + "/";
    const html = readFileSync(path + "index.html", "utf8");
    const schema = JSON.parse(html.match(/application\/ld\+json">(.+)<\/script>/)[1]);
    assert.equal(schema.name, spot.name);
    assert.equal(schema.description, spot.summary);
    assert.equal(schema.url, "https://civ.fm/" + path);
    assert.ok(!("geo" in schema));
    for (const value of [spot.name, spot.summary, spot.reviewed, ...spot.sources.map(s => s.url),
      'rel="canonical" href="' + schema.url + '"', 'content="noindex,follow"',
      '?locality=' + spot.localityId, "Launch coordinates and current access are unverified"])
      assert.ok(html.includes(value), value);
  }
});

const school = {
  id: "00000000-0000-4000-8000-000000000099", slug: "fixture", localityId: towns[0].id,
  name: "Fixture", kind: "school", status: "reviewed", publication: "approved",
  identity: "confirmed", operations: "active", vertical: "kitesurfing",
  retrieved: "2026-12-18", reviewed: "2026-12-19",
  sources: [{label: "Fixture", url: "https://example.invalid/", basis: "permission",
    supports: ["name", "localityId", "vertical"]}]
};
const schools = (...rows) => projectListings(rows, towns, "school");

test("T-004 draft, unconfirmed and closed listings fail closed", () => {
  for (const patch of [{status: "draft"}, {identity: null}, {operations: "closed"},
    {publication: "pending"}, {kind: "spot"}]) assert.deepEqual(schools({...school, ...patch}), []);
  const spot = {...data.results[0], status: "reviewed", publication: "approved"};
  assert.deepEqual(projectListings([{...spot, status: "draft"}], towns, "spot"), []);
  assert.throws(() => projectListings([{...spot, precision: "launch"}], towns, "spot"));
});

test("approved rows require traceable fields and exclude private or commercial extras", () => {
  const [source] = school.sources;
  for (const patch of [{supports: ["name"]}, {basis: "editorial"}, {url: "javascript:alert(1)"},
    {url: "https://secret@example.invalid/"}])
    assert.throws(() => schools({...school, sources: [{...source, ...patch}]}));
  for (const patch of [{slug: "../escape"}, {reviewed: "2026-02-31"}, {reviewed: "2025-01-01"},
    {localityId: "missing"}, {sources: []}]) assert.throws(() => schools({...school, ...patch}));
  assert.throws(() => schools(school, school));
  assert.equal(schools(school).length, 1);
  assert.deepEqual(schools({...school, phone: "private", availability: true, price: 1,
    sources: [{...source, notes: "private"}]}), schools(school));
  assert.ok(!JSON.stringify(data).includes(school.id));
});
