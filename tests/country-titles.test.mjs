import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dir = new URL("../country/", import.meta.url);

test("every country page title fits in a search result (65 characters)", () => {
  const slugs = fs.readdirSync(dir).filter((d) => fs.existsSync(new URL(`${d}/index.html`, dir)));
  assert.ok(slugs.length > 100);
  for (const s of slugs) {
    const html = fs.readFileSync(new URL(`${s}/index.html`, dir), "utf8");
    if (/http-equiv="refresh"/.test(html)) continue;
    const t = html.match(/<title>([^<]*)<\/title>/)?.[1].replace(/&amp;/g, "&") || "";
    assert.ok(t.length > 0 && t.length <= 65, `${s}: "${t}" is ${t.length} characters`);
  }
});
