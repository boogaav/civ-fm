import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

// The calendar "Find" box keeps its search in the address (#q=…), so a shared link opens already filtered (events/find.js).
const {withQ, readQ} = createRequire(import.meta.url)("../events/find.js");

test("the search is written to the hash and cleared when empty", () => {
  assert.equal(withQ("", "São Paulo"), "#q=S%C3%A3o+Paulo");
  assert.equal(withQ("#q=tokyo", "  "), "");
  assert.equal(withQ("", ""), "");
});

test("other hash values are kept", () => {
  assert.equal(withQ("#p=IND", "lisbon"), "#p=IND&q=lisbon");
  assert.equal(withQ("#p=IND&q=lisbon", ""), "#p=IND");
});

test("a shared link's search is read back", () => {
  assert.equal(readQ(withQ("", "São Paulo")), "São Paulo");
  assert.equal(readQ("#q=barcelona"), "barcelona");
  assert.equal(readQ("#p=IND"), "");
  assert.equal(readQ(""), "");
  assert.equal(readQ("#q=" + "x".repeat(200)).length, 80);
});
