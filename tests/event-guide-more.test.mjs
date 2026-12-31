import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// "More … in <country>" on an event guide page leaves out events already listed
// under "Nearest" or "Also nearby, within six weeks", so a phone visitor does not scroll past repeats.
const links = (html) => [...(html || "").matchAll(/<a href="(\/[^"]+\/)">[^<]/g)].map((m) => m[1]);

for (const hub of ["music/festivals", "tech/conferences", "sport/triathlon"]) test(`${hub} guide pages do not repeat events under "More in"`, () => {
  let shown = 0;
  for (const slug of readdirSync(hub)) {
    if (!existsSync(`${hub}/${slug}/index.html`)) continue;
    const html = readFileSync(`${hub}/${slug}/index.html`, "utf8");
    const more = html.match(/<h2>More [^<]+ in [^<]+<\/h2>([\s\S]*?)<\/section>/);
    if (!more) continue;
    shown++;
    const above = new Set([...links(html.match(/<h2>Nearest [^<]+<\/h2>([\s\S]*?)<\/section>/)?.[1]), ...links(html.match(/id="trip">([\s\S]*?)<\/section>/)?.[1])]);
    const list = links(more[1]);
    assert.ok(list.length >= 1 && list.length <= 8, slug);
    for (const u of list) assert.ok(!above.has(u) && !u.endsWith(`/${slug}/`), `${slug}: ${u}`);
  }
  assert.ok(shown > 0);
});
