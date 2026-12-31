import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// Every event guide links "Before you travel" to its country's /country/<slug>/ brief, when that brief exists.
const slug = (n) => n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const W = Object.fromEntries(JSON.parse(readFileSync("vendor/world-countries.json", "utf8")).map((c) => [c.cca3, c]));
for (const hub of ["music/festivals", "tech/conferences", "sport/triathlon"]) test(`${hub} guide pages link to the country brief`, () => {
  const by = Object.fromEntries(JSON.parse(readFileSync(`${hub}/data.json`, "utf8")).map((f) => [f.slug, f]));
  let linked = 0;
  for (const s of readdirSync(hub)) {
    if (!existsSync(`${hub}/${s}/index.html`) || !by[s]) continue;
    const m = readFileSync(`${hub}/${s}/index.html`, "utf8").match(/class="plain prose small golist"><a href="(\/country\/[^"]+\/)">Country guide/);
    const c = W[by[s].iso3], want = c && `/country/${slug(c.name.common)}/`;
    if (want && existsSync(`${want.slice(1)}index.html`)) { assert.equal(m?.[1], want, s); linked++; }
    else assert.equal(m, null, s);
  }
  assert.ok(linked > 0);
});
