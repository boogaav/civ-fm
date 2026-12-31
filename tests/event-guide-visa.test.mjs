import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";
import {createRequire} from "node:module";

// "Check with your passport" on event guides reads the visa rule from the country brief's passport list.
const {options, rule} = createRequire(import.meta.url)("../events/visa.js");

test("the country brief's passport list can be read", () => {
  const list = options(readFileSync("country/argentina/index.html", "utf8"));
  assert.ok(list.length > 190);
  assert.deepEqual(list.find((o) => o.iso === "ARG"), {iso: "ARG", r: "-1", name: "🇦🇷 Argentina"});
  assert.ok(list.every((o) => o.r !== ""));
});

test("rules read the same way as on the country brief", () => {
  assert.equal(rule("-1").home, true);
  assert.deepEqual([rule("90").text, rule("90").note], ["Visa-free", "Up to 90 days. Check the embassy before booking."]);
  assert.equal(rule("visa on arrival").text, "Visa on arrival");
  assert.equal(rule("eta").text, "Online travel permit");
  assert.equal(rule("e-visa").text, "e-Visa");
  assert.equal(rule("no admission").text, "No admission");
  assert.equal(rule("something new").text, "Visa needed first"); // unknown counts as needing a visa
});

for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} guides point the passport check at their country brief`, () => {
  let n = 0;
  for (const s of readdirSync(hub)) {
    if (!existsSync(`${hub}/${s}/index.html`)) continue;
    const h = readFileSync(`${hub}/${s}/index.html`, "utf8"), m = h.match(/id="myVisa"[^>]*data-brief="([^"]+)"/);
    if (!m) continue;
    assert.match(h, /<script src="\/events\/visa\.js" defer><\/script>/, s);
    assert.ok(existsSync(`${m[1].slice(1)}index.html`), s);
    assert.ok(h.includes(`<a href="${m[1]}">Country guide`), s);
    n++;
  }
  assert.ok(n > 0);
});
