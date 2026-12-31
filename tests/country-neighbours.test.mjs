import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = (s) => fs.readFileSync(new URL(`../country/${s}/index.html`, import.meta.url), "utf8");
const next = (s) => [...(page(s).match(/<nav class="wrap" aria-label="Countries that share a land border"[^]*?<\/nav>/)?.[0] || "").matchAll(/href="\/country\/([^/]+)\/"/g)].map((m) => m[1]);

test("a country brief links the briefs of its land neighbours, and each link works", () => {
  assert.deepEqual(next("portugal"), ["spain"]);
  assert.ok(next("france").includes("germany") && next("france").includes("spain"));
  for (const s of next("china")) assert.ok(fs.existsSync(new URL(`../country/${s}/index.html`, import.meta.url)), s);
});

test("an island with no land border gets no neighbour list", () => {
  assert.deepEqual(next("iceland"), []);
  assert.ok(!page("iceland").includes("Next door by land"));
});
