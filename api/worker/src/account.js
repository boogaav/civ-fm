// Google sign-in and the personal calendar. State lives in one KV namespace:
//   s:<session> -> Google subject (30 days)   u:<subject> -> user record   f:<feed> -> subject
// The user record holds name, email and saved occurrence ids, nothing else.
import { getOccurrence } from "./occurrences.js";

const fail = (status, message) => Object.assign(new Error(message), {status});
const compact = date => date.replaceAll("-", "");
const dayAfter = date => compact(new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10));
const text = s => String(s).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const MAX = 300;

// All-day events. method REQUEST makes mail clients show it as an invitation.
export function ics(events, now, method) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CIV FM//Events//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:My CIV FM calendar",
    ...(method ? ["METHOD:" + method] : []),
    ...events.flatMap(o => ["BEGIN:VEVENT", "UID:" + o.id + "@civ.fm", "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + compact(o.start), "DTEND;VALUE=DATE:" + dayAfter(o.end),     // DTEND is exclusive
      "SUMMARY:" + text(o.name + (o.certainty === "confirmed" ? "" : " (dates not confirmed)")),
      "LOCATION:" + text(o.place.name + ", " + o.place.countryName),
      "DESCRIPTION:" + text([o.page, o.officialUrl, "Dates source: " + o.evidence[0].url].filter(Boolean).join("\n")),
      ...(o.page ? ["URL:" + o.page] : []), "STATUS:" + (o.status === "cancelled" ? "CANCELLED" : "CONFIRMED"), "TRANSP:TRANSPARENT", "END:VEVENT"]),
    "END:VCALENDAR", ""].join("\r\n");
}

// shortcut: Google's tokeninfo endpoint checks the signature for us, one request per sign-in; verify locally with its public keys if sign-ins get frequent
async function google(credential, env) {
  if (!env.GOOGLE_CLIENT_ID) throw fail(503, "Sign-in is not set up yet");
  if (typeof credential !== "string" || credential.length > 4096) throw fail(400, "Expected a Google credential");
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential));
  const t = r.ok ? await r.json() : {};
  if (t.aud !== env.GOOGLE_CLIENT_ID || String(t.email_verified) !== "true" || !/^(https:\/\/)?accounts\.google\.com$/.test(t.iss ?? "")
      || !(Number(t.exp) * 1000 > Date.now()) || !t.sub) throw fail(401, "Google sign-in could not be verified");
  return t;
}

async function invite(env, user, o, now) {
  if (!env.RESEND_API_KEY) return false;
  const when = o.start === o.end ? o.start : o.start + " to " + o.end;
  const r = await fetch("https://api.resend.com/emails", {method: "POST",
    headers: {Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json"},
    body: JSON.stringify({from: env.MAIL_FROM || "CIV FM <calendar@civ.fm>", to: [user.email], subject: o.name + ", " + when,
      text: `${o.name}\n${when}\n${o.place.name}, ${o.place.countryName}\n\n${o.page ?? o.officialUrl ?? ""}\n\nYou added this event to your CIV FM calendar: https://civ.fm/calendar/\nOpen the attached invitation to put it in your own calendar.`,
      attachments: [{filename: "invite.ics", content: btoa(unescape(encodeURIComponent(ics([o], now, "REQUEST")))), content_type: "text/calendar; method=REQUEST; charset=utf-8"}]})});
  return r.ok;
}

const view = (user, data) => ({name: user.name, email: user.email, feed: "/v1/calendar/" + user.feed + ".ics",
  events: user.events.map(id => data.results.find(o => o.id === id)).filter(Boolean).sort((a, b) => a.start.localeCompare(b.start))});

export async function account(req, env, path, loadData, now = new Date()) {
  const kv = env.CALENDAR;
  if (path === "/v1/auth/config" && req.method === "GET") return {googleClientId: (kv && env.GOOGLE_CLIENT_ID) || null};
  if (!kv) throw fail(503, "Accounts are not set up yet");
  if (path === "/v1/auth/google" && req.method === "POST") {
    const t = await google((await req.json().catch(() => ({}))).credential, env);
    const user = (await kv.get("u:" + t.sub, "json")) ?? {sub: t.sub, feed: crypto.randomUUID(), events: [], created: now.toISOString()};
    Object.assign(user, {email: t.email, name: String(t.name ?? "").slice(0, 100)});
    const session = crypto.randomUUID() + crypto.randomUUID();
    await Promise.all([kv.put("u:" + t.sub, JSON.stringify(user)), kv.put("f:" + user.feed, t.sub),
      kv.put("s:" + session, t.sub, {expirationTtl: 30 * 86400})]);
    return {session, ...view(user, await loadData())};
  }
  const session = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  const sub = /^[a-f0-9-]{72}$/.test(session) ? await kv.get("s:" + session) : null;
  const user = sub && await kv.get("u:" + sub, "json");
  if (!user) throw fail(401, "Sign in first");
  const data = await loadData();
  if (path === "/v1/me" && req.method === "GET") return view(user, data);
  if (path === "/v1/me" && req.method === "DELETE") {       // forget the person entirely
    await Promise.all([kv.delete("u:" + sub), kv.delete("f:" + user.feed), kv.delete("s:" + session)]);
    return {deleted: true};
  }
  if (path === "/v1/auth/session" && req.method === "DELETE") { await kv.delete("s:" + session); return {signedOut: true}; }
  const m = path.match(/^\/v1\/me\/events\/([^/]+)$/);
  if (m && ["PUT", "DELETE"].includes(req.method)) {
    const o = getOccurrence(data, m[1]), had = user.events.includes(o.id), add = req.method === "PUT";
    if (add && !had && user.events.length >= MAX) throw fail(400, "A calendar holds up to " + MAX + " events");
    // shortcut: read-modify-write, two taps in the same second can lose one; move to a Durable Object if that shows up
    user.events = add ? [...new Set([...user.events, o.id])] : user.events.filter(id => id !== o.id);
    if (add !== had) await kv.put("u:" + sub, JSON.stringify(user));
    return {saved: add, first: add && !had && user.events.length === 1, emailed: add && !had ? await invite(env, user, o, now).catch(() => false) : false, ...view(user, data)};
  }
  throw fail(404, "Not found");
}

export async function feed(env, key, loadData, now = new Date()) {
  const sub = env.CALENDAR && /^[a-f0-9-]{36}$/.test(key) ? await env.CALENDAR.get("f:" + key) : null;
  const user = sub && await env.CALENDAR.get("u:" + sub, "json");
  if (!user) throw fail(404, "No such calendar");
  return ics(view(user, await loadData()).events, now);
}
