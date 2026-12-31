import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const build = fs.readFileSync(new URL("../build_tools.mjs", import.meta.url), "utf8");

test("/immigration/ has a share button that shares the link with the chosen reason in it", () => {
  assert.match(build, /<button class="chip" id="waysShare" type="button">Share this view<\/button><\/div>`/);
  const block = js.slice(js.indexOf('if ($("ways"))'), js.indexOf("const has ="));
  // the share chip sits inside #ways, so only chips with data-way are filters
  assert.match(block, /chips = \[\.\.\.\$\("ways"\)\.querySelectorAll\("\[data-way\]"\)\]/);
  const at = block.indexOf('$("waysShare").onclick');
  assert.ok(at > 0, "the handler lives in the /immigration/ block");
  const handler = block.slice(at, block.indexOf("};", at));
  assert.match(handler, /url = location\.href/);
  assert.match(handler, /navigator\.share/);
  assert.match(handler, /navigator\.clipboard\.writeText\(url\)/);
  assert.match(block, /history\.replaceState\(null, "", b\.dataset\.way \? "#" \+ b\.dataset\.way/);
});
