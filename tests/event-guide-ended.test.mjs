import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// A guide whose edition has ended stays reachable (hub link and sitemap) and says so, with nothing to count down to or add to a calendar.
const hubs = readdirSync(".", {withFileTypes: true}).filter((d) => d.isDirectory() && !d.name.startsWith("."))
  .flatMap((d) => readdirSync(d.name, {withFileTypes: true}).filter((s) => s.isDirectory()).map((s) => `${d.name}/${s.name}`))
  .filter((h) => existsSync(`${h}/sitemap.xml`) && existsSync(`${h}/data.json`) && readdirSync(h).some((f) => f.startsWith("raw_")));

test("every event guide page is in its hub's sitemap and linked from the hub", () => {
  assert.ok(hubs.length > 10);
  for (const hub of hubs) {
    const map = readFileSync(`${hub}/sitemap.xml`, "utf8"), index = readFileSync(`${hub}/index.html`, "utf8");
    for (const slug of readdirSync(hub)) {
      const f = `${hub}/${slug}/index.html`;
      if (!existsSync(f) || readFileSync(f, "utf8").includes('http-equiv="refresh"')) continue;
      assert.ok(map.includes(`/${hub}/${slug}/</loc>`), `${f} is not in the sitemap`);
      assert.ok(index.includes(`href="/${hub}/${slug}/"`), `${f} is not linked from the hub`);
    }
  }
});

test("a guide marked Ended offers no countdown or calendar button, and links back to the hub", () => {
  for (const hub of hubs) for (const slug of readdirSync(hub)) {
    const f = `${hub}/${slug}/index.html`;
    if (!existsSync(f)) continue;
    const h = readFileSync(f, "utf8");
    if (!h.includes('<span class="tag new">Ended</span>')) continue;
    assert.ok(!h.includes('class="cal-box"') && !h.includes('id="until"'), f);
    assert.ok(h.includes(`href="/${hub}/">Every `), f);
  }
});
