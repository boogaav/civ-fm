import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";

// The /events/ search offers each month's page, and lists the events that start or end in that month.
const {match} = createRequire(import.meta.url)("../events/places.js");
const html = fs.readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const PLACES = JSON.parse(html.match(/PLACES = (\[.*?\]\]), q = /)[1]);
const months = JSON.parse(fs.readFileSync(new URL("../events/calendars.json", import.meta.url), "utf8")).months;

test("every month page can be found by its bare name, also inside a sentence", () => {
  assert.ok(months.length >= 12);
  for (const p of months) assert.ok(fs.existsSync(new URL(`..${p}index.html`, import.meta.url)), p);
  assert.equal(match(PLACES, "june")[0][2], "/events/2027/june/");
  assert.ok(match(PLACES, "festivals in june").some((p) => p[2] === "/events/2027/june/"));
});

test("a month search still leaves countries first for their own name", () => {
  assert.equal(match(PLACES, "vietnam")[0][2], "/vietnam/");
});

test("the search script matches events by the month they start and end in", () => {
  assert.match(html, /MONTHS\[\+e\.start\.slice\(5, 7\) - 1\]/);
  assert.match(html, /MONTHS\[\+e\.end\.slice\(5, 7\) - 1\]/);
});
