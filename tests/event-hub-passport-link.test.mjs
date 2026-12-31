import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";

// An event hub link keeps the passport picked for the visa marks (#p=IND), next to the search and the chips.
const {withP} = createRequire(import.meta.url)("../events/visa.js");

test("the passport is added to and removed from the hub address", () => {
  assert.equal(withP("", "IND"), "#p=IND");
  assert.equal(withP("#r=asia&m=7", "IND"), "#r=asia&m=7&p=IND");
  assert.equal(withP("#r=asia&p=IND", "DEU"), "#r=asia&p=DEU");
  assert.equal(withP("#p=IND", ""), "");
  assert.equal(withP("#q=lisbon&p=IND", ""), "#q=lisbon");
});

for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} keeps the passport when the filters change`, async () => {
  const html = readFileSync(`${hub}/index.html`, "utf8");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("applyFilters"));
  const all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8"));
  const el = (data = {}) => {
    const e = {hidden: false, style: {}, textContent: "", value: "0", scrollWidth: 1000, clientWidth: 300, scrollLeft: 0, dataset: data,
      addEventListener() {}, scrollTo() {}, scrollIntoView() {}, getBoundingClientRect: () => ({left: 0}), parentNode: null};
    const cls = new Set(); e.classList = {add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, v) => v ? cls.add(c) : cls.delete(c), has: c => cls.has(c)};
    return e;
  };
  const months = ["0", ...new Set(all.map(f => String(f.month)))].map(m => el({m}));
  months.forEach(b => (b.parentNode = el()));
  const ids = {}, cards = all.map(f => el({s: f.slug}));
  const document = {
    getElementById: id => (ids[id] ??= el()),
    querySelector: sel => sel === ".tl" ? (ids.tl ??= el()) : null,
    querySelectorAll: sel => sel === ".gb, .card" || sel === ".card" ? cards : sel === "#filters button" ? months : [],
  };
  const location = {pathname: `/${hub}/`, search: "", hash: `#m=${months[1].dataset.m}&p=IND`};
  const history = {replaceState(_, __, url) { const i = url.indexOf("#"); location.hash = i < 0 ? "" : url.slice(i); }};
  const fetch = async () => ({json: async () => all});
  vm.runInNewContext(script, {document, fetch, console, setTimeout, clearTimeout, Date, Math, JSON, String, Set, location, history, URLSearchParams});
  await new Promise(r => setTimeout(r, 50));
  assert.equal(new URLSearchParams(location.hash.slice(1)).get("p"), "IND");
  months[0].onclick(); await new Promise(r => setTimeout(r, 20));
  assert.equal(location.hash, "#p=IND");
});
