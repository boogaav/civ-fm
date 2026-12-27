import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const TOOLS = ["tools", "passport", "plan", "country", "country/japan", "land", "gov", "civic", "civic/compare", "civic/constitution", "civic/atlas"];

test("every tool page has the shared menu, footer and look", () => {
  for (const p of TOOLS) {
    const html = read(`${p}/index.html`);
    assert.match(html, /href="\/ds\.css/, p);
    assert.match(html, /<header class="nav">/, p);
    assert.match(html, /<footer class="foot">/, p);
    assert.match(html, /aria-current="page">Tools/, p);
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, `${p} needs one h1`);
  }
});

test("hand-written tool scripts only look up elements that exist", () => {
  // ids made by the script itself are allowed: they appear as id="…" anywhere in the file
  for (const p of TOOLS.slice(6)) {
    const html = read(`${p}/index.html`);
    const used = [...html.matchAll(/getElementById\("([\w-]+)"\)|\$\("#([\w-]+)"\)/g)].map((m) => m[1] || m[2]);
    for (const list of html.matchAll(/\[((?:"[\w-]+",? ?)+)\]\.forEach\(\(id\) =>/g)) used.push(...list[1].match(/[\w-]+/g));
    assert.ok(used.length > 5, p);
    for (const id of used) assert.ok(html.includes(`id="${id}"`), `${p}: #${id} is used but never made`);
  }
});

test("a seat chart is only allowed when the list adds up to the house", () => {
  const parties = JSON.parse(read("civic/parties.json")).c;
  for (const [iso, p] of Object.entries(parties)) if (p.ok) assert.ok(Math.abs(p.total - p.seats) <= Math.max(3, p.seats * 0.03), iso);
  assert.equal(parties.FRA.ok, false);
  assert.equal(parties.DEU.ok, true);
});
