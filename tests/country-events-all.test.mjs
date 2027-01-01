import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);
const occ = JSON.parse(fs.readFileSync(new URL("api/v1/occurrences.json", root), "utf8"));
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const count = {};
for (const o of occ.results) if (o.status === "scheduled" && o.page && o.end >= occ.retrieved) count[slug(o.place.countryName)] = (count[slug(o.place.countryName)] || 0) + 1;

test("a brief without an 'All events' link lists every upcoming event itself", () => {
  let seen = 0;
  for (const s of fs.readdirSync(new URL("country/", root))) {
    const f = new URL(`country/${s}/index.html`, root);
    if (!fs.existsSync(f) || !count[s]) continue;
    const page = fs.readFileSync(f, "utf8");
    if (page.includes("All events →")) continue;
    assert.equal((page.match(/class="erow"/g) || []).length, Math.min(count[s], 10), s);
    if (count[s] > 5) seen++;
  }
  assert.ok(seen > 0, "expected some briefs with more than 5 events and no calendar");
});
