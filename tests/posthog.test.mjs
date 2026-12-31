import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const load = (loc, store = {}, webdriver = false) => {
  const window = {}, scripts = [];
  const document = { head: { appendChild: (s) => scripts.push(s.src) }, createElement: () => ({}), addEventListener() {} };
  const localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  new Function("window", "document", "location", "navigator", "localStorage", "addEventListener", "setInterval", "dataLayer", "gtag",
    fs.readFileSync("track.js", "utf8"))(window, document, { pathname: "/", search: "", ...loc }, { webdriver }, localStorage, () => {}, () => {}, [], () => {});
  return { window, on: scripts.some((s) => s.includes("posthog")), store };
};

test("PostHog counts real visitors only", () => {
  assert.ok(load({ hostname: "civ.fm" }).on);
  assert.ok(!load({ hostname: "localhost" }).on);
  assert.ok(!load({ hostname: "civ.fm" }, {}, true).on);
  const { on, store } = load({ hostname: "civ.fm", search: "?team=1" });
  assert.ok(!on);
  assert.ok(!load({ hostname: "civ.fm" }, store).on, "remembered");
  assert.ok(load({ hostname: "civ.fm", search: "?team=0" }, store).on);
});

test("PostHog gets our events, not click names or what follows the #", () => {
  const { window } = load({ hostname: "civ.fm" }), q = window.posthog;
  window.civTrack("click:Menu"); window.civTrack("globe_click", { lat: 1 });
  assert.deepEqual([...q], [["capture", "globe_click", { lat: 1 }]]);
  const ev = q._i[0][1].before_send({ properties: { $current_url: "https://civ.fm/tools/#from=UA", n: 1 } });
  assert.deepEqual(ev.properties, { $current_url: "https://civ.fm/tools/", n: 1 });
  assert.match(fs.readFileSync("privacy/index.html", "utf8"), /PostHog/);
});
