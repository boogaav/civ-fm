import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);

test("every country brief's events link goes to a calendar page that exists", () => {
  for (const s of fs.readdirSync(new URL("country/", root))) {
    const f = new URL(`country/${s}/index.html`, root);
    if (!fs.existsSync(f)) continue;
    for (const [, href] of fs.readFileSync(f, "utf8").matchAll(/href="(\/events\/in\/[^"]*)"/g)) {
      assert.ok(fs.existsSync(new URL(`.${href}index.html`, root)), `${s} -> ${href}`);
    }
  }
});

test("a brief with no events shows no calendar link", () => {
  const page = fs.readFileSync(new URL("country/turkmenistan/index.html", root), "utf8");
  assert.ok(!page.includes("All events →"));
  assert.ok(fs.readFileSync(new URL("country/france/index.html", root), "utf8").includes('href="/events/in/france/">All events →'));
});
