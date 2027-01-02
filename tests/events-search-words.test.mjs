import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";

// The /events/ search lists an event when every typed word is in its name, place, country or month, in any order (build_guide.mjs).
const {plain} = createRequire(import.meta.url)("../events/places.js");
const html = fs.readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const EVENTS = JSON.parse(fs.readFileSync(new URL("../api/v1/occurrences.json", import.meta.url), "utf8"));

// run the page's own search script against the real events file, with a tiny stand-in for the page
async function search(words) {
  const src = html.match(/<script>\{ const ICONS = [\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g, "");
  const el = {q: {value: words, addEventListener() {}}, hits: {hidden: true, innerHTML: "", querySelectorAll: () => []}};
  const ctx = {
    document: {getElementById: (id) => el[id] || null}, location: {search: "?q=" + encodeURIComponent(words)},
    fetch: async () => ({json: async () => EVENTS}),
    civPlaces: {match: () => [], plain}, civWeek: {fmt: (a) => a, ic: () => ""}, URLSearchParams,
  };
  vm.runInNewContext(src, ctx);
  await new Promise((r) => setTimeout(r, 50));
  return el.hits.innerHTML;
}

test("words in any order find the event", async () => {
  assert.match(await search("jazz new orleans"), /New Orleans Jazz &#38; Heritage Festival/);
  assert.match(await search("tomorrowland belgium"), />Tomorrowland</);
  assert.match(await search("jazz switzerland"), /Montreux Jazz Festival/);
});

test("every word has to match", async () => {
  assert.doesNotMatch(await search("tomorrowland belgium"), /Tomorrowland Thailand/);
  assert.match(await search("jazz zzqxv"), /No events match/);
});
