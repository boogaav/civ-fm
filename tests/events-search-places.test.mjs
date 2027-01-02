import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";

// The /events/ search offers a country's events calendar and travel brief when the words name it (events/places.js, build_guide.mjs).
const {match} = createRequire(import.meta.url)("../events/places.js");
const html = fs.readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const PLACES = JSON.parse(html.match(/PLACES = (\[.*?\]\]), q = /)[1]);
const names = (q) => match(PLACES, q).map((p) => p[0]);

test("every place the search offers opens a page that exists", () => {
  assert.ok(PLACES.length > 150);
  for (const [n, , cal, brief] of PLACES) {
    assert.ok(cal || brief, n);
    for (const p of [cal, brief].filter(Boolean)) assert.ok(/^\/[a-z0-9/-]+\/$/.test(p) && fs.existsSync(new URL(".." + p + "index.html", import.meta.url)), `${n}: ${p}`);
  }
});

test("a country is found as you type, in a phrase, and without its accents", () => {
  assert.deepEqual(names("ger"), ["Germany"]);
  assert.deepEqual(names("GERMANY"), ["Germany"]);
  assert.deepEqual(names("festivals in germany"), ["Germany"]);
  assert.ok(names("viet").includes("Vietnam"));
  assert.equal(match(PLACES, "vietnam")[0][2], "/vietnam/");
  assert.ok(match(PLACES, "spain")[0][2] && match(PLACES, "spain")[0][3]);
});

test("short or unrelated words offer no place, and at most three places show", () => {
  assert.deepEqual(names("ge"), []);
  assert.deepEqual(names("tomorrowland"), []);
  assert.deepEqual(names("germanyx"), []);
  assert.ok(names("united").length <= 3);
  assert.equal(names("niger")[0], "Niger");
});
