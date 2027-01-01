import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");

test("/immigration/ names the page after the picked reason and restores it for All", () => {
  const block = js.slice(js.indexOf('if ($("ways"))'), js.indexOf("const has ="));
  // the original title and heading are kept, so "All" puts them back
  assert.match(block, /title0 = document\.title, head0 = h1\.textContent/);
  // the label is the chip's own text, without the count in <b>
  assert.match(block, /label = way && chips\.find\(\(b\) => b\.dataset\.way === way\)\.firstChild\.textContent\.trim\(\)/);
  assert.match(block, /h1\.textContent = label \? `\$\{label\}: where could you live\?` : head0/);
  assert.match(block, /document\.title = label \? `\$\{label\}: \$\{n\} countries with a legal way in · CIV FM` : title0/);
  assert.match(block, /document\.title = label \? `\$\{label\} · \$\{title0\}` : title0/);
  // the title is set inside pick(), before the share handler reads document.title
  assert.ok(block.indexOf("document.title = label") < block.indexOf('$("waysShare").onclick'));
});
