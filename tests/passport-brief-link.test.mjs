import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("passport page links every country to a brief that exists, with your passport", () => {
  const js = read("tools/tools.js"), html = read("passport/index.html");
  const src = js.match(/const brief = (\(i\) => `[^\n]*`);/)?.[1];
  assert.ok(src, "brief() in the /passport/ block");
  const plain = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const from = html.match(/<select id="from"[^>]*>([\s\S]*?)<\/select>/)[1];
  const names = Object.fromEntries([...from.matchAll(/<option value="([A-Z]{3})"[^>]*>([^<]+)<\/option>/g)].map((m) => [m[1], m[2]]));
  const brief = new Function("names", "plain", "from", `return ${src};`)(names, plain, { value: "DEU" });
  assert.ok(Object.keys(names).length > 150);
  for (const iso of Object.keys(names)) {
    const href = brief(iso), [path, hash] = href.split("#");
    assert.equal(hash, "p=DEU", iso);
    assert.ok(fs.existsSync(new URL(".." + path + "index.html", import.meta.url)), `${iso} → ${path}`);
  }
  // the map tap offers the brief too, not only the list below
  assert.match(js, /\$\("ppPicked"\)\.innerHTML = [^\n]*brief\(i\)/);
});
