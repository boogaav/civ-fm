import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// A country brief whose "What is on" links to a hub with Today / This weekend chips links to each chip,
// and every #w= value it uses is one the hub's chips accept (place/country.js ignores any other).
test("country briefs link to their hub's time chips", () => {
  let linked = 0;
  for (const d of readdirSync("country", {withFileTypes: true}).filter((x) => x.isDirectory())) {
    const f = `country/${d.name}/index.html`;
    if (!existsSync(f)) continue;
    const html = readFileSync(f, "utf8");
    const links = [...html.matchAll(/href="(\/[a-z-]+\/)#w=([^"]+)"/g)];
    const hub = html.match(/<h2>What is on<\/h2><a [^>]*href="(\/[a-z-]+\/)"/)?.[1];
    const chips = hub && existsSync(`${hub.slice(1)}index.html`) ? [...(readFileSync(`${hub.slice(1)}index.html`, "utf8").match(/id="fWhen">(.*?)<\/div>/)?.[1] || "").matchAll(/data-w="([^"]+)"/g)].map((m) => m[1]) : [];
    assert.deepEqual(links.map((m) => m[2]), chips, f);
    for (const [, path] of links) assert.equal(path, hub, f);
    if (chips.length) linked++;
  }
  assert.ok(linked >= 1, "at least one brief links to a hub's time chips");
});
