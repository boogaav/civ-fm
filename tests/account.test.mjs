import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../api/worker/src/index.js";
import {ics} from "../api/worker/src/account.js";

const occurrences = JSON.parse(readFileSync("api/v1/occurrences.json", "utf8"));
const [first, second] = occurrences.results.filter(o => o.status === "scheduled");
function setup(t, extra = {}) {
  const store = new Map(), mail = [];
  const env = {GOOGLE_CLIENT_ID: "client.test", ...extra, CALENDAR: {
    get: async (k, type) => store.has(k) ? (type === "json" ? JSON.parse(store.get(k)) : store.get(k)) : null,
    put: async (k, v) => void store.set(k, v), delete: async k => void store.delete(k)}};
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = new URL(url);
    if (u.host === "oauth2.googleapis.com") {
      const who = u.searchParams.get("id_token");
      return who.startsWith("good") ? Response.json({aud: who.endsWith("other") ? "someone.else" : "client.test", iss: "https://accounts.google.com",
        sub: "sub-" + who, email: who + "@example.invalid", email_verified: "true", name: "Test Person", exp: String(Date.now() / 1000 + 600)}) : new Response("{}", {status: 400});
    }
    if (u.host === "api.resend.com") { mail.push(JSON.parse(init.body)); return Response.json({id: "x"}); }
    return u.pathname === "/api/v1/occurrences.json" ? Response.json(occurrences) : new Response("", {status: 404});
  });
  const call = async (path, method = "GET", session, body) => {
    const r = await worker.fetch(new Request("https://local.invalid" + path, {method,
      headers: session ? {Authorization: "Bearer " + session} : {}, body: body && JSON.stringify(body)}), env);
    return [r.status, r.headers.get("content-type").startsWith("text/calendar") ? await r.text() : await r.json()];
  };
  return {env, store, mail, call};
}

test("Google sign-in creates one calendar per person and rejects tokens meant for another app", async t => {
  const {call, store} = setup(t);
  assert.deepEqual((await call("/v1/auth/config"))[1], {googleClientId: "client.test"});
  assert.equal((await call("/v1/auth/google", "POST", null, {credential: "bad"}))[0], 401);
  assert.equal((await call("/v1/auth/google", "POST", null, {credential: "good-other"}))[0], 401);
  assert.equal((await call("/v1/auth/google", "POST", null, {}))[0], 400);
  const [status, me] = await call("/v1/auth/google", "POST", null, {credential: "good-a"});
  assert.deepEqual([status, me.email, me.events], [200, "good-a@example.invalid", []]);
  const again = (await call("/v1/auth/google", "POST", null, {credential: "good-a"}))[1];
  assert.equal(again.feed, me.feed);                       // same person, same calendar
  assert.notEqual(again.session, me.session);
  assert.equal([...store.keys()].filter(k => k.startsWith("u:")).length, 1);
  assert.equal((await call("/v1/me"))[0], 401);
  assert.equal((await call("/v1/me", "GET", "f".repeat(72)))[0], 401);
});

test("saving events builds the calendar, emails one invitation per new event, and people cannot see each other's", async t => {
  const {call, mail} = setup(t, {RESEND_API_KEY: "test-key"});
  const a = (await call("/v1/auth/google", "POST", null, {credential: "good-a"}))[1].session;
  const b = (await call("/v1/auth/google", "POST", null, {credential: "good-b"}))[1].session;
  const [, saved] = await call("/v1/me/events/" + first.slug, "PUT", a);
  assert.deepEqual([saved.saved, saved.first, saved.emailed, saved.events.map(o => o.id)], [true, true, true, [first.id]]);
  assert.deepEqual([mail.length, mail[0].to, mail[0].attachments[0].filename], [1, ["good-a@example.invalid"], "invite.ics"]);
  assert.match(atob(mail[0].attachments[0].content), /METHOD:REQUEST[\s\S]*UID:/);
  const [, repeat] = await call("/v1/me/events/" + first.id, "PUT", a);
  assert.deepEqual([repeat.first, repeat.emailed, repeat.events.length, mail.length], [false, false, 1, 1]);   // no second email
  assert.equal((await call("/v1/me/events/" + second.id, "PUT", a))[1].first, false);
  assert.equal((await call("/v1/me", "GET", a))[1].events.length, 2);
  assert.equal((await call("/v1/me", "GET", b))[1].events.length, 0);
  assert.equal((await call("/v1/me/events/no-such-event", "PUT", a))[0], 404);
  assert.equal((await call("/v1/me/events/" + first.id, "DELETE", a))[1].events.length, 1);
  assert.equal((await call("/v1/me/events/" + first.id, "POST", a))[0], 404);
});

test("calendar feed is valid all-day ICS behind an unguessable link, and deleting the account removes everything", async t => {
  const {call, store, mail} = setup(t);                     // no mail key: nothing is sent
  const me = (await call("/v1/auth/google", "POST", null, {credential: "good-a"}))[1];
  assert.equal((await call("/v1/me/events/" + first.slug, "PUT", me.session))[1].emailed, false);
  assert.equal(mail.length, 0);
  const [status, body] = await call(me.feed);
  assert.equal(status, 200);
  const end = new Date(Date.parse(first.end) + 864e5).toISOString().slice(0, 10).replaceAll("-", "");
  for (const line of ["BEGIN:VCALENDAR", "UID:" + first.id + "@civ.fm", "DTSTART;VALUE=DATE:" + first.start.replaceAll("-", ""), "DTEND;VALUE=DATE:" + end, "END:VCALENDAR"])
    assert.ok(body.split("\r\n").includes(line), line);
  assert.ok(!body.includes("METHOD:"));
  assert.equal((await call("/v1/calendar/00000000-0000-4000-8000-000000000000.ics"))[0], 404);
  assert.equal((await call("/v1/calendar/not-a-key.ics"))[0], 404);
  assert.match(ics([{...first, name: "A; B, C\nD", certainty: "estimated", status: "cancelled"}], new Date(0)), /SUMMARY:A\\; B\\, C\\nD \(dates not confirmed\)\r\n[\s\S]*STATUS:CANCELLED/);
  assert.deepEqual((await call("/v1/me", "DELETE", me.session))[1], {deleted: true});
  assert.equal(store.size, 0);
  assert.equal((await call(me.feed))[0], 404);
});

test("without the account store or a client id the API says so, and no page offers a way to save events without signing in", async t => {
  const {call, env} = setup(t);
  delete env.GOOGLE_CLIENT_ID;
  assert.deepEqual((await call("/v1/auth/config"))[1], {googleClientId: null});
  assert.equal((await call("/v1/auth/google", "POST", null, {credential: "good-a"}))[0], 503);
  delete env.CALENDAR;
  assert.equal((await call("/v1/me"))[0], 503);
  const page = readFileSync("music/festivals/" + (first.subcategory === "festivals" ? first.slug : "glastonbury") + "/index.html", "utf8");
  assert.match(page, /<button class="btn big" data-event="[a-z0-9-]+">Add to calendar/);
  for (const text of [page, readFileSync("index.html", "utf8"), readFileSync("week.js", "utf8"), readFileSync("account.js", "utf8")]) assert.ok(!/calendar\/render|No account needed/.test(text));
  assert.ok(page.includes('src="/account.js"') && readFileSync("calendar/index.html", "utf8").includes('content="noindex,follow"'));
  assert.ok(!/track\.js|booga-sdk/.test(readFileSync("calendar/index.html", "utf8")), "the calendar page shows personal details, so it loads no analytics");
});
