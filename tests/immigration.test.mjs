import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url), read = (p) => fs.readFileSync(new URL(p, root), "utf8");

test("every immigration route has the right shape and a government address", () => {
  execFileSync("python3", ["immigration/check.py", "--offline"], { cwd: root });
});

test("every route was checked, and its page shows the official link", () => {
  const checked = JSON.parse(read("immigration/checked.json")), hub = read("immigration/index.html");
  for (const f of fs.readdirSync(new URL("immigration/data/", root))) {
    const iso = f.slice(0, 3), d = JSON.parse(read(`immigration/data/${f}`));
    const row = hub.match(new RegExp(`href="(/immigration/[a-z-]+/)"[^>]*>(?:(?!</a>).)*`, "g")).find((r) => d.routes.some((x) => r.includes(x.name.replaceAll("&", "&amp;"))));
    assert.ok(row, `${iso} is missing from /immigration/`);
    for (const r of d.routes) assert.ok(checked[`${iso}|${r.name}`], `${iso} ${r.name} was never checked: run python3 immigration/check.py`);
  }
});
