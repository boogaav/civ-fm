import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../vietnam/", import.meta.url);
const cities = JSON.parse(fs.readFileSync(new URL("events.json", root), "utf8")).cities;

test("each city page offers a kind chip for every kind it lists, with the right count", () => {
  let seen = 0;
  for (const c of cities) {
    const f = new URL(`${c.id}/index.html`, root);
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, "utf8");
    const kinds = {};
    for (const [, k] of html.matchAll(/class="li ev cal-box"[^>]*data-k="([a-z]+)"/g)) kinds[k] = (kinds[k] || 0) + 1;
    const chips = Object.fromEntries([...html.matchAll(/<button class="chip" type="button" data-k="([a-z]+)">[^]*?<b>(\d+)<\/b>/g)].map(m => [m[1], +m[2]]));
    if (Object.keys(kinds).length < 2) { assert.ok(!html.includes('id="fKind"'), c.id); continue; }
    assert.deepEqual(chips, kinds, c.id);
    seen++;
  }
  assert.ok(seen > 3);
});
