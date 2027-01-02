import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync, readdirSync} from "node:fs";

// An event page outside a country section links to the worldwide page for the month it starts in, when that page exists.
test("event guide pages link to the worldwide month page", () => {
  let n = 0;
  for (const sec of ["music/festivals", "tech/conferences"]) {
    for (const r of JSON.parse(readFileSync(`${sec}/data.json`, "utf8"))) {
      const f = `${sec}/${r.slug}/index.html`;
      if (!r.start || !existsSync(f)) continue;
      const d = new Date(r.start + "T00:00:00Z"), mon = d.toLocaleString("en", {month: "long", timeZone: "UTC"}), y = d.getUTCFullYear();
      const link = `href="/events/${y}/${mon.toLowerCase()}/">More events worldwide in ${mon} ${y} →`;
      const html = readFileSync(f, "utf8");
      if (existsSync(`events/${y}/${mon.toLowerCase()}/index.html`)) { assert.ok(html.includes(link), `${f}: no month link`); n++; }
      else assert.ok(!html.includes("More events worldwide in"), `${f}: link to a missing month page`);
    }
  }
  assert.ok(n > 100, `only ${n} pages with a month link`);
});
