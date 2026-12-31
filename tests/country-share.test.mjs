import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const page = fs.readFileSync(new URL("../country/argentina/index.html", import.meta.url), "utf8");

test("country briefs have a share button that shares the brief's own address", () => {
  assert.match(page, /<button class="btn alt big" id="briefShare" type="button">Share<\/button>/);
  const at = js.indexOf('$("briefShare").onclick');
  assert.ok(at > js.indexOf('if ($("enter"))') && at < js.indexOf("/* ---------- /country/ ----------"), "the handler lives in the country brief block");
  const handler = js.slice(at, js.indexOf("};", at));
  assert.match(handler, /url = location\.href\.split\("#"\)\[0\]/);
  assert.match(handler, /navigator\.share/);
  assert.match(handler, /navigator\.clipboard\.writeText\(url\)/);
});
