import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

// contact.js lifts the Contact button above any nav.tabs on a phone, because that is the bottom tab bar.
// An in-page row with the same class pulls the button up into the middle of the screen, over the page.
test("only the bottom tab bar is a nav.tabs", () => {
  const pages = execFileSync("git", ["ls-files", "*.html"], {encoding: "utf8"}).split("\n").filter(Boolean);
  const bad = [];
  for (const p of pages) {
    for (const [tag] of readFileSync(p, "utf8").matchAll(/<nav\b[^>]*>/g)) {
      if (/class=["']?[^"'>]*\btabs\b/.test(tag) && !/aria-label=["']?Sections/.test(tag)) bad.push(`${p}: ${tag}`);
    }
  }
  assert.deepEqual(bad, []);
});
