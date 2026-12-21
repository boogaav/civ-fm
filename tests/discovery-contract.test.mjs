import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../api/worker/src/index.js";

const spec = JSON.parse(readFileSync("api/v1/openapi.json", "utf8"));
const request = (path, method = "GET") =>
  worker.fetch(new Request("https://local.invalid" + path, {method}), {});
const responseSchema = (get, status) => get.responses[status].content["application/json"].schema;

// Keep Node-only CI focused on field and type parity. Full schema checking
// with a standards validator is a separate pre-release check.
function checkFields(schema, value) {
  if (schema.$ref) {
    assert.ok(schema.$ref.startsWith("#/components/schemas/"));
    return checkFields(spec.components.schemas[schema.$ref.split("/").pop()], value);
  }
  if (schema.enum) assert.ok(schema.enum.includes(value));
  if (schema.type === "object") {
    assert.ok(value && typeof value === "object" && !Array.isArray(value));
    for (const key of schema.required) assert.ok(Object.hasOwn(value, key), "missing " + key);
    for (const [key, child] of Object.entries(value)) {
      assert.ok(Object.hasOwn(schema.properties, key), "undocumented " + key);
      checkFields(schema.properties[key], child);
    }
  } else if (schema.type === "array") {
    assert.ok(Array.isArray(value));
    assert.ok(value.length >= (schema.minItems ?? 0));
    assert.ok(value.length <= (schema.maxItems ?? Infinity));
    value.forEach((child, i) => checkFields(schema.prefixItems?.[i] ?? schema.items, child));
  } else if (schema.type === "integer") {
    assert.ok(Number.isInteger(value));
  } else {
    assert.equal(typeof value, schema.type);
  }
}

test("discovery contract is indexed, versioned and identical to the static artifact", async () => {
  assert.equal(spec.openapi, "3.1.0");
  assert.match(spec.info.version, /^1\.\d+\.\d+$/);
  const index = await (await request("/")).json();
  assert.ok(index.endpoints["GET /v1/openapi.json"]);
  assert.deepEqual(await (await request("/v1/openapi.json")).json(), spec);
  assert.deepEqual(Object.keys(spec.paths).sort(),
    ["/v1/experiences", "/v1/localities", "/v1/schools", "/v1/spots"]);
  assert.equal(new Set(Object.values(spec.paths).map(p => p.get.operationId)).size, 4);
});

for (const [path, {get}] of Object.entries(spec.paths)) {
  test(path + " accepts documented filters and rejects duplicates and unsupported methods", async () => {
    const examples = new URLSearchParams();
    for (const {name, example} of get.parameters) {
      const value = example ?? "00000000-0000-4000-8000-000000000001";
      examples.set(name, value);
      const single = new URLSearchParams({[name]: value});
      assert.equal((await request(path + "?" + single)).status, 200, name);
      single.append(name, value);
      const duplicate = await request(path + "?" + single);
      assert.equal(duplicate.status, 400);
      checkFields(responseSchema(get, 400), await duplicate.json());
    }
    for (const [url, method, status] of [
      [path, "GET", 200], [path + "?" + examples, "GET", 200],
      [path + "?unknown=1", "GET", 400], [path, "POST", 405]
    ]) {
      const response = await request(url, method);
      assert.equal(response.status, status);
      assert.match(response.headers.get("content-type"), /^application\/json/);
      checkFields(responseSchema(get, status), await response.json());
    }
  });
}
