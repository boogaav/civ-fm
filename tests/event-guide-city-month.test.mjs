import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";

// A Vietnam event page links to the city page that lists it (the same "in" build_country.py gives it) and to its month page.
test("vietnam event pages link to their city page and month page", () => {
  const {events, cities} = JSON.parse(readFileSync("vietnam/events.json", "utf8"));
  const name = Object.fromEntries(cities.map((c) => [c.id, c.name]));
  let city = 0;
  for (const e of events) {
    const f = `vietnam/${e.slug}/index.html`;
    if (!existsSync(f)) continue;
    const html = readFileSync(f, "utf8");
    const m = html.match(/href="\/vietnam\/([a-z-]+)\/">What else is on in ([^<]+) →/);
    if (e.in && e.in !== "*") { assert.ok(m, `${e.slug}: no city link`); assert.equal(m[1], e.in, e.slug); assert.equal(m[2], name[e.in], e.slug); city++; }
    else assert.equal(m, null, `${e.slug}: city link but no city page lists it`);
    if (e.start.startsWith("2027-")) {
      const mon = new Date(e.start + "T00:00:00Z").toLocaleString("en", {month: "long", timeZone: "UTC"});
      assert.ok(html.includes(`href="/vietnam/${mon.toLowerCase()}/">Vietnam in ${mon}: weather and events →`), `${e.slug}: no month link`);
    }
  }
  assert.ok(city > 50, `only ${city} pages with a city link`);
});
