import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// An event hub's timeline, filters and cards must work when the map cannot start (no WebGL, or maplibre did not load).
test("event hub filters work without the map", async () => {
  const html = readFileSync("music/festivals/index.html", "utf8");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("applyFilters"));
  const all = JSON.parse(readFileSync("music/festivals/data.json", "utf8"));
  const el = (data = {}) => ({hidden: false, style: {}, textContent: "", value: "0", scrollWidth: 1000, clientWidth: 300, scrollLeft: 0, dataset: data,
    classList: {add() {}, remove() {}, toggle() {}}, addEventListener() {}, scrollTo() {}, scrollIntoView() {}});
  const ids = {}, cards = all.map(f => el({s: f.slug})), month = el({m: String(all[0].month)});
  const document = {
    getElementById: id => (ids[id] ??= el()),
    querySelector: sel => sel === ".tl" ? (ids.tl ??= el()) : null,
    querySelectorAll: sel => sel === ".gb, .card" || sel === ".card" ? cards : sel === "#filters button" ? [month] : [],
  };
  const fetch = async () => ({json: async () => all});
  vm.runInNewContext(script, {document, fetch, console, setTimeout, Date, Math, JSON, String, Set});
  assert.equal(ids.map.hidden, true, "the empty map box is hidden");
  assert.equal(ids.tl.style.position, "static", "the timeline no longer floats over the hidden map");
  month.onclick();
  await new Promise(r => setTimeout(r, 10));
  const shown = cards.filter(c => !c.hidden).length;
  assert.equal(shown, all.filter(f => f.month === all[0].month).length);
  assert.ok(shown > 0 && shown < all.length);
});
