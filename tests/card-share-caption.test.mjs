import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../card/card.js", import.meta.url), "utf8");
const pick = (name) => js.match(new RegExp(`function ${name}\\(row, passports\\) \\{[\\s\\S]*?\\n\\}`))[0];
const caption = new Function(`${pick("briefHref")}\n${pick("caption")}; return caption;`)();

test("a shared card names the country's brief when there is one", () => {
  const row = { cca3: "CIV", name: { common: "Côte d'Ivoire" } };
  assert.equal(caption(row, { CIV: 1 }), "Côte d'Ivoire in numbers · civ.fm/card/#CIV · Visa, safety and laws: civ.fm/country/cote-d-ivoire/");
  assert.equal(caption(row, {}), "Côte d'Ivoire in numbers · civ.fm/card/#CIV");
});

test("Share and Post on X both use the caption", () => {
  assert.equal(js.match(/caption\(data\.facts\.by3\[state\.iso3\]|caption\(row, data\.visa/g).length, 2);
});
