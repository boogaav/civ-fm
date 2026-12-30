import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("the passport page can find one country in its list", () => {
  const html = read("passport/index.html"), js = read("tools/tools.js");
  for (const id of ["ppFind", "ppNone", "ppList"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(js, /\$\("ppFind"\)\.oninput/);
  assert.match(js, /\$\("ppNone"\)\.hidden/);
});
