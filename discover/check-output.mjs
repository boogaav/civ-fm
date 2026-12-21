import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {policy} from "./index-policy.mjs";

function checkTree(root, expected) {
  function visit(dir) {
    for (const item of readdirSync(join(root, dir), {withFileTypes: true})) {
      const path = dir + item.name;
      if (item.isDirectory()) visit(path + "/");
      else if (!item.isFile() || !expected.delete(path))
        throw new Error("Unexpected discovery file " + path);
    }
  }
  visit("");
  if (expected.size) throw new Error("Missing discovery files " + [...expected].join(", "));
}

// GitHub Pages serves the repository root. A forgotten file can still be
// fetched directly even after its last link is removed.
export function checkOutput(root, rules, assets = []) {
  const files = new Set(assets);
  for (const path of rules.routes) files.add(path + "index.html");
  checkTree(join(root, "discover"), files);
  const canonical = path => "https://civ.fm/discover/" + path;
  const destinations = new Set(rules.routes.map(canonical));
  for (const path of rules.routes) {
    const html = readFileSync(join(root, "discover", path, "index.html"), "utf8");
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const target = new URL(href, canonical(path));
      if (target.origin === "https://civ.fm" && target.pathname.startsWith("/discover/") &&
          !destinations.has(target.origin + target.pathname))
        throw new Error("Link to missing discovery page " + href);
    }
    for (const [selector, expected] of [
      ['<link rel="canonical"', '<link rel="canonical" href="' + canonical(path) + '">'],
      ['<meta name="robots"', '<meta name="robots" content="' + rules.robots(path) + '">'],
      ['<meta property="og:url"', '<meta property="og:url" content="' + canonical(path) + '">']
    ]) {
      if (!html.includes(expected) || html.split(selector).length !== 2)
        throw new Error("Inconsistent " + selector + " on " + path);
    }
    for (const [, block] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      if (JSON.parse(block).url !== canonical(path)) throw new Error("Structured URL mismatch on " + path);
    }
  }
  const xml = readFileSync(join(root, "sitemap.xml"), "utf8");
  const actual = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
    .filter(url => new URL(url).pathname.startsWith("/discover/"));
  const expected = rules.sitemap([]).map(path => "https://civ.fm/" + path);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Discovery sitemap mismatch");
}

export function checkRepository() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  checkOutput(root, policy, [
    "atlas.css", "atlas.js", "events.js", "build.mjs", "catalog.mjs", "spot.mjs",
    "town.mjs", "index-policy.mjs", "check-output.mjs"
  ]);
  checkTree(join(root, "api/v1"), new Set(["localities.json", "spots.json", "openapi.json", "occurrences.json", "occurrences-es-barcelona.json", "changes.json"]));
}
