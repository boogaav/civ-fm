import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// An event hub link like #q=lisbon&m=7 opens with that search and month chip on, and changing the filters updates the link.
for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} keeps its filters in the link`, async () => {
  const html = readFileSync(`${hub}/index.html`, "utf8");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("applyFilters"));
  const all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8"));
  const on = {};
  const el = (data = {}) => {
    const e = {hidden: false, style: {}, textContent: "", value: "0", scrollWidth: 1000, clientWidth: 300, scrollLeft: 0, dataset: data,
      addEventListener(k, f) { on[k] = f; }, scrollTo() {}, scrollIntoView() {}, getBoundingClientRect: () => ({left: 0}), parentNode: null};
    const cls = new Set(); e.classList = {add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, v) => v ? cls.add(c) : cls.delete(c), has: c => cls.has(c)};
    return e;
  };
  const f0 = all[0], month = String(f0.month);
  const months = ["0", ...new Set(all.map(f => String(f.month)))].map(m => el({m}));
  months.forEach(b => (b.parentNode = el()));
  const ids = {}, cards = all.map(f => el({s: f.slug}));
  const document = {
    getElementById: id => (ids[id] ??= el()),
    querySelector: sel => sel === ".tl" ? (ids.tl ??= el()) : null,
    querySelectorAll: sel => sel === ".gb, .card" || sel === ".card" ? cards : sel === "#filters button" ? months : [],
  };
  const location = {pathname: `/${hub}/`, search: "", hash: `#q=${encodeURIComponent(f0.city)}&m=${month}&r=nowhere`};
  const history = {replaceState(_, __, url) { const i = url.indexOf("#"); location.hash = i < 0 ? "" : url.slice(i); }};
  const fetch = async () => ({json: async () => all});
  vm.runInNewContext(script, {document, fetch, console, setTimeout, clearTimeout, Date, Math, JSON, String, Set, location, history, URLSearchParams});
  await new Promise(r => setTimeout(r, 50));
  const want = all.filter(f => String(f.month) === month && [f.name, f.city, f.country, ...(f.genres || [])].join(" ").toLowerCase().includes(f0.city.toLowerCase())).length;
  assert.ok(want > 0);
  assert.equal(cards.filter(c => !c.hidden).length, want);
  assert.equal(ids.fFind.value, f0.city);
  assert.ok(months.find(b => b.dataset.m === month).classList.has("on"));
  // an unknown region is dropped from the link; the search and month stay
  assert.equal(new URLSearchParams(location.hash.slice(1)).get("r"), null);
  assert.equal(new URLSearchParams(location.hash.slice(1)).get("m"), month);
  on.input({target: {value: ""}}); await new Promise(r => setTimeout(r, 260));
  months[0].onclick(); await new Promise(r => setTimeout(r, 20));
  assert.equal(location.hash, "");
  assert.equal(cards.filter(c => !c.hidden).length, all.length);
});
