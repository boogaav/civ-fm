import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../passport/index.html", import.meta.url), "utf8");

test("/passport/ has a share button that shares the current link", () => {
  assert.match(html, /<button class="chip" id="ppShare" type="button">Share this view<\/button>/);
  // it is not a view chip, so it must not carry data-mode
  assert.doesNotMatch(html, /data-mode="[^"]*"[^>]*id="ppShare"/);
  const handler = js.slice(js.indexOf('$("ppShare").onclick'), js.indexOf("};", js.indexOf('$("ppShare").onclick')));
  assert.match(handler, /url = location\.href/);
  assert.match(handler, /navigator\.share/);
  assert.match(handler, /navigator\.clipboard\.writeText\(url\)/);
});
