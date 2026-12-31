import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// "Also nearby, within six weeks" on an event guide page lists only other events within 1,500 km
// whose dates are within six weeks of this one, closest first, and none already under "Nearest".
const km = (a, b) => {
  const p = Math.PI / 180, h = Math.sin((b.lat - a.lat) * p / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin((b.lng - a.lng) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const day = (s) => Date.parse(s) / 864e5;
const slugs = (html) => [...html.matchAll(/<a href="\/[^"]+\/([^"/]+)\/">[^<]/g)].map((m) => m[1]);

for (const hub of ["music/festivals", "tech/conferences", "sport/triathlon"]) test(`${hub} guide pages list nearby events within six weeks`, () => {
  const all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8")), by = Object.fromEntries(all.map((f) => [f.slug, f]));
  let shown = 0;
  for (const slug of readdirSync(hub)) {
    if (!existsSync(`${hub}/${slug}/index.html`) || !by[slug]) continue;
    const html = readFileSync(`${hub}/${slug}/index.html`, "utf8"), me = by[slug];
    const trip = html.match(/<section class="sec stack" id="trip">([\s\S]*?)<\/section>/);
    if (!trip) continue;
    shown++;
    const near = new Set(slugs(html.match(/<h2>Nearest [^<]+<\/h2>([\s\S]*?)<\/section>/)[1]));
    const list = slugs(trip[1]);
    assert.ok(list.length >= 1 && list.length <= 3, slug);
    let last = 0;
    for (const s of list) {
      const x = by[s], d = km(me, x);
      assert.ok(x && s !== slug && !near.has(s), `${slug}: ${s}`);
      assert.ok(d <= 1500 && d >= last, `${slug}: ${s} at ${d} km`);
      assert.ok(day(x.start) <= day(me.end) + 42 && day(x.end) >= day(me.start) - 42, `${slug}: ${s} dates`);
      last = d;
    }
  }
  assert.ok(shown > 0);
});
