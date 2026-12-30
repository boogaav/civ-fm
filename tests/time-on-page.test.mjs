import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("a page reports its time and depth once hidden, and says so on the privacy page", () => {
  const sent = [], on = {}, heads = [[0, "Top"], [900, "Middle"], [5000, "Never seen"]];
  const document = { referrer: "", visibilityState: "visible", head: { appendChild() {} }, createElement: () => ({}), documentElement: { scrollHeight: 4000 },
    addEventListener: (n, f) => { on[n] = f; }, querySelectorAll: () => heads.map(([top, textContent]) => ({ textContent, offsetParent: {}, getBoundingClientRect: () => ({ top }) })) };
  let tick; const window = { booga: { track: (n, p) => sent.push([n, p]) } };
  new Function("window", "document", "location", "addEventListener", "setInterval", "scrollY", "innerHeight", "dataLayer", "gtag",
    fs.readFileSync("track.js", "utf8"))(window, document, { pathname: "/events/" }, () => {}, (f) => { tick = f; }, 0, 1000, [], () => {});
  tick(); tick(); document.visibilityState = "hidden"; tick(); on.visibilitychange();
  const [name, p] = sent.at(-1);
  assert.equal(name, "leave"); assert.deepEqual([p.page, p.s, p.d, p.at], ["/events/", 2, 25, "Middle"]);
  assert.match(fs.readFileSync("privacy/index.html", "utf8"), /how long a page is in use and how far you scroll/);
});
