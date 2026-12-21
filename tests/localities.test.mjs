import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../api/worker/src/index.js";
import { project } from "../api/worker/src/localities.js";

const get = (query = "") => worker.fetch(new Request("https://local.invalid/v1/localities" + query), {});
const fixture = {
  id: "00000000-0000-4000-8000-000000000001", name: "Test", country: "VN",
  kind: "locality", status: "reviewed", longitude: 100, latitude: 10,
  timezone: "Asia/Ho_Chi_Minh", reviewed: "2026-12-18",
  sourceKey: "geonames:1", path: "1/test.html"
};

test("Worker and generated geography agree with reviewed sources", async () => {
  const response = await get();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data, JSON.parse(readFileSync("api/v1/localities.json", "utf8")));
  assert.deepEqual(data.features.map(f => [f.properties.sourceKey, ...f.geometry.coordinates]), [
    ["geonames:1571067",108.98858,11.56432], ["geonames:7304197",108.28327,10.93314]
  ]);
  for (const {properties: p} of data.features) {
    assert.equal(p.precision, "locality_centroid");
    assert.equal(p.source, "GeoNames");
    assert.equal(p.license, "CC BY");
    assert.ok(!("availability" in p));
  }
});

test("search accepts Vietnamese accents and composes filters", async () => {
  const data = await (await get("?country=vn&q=Mũi%20Né")).json();
  assert.deepEqual(data.features.map(f => f.properties.name), ["Mui Ne"]);
  assert.deepEqual((await (await get("?country=TH&q=Mui")).json()).features, []);
});

test("ambiguous and unsupported queries fail closed", async () => {
  for (const q of ["?country=VNM", "?country=", "?q=a&q=b", "?available=true", "?q="+"a".repeat(101)]) {
    const response = await get(q);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("projection excludes drafts and other entity types and drops unapproved fields", () => {
  const rows = [fixture, {...fixture, status: "draft"}, {...fixture, kind: "business"}];
  assert.deepEqual(project(rows), project([{...fixture, price: 50, email: "private", availability: true}]));
  assert.equal(project(rows).features.length, 1);
});

test("invalid coordinates, provenance, dates and collisions fail the build", () => {
  for (const change of [{latitude: 91}, {longitude: NaN}, {sourceKey: null},
    {reviewed: "2026-02-30"}, {timezone: "Asia/Unknown"}, {path: "../secret"}]) {
    assert.throws(() => project([{...fixture, ...change}]));
  }
  assert.throws(() => project([fixture, fixture]));
});

test("activity and area filters return the associated town, never a launch point", async () => {
  for (const [area, name] of [["Mỹ Hòa", "Phan Rang"], ["Mũi Né Beach", "Mui Ne"]]) {
    const result = await (await get("?vertical=kitesurfing&country=VN&q=" + encodeURIComponent(area))).json();
    assert.equal(result.features.length, 1);
    const p = result.features[0].properties;
    assert.equal(p.name, name);
    assert.equal(p.precision, "locality_centroid");
    assert.equal(p.activities[0].scope, "destination");
    assert.equal(p.activities[0].vertical, "kitesurfing");
    assert.ok(p.activities[0].sources.every(s => new URL(s.url).protocol === "https:"));
    assert.equal(new Set(p.activities[0].sources.map(s => s.url)).size, 2);
    for (const field of ["coordinates", "merchant", "price", "availability", "safety"])
      assert.ok(!(field in p.activities[0]));
  }
  for (const query of ["?vertical=unknown", "?vertical=", "?vertical=kitesurfing&vertical=kitesurfing"])
    assert.equal((await get(query)).status, 400);
});

test("a reviewed locality cannot inject spot or provider fields", () => {
  for (const kind of ["spot", "provider", "school", "experience"]) {
    assert.deepEqual(project([{...fixture, kind}]).features, []);
    const injected = {...fixture, activities: [{kind, status: "reviewed"}], offers: [1]};
    assert.deepEqual(project([injected]), project([fixture]));
  }
});
