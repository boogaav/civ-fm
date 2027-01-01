import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";

const count = (s, re) => (s.match(re) || []).length;

test("every event card has an Add to calendar button and the script behind it", () => {
  for (const f of ["sport/utmb/index.html", "music/festivals/index.html", "events/index.html", "index.html", "2027/things-to-do/index.html"]) {
    const h = read(f, "utf8"), cards = count(h, /<article class="card/g);
    assert.ok(cards, f);
    assert.equal(count(h, /<button class="btn(?: alt)?" data-event="[a-z0-9-]+">Add to calendar/g), cards, f);
    assert.ok(h.includes('src="/account.js"'), f);
  }
  assert.match(read("sport/utmb/index.html", "utf8"), /closest\("a, \.cal-box"\)/, "pressing the button must not jump to the map");
});

test("the Contact button explains how to connect an AI agent, with the same address as /agents/", () => {
  const js = read("contact.js", "utf8"), cmd = "claude mcp add --transport http civ-fm https://civfm-api.boogaav.workers.dev/mcp";
  assert.ok(js.includes(cmd) && read("agents/index.html", "utf8").includes(cmd));
  assert.ok(js.includes('href="/feedback/"'), "writing to us stays one tap away");
});
