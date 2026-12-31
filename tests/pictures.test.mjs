import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";

const ids = f => new Set([...readFileSync(f, "utf8").matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]));
const icons = ids("icons.svg"), scenes = ids("scenes.svg"), tax = JSON.parse(readFileSync("api/v1/taxonomy.json", "utf8"));

test("every category, section and topic points at a drawing that exists", () => {
  for (const c of tax.categories) {
    assert.ok(icons.has(c.icon), c.id);
    for (const s of c.subcategories) {
      assert.ok(icons.has(s.icon), `${s.id}: icon ${s.icon}`); assert.ok(scenes.has(s.scene), `${s.id}: scene ${s.scene}`);
      for (const t of s.topics || []) if (t.icon) assert.ok(icons.has(t.icon), `${s.id}/${t.id}: ${t.icon}`);
    }
  }
});

test("built pages carry the banner and no unknown picture", () => {
  for (const p of ["index.html", "events/index.html", "2027/index.html", "sport/utmb/index.html", "sport/utmb/utmb-mont-blanc/index.html", "tech/conferences/index.html", "sport/index.html", "country/france/index.html"]) {
    if (!existsSync(p)) continue;
    const h = readFileSync(p, "utf8");
    for (const [, f, id] of h.matchAll(/href="\/(icons|scenes)\.svg#([^"$]*)"/g)) assert.ok((f === "icons" ? icons : scenes).has(id), `${p}: ${f}#${id}`);
  }
  const e = readFileSync("sport/utmb/utmb-mont-blanc/index.html", "utf8");
  assert.match(e, /<div class="banner art"[^>]*>[\s\S]*?<h1>/);
});
