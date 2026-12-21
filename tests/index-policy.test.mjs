import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {indexPolicy, policy} from "../discover/index-policy.mjs";
import {metadata} from "../discover/town.mjs";
import {checkOutput, checkRepository} from "../discover/check-output.mjs";

const page = {id: "test-town", path: "vietnam/test-town/"};
const preview = indexPolicy([page], []);
const indexed = indexPolicy([page], [page]);
const base = ["", "guide/", "about/"];

function fixture(t, rules) {
  const root = mkdtempSync(join(tmpdir(), "civ-preview-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const dir = join(root, "discover", page.path);
  mkdirSync(dir, {recursive: true});
  const html = join(dir, "index.html");
  const xml = join(root, "sitemap.xml");
  const render = current => {
    writeFileSync(html, metadata(page.path, "Fixture", "Fixture", current));
    writeFileSync(xml, "<urlset>" + current.sitemap(base).map(path =>
      "<url><loc>https://civ.fm/" + path + "</loc></url>").join("") + "</urlset>");
  };
  render(rules);
  return {root, dir, html, xml, render};
}

test("T-003 review controls both robots and sitemap without mutating baseline routes", t => {
  const {root, render} = fixture(t, preview);
  checkOutput(root, preview);
  assert.deepEqual(preview.sitemap(base), base);
  assert.equal(indexed.robots(page.path), "index,follow");
  assert.deepEqual(indexed.sitemap(base), ["", "guide/", "about/", "discover/vietnam/test-town/"]);
  assert.equal(indexed.robots("private/"), "noindex,follow");
  render(indexed);
  checkOutput(root, indexed);
  assert.throws(() => checkOutput(root, preview), /robots/);
  render(preview);
  checkOutput(root, preview);
  assert.throws(() => checkOutput(root, indexPolicy([], [])), /Unexpected discovery file/);
});

test("T-004 stale approvals and duplicate or unsafe routes cannot enter the sitemap", () => {
  for (const revoked of [[], [{...page, id: "replacement"}], [{...page, path: "renamed/"}]]) {
    assert.throws(() => indexPolicy(revoked, [page]), /Stale/);
  }
  for (const path of ["../", "foo/?draft", "/private/", "abc%2f", "x//", "a&b/"])
    assert.throws(() => indexPolicy([{...page, path}], []), /Invalid/);
  assert.throws(() => indexPolicy([page, page], []), /duplicate/);
  assert.throws(() => indexPolicy([page], [page, page]), /duplicate/);
  assert.throws(() => preview.sitemap(["discover/private/"]), /approvals/);
});

test("T-005 canonical, JSON-LD and sitemap must agree with page eligibility", t => {
  const {root, html, xml, render} = fixture(t, indexed);
  const head = metadata(page.path, "Fixture", "Fixture", indexed);
  writeFileSync(html, head + '<a href="../../schools/withdrawn/">School</a>');
  assert.throws(() => checkOutput(root, indexed), /Link to missing/);
  writeFileSync(html, head.replace("test-town", "other-town"));
  assert.throws(() => checkOutput(root, indexed), /canonical/);
  writeFileSync(html, head + '<script type="application/ld+json">{"url":"https://example.invalid/"}</script>');
  assert.throws(() => checkOutput(root, indexed), /Structured URL/);
  render(indexed);
  writeFileSync(xml, "<urlset/>");
  assert.throws(() => checkOutput(root, indexed), /sitemap/);
  render(preview);
  writeFileSync(xml, "<urlset><url><loc>https://civ.fm/discover/private/</loc></url></urlset>");
  assert.throws(() => checkOutput(root, preview), /sitemap/);
});

test("T-034 leftover files and symlinks fail even with no links from discovery", t => {
  const {root, dir, html} = fixture(t, preview);
  const stale = join(dir, "private.json");
  writeFileSync(stale, "{}");
  assert.throws(() => checkOutput(root, preview), /Unexpected discovery file/);
  rmSync(stale);
  symlinkSync(html, stale);
  assert.throws(() => checkOutput(root, preview), /Unexpected discovery file/);
  rmSync(stale);
  rmSync(html);
  assert.throws(() => checkOutput(root, preview), /Missing/);
});

test("branch preview contains exactly the expected public-safe output files", () => {
  assert.deepEqual(policy.sitemap([]), []);
  checkRepository();
});
