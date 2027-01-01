import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import worker from "../api/worker/src/index.js";
import {visaRule} from "../api/worker/src/agent.js";

const NOW = Date.parse("2026-12-31");
function offline(t) {
  t.mock.timers.enable({apis: ["Date"], now: NOW});
  t.mock.method(globalThis, "fetch", async url => {
    const file = "." + new URL(url).pathname;
    return existsSync(file) ? new Response(readFileSync(file)) : new Response("", {status: 404});
  });
}
const get = path => worker.fetch(new Request("https://local.invalid" + path), {});
const body = async path => (await get(path)).json();
const mcp = async (name, args) => (await worker.fetch(new Request("https://local.invalid/mcp", {method: "POST",
  body: JSON.stringify({jsonrpc: "2.0", id: 1, method: "tools/call", params: {name, arguments: args}})}), {})).json();

test("agents find events with plain words and country names, in a short answer", async t => {
  offline(t);
  const path = "/v1/events?q=trail+running&country=Spain&from=2027-01-01&to=2028-01-01", d = await body(path);
  assert.ok(d.total >= 3 && d.events.every(e => e.where.endsWith(", Spain") && e.url.startsWith("https://civ.fm/") && typeof e.confirmed === "boolean"));
  assert.deepEqual((await mcp("search_events", {q: "trail running", country: "Spain", from: "2027-01-01", to: "2028-01-01"})).result.structuredContent, d);
  const full = await (await get(path.replace("Spain", "ES").replace("/v1/events", "/v1/occurrences"))).text();
  assert.ok(JSON.stringify(d).length < full.length * .6, `${JSON.stringify(d).length} of ${full.length}`);
  // the count covers every page of results
  const first = await body(path + "&limit=1"), second = await body(path + "&limit=1&cursor=" + first.nextCursor);
  assert.equal(first.total, d.total); assert.equal(second.total, d.total); assert.notEqual(first.events[0].url, second.events[0].url);
  const ai = await body("/v1/events?q=AI&category=tech&region=Asia&from=2027-01-01&to=2028-01-01&certainty=confirmed&detail=full");
  assert.ok(ai.results.length && ai.results.every(o => / ai\b/i.test(" " + [o.name, ...o.genres].join(" "))), "a short word matches whole words, not Shanghai");
  assert.equal((await get("/v1/events?region=Narnia")).status, 400);
  assert.equal((await get("/v1/events?country=Atlantis")).status, 404);
  assert.equal((await get("/v1/events?bogus=1")).status, 400);
});

test("an event answers to its page address, and as a calendar file", async t => {
  offline(t);
  const e = await body("/v1/occurrences/sport/utmb/utmb-mont-blanc");
  assert.equal(e.page, "https://civ.fm/sport/utmb/utmb-mont-blanc/");
  assert.deepEqual((await mcp("get_occurrence", {id: e.page})).result.structuredContent, e);
  const file = await get("/v1/occurrences/sport/utmb/utmb-mont-blanc.ics");
  assert.match(file.headers.get("content-type"), /text\/calendar/);
  assert.match(await file.text(), /DTSTART;VALUE=DATE:20270822\r\nDTEND;VALUE=DATE:20270829/);
  const page = readFileSync("sport/utmb/utmb-mont-blanc/index.html", "utf8");
  assert.ok(page.includes('rel="alternate" type="application/json" href="https://civfm-api.boogaav.workers.dev/v1/occurrences/sport/utmb/utmb-mont-blanc"'));
  assert.equal((await get("/v1/occurrences/sport/utmb/nope")).status, 404);
});

test("trip brief: visa rule for the passport, emergency numbers and events", async t => {
  offline(t);
  const d = await body("/v1/trip/Japan?passport=Germany&from=2027-04-01&to=2027-05-01");
  assert.equal(d.visa.rule, "visa free"); assert.ok(d.visa.days >= 30);
  assert.ok(d.emergency.includes("110") && d.events.total > 0 && d.events.first.every(e => e.where.endsWith("Japan")));
  assert.equal(typeof (await body("/v1/trip/JP")).visa, "string");
  const v = await body("/v1/trip/Vietnam?from=2027-10-01&to=2027-11-01");   // a country section adds weather and weekly things
  assert.ok(v.weather.find(w => w.city === "Da Nang").usually === "wet" && v.everyWeek.length && v.links.whatsOn === "https://civ.fm/vietnam/");
  assert.equal(d.weather, undefined);
  const csv = "Passport,Destination,Requirement\nAAA,BBB,90\nAAA,CCC,e-visa";
  assert.deepEqual([visaRule(csv, "AAA", "BBB"), visaRule(csv, "AAA", "CCC"), visaRule(csv, "AAA", "AAA"), visaRule(csv, "AAA", "DDD")],
    [{rule: "visa free", days: 90}, {rule: "e-visa"}, {rule: "own passport"}, {rule: "unknown"}]);
});

test("immigration routes name the government page, and a gap is not an absence", async t => {
  offline(t);
  const d = await body("/v1/immigration/Portugal?type=work");
  assert.ok(d.routes.length && d.routes.every(r => r.type === "work" && r.official.startsWith("https://")));
  const none = await get("/v1/immigration/Chad");
  assert.equal(none.status, 404); assert.match((await none.json()).error, /not researched/);
  assert.equal((await mcp("immigration_routes", {country: "Portugal", type: "nope"})).result.isError, true);
});

test("the category list is short and llms.txt puts agents first", async t => {
  offline(t);
  const c = JSON.stringify(await body("/v1/categories"));
  assert.ok(c.length < 8000, String(c.length));
  const llms = readFileSync("llms.txt", "utf8");
  assert.ok(llms.indexOf("## For AI agents") > 0 && llms.indexOf("## For AI agents") < llms.indexOf("## Guide"));
});
