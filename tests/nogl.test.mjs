import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// The globe and relief map must explain themselves when the browser has no WebGL or maplibre did not load.
const src = readFileSync("nogl.js", "utf8");
const run = ({gl, lib}) => {
  const el = {innerHTML: ""};
  const ctx = {document: {createElement: () => ({getContext: () => (gl ? {} : null)})}};
  if (lib) ctx.maplibregl = {};
  vm.runInNewContext(src + "\nresult = civNoMap(el);", Object.assign(ctx, {el}));
  return {stopped: ctx.result, html: el.innerHTML};
};

test("map starts when WebGL and maplibre are there", () => {
  assert.deepEqual(run({gl: true, lib: true}), {stopped: false, html: ""});
});

test("no WebGL: a note replaces the blank map", () => {
  const r = run({gl: false, lib: true});
  assert.equal(r.stopped, true);
  assert.match(r.html, /needs WebGL/);
  assert.match(r.html, /href="\/tools\/"/);
});

test("maplibre missing: a reload note", () => {
  const r = run({gl: true, lib: false});
  assert.equal(r.stopped, true);
  assert.match(r.html, /did not load/);
});

test("both map pages load the helper before they build the map", () => {
  for (const [page, script] of [["globe/index.html", "app.js"], ["relief/index.html", "relief/index.html"]]) {
    const html = readFileSync(page, "utf8");
    assert.ok(html.indexOf("nogl.js") > 0 && html.indexOf("nogl.js") < html.indexOf(page === script ? "new maplibregl.Map" : `src="${script}"`), page);
    const code = readFileSync(script, "utf8");
    assert.ok(code.indexOf("civNoMap(") < code.indexOf("new maplibregl.Map"), script);
  }
});
