import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker/src/index.js";

const at = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const GUIDE = {country: "Vietnam", checked: "2027-01-01", types: {class: "Classes", show: "Shows"}, cities: [{id: "hoi-an", name: "Hoi An"}, {id: "hanoi", name: "Hanoi"}],
  experiences: [
    {slug: "cooking", name: "Cooking class", local: "Lớp nấu ăn", city: "Hoi An", type: "class", note: "Market, then cook.", days: [1, 2, 3, 4, 5, 6, 7], months: null, page: "https://civ.fm/vietnam/things-to-do/cooking/"},
    {slug: "monday-show", name: "Monday show", local: "", city: "Hanoi", type: "show", note: "", days: [1], months: null, page: "p"}],
  providers: [{slug: "red-pan", name: "Red Pan", city: "Hoi An", website: "https://redpan.invalid", booking: null, does: ["cooking"], licence: null}, {slug: "blue-pot", name: "Blue Pot", city: "Hoi An", website: "https://bluepot.invalid", booking: null, does: ["cooking"], licence: null}]};
function setup(t, extra = {}) {
  const store = new Map();
  const env = {FEEDBACK_KEY: "owner", OFFERS: "on", ...extra, FEEDBACK: {
    get: async k => store.has(k) ? JSON.parse(store.get(k)) : null, put: async (k, v, o) => { assert.ok(o.expiration > Date.now() / 1000, k + " must expire"); store.set(k, v); }, delete: async k => void store.delete(k),
    list: async ({prefix}) => ({keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({name})), list_complete: true})}};
  t.mock.method(globalThis, "fetch", async url => String(url).includes("experiences.json") ? Response.json(GUIDE) : new Response("", {status: 404}));
  const call = async (path, method = "GET", body, key) => {
    const r = await worker.fetch(new Request("https://local.invalid/v1" + path, {method, headers: key ? {Authorization: "Bearer " + key} : {}, body: body && JSON.stringify(body)}), env);
    return [r.status, await r.json()];
  };
  const tool = async (name, args) => (await (await worker.fetch(new Request("https://local.invalid/mcp", {method: "POST", body: JSON.stringify({jsonrpc: "2.0", id: 1, method: name ? "tools/call" : "tools/list", params: {name, arguments: args}})}), env)).json()).result;
  return {store, call, tool};
}
const ask = {experience: "cooking", date: at(20), people: 4, needs: "One vegetarian"};

test("a request goes out, a company answers, and only the chosen company sees the contact", async t => {
  const {store, call} = setup(t);
  const [s, r] = await call("/requests", "POST", ask);
  assert.equal(s, 200); assert.equal(r.city, "Hoi An"); assert.deepEqual(r.companies.map(c => c.name), ["Red Pan", "Blue Pot"]);
  assert.ok(![...store.values()].join().includes(r.key), "the key itself is never stored");
  const mine = "/requests/" + r.id;
  assert.equal((await call(mine, "GET", null, r.key))[1].status, "received");
  assert.equal((await call(mine + "/invite", "POST", {company: "red-pan"}, r.key))[0], 401, "a traveller cannot make company links");
  const token = async c => (await call(mine + "/invite", "POST", {company: c}, "owner"))[1].link.split("#")[1];
  const red = await token("red-pan"), blue = await token("blue-pot");
  assert.equal((await call(mine, "GET", null, r.key))[1].status, "asked");
  const seen = (await call("/offers", "GET", null, red))[1];
  assert.equal(seen.request.needs, "One vegetarian"); assert.equal(seen.status, "open");
  const offer = {price: 2400000, currency: "vnd", what: "Market visit and class", time: "09:00"};
  assert.equal((await call("/offers", "POST", offer, red))[1].offer.currency, "VND");
  assert.equal((await call("/offers", "POST", {available: false}, blue))[1].status, "answered");
  const got = (await call(mine, "GET", null, r.key))[1];
  assert.equal(got.status, "offers"); assert.equal(got.offers.find(o => o.company === "red-pan").price, 2400000);
  const yes = {company: "red-pan", name: "Sam", contact: "sam@example.invalid"};
  assert.equal((await call(mine + "/accept", "POST", {...yes, company: "blue-pot"}, r.key))[0], 404, "no offer, nothing to accept");
  assert.equal((await call(mine + "/accept", "POST", yes, r.key))[1].status, "accepted");
  assert.equal((await call(mine + "/accept", "POST", yes, r.key))[0], 409);
  assert.deepEqual((await call("/offers", "GET", null, red))[1].traveller, {name: "Sam", contact: "sam@example.invalid"});
  const other = (await call("/offers", "GET", null, blue))[1];
  assert.equal(other.status, "closed"); assert.ok(!JSON.stringify(other).includes("sam@"));
  const list = (await call("/requests", "GET", null, "owner"))[1];
  assert.equal(list.results[0].accepted, "red-pan"); assert.ok(!JSON.stringify(list).includes("sam@"), "the contact is not in the owner's list");
  assert.equal((await call("/offers", "POST", offer, red))[0], 409, "the price cannot change after the choice");
  assert.deepEqual((await call(mine, "DELETE", null, r.key))[1], {deleted: true});
  assert.equal((await call(mine, "GET", null, r.key))[0], 404); assert.equal((await call("/offers", "GET", null, red))[0], 404);
  assert.ok(![...store.values()].join().includes("sam@"));
});

test("wrong keys, bad input, bots and fast senders are refused", async t => {
  const {store, call} = setup(t);
  const [, r] = await call("/requests", "POST", ask);
  for (const k of [undefined, "wrong", "owner"]) assert.equal((await call("/requests/" + r.id, "GET", null, k))[0], 404);
  for (const k of [undefined, r.key]) assert.equal((await call("/requests", "GET", null, k))[0], 401);
  assert.equal((await call("/offers", "GET", null, r.key))[0], 404);
  for (const bad of [{date: at(-2)}, {date: at(500)}, {date: "2027-02-31"}, {people: 0}, {people: 2.5}, {people: 500}, {experience: "nope"}, {country: "france"}, {needs: "x".repeat(501)}, {needs: {a: 1}}, {experience: "", city: "Hoi An"}, {experience: "", what: "A walk"}])
    assert.ok([400, 404].includes((await call("/requests", "POST", {...ask, ...bad}))[0]), JSON.stringify(bad).slice(0, 60));
  const before = store.size; assert.deepEqual((await call("/requests", "POST", {...ask, website: "spam"}))[1], {received: true}); assert.equal(store.size, before);
  const slow = setup(t, {FEEDBACK_LIMIT: {limit: async () => ({success: false})}});
  assert.equal((await slow.call("/requests", "POST", ask))[0], 429); assert.equal(slow.store.size, 0);
});

test("agents can do the whole thing with tools, and tools that send something say so", async t => {
  const {call, tool} = setup(t);
  const {tools} = await tool();
  assert.deepEqual(tools.filter(x => !x.annotations.readOnlyHint).map(x => x.name).sort(), ["accept_offer", "answer_request", "request_offers"]);
  assert.ok(tools.every(x => !("writes" in x)));
  const r = (await tool("request_offers", ask)).structuredContent;
  const token = (await call(`/requests/${r.id}/invite`, "POST", {company: "red-pan"}, "owner"))[1].link.split("#")[1];
  assert.equal((await tool("answer_request", {token})).structuredContent.status, "open");
  await tool("answer_request", {token, available: true, price: 90, currency: "USD", what: "Class"});
  assert.equal((await tool("get_offers", {id: r.id, key: r.key})).structuredContent.offers[0].price, 90);
  assert.equal((await tool("get_offers", {id: r.id, key: "no"})).isError, true);
  assert.equal((await tool("accept_offer", {id: r.id, key: r.key, company: "red-pan", name: "Sam", contact: "+1 555"})).structuredContent.status, "accepted");
});

test("things to do: by city, by day, and with Vietnamese letters", async t => {
  const {call} = setup(t), monday = Array.from({length: 7}, (_, i) => at(i + 1)).find(d => new Date(d).getUTCDay() === 1), tuesday = new Date(+new Date(monday) + 864e5).toISOString().slice(0, 10);
  assert.equal((await call("/things?city=hội an"))[1].total, 1);
  assert.equal((await call("/things?q=lop nau"))[1].results[0].id, "cooking");
  assert.equal((await call("/things?type=show&date=" + monday))[1].total, 1); assert.equal((await call("/things?type=show&date=" + tuesday))[1].total, 0);
  assert.equal((await call("/things?city=Paris"))[0], 404); assert.equal((await call("/things?type=nope"))[0], 400);
});

test("switched off: no request is taken, and agents get the companies instead", async t => {
  const {store, call, tool} = setup(t, {OFFERS: undefined});
  assert.equal((await call("/requests", "POST", ask))[0], 503); assert.equal(store.size, 0);
  assert.ok((await tool()).tools.every(x => x.annotations.readOnlyHint && !("offers" in x)));
  assert.deepEqual((await call("/things?q=cooking"))[1].results[0].companies.map(c => c.url), ["https://redpan.invalid", "https://bluepot.invalid"]);
});
