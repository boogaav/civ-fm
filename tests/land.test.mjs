import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url), read = (p) => fs.readFileSync(new URL(p, root), "utf8");

test("every land rule has the right shape and an official address", () => {
  execFileSync("python3", ["land/check.py", "--offline"], { cwd: root });
});

test("every land rule was checked and is on the page", () => {
  const checked = JSON.parse(read("land/checked.json")), html = read("land/index.html");
  for (const f of fs.readdirSync(new URL("land/data/", root))) for (const [iso, r] of Object.entries(JSON.parse(read(`land/data/${f}`)))) {
    assert.equal(checked[iso]?.[2], r.url, `${iso} was never checked: run python3 land/check.py`);
    if (checked[iso][0] !== "dead") assert.ok(html.includes(`data-iso="${iso}" data-own="${r.own}"`), `${iso} is missing from /land/`);
  }
});
