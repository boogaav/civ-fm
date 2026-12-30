import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// Typing in an event hub's search box narrows the cards by name, city or country, ignoring case and accents.
for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} search box finds events`, async () => {
  const html = readFileSync(`${hub}/index.html`, "utf8");
  assert.match(html, /<input class="search" id="fFind"[^>]*type="search"/);
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("applyFilters"));
  const all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8"));
  const on = {};
  const el = (data = {}) => ({hidden: false, style: {}, textContent: "", value: "0", scrollWidth: 1000, clientWidth: 300, scrollLeft: 0, dataset: data,
    classList: {add() {}, remove() {}, toggle() {}}, addEventListener(k, f) { on[k] = f; }, scrollTo() {}, scrollIntoView() {}});
  const ids = {}, cards = all.map(f => el({s: f.slug}));
  const document = {
    getElementById: id => (ids[id] ??= el()),
    querySelector: sel => sel === ".tl" ? (ids.tl ??= el()) : null,
    querySelectorAll: sel => sel === ".gb, .card" || sel === ".card" ? cards : [],
  };
  const fetch = async () => ({json: async () => all});
  vm.runInNewContext(script, {document, fetch, console, setTimeout, clearTimeout, Date, Math, JSON, String, Set});
  const type = async (q) => { on.input({target: {value: q}}); await new Promise(r => setTimeout(r, 260)); return cards.filter(c => !c.hidden).length; };
  const city = all[0].city;
  const want = all.filter(f => [f.name, f.city, f.country, ...(f.genres || [])].join(" ").toLowerCase().includes(city.toLowerCase())).length;
  assert.equal(await type(`  ${city.toUpperCase()} `), want);
  assert.ok(want > 0 && want < all.length);
  assert.equal(await type("zzzz-nothing"), 0);
  assert.match(ids.count.textContent, /^0 /);
  assert.equal(await type(""), all.length);
});
