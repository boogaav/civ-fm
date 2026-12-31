import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// Every event guide page links its "Where on Earth" card to a full OpenStreetMap view of the event's own place.
for (const hub of ["music/festivals", "tech/conferences", "sport/triathlon"]) test(`${hub} guide pages open the event's place in a full map`, () => {
  const by = Object.fromEntries(JSON.parse(readFileSync(`${hub}/data.json`, "utf8")).map((f) => [f.slug, f]));
  let shown = 0;
  for (const slug of readdirSync(hub)) {
    if (!existsSync(`${hub}/${slug}/index.html`) || !by[slug]) continue;
    const m = readFileSync(`${hub}/${slug}/index.html`, "utf8").match(/<a class="btn alt" href="https:\/\/www\.openstreetmap\.org\/\?mlat=([-\d.]+)&amp;mlon=([-\d.]+)#map=12\/([-\d.]+)\/([-\d.]+)"[^>]*id="openmap">/);
    assert.ok(m, slug);
    const [lat, lng, lat2, lng2] = m.slice(1).map(Number), me = by[slug];
    assert.ok(Math.abs(lat - me.lat) < 1e-3 && Math.abs(lng - me.lng) < 1e-3 && lat === lat2 && lng === lng2, `${slug}: ${lat},${lng}`);
    shown++;
  }
  assert.ok(shown > 0);
});
