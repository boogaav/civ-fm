import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);
const js = fs.readFileSync(new URL("card/card.js", root), "utf8");
const css = fs.readFileSync(new URL("card/card.css", root), "utf8");
const html = fs.readFileSync(new URL("card/index.html", root), "utf8");
const src = js.match(/function briefHref\(row, passports\) \{[\s\S]*?\n\}/)[0];
const briefHref = new Function(`${src}; return briefHref;`)();

test("the card links to a country's brief only when that brief exists", () => {
  const passports = {};
  for (const l of fs.readFileSync(new URL("vendor/passport-index-tidy-iso3.csv", root), "utf8").split("\n").slice(1)) {
    const [p] = l.trim().split(",");
    if (p) passports[p] = true;
  }
  const rows = JSON.parse(fs.readFileSync(new URL("vendor/world-countries.json", root), "utf8"));
  let linked = 0;
  for (const r of rows) {
    const href = briefHref(r, passports);
    if (!href) continue;
    linked++;
    assert.ok(fs.existsSync(new URL(`${href}index.html`, root)), `${r.name.common}: ${href} has no page`);
  }
  const briefs = fs.readdirSync(new URL("country/", root)).filter((d) => fs.existsSync(new URL(`country/${d}/index.html`, root)));
  assert.equal(linked, briefs.length, "every brief is reachable from the card");
});

test("the brief link stays hidden until it is known to exist", () => {
  assert.match(html, /<a id="brief"[^>]* hidden>/);
  assert.match(css, /\.more a\[hidden\] \{ display: none; \}/);
});

test("country briefs link to their card", () => {
  const page = fs.readFileSync(new URL("country/argentina/index.html", root), "utf8");
  assert.match(page, /<a class="pill" href="\/card\/#ARG">In numbers →<\/a>/);
});
