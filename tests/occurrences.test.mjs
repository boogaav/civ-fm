import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import worker from "../api/worker/src/index.js";
import {diff, getCoverage, getOccurrence, project, searchOccurrences} from "../api/worker/src/occurrences.js";
import {stableId} from "../api/build_occurrences.mjs";
import {list} from "../embed/events/render.js";

const data = JSON.parse(readFileSync("api/v1/occurrences.json", "utf8"));
const html = readFileSync("embed/events/index.html", "utf8");
const TODAY = "2027-06-01";
// moved to their own section in December 2026; people have saved them under the old id
// events of a country section are keyed by the country, whatever subcategory their topic names
const COUNTRY = new Map(JSON.parse(readFileSync("places.json", "utf8")).countries.flatMap(c => JSON.parse(readFileSync(c.id + "/raw_2027.json", "utf8")).map(r => [r.slug, c.id])));
const MOVED = Object.fromEntries("utmb-mont-blanc lavaredo-ultra-trail tarawera-ultra-trail vasaloppet birkebeinerrennet engadin-skimarathon marcialonga american-birkebeiner cape-town-cycle-tour ironman-world-championship ironman-70-3-world-championship challenge-roth ironman-frankfurt ironman-new-zealand ironman-lanzarote ironman-france-nice".split(" ").map(s => [s, "sport/endurance"]));
const find = (query, today = TODAY, source = data) => searchOccurrences(source, new URLSearchParams(query), today);

// synthetic rows only: no real organizer is used to exercise failure paths
const row = (slug, patch = {}) => ({
  slug, name: "Fixture " + slug, start: "2027-07-09", end: "2027-07-11", status: "scheduled", genres: ["rock"],
  id: stableId("festival:" + slug + ":2027"), eventId: stableId("festival:" + slug), confirmed: true,
  city: "Testville", country: "PT", countryName: "Portugal", latitude: 38.7, longitude: -9.1,
  website: "https://fixture.invalid/", source: "https://press.invalid/dates", ...patch
});
const checks = {checked: "2027-05-20", records: {a: {source: {status: 200, date_found: true}, official: {status: 200, date_found: false}}}};
const open = {withdrawnEvents: [], withdrawnSources: []};
const build = (rows, policy = open) => project(rows, checks, policy);

test("published projection is the generator's output and carries evidence on every record", () => {
  assert.ok(data.results.length >= 100);
  assert.equal(new Set(data.results.map(o => o.id)).size, data.results.length);
  for (const o of data.results) {
    assert.equal(o.id, stableId((COUNTRY.get(o.slug) ?? (o.subcategory === "festivals" && o.category === "music" ? "festival" : MOVED[o.slug] ?? o.category + "/" + o.subcategory)) + ":" + o.slug + ":" + o.edition));
    assert.ok(o.evidence.length && o.evidence.every(e => e.url.startsWith("https://")));
    assert.ok(["confirmed", "estimated"].includes(o.certainty) && ["scheduled", "cancelled"].includes(o.status));
    assert.ok(o.verified === null || o.evidence[0].dateFound || o.officialUrl);
    for (const key of ["note", "capacity", "founded", "price", "attendance"]) assert.ok(!(key in o), key);
  }
});

test("stable ids survive a rename and a date move within the edition", () => {
  const [a] = build([row("a")]).results, [b] = build([row("a", {name: "Renamed", start: "2027-08-01", end: "2027-08-02"})]).results;
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, build([row("a", {start: "2028-07-09", end: "2028-07-11", id: stableId("festival:a:2028")})]).results[0].id);
  assert.equal(a.eventId, stableId("festival:a"));
});

test("date range is local, from inclusive and to exclusive, matched by overlap", () => {
  const set = build([row("a"), row("b", {start: "2027-12-30", end: "2028-01-02", id: stableId("festival:b:2027")})]);
  const names = q => find(q, TODAY, set).results.map(o => o.slug);
  assert.deepEqual(names({from: "2027-07-11", to: "2027-07-12"}), ["a"]);      // last day counts
  assert.deepEqual(names({from: "2027-07-12", to: "2027-07-20"}), []);
  assert.deepEqual(names({from: "2027-07-01", to: "2027-07-09"}), []);         // to is exclusive
  assert.deepEqual(names({from: "2027-07-01", to: "2027-07-10"}), ["a"]);
  assert.deepEqual(names({from: "2028-01-01", to: "2028-01-05"}), ["b"]);      // crosses the year
  assert.deepEqual(names({}), ["a"]);                                           // default: 90 days from today
  for (const q of [{from: "2027-02-30"}, {from: "2027-07-02", to: "2027-07-02"}, {to: "2031-01-01"}, {limit: "0"},
    {limit: "101"}, {radius_km: "5"}, {near: "91,0"}, {near: "1"}, {country: "PRT"}, {certainty: "maybe"}, {cursor: "x"}, {bogus: "1"}])
    assert.throws(() => find(q, TODAY, set), {status: 400}, JSON.stringify(q));
  assert.throws(() => searchOccurrences(set, new URLSearchParams("country=PT&country=ES"), TODAY), {status: 400});
});

test("two weekends are two occurrences of one event", () => {
  const set = build([row("a", {id: stableId("festival:a:2027-w1")}),
    row("a", {start: "2027-07-16", end: "2027-07-18", id: stableId("festival:a:2027-w2")})]);
  const {results} = find({}, TODAY, set);
  assert.equal(results.length, 2);
  assert.equal(new Set(results.map(o => o.eventId)).size, 1);
  assert.throws(() => build([row("a"), row("a")]));                             // duplicate id is a build error
});

test("revoked rights remove records and links everywhere", () => {
  assert.equal(build([row("a")]).results.length, 1);
  assert.equal(build([row("a")], {...open, withdrawnEvents: ["a"]}).results.length, 0);
  assert.equal(build([row("a")], {...open, withdrawnSources: ["press.invalid"]}).results.length, 0);   // no evidence left
  const [kept] = build([row("a")], {...open, withdrawnSources: ["fixture.invalid"]}).results;
  assert.ok(!("officialUrl" in kept) && !JSON.stringify(kept).includes("fixture.invalid"));
  const before = build([row("a")]).results;
  assert.deepEqual(diff(before, [], "2027-06-02").map(c => c.type), ["withdrawn"]);
});

test("unknown status is excluded, cancellations stay visible and are logged", () => {
  assert.equal(build([row("a", {status: "uncertain"})]).results.length, 0);
  const before = build([row("a")]).results, after = build([row("a", {status: "cancelled"})]).results;
  assert.equal(after[0].status, "cancelled");
  assert.deepEqual(diff(before, after, "2027-06-02").map(c => [c.type, c.from, c.to]), [["cancelled", "scheduled", "cancelled"]]);
  assert.deepEqual(diff(before, build([row("a", {start: "2027-07-16", end: "2027-07-18"})]).results, "x").map(c => c.type), ["dates_changed"]);
  assert.deepEqual(diff(before, before, "x"), []);
  assert.match(list(after), /class="off"[\s\S]*Cancelled/);
  assert.ok(!list(after).includes("<a href=\"https://fixture.invalid/\""));       // no ticket link for a cancelled event
  for (const bad of [{end: "2027-07-01"}, {latitude: 99}, {country: "prt"}, {source: "http://press.invalid/"}, {source: "javascript:alert(1)"}, {id: "x"}])
    assert.throws(() => build([row("a", bad)]), JSON.stringify(bad));
});

test("empty results distinguish no events from no coverage, and stale data warns", () => {
  const set = build([row("a")]);
  const none = find({country: "ZZ"}, TODAY, set), quiet = find({country: "PT", from: "2027-01-01", to: "2027-02-01"}, TODAY, set);
  assert.deepEqual([none.coverage.status, none.results.length, none.coverage.warnings.length], ["none", 0, 1]);
  assert.deepEqual([quiet.coverage.status, quiet.results.length, quiet.coverage.warnings.length], ["partial", 0, 0]);
  assert.match(find({}, "2027-08-01", set).coverage.warnings[0], /last checked on 2027-05-20/);
  assert.equal(getCoverage(set, new URLSearchParams("near=38.7,-9.1&radius_km=50"), TODAY).records, 1);
  assert.equal(find({near: "38.7,-9.1", radius_km: "50"}, TODAY, set).results[0].distanceKm, 0);
  assert.equal(getCoverage(set, new URLSearchParams("near=52.5,13.4"), TODAY).status, "none");
  assert.equal(build([row("b", {id: stableId("festival:b:2027")})]).results[0].verified, null);   // never checked: unverified
  assert.equal(set.results[0].verified, "2027-05-20");
});

test("cursor pages are stable and complete", () => {
  const all = find({from: "2027-01-01", to: "2028-01-01", limit: "100"}).results.map(o => o.id), seen = [];
  for (let cursor, guard = 0; guard < 60; guard++) {
    const page = find({from: "2027-01-01", to: "2028-01-01", limit: "7", ...(cursor ? {cursor} : {})});
    seen.push(...page.results.map(o => o.id));
    if (!(cursor = page.nextCursor)) break;
  }
  assert.deepEqual(seen, all.length === 100 ? seen : all);
  assert.equal(new Set(seen).size, seen.length);
});

test("Worker REST, MCP and the widget return the same records for one query", async t => {
  const files = {"/api/v1/occurrences.json": "api/v1/occurrences.json", "/api/v1/changes.json": "api/v1/changes.json", "/vendor/world-countries.json": "vendor/world-countries.json"};
  t.mock.method(globalThis, "fetch", async url => {
    const file = files[new URL(url).pathname];
    return file ? new Response(readFileSync(file)) : new Response("", {status: 404});
  });
  t.mock.timers.enable({apis: ["Date"], now: Date.parse(TODAY)});
  const get = path => worker.fetch(new Request("https://local.invalid" + path), {});
  const call = async (name, args) => JSON.parse((await (await worker.fetch(new Request("https://local.invalid/mcp", {method: "POST",
    body: JSON.stringify({jsonrpc: "2.0", id: 1, method: "tools/call", params: {name, arguments: args}})}), {})).json()).result.content[0].text);
  const query = {country: "ES", from: "2027-06-01", to: "2027-07-01"};
  const direct = find(query), rest = await (await get("/v1/occurrences?" + new URLSearchParams(query))).json();
  assert.ok(direct.results.length >= 2);
  assert.deepEqual(rest, direct);
  assert.deepEqual(await call("search_events", {...query, detail: "full"}), direct);
  assert.deepEqual(await (await get("/v1/occurrences")).json(), find({}));       // default window uses the same clock
  const one = direct.results[0];
  assert.deepEqual(await (await get("/v1/occurrences/" + one.id)).json(), one);
  assert.deepEqual(await call("get_occurrence", {id: one.slug}), getOccurrence(data, one.slug));
  assert.deepEqual(await call("get_coverage", {country: "ES"}), direct.coverage);
  assert.deepEqual((await (await get("/v1/coverage?country=ES")).json()), direct.coverage);
  assert.equal((await get("/v1/occurrences?bogus=1")).status, 400);
  assert.equal((await get("/v1/occurrences/nope")).status, 404);
  assert.equal((await (await get("/v1/changes?since=2026-01-01")).json()).results.length,
    JSON.parse(readFileSync("api/v1/changes.json", "utf8")).results.length);
  // the widget imports the same module and file, and its prebuilt list is that query at the data date
  assert.ok(html.includes('from "../../api/worker/src/occurrences.js"') && html.includes('fetch("../../api/v1/occurrences.json")'));
  const prebuilt = find({limit: "100"}, data.retrieved).results;
  assert.ok(html.includes(list(prebuilt)));
  assert.equal((html.match(/<li[ >]/g) ?? []).length, prebuilt.length);
  assert.ok(html.includes('content="noindex,follow"') && html.includes("<noscript>"));
});

test("taxonomy paths exist, old addresses redirect, and category filters use its ids", async t => {
  const taxonomy = JSON.parse(readFileSync("api/v1/taxonomy.json", "utf8"));
  for (const c of taxonomy.categories) {
    if (!existsSync("." + c.path + "index.html")) continue;       // no built subcategory yet
    assert.ok(readFileSync("." + c.path + "index.html", "utf8").includes('rel="canonical" href="https://civ.fm' + c.path + '"'));
    for (const s of c.subcategories) {
      if (!existsSync("." + s.path + "index.html")) continue;   // listed in the taxonomy, not built yet
      assert.ok(readFileSync("." + s.path + "index.html", "utf8").includes("https://civ.fm" + s.path), s.path);
      if (s.kind === "local") continue;   // a country section: its records span several subcategories
      const rows = JSON.parse(readFileSync("." + s.data, "utf8"));
      assert.deepEqual([(rows[0] ?? rows).category, (rows[0] ?? rows).subcategory], [c.id, s.id]);
    }
  }
  for (const [old, now] of [["festivals/", "music/festivals/"], ["festivals/coachella/", "music/festivals/coachella/"], ["kitesurfing/", "sport/kitesurfing/"]]) {
    const stub = readFileSync(old + "index.html", "utf8");
    assert.ok(stub.includes('rel="canonical" href="https://civ.fm/' + now + '"') && stub.includes("0;url=https://civ.fm/" + now), old);
    assert.match(readFileSync(now + "index.html", "utf8"), /<title>/);
  }
  assert.ok(!readFileSync("sitemap.xml", "utf8").includes("civ.fm/festivals/") && !readFileSync("music/festivals/sitemap.xml", "utf8").includes("civ.fm/festivals/"));
  const year = {from: "2027-01-01", to: "2028-01-01", limit: "100"};
  const music = find({...year, category: "music", subcategory: "festivals"}).results;
  assert.ok(music.length >= 100 && music.every(o => o.category === "music" && o.subcategory === "festivals"));
  assert.equal(find({...year, category: "nope"}).results.length, 0);
  assert.throws(() => find({category: "Music"}), {status: 400});
  t.mock.method(globalThis, "fetch", async () => new Response(readFileSync("api/v1/taxonomy.json")));
  assert.deepEqual(await (await worker.fetch(new Request("https://local.invalid/v1/taxonomy"), {})).json(), taxonomy);
});
