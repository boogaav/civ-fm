import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const build = fs.readFileSync(new URL("../build_tools.mjs", import.meta.url), "utf8");

test("/plan/ has a share button that shares the link with the country in it", () => {
  assert.match(build, /<button class="btn alt big" id="planShare" type="button">Share<\/button>/);
  const at = js.indexOf('$("planShare").onclick');
  assert.ok(at > js.indexOf('if ($("threats"))'), "the handler lives in the /plan/ block");
  const handler = js.slice(at, js.indexOf("};", at));
  assert.match(handler, /url = location\.href/);
  assert.match(handler, /navigator\.share/);
  assert.match(handler, /navigator\.clipboard\.writeText\(url\)/);
  // show() writes the country into the address, which is what makes the link worth sharing
  assert.match(js, /history\.replaceState\(null, "", "#" \+ iso\)/);
});
