import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// A country brief whose "What is on" links to a hub with city pages links to each of them, and each exists.
test("country briefs link to their hub's city pages", () => {
  let linked = 0;
  for (const d of readdirSync("country", {withFileTypes: true}).filter((x) => x.isDirectory())) {
    const f = `country/${d.name}/index.html`;
    if (!existsSync(f)) continue;
    const html = readFileSync(f, "utf8");
    const hub = html.match(/<h2>What is on<\/h2><a [^>]*href="(\/[a-z-]+\/)"/)?.[1];
    if (!hub || !existsSync(`${hub.slice(1)}index.html`)) continue;
    const hubHtml = readFileSync(`${hub.slice(1)}index.html`, "utf8");
    const cities = [...new Set([...hubHtml.matchAll(/<a class="pill" href="([^"]+)"><svg[^>]*><use href="\/icons\.svg#map-pin"\/>/g)].map((m) => m[1]))];
    const links = [...html.matchAll(/<a class="pill" href="(\/[a-z-]+\/[a-z-]+\/)">[^<]+ →<\/a>/g)].map((m) => m[1]).filter((h) => h.startsWith(hub));
    assert.deepEqual(links, cities, f);
    for (const h of links) assert.ok(existsSync(`${h.slice(1)}index.html`), `${f}: ${h}`);
    if (cities.length) linked++;
  }
  assert.ok(linked >= 1, "at least one brief links to its hub's city pages");
});
