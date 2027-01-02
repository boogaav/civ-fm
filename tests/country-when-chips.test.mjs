import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { choose } = createRequire(import.meta.url)("../place/country.js");
const F = over => ({ m: 0, k: "", w: "", c: "", a: "", b: "", ...over });

test("a quick time replaces the month and your own dates", () => {
  assert.deepEqual(choose(F({ m: 3, a: "2027-03-01", b: "2027-03-05", k: "sport" }), "w", "weekend"), F({ w: "weekend", k: "sport" }));
});
test("a month or your own dates replace the quick time", () => {
  assert.deepEqual(choose(F({ w: "today" }), "m", "5"), F({ m: 5 }));
  assert.deepEqual(choose(F({ w: "30", m: 2 }), "a", "2027-06-01"), F({ a: "2027-06-01" }));
});
test("tapping the same month again turns it off and leaves the quick time alone", () => {
  assert.deepEqual(choose(F({ m: 5 }), "m", "5"), F());
  assert.deepEqual(choose(F({ w: "" , m: 0 }), "w", ""), F());
});
test("the country hub offers Today, This weekend and Next 30 days", () => {
  const html = readFileSync(new URL("../vietnam/index.html", import.meta.url), "utf8");
  for (const w of ["today", "weekend", "30"]) assert.match(html, new RegExp(`id="fWhen"[^]*data-w="${w}"`));
});
