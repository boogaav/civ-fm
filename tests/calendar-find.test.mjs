import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";

// Calendar pages carry a "Find" box that narrows the list by name, city or country, ignoring case and accents (events/find.js).
const {plain} = createRequire(import.meta.url)("../events/find.js");

test("find ignores case, accents and extra spaces", () => {
  assert.equal(plain("  São   PAULO "), "sao paulo");
  assert.ok(plain("Zürich, Switzerland").includes(plain("zurich")));
});

for (const page of ["events/2027/may", "events/in/japan"]) test(`${page} has the find box and its script`, () => {
  const html = readFileSync(`${page}/index.html`, "utf8");
  assert.match(html, /<section class="sec line stack" id="calList"/);
  assert.match(html, /<input class="search" id="calFind"[^>]*type="search"/);
  assert.match(html, /id="calNone"[^>]*hidden>[^]*id="calClear"/);
  assert.match(html, /<script src="\/events\/find.js" defer><\/script>/);
  // each group the script filters is a .stack with an h2 count and .li rows holding .t (name) and .p (place)
  assert.match(html, /<h2><a [^>]*>[^<]*<\/a> <span class="muted"[^>]*>· \d+<\/span><\/h2><div class="list"><div class="li">/);
  assert.match(html, /<div class="t">[^]*?<\/div><div class="p">[^<]+<\/div>/);
});
