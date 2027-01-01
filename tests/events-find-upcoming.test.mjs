import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// The search on /events/ lists only events that have not ended yet, judged by the visitor's own date.
test("/events/ search leaves out editions whose end date has passed", async () => {
  const html = readFileSync("events/index.html", "utf8");
  const code = html.match(/<script>(\{ const ICONS = [\s\S]*?)<\/script>/)[1];
  const today = new Date().toLocaleDateString("en-CA"), past = "2000-01-02", future = "2999-01-02";
  const ev = (name, end) => ({name, status: "scheduled", page: "https://civ.fm/x/" + name + "/", start: end, end, category: "music", subcategory: "festivals", place: {name: "Town", countryName: "Land"}});
  const results = [ev("zzOld", past), ev("zzSoon", future), ev("zzToday", today)];
  const el = {q: {value: "", addEventListener() {}}, hits: {hidden: true, innerHTML: ""}};
  const ctx = {
    document: {getElementById: (id) => el[id]}, URLSearchParams, location: {search: "?q=zz"},
    fetch: async () => ({json: async () => ({results})}),
    civWeek: {fmt: (a) => a, ic: () => ""}, Date,
  };
  vm.runInNewContext(code, ctx);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(el.hits.innerHTML.includes("zzSoon"));
  assert.ok(el.hits.innerHTML.includes("zzToday"));
  assert.ok(!el.hits.innerHTML.includes("zzOld"));
});
