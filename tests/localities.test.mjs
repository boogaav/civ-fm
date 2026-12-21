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
