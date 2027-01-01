import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("../plan/index.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");

test("/plan/ links every country to a country brief that exists", () => {
  assert.match(page, /<a class="btn alt big" id="planBrief" href="\/country\/">/);
  const opts = [...page.matchAll(/<option value="([A-Z]{3})"( data-to="([^"]*)")?/g)];
  assert.ok(opts.length > 150, "the country list is there");
  for (const [, iso, , to] of opts) {
    assert.ok(to, `${iso} has a brief link`);
    assert.ok(fs.existsSync(new URL(`..${to}index.html`, import.meta.url)), `${to} exists`);
  }
  // show() points the link at the chosen country
  const show = js.slice(js.indexOf('if ($("threats"))'));
  assert.match(show, /\$\("planBrief"\)\.href = to\.selectedOptions\[0\]\?\.dataset\.to/);
});
