import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// A brief with events but no calendar page links "<Month> worldwide →" to an existing /events/<year>/<month>/ page.
test("country briefs without a calendar link to a month of events worldwide", () => {
  let linked = 0;
  for (const s of readdirSync("country")) {
    if (!existsSync(`country/${s}/index.html`)) continue;
    const m = readFileSync(`country/${s}/index.html`, "utf8").match(/What is on<\/h2>(?:<a class="small" style="font-weight:500" href="([^"]+)">([^<]+)<\/a>)?/);
    if (!m?.[1] || !m[2].endsWith("worldwide →")) continue;
    assert.match(m[1], /^\/events\/\d{4}\/[a-z]+\/$/, s);
    assert.ok(existsSync(`${m[1].slice(1)}index.html`), `${s}: ${m[1]}`);
    assert.equal(m[2].toLowerCase(), `${m[1].split("/")[3]} worldwide →`, s);
    linked++;
  }
  assert.ok(linked > 0);
});
