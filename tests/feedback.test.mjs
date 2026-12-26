import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker/src/index.js";

function setup(t, extra = {}) {
  const store = new Map(), mail = [];
  const env = {FEEDBACK_KEY: "test-reader", ...extra, FEEDBACK: {
    get: async k => store.has(k) ? JSON.parse(store.get(k)) : null, put: async (k, v) => void store.set(k, v), delete: async k => void store.delete(k),
    list: async ({prefix}) => ({keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({name})), list_complete: true})}};
  t.mock.method(globalThis, "fetch", async (url, init) => { mail.push(JSON.parse(init.body)); return Response.json({id: "x"}); });
  const call = async (path, method = "GET", body, key) => {
    const r = await worker.fetch(new Request("https://local.invalid/v1/feedback" + path, {method, headers: key ? {Authorization: "Bearer " + key} : {}, body: body && JSON.stringify(body)}), env);
    return [r.status, await r.json()];
  };
  return {store, mail, call};
}
const good = {kind: "missing", message: "The Songkran festival in Chiang Mai is missing.", page: "/events/", email: "visitor@example.invalid"};

test("a visitor can send feedback, but only the key holder can read or close it", async t => {
  const {call} = setup(t);
  assert.deepEqual(await call("", "POST", good), [200, {received: true}]);
  for (const key of [undefined, "wrong"]) assert.equal((await call("", "GET", null, key))[0], 401);
  const [, {results: [f]}] = await call("", "GET", null, "test-reader");
  assert.deepEqual([f.kind, f.message, f.page, f.email, f.status], ["missing", good.message, "/events/", good.email, "new"]);
  const at = "/" + encodeURIComponent(f.id);
  assert.equal((await call(at, "PUT", {status: "done"}))[0], 401);
  assert.equal((await call(at, "DELETE"))[0], 401);
  assert.equal((await call(at, "PUT", {status: "nonsense"}, "test-reader"))[0], 400);
  assert.equal((await call(at, "PUT", {status: "done", note: "added"}, "test-reader"))[1].status, "done");
  assert.equal((await call("", "GET", null, "test-reader"))[1].results.length, 0);
  assert.equal((await call("?status=all", "GET", null, "test-reader"))[1].results.length, 1);
  assert.equal((await call(at, "DELETE", null, "test-reader"))[1].deleted, true);
});

test("reading stays closed when no key is configured", async t => {
  const {call} = setup(t, {FEEDBACK_KEY: undefined});
  assert.equal((await call("", "GET", null, "undefined"))[0], 401);
});

test("bad input is refused, bots are dropped and fast senders are slowed", async t => {
  const {call, store} = setup(t);
  for (const bad of [{...good, kind: "toString"}, {...good, message: "short"}, {...good, message: "x".repeat(3001)}, {...good, email: "a@b.c, d@e.f"}, {...good, message: {}}]) assert.equal((await call("", "POST", bad))[0], 400);
  assert.equal((await call("", "POST", {...good, website: "http://spam.invalid"}))[0], 200);
  assert.equal(store.size, 0);
  await call("", "POST", {...good, page: "https://evil.invalid/"});
  assert.equal(JSON.parse([...store.values()][0]).page, "");
  const slow = setup(t.mock.restoreAll() ?? t, {FEEDBACK_LIMIT: {limit: async () => ({success: false})}});
  assert.equal((await slow.call("", "POST", good))[0], 429);
});

test("the owner gets an email copy only when it is configured, and a mail failure never loses the message", async t => {
  const none = setup(t); await none.call("", "POST", good);
  assert.equal(none.mail.length, 0);
  t.mock.restoreAll();
  const on = setup(t, {RESEND_API_KEY: "k", FEEDBACK_TO: "owner@example.invalid"}); await on.call("", "POST", good);
  assert.deepEqual([on.mail.length, on.mail[0].to, on.mail[0].reply_to], [1, ["owner@example.invalid"], good.email]);
  t.mock.restoreAll();
  const down = setup(t, {RESEND_API_KEY: "k", FEEDBACK_TO: "owner@example.invalid"});
  t.mock.restoreAll(); t.mock.method(globalThis, "fetch", async () => { throw new Error("mail is down"); });
  assert.equal((await down.call("", "POST", good))[0], 200);
  assert.equal(down.store.size, 1);
});

test("every real page loads the Contact button", async () => {
  const {execFileSync} = await import("node:child_process"), {readFileSync} = await import("node:fs");
  const skip = /^(civic\/constitutions\/|design\/|embed\/events\/|google)/;   // text fragments, a mock-up, the widget other sites embed, a verification file
  const missing = execFileSync("git", ["ls-files", "*.html"], {encoding: "utf8"}).trim().split("\n").filter(f => !skip.test(f))
    .filter(f => { const h = readFileSync(f, "utf8"); return !h.includes('http-equiv="refresh"') && !h.includes('src="/contact.js"'); });
  assert.deepEqual(missing, []);
});
