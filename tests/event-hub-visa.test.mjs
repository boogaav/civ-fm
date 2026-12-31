import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";

// "Visa for your passport" on event hubs marks each card with the visa rule for the event's country, read from the visa table.
const {rules, passports, line} = createRequire(import.meta.url)("../events/visa.js");
const csv = readFileSync("vendor/passport-index-tidy-iso3.csv", "utf8");

test("one passport's rules come out of the visa table", () => {
  const deu = rules(csv, "DEU");
  assert.ok(Object.keys(deu).length > 190);
  assert.equal(deu.DEU, "-1");
  assert.equal(deu.FRA, "visa free");
  assert.ok(Object.values(deu).every((r) => r && !r.includes(",") && !r.includes("\r")));
});

test("the passport list on /passport/ can be read", () => {
  const list = passports(readFileSync("passport/index.html", "utf8"));
  assert.ok(list.length > 190);
  assert.deepEqual(list.find((o) => o.iso === "ARG"), {iso: "ARG", name: "🇦🇷 Argentina"});
});

test("a card line says the rule and, when visa-free, for how long", () => {
  assert.equal(line("-1"), "Your country");
  assert.match(line("90"), /Visa-free, up to 90 days$/);
  assert.match(line("e-visa"), /dot.*e-Visa$/);
  assert.match(line("something new"), /Visa needed first$/);
});

for (const hub of ["music/festivals", "tech/conferences"]) test(`${hub} cards carry their country for the visa check`, () => {
  const html = readFileSync(`${hub}/index.html`, "utf8"), all = JSON.parse(readFileSync(`${hub}/data.json`, "utf8"));
  assert.match(html, /<button [^>]*id="fVisa"/);
  assert.match(html, /<script src="\/events\/visa\.js" defer><\/script>/);
  const cards = Object.fromEntries([...html.matchAll(/<article class="card pick" id="f-([^"]+)"[^>]*data-c="([A-Z]*)"/g)].map((m) => [m[1], m[2]]));
  assert.equal(Object.keys(cards).length, all.length);
  for (const f of all) assert.equal(cards[f.slug], f.iso3 || "", f.slug);
});
