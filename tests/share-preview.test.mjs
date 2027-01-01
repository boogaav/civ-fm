import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("..", import.meta.url);
const skip = /^(civic|privacy|feedback|projects|calendar|docs)\//;

// a page that sets a share title also needs the picture, or chat apps show a bare text link
test("every page with a share title has a share picture", () => {
  const files = execFileSync("git", ["ls-files", "*.html"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !skip.test(f));
  const bare = files.filter((f) => { const h = fs.readFileSync(new URL(f, root), "utf8"); return h.includes('property="og:title"') && !h.includes('property="og:image"'); });
  assert.ok(files.length > 100);
  assert.deepEqual(bare, []);
  assert.ok(fs.existsSync(new URL("og.png", root)));
});
