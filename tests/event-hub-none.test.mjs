import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// When the search and chips match nothing, a note appears with a Clear button that brings every event back.
for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} shows a clear note when nothing matches`, async () => {
  const html = readFileSync(`${hub}/index.html`, "utf8");
  assert.match(html, /<p [^>]*id="fNone"[^>]*hidden>[\s\S]*?<button [^>]*id="fClear"/);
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
  vm.runInNewContext(script, {document, fetch, console, setTimeout, clearTimeout, Date, Math, JSON, String, Set, Object});
  const wait = () => new Promise(r => setTimeout(r, 260));
  on.input({target: {value: "zzzz-nothing"}}); await wait();
  assert.equal(ids.fNone.hidden, false);
  ids.fClear.onclick(); await wait();
  assert.equal(ids.fNone.hidden, true);
  assert.equal(ids.fFind.value, "");
  assert.equal(cards.filter(c => !c.hidden).length, all.length);
});
