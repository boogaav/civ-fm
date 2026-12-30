import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../tools/tools.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../passport/index.html", import.meta.url), "utf8");

test("a /passport/ link keeps the view it was shared from", () => {
  const re = new RegExp(js.match(/location\.hash\.match\(\/(.+?)\/\) \|\| \[\]/)[1]);
  assert.deepEqual([..."#DEU+IND/citizenship".match(re)].slice(1), ["DEU", "IND", "citizenship"]);
  assert.deepEqual([..."#DEU/tax".match(re)].slice(1), ["DEU", undefined, "tax"]);
  assert.deepEqual([..."#DEU+IND".match(re)].slice(1), ["DEU", "IND", undefined]);
  // every view button on the page can be named in the link
  for (const [, mode] of html.matchAll(/data-mode="([a-z]+)"/g)) assert.match("#UKR/" + mode, re, mode);
  assert.match(js, /"\/" \+ mode/);
});
