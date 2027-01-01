import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// Every /events/in/<country>/ calendar has the "Check with your passport" box (events/visa.js) pointing at that country's brief.
const slug = (n) => n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const W = Object.fromEntries(JSON.parse(readFileSync("vendor/world-countries.json", "utf8")).map((c) => [c.cca2, c]));
const {results} = JSON.parse(readFileSync("api/v1/occurrences.json", "utf8"));
const {countries} = JSON.parse(readFileSync("events/calendars.json", "utf8"));
test("country calendars check the visa rule against the country brief", () => {
  let linked = 0;
  for (const [name, path] of countries) {
    const html = readFileSync(`${path.slice(1)}index.html`, "utf8");
    const c = W[results.find((o) => o.place.countryName === name).place.country], want = c && `/country/${slug(c.name.common)}/`;
    const m = html.match(/id="myVisa"[^>]*data-brief="([^"]+)"/);
    if (want && existsSync(`${want.slice(1)}index.html`)) {
      assert.equal(m?.[1], want, path);
      assert.match(html, /<script src="\/events\/visa\.js" defer><\/script>/, path);
      linked++;
    } else assert.equal(m, null, path);
  }
  assert.ok(linked > 0);
  assert.equal(readdirSync("events/in").length, countries.length);
});
