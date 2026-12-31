import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// Every event guide that is still on has a Share button next to "Add to calendar", and the page wires it up.
for (const hub of ["music/festivals", "tech/conferences", "sport/triathlon"]) test(`${hub} guide pages can be shared`, () => {
  let shown = 0;
  for (const slug of readdirSync(hub)) {
    if (!existsSync(`${hub}/${slug}/index.html`)) continue;
    const h = readFileSync(`${hub}/${slug}/index.html`, "utf8");
    if (!h.includes('class="cal-box"')) continue; // cancelled events have no actions
    const box = h.match(/<div class="cal-box">([\s\S]*?)<div class="cal-slot">/)?.[1] || "";
    assert.match(box, /<button class="btn alt big" type="button" id="share">Share<\/button>/, slug);
    assert.equal(h.split('id="share"').length, 2, `${slug}: one share button`);
    assert.ok(h.indexOf('getElementById("share").onclick') < h.indexOf("new maplibregl.Map"), `${slug}: works before the map`);
    shown++;
  }
  assert.ok(shown > 0);
});
