import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {score, trending} from "../seo/worker.mjs";
import {MIN, candidates, same} from "../seo/topics.mjs";

const read = p => JSON.parse(readFileSync(p, "utf8")), html = p => readFileSync(p + "index.html", "utf8");
const place = (name, countryName) => ({place: {name, countryName}});

test("a phrase counts as searched only when suggestions hold all its words", () => {
  assert.equal(score("music festivals 2027 europe", ["music festivals europe 2027 summer", "music festival 2027 europe", "music festivals 2027 usa"]), 2);
  assert.equal(score("marathons 2027 berlin", []), 0);
});

test("trending needs the event's own words, not just its city", () => {
  const e = [{id: "1", name: "Tel Aviv Pride", ...place("Tel Aviv", "Israel")}, {id: "2", name: "Super Bowl LXI", ...place("Inglewood", "United States")}, {id: "3", name: "Burning Man", ...place("Black Rock City", "United States")}];
  const hit = q => trending(e, [[q, "US"]]).map(h => h.id);
  assert.deepEqual(hit("tel aviv"), []);
  assert.deepEqual(hit("tel aviv pride 2027"), ["1"]);
  assert.deepEqual(hit("super bowl 2027"), ["2"]);
  assert.deepEqual(hit("man city"), []);
});

test("every 2027 page has enough real events, all in the plain HTML, and is in the sitemap", () => {
  const today = read("api/v1/occurrences.json").retrieved, events = read("api/v1/occurrences.json").results.filter(e => e.status === "scheduled" && e.page && e.end >= today);
  const pages = read("seo/demand.json").pages, map = readFileSync("sitemap.xml", "utf8"), built = candidates(events).filter(c => pages[c.slug]);
  assert.ok(built.length >= 10);
  for (const c of built) {
    const h = html(`2027/${c.slug}/`); assert.ok(c.rows.length >= MIN);
    assert.equal((h.match(/ data-id="/g) || []).length, c.rows.length, c.slug);
    assert.ok(map.includes(`https://civ.fm/2027/${c.slug}/<`), c.slug);
  }
  for (const p of ["2027/", "2027/things-to-do/"]) assert.ok(existsSync(p + "index.html") && map.includes(`https://civ.fm/${p}<`));
  assert.equal(same(built[0].rows, built[0].rows), 1);
});

test("UTMB: every race has a page, moved races forward, unannounced dates are marked", () => {
  const raw = read("sport/utmb/raw_2027.json"); assert.ok(raw.length > 50);
  for (const r of raw) {
    const h = html(`sport/utmb/${r.slug}/`);
    for (const x of r.races) if (x.km) assert.ok(h.includes(`${x.km.toLocaleString("en")} km`), r.slug);
    assert.equal(h.includes("Dates estimated"), r.date_status === "estimated", r.slug);
    if (r.movedFrom) assert.ok(html(`${r.movedFrom}/${r.slug}/`).includes(`url=https://civ.fm/sport/utmb/${r.slug}/`));
  }
});

test("a run across New Year names both years", async () => {
  await import("../week.js"); const {fmt} = globalThis.civWeek;
  assert.equal(fmt("2026-09-10", "2027-07-11") + " 2027", "10 Sep 2026 – 11 Jul 2027");
  assert.equal(fmt("2027-07-08", "2027-07-10"), "8–10 Jul");
});
