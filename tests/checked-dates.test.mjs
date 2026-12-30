import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("event pages only claim the date their sources were really checked", () => {
  for (const f of fs.globSync("*/*/evidence.json")) {
    const dir = f.replace("/evidence.json", ""), { checked } = JSON.parse(fs.readFileSync(f, "utf8"));
    for (const page of fs.globSync(dir + "/**/index.html"))
      for (const [claim, date] of fs.readFileSync(page, "utf8").matchAll(/(?:Dates checked|checked on|where we checked<\/a>,) (\d{4}-\d\d-\d\d)/g))
        assert.equal(date, checked, `${page}: ${claim}`);
  }
});
