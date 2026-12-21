import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const page = readFileSync("discover/index.html", "utf8");
const towns = JSON.parse(readFileSync("api/v1/localities.json", "utf8"))
  .features.filter(f => f.properties.country === "VN");

test("directory and map expose exactly the reviewed locality IDs without JavaScript", () => {
  const ids = towns.map(t => t.id).sort();
  for (const key of ["id", "pin"]) {
    const visible = Array.from(page.matchAll(new RegExp('data-' + key + '="([^"]+)"', "g")), m => m[1]);
    assert.deepEqual(visible.sort(), ids);
  }
  for (const {id, properties: p} of towns) {
    assert.equal(page.split('href="../?locality=' + id + '"').length, 3);
    assert.ok(page.includes("<strong>" + p.name + "</strong>"));
    assert.ok(page.includes('href="' + p.sourceUrl + '"'));
    assert.ok(page.includes("<time>" + p.reviewed + "</time>"));
  }
});

test("the limited preview remains outside search indexes", () => {
  assert.ok(page.includes('name="robots" content="noindex,follow"'));
  assert.doesNotMatch(readFileSync("sitemap.xml", "utf8"), /\/discover\//);
});
