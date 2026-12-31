import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// The home page, category hubs and /2027/ pages call civMap(...).set() from the same script as their filters,
// so a map that cannot start must not throw.
const src = fs.readFileSync(new URL("../map.js", import.meta.url), "utf8");
const run = (extra) => {
  const box = { style: { cssText: "" }, innerHTML: "" };
  const ctx = vm.createContext({ document: { getElementById: (id) => (id === "map" ? box : null) }, fetch: () => new Promise(() => {}), ...extra });
  vm.runInContext(src + ";globalThis.m = civMap('map'); m.set([]);", ctx);
  return box.innerHTML;
};

test("globe without WebGL leaves a note and a working set()", () => {
  const html = run({ maplibregl: { Map: class { constructor() { throw new Error("no webgl"); } } } });
  assert.match(html, /WebGL/);
});

test("globe without maplibre leaves a note and a working set()", () => {
  assert.match(run({}), /did not load/);
});
