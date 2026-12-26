import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL("../map.js", import.meta.url), "utf8") + ";globalThis.t = civTiming; globalThis.item = civItem;", ctx);

test("event card says when an event is, relative to today", () => {
  assert.equal(ctx.t("2027-01-06", "2027-01-09", "2026-12-26"), "Starts in 11 days, lasts 4 days");
  assert.equal(ctx.t("2026-12-27", "2026-12-27", "2026-12-26"), "Starts tomorrow");
  assert.equal(ctx.t("2026-12-25", "2026-12-28", "2026-12-26"), "On now, day 2 of 4");
  assert.equal(ctx.t("2026-12-26", "2026-12-26", "2026-12-26"), "Today");
  assert.equal(ctx.t("2026-12-20", "2026-12-25", "2026-12-26"), "Finished");
});

test("event card fields come from a section row, without gaps for missing capacity", () => {
  const i = ctx.item({ slug: "x", name: "X", city: "Rome", country: "Italy", when: "1 Jan 2027", start: "2027-01-01", end: "2027-01-01", confirmed: false, genres: ["rock"], capacity: null, color: "#000" }, "/music/festivals", "Festivals");
  assert.deepEqual([i.href, i.estimated, i.about], ["/music/festivals/x/", true, "rock"]);
});
