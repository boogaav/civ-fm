import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";

// The /events/ search also offers a country hub's city pages (build_guide.mjs reads the hub's map-pin pills).
const {match} = createRequire(import.meta.url)("../events/places.js");
const html = fs.readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const PLACES = JSON.parse(html.match(/PLACES = (\[.*?\]\]), q = /)[1]);
const hub = fs.readFileSync(new URL("../vietnam/index.html", import.meta.url), "utf8");
const cities = [...new Set([...hub.matchAll(/<a class="pill" href="(\/vietnam\/[a-z-]+\/)"><svg[^>]*><use href="\/icons\.svg#map-pin"\/>/g)].map((m) => m[1]))];

test("every Vietnam city page on the hub can be found from the events search", () => {
  assert.ok(cities.length > 3);
  for (const h of cities) assert.ok(PLACES.some((p) => p[2] === h), h);
});

test("typing a city offers its events page, and the country still comes first for the country's name", () => {
  const hanoi = match(PLACES, "hanoi");
  assert.equal(hanoi[0][2], "/vietnam/hanoi/");
  assert.equal(hanoi[0][1], PLACES.find((p) => p[0] === "Vietnam")[1]);
  assert.ok(match(PLACES, "music in hoi an").some((p) => p[2] === "/vietnam/hoi-an/"));
  assert.equal(match(PLACES, "vietnam")[0][2], "/vietnam/");
});
