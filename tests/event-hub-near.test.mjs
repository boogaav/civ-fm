import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// "Nearest first" sorts the event cards by distance from the visitor and labels each one; a second tap puts the date order back.
for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} sorts cards nearest first`, async () => {
  const html = readFileSync(`${hub}/index.html`, "utf8");
  assert.match(html, /<button [^>]*id="fNear"[^>]*aria-pressed="false"/);
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("applyFilters"));
  const all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8"));
  const el = (data = {}) => ({hidden: false, style: {}, textContent: "", value: "0", scrollWidth: 1000, clientWidth: 300, scrollLeft: 0, dataset: data, attrs: {},
    classList: {add() {}, remove() {}, toggle() {}}, addEventListener() {}, scrollTo() {}, scrollIntoView() {},
    getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; },
    querySelector() { return this.kids?.find(k => k.className === "cap muted km") ?? null; },
    appendChild(c) { if (this.children) { this.children = this.children.filter(x => x !== c).concat(c); } else (this.kids ??= []).push(c); return c; }});
  const cards = all.map(f => el({s: f.slug})), box = Object.assign(el(), {children: [...cards]});
  const ids = {cards: box};
  ids.fNear = el(); ids.fNear.attrs["aria-pressed"] = "false";
  const document = {
    getElementById: id => (ids[id] ??= el()),
    querySelector: sel => sel === ".tl" ? (ids.tl ??= el()) : null,
    querySelectorAll: sel => sel === ".gb, .card" || sel === ".card" ? cards : [],
    createElement: () => el(),
  };
  // a visitor in Lisbon
  const navigator = {geolocation: {getCurrentPosition: ok => ok({coords: {latitude: 38.72, longitude: -9.14}})}};
  const fetch = async () => ({json: async () => all});
  const ctx = {document, fetch, navigator, console, setTimeout, clearTimeout, Date, Math, JSON, String, Set, Map, Object};
  vm.runInNewContext(script, ctx);
  assert.ok(Math.abs(vm.runInContext("km(38.72, -9.14, 40.42, -3.70)", ctx) - 503) < 10, "Lisbon to Madrid is about 500 km");
  assert.equal(vm.runInContext("away(12)", ctx), "Near you");
  assert.equal(vm.runInContext("away(1234)", ctx), "About 1,200 km away");
  ids.fNear.onclick(); await new Promise(r => setTimeout(r, 20));
  assert.equal(ids.fNear.attrs["aria-pressed"], "true");
  const d = s => { const f = all.find(x => x.slug === s); return vm.runInContext(`km(38.72, -9.14, ${f.lat}, ${f.lng})`, ctx); };
  const order = box.children.map(c => d(c.dataset.s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(box.children[0].kids[0].textContent, /^(Near you|About [\d,]+ km away)$/);
  ids.fNear.onclick();
  assert.equal(ids.fNear.attrs["aria-pressed"], "false");
  assert.deepEqual(box.children.map(c => c.dataset.s), all.map(f => f.slug));
  assert.ok(box.children.every(c => c.kids[0].hidden));
});
