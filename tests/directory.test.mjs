import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";

const page = readFileSync("discover/index.html", "utf8");
const towns = JSON.parse(readFileSync("api/v1/localities.json", "utf8"))
  .features.filter(f => f.properties.country === "VN");

test("directory and map expose exactly the reviewed locality IDs without JavaScript", () => {
  const ids = towns.map(t => t.id).sort();
  for (const key of ["id", "pin"]) {
    const visible = Array.from(page.matchAll(new RegExp('data-' + key + '="([^"]+)"', "g")), m => m[1]);
    assert.deepEqual(visible.sort(), ids);
  }
  for (const {id, properties: p} of towns) {
    assert.equal(page.split('href="../?locality=' + id + '"').length, 3);
    assert.ok(page.includes("<strong>" + p.name + "</strong>"));
    assert.ok(page.includes('href="' + p.sourceUrl + '"'));
    assert.ok(page.includes("<time>" + p.reviewed + "</time>"));
  }
});

test("the limited preview remains outside search indexes", () => {
  assert.ok(page.includes('name="robots" content="noindex,follow"'));
  assert.doesNotMatch(readFileSync("sitemap.xml", "utf8"), /\/discover\//);
});

test("town pages agree with GeoJSON, visible geography and canonical routes", () => {
  const urls = new Set();
  for (const {id, geometry, properties: p} of towns) {
    const row = page.split('data-id="' + id + '"')[1].split("</li>")[0];
    const path = row.match(/class="town-link" href="([^"]+)"/)[1];
    const html = readFileSync("discover/" + path + "index.html", "utf8");
    const url = "https://civ.fm/discover/" + path;
    urls.add(url);
    const place = JSON.parse(html.match(/application\/ld\+json">(.+)<\/script>/)[1]);
    assert.equal(place.url, url);
    assert.equal(place.name, p.name);
    assert.equal(place.sameAs, p.sourceUrl);
    assert.deepEqual([place.geo.longitude, place.geo.latitude], geometry.coordinates);
    for (const expected of [
      '<h1>' + p.name + '</h1>', 'rel="canonical" href="' + url + '"',
      'property="og:url" content="' + url + '"', 'name="robots" content="noindex,follow"',
      'aria-current="location" href="../../../?locality=' + id + '"',
      p.reviewed, p.sourceUrl, p.timezone, place.geo.latitude + "° N", place.geo.longitude + "° E"
    ]) assert.ok(html.includes(expected), expected);
  }
  assert.equal(urls.size, towns.length);
  const generated = readdirSync("discover/vietnam", {withFileTypes:true})
    .filter(entry => entry.isDirectory())
    .map(entry => "https://civ.fm/discover/vietnam/" + entry.name + "/");
  assert.deepEqual(generated.sort(), [...urls].sort(), "Remove stale town pages before review");
});

test("each destination displays its area, sources and verification date without JS", () => {
  for (const {id, properties: p} of towns) {
    const row = page.split('data-id="' + id + '"')[1].split("</li>")[0];
    const path = row.match(/class="town-link" href="([^"]+)"/)[1];
    const guide = readFileSync("discover/" + path + "index.html", "utf8");
    for (const activity of p.activities) {
      assert.ok(row.includes('data-verticals="' + activity.vertical + '"'));
      assert.ok(row.includes(activity.area));
      assert.ok(guide.includes(activity.summary));
      assert.ok(guide.includes("<time>" + activity.reviewed + "</time>"));
      for (const source of activity.sources) assert.ok(guide.includes('href="' + source.url + '"'));
    }
  }
});
