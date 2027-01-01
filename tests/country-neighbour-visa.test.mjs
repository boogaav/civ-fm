import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// tools.js marks each "Next door by land" pill by reading <option value="ISO" data-r="…"> from that neighbour's brief
const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const page = (s) => fs.readFileSync(new URL(`../country/${s}/index.html`, import.meta.url), "utf8");
const read = (html, iso) => html.match(new RegExp(`<option value="${iso}" data-r="([^"]*)">`))?.[1];
const csv = (from, to) => fs.readFileSync(new URL("../vendor/passport-index-tidy-iso3.csv", import.meta.url), "utf8").split(/\r?\n/).find((l) => l.startsWith(`${from},${to},`))?.split(",")[2];

test("the neighbour pills are found by the selector tools.js uses", () => {
  assert.ok(js.includes(`'nav[aria-label="Countries that share a land border"] a.pill'`));
  assert.match(page("portugal"), /<nav class="wrap" aria-label="Countries that share a land border"[^>]*>.*?<a class="pill" href="\/country\/spain\/">/);
  assert.ok(js.includes('`<option value="${iso}" data-r="([^"]*)">`'), "tools.js reads the same option markup as this test");
});

test("a neighbour's brief gives the visa rule from the visa table for any passport", () => {
  const spain = page("spain");
  for (const p of ["IND", "USA", "BRA", "NGA"]) assert.equal(read(spain, p), csv(p, "ESP"), p);
  assert.equal(read(spain, "ESP"), "-1", "your own country");
});
