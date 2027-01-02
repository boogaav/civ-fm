import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";

// The /events/ search ignores accents and punctuation in event, city and country names (events/places.js plain, build_guide.mjs).
const {plain} = createRequire(import.meta.url)("../events/places.js");
const html = fs.readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const EVENTS = JSON.parse(fs.readFileSync(new URL("../api/v1/occurrences.json", import.meta.url), "utf8"));

test("letters without an accent to strip are spelled out", () => {
  assert.equal(plain("IEM Kraków"), "iem krakow");
  assert.equal(plain("Femundløpet, Røros"), "femundlopet roros");
  assert.equal(plain("Łódź"), "lodz");
  assert.equal(plain("Straße"), "strasse");
  assert.equal(plain("Château-d'Oex"), "chateau d oex");
});

// run the page's own search script against the real events file, with a tiny stand-in for the page
async function search(words) {
  const src = html.match(/<script>\{ const ICONS = [\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g, "");
  const el = {q: {value: words, addEventListener() {}}, hits: {hidden: true, innerHTML: "", querySelectorAll: () => []}};
  const ctx = {
    document: {getElementById: (id) => el[id] || null}, location: {search: ""},
    fetch: async () => ({json: async () => EVENTS}),
    civPlaces: {match: () => [], plain}, civWeek: {fmt: (a) => a, ic: () => ""}, URLSearchParams,
  };
  ctx.location.search = "?q=" + encodeURIComponent(words);
  vm.runInNewContext(src, ctx);
  await new Promise((r) => setTimeout(r, 50));
  return el.hits.innerHTML;
}

test("a search typed without accents finds the accented event", async () => {
  assert.match(await search("krakow"), /IEM Krak/);
  assert.match(await search("sao paulo"), /São Paulo/);
  assert.match(await search("SÃO PAULO"), /São Paulo/);
  assert.match(await search("zzqxv"), /No events match/);
});
