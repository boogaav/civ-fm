import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const block = js.slice(js.indexOf('if ($("enter"))'), js.indexOf("/* ---------- /country/ ----------"));

test("a country brief link keeps the chosen passport (#p=ISO)", () => {
  const read = block.match(/const linked = (\/.*?\/)\.exec\(location\.hash\)\?\.\[1\]/);
  assert.ok(read, "the brief reads #p= from the address");
  const re = eval(read[1]);
  assert.equal("#p=IND".match(re)?.[1], "IND");
  assert.equal("#p=ind".match(re), null, "only upper-case ISO3 codes");
  assert.equal("#p=IND&x=1".match(re), null);
  assert.equal("#facts".match(re), null);
  assert.match(block, /has\(from, linked\) \? linked : saved\(\)/, "a link's passport wins over the saved one");
  assert.match(block, /from\.onchange = \(\) => \{[^}]*keep\(\)/, "changing the passport updates the address");
  const share = block.slice(block.indexOf('$("briefShare").onclick'));
  assert.match(share, /url = location\.href\.split\("#"\)\[0\] \+ \(from\.value \? "#p=" \+ from\.value : ""\)/);
});
