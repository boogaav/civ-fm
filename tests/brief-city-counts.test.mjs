import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, existsSync} from "node:fs";

// A brief's "By city" pill shows the same number of dated events as that city page's lead sentence.
test("country brief city pills count the city page's dated events", () => {
  let counted = 0;
  for (const d of readdirSync("country", {withFileTypes: true}).filter((x) => x.isDirectory())) {
    const f = `country/${d.name}/index.html`;
    if (!existsSync(f)) continue;
    const nav = readFileSync(f, "utf8").match(/<nav class="wrap" aria-label="Events by city"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    if (!nav) continue;
    const year = nav.match(/By city, events in (\d{4})/)?.[1];
    for (const [, h, n] of nav.matchAll(/<a class="pill" href="([^"]+)">[^<]+? · (\d+) →<\/a>/g)) {
      assert.ok(year, `${f}: counts shown without a year`);
      const lead = readFileSync(`${h.slice(1)}index.html`, "utf8").match(/<p class="lead">(\d+) dated events? in [^<]*? in (\d{4})\b/);
      assert.ok(lead, `${h}: no lead count`);
      assert.equal(n, lead[1], `${f}: ${h}`);
      assert.equal(year, lead[2], `${f}: ${h}`);
      counted++;
    }
  }
  assert.ok(counted >= 1, "at least one brief shows city counts");
});
