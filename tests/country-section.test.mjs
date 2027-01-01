import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {existsSync, readFileSync} from "node:fs";

const {range, weekdays} = createRequire(import.meta.url)("../place/country.js");
const read = f => JSON.parse(readFileSync(f, "utf8")), places = read("places.json");

test("today, this weekend and the next 30 days", () => {
  const at = s => new Date(s + "T10:00");
  assert.deepEqual(range("today", at("2027-01-06")), ["2027-01-06", "2027-01-06"]);
  assert.deepEqual(range("weekend", at("2027-01-06")), ["2027-01-08", "2027-01-10"]);   // Wednesday: the coming Friday to Sunday
  assert.deepEqual(range("weekend", at("2027-01-08")), ["2027-01-08", "2027-01-10"]);
  assert.deepEqual(range("weekend", at("2027-01-10")), ["2027-01-10", "2027-01-10"]);   // Sunday: what is left of it
  assert.deepEqual(range("30", at("2027-01-06")), ["2027-01-06", "2027-02-04"]);
  assert.equal(range(""), null);
  assert.deepEqual([...weekdays(["2027-01-08", "2027-01-10"])].sort(), ["5", "6", "7"]);
  assert.equal(weekdays(["2027-01-01", "2027-01-30"]).size, 7);
});

test("every topic belongs to a real subcategory and every city has a full year of weather", () => {
  const subs = new Set(read("api/v1/taxonomy.json").categories.flatMap(c => c.subcategories.map(s => c.id + "/" + s.id)));
  for (const t of places.topics) assert.ok(subs.has(t.to), t.id);
  for (const p of places.countries) for (const c of p.cities) for (const k of ["high", "low", "rain", "days"]) {
    assert.equal(c.climate[k].length, 12, c.id); assert.ok(c.climate[k].every(Number.isFinite));
  }
});

test("country sections: every event in the country is on the hub, in the data file and has a page", () => {
  const all = read("api/v1/occurrences.json");
  for (const p of places.countries) {
    const hub = readFileSync(`${p.id}/index.html`, "utf8"), d = read(`${p.id}/events.json`);
    const want = all.results.filter(o => o.place.country === p.cca2 && o.status === "scheduled" && o.page && o.end >= all.retrieved);
    assert.ok(want.length >= 100, `${p.id}: ${want.length}`);
    assert.equal(d.events.length, want.length);
    for (const o of want) { const path = o.page.replace("https://civ.fm", ""); assert.ok(hub.includes(`href="${path}"`), path); assert.ok(existsSync("." + path + "index.html"), path); }
    for (const m of ["january", "june", "december"]) assert.match(readFileSync(`${p.id}/${m}/index.html`, "utf8"), /rel="canonical" href="https:\/\/civ\.fm\//);
    for (const c of p.cities) assert.ok(readFileSync(`${p.id}/${c.id}/index.html`, "utf8").includes('data-w="weekend"'), c.id);
    for (const r of d.regular) assert.ok(r.days.length && r.days.every(x => x >= 1 && x <= 7) && r.source.startsWith("https://"), r.name);
  }
});
