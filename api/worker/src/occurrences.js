// Dated occurrences (first vertical: music festivals). One projection and one
// query serve the Worker REST routes, the MCP tools and the embeddable widget,
// so every interface agrees on identity, dates and confidence.
// No Node or Worker APIs here: the widget imports this file in the browser.
import { uuid, validDate } from "./publication.js";

export const SCHEMA = "1.0.0";
export const SCOPE = "Major music festivals worldwide. Not a complete local events calendar.";
const bad = message => Object.assign(new Error(message), {status: 400});
const host = url => new URL(url).hostname.replace(/^www\./, "");
const https = url => typeof url === "string" && URL.canParse(url) && new URL(url).protocol === "https:"
  && !new URL(url).username && !new URL(url).password;
const addDays = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const fold = s => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function km(aLat, aLng, bLat, bLng) {
  const p = Math.PI / 180, h = Math.sin((bLat - aLat) * p / 2) ** 2
    + Math.cos(aLat * p) * Math.cos(bLat * p) * Math.sin((bLng - aLng) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Shape every published record must have, whatever adapter produced it.
export function check(o, ids) {
  if (!uuid.test(o.id) || !uuid.test(o.eventId) || ids.has(o.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.slug)
      || typeof o.name !== "string" || !o.name.trim() || !validDate(o.start) || !validDate(o.end) || o.end < o.start
      || !/^[A-Z]{2}$/.test(o.place.country) || !Number.isFinite(o.place.latitude) || Math.abs(o.place.latitude) > 90
      || !Number.isFinite(o.place.longitude) || Math.abs(o.place.longitude) > 180
      || !["confirmed", "estimated"].includes(o.certainty) || !["scheduled", "cancelled"].includes(o.status)
      || !o.evidence.length || !o.evidence.every(e => https(e.url)) || ("officialUrl" in o && !https(o.officialUrl)))
    throw new Error("Invalid occurrence: " + o.slug);
  ids.add(o.id);
  return o;
}

// Several collections (one file each) queried as one. Each keeps its own scope and check date.
export function merge(...files) {
  const ids = new Set(), collections = {};
  const results = files.flatMap(f => {
    collections[f.collection] = {scope: f.scope, retrieved: f.retrieved};
    return f.results.map(o => check({...o, collection: f.collection}, ids));
  }).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {schemaVersion: SCHEMA, collections, results};
}

// rows: researched records. checks: automated fetch results per slug (festivals/verify.py).
// policy: {withdrawnEvents: [slug], withdrawnSources: [host]}. Fails closed: a record
// with no remaining evidence, an unknown status or a withdrawn organizer is left out.
export function project(rows, checks, policy) {
  const gone = new Set(policy.withdrawnSources), ids = new Set(), results = [];
  for (const row of rows) {
    if (!["scheduled", "cancelled"].includes(row.status) || policy.withdrawnEvents.includes(row.slug)) continue;
    const {id, eventId, slug, name, start, end, country, latitude, longitude} = row;
    if (!https(row.source) || !https(row.website) || !validDate(start)) throw new Error("Invalid occurrence: " + slug);
    const official = !gone.has(host(row.website));
    if (gone.has(host(row.source))) continue;
    const fetched = checks.records[slug] ?? {source: {}, official: {}};
    const kind = host(row.source) === host(row.website) ? "official"
      : /(^|\.)wikipedia\.org$/.test(host(row.source)) ? "reference" : "press";
    const seen = fetched.source.date_found || (official && fetched.official.date_found);
    results.push(check({
      id, eventId, slug, name, edition: start.slice(0, 4), category: "music", format: "festival",
      genres: [...row.genres], start, end, datePrecision: "day",
      // "confirmed" is what the cited source says; "verified" is our own dated check of that claim
      certainty: row.confirmed ? "confirmed" : "estimated", status: row.status,
      verified: seen ? checks.checked : null,
      place: {name: row.city, country, countryName: row.countryName, longitude, latitude, precision: "approximate"},
      ...(official ? {officialUrl: row.website} : {}),
      evidence: [{url: row.source, kind, supports: ["dates"], checked: checks.checked,
        reachable: fetched.source.status === 200, dateFound: !!fetched.source.date_found}],
      ...(row.page ? {page: row.page} : {})
    }, ids));
  }
  results.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {schemaVersion: SCHEMA, collection: "festivals", retrieved: checks.checked, scope: SCOPE, results};
}

const FILTERS = ["country", "near", "radius_km", "from", "to", "category", "genre", "certainty", "starting", "q", "limit", "cursor"];
function area(data, query) {
  for (const key of query.keys())
    if (!FILTERS.includes(key) || query.getAll(key).length !== 1) throw bad("Expected one value per supported filter: " + FILTERS.join(", "));
  const country = query.get("country"), near = query.get("near");
  if (country !== null && !/^[a-z]{2}$/i.test(country)) throw bad("country is a two-letter code");
  let point = null, radius = null;
  if (near !== null) {
    point = near.split(",").map(Number);
    if (near.split(",").length !== 2 || !point.every(Number.isFinite) || Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180)
      throw bad("near is latitude,longitude");
    radius = Number(query.get("radius_km") ?? 100);
    if (!Number.isFinite(radius) || radius < 1 || radius > 500) throw bad("radius_km is 1 to 500");
  } else if (query.has("radius_km")) throw bad("radius_km needs near");
  const rows = [];
  for (const o of data.results) {
    if (country && o.place.country !== country.toUpperCase()) continue;
    if (!point) { rows.push(o); continue; }
    const distanceKm = Math.round(km(point[0], point[1], o.place.latitude, o.place.longitude));
    if (distanceKm <= radius) rows.push({...o, distanceKm});
  }
  return rows;
}

// from is inclusive, to is exclusive, both local calendar dates. An occurrence
// matches when any of its days falls in the range. Sorted by start, then id.
export function searchOccurrences(data, query, today) {
  const rows = area(data, query);
  const from = query.get("from") ?? today, to = query.get("to") ?? addDays(from, 90);
  if (!validDate(from) || !validDate(to) || to <= from || to > addDays(from, 732)) throw bad("from and to are YYYY-MM-DD, to after from, at most two years apart");
  const certainty = query.get("certainty"), genre = query.get("genre"), q = query.get("q") ?? "", category = query.get("category");
  if (category !== null && !/^[a-z-]{1,30}$/.test(category)) throw bad("category is a lowercase word, e.g. music");
  const starting = query.get("starting");
  if (starting !== null && starting !== "true") throw bad("starting accepts true");
  if (certainty !== null && certainty !== "confirmed") throw bad("certainty accepts confirmed");
  if (q.length > 100 || (genre ?? "").length > 40) throw bad("q up to 100 characters, genre up to 40");
  const limit = Number(query.get("limit") ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw bad("limit is 1 to 100");
  const cursor = query.get("cursor");
  if (cursor !== null && !/^\d{4}-\d{2}-\d{2}_[a-f0-9-]{36}$/.test(cursor)) throw bad("cursor comes from nextCursor");
  const key = o => o.start + "_" + o.id;
  const hits = rows.filter(o => o.start < to && o.end >= from
    && (!certainty || o.certainty === "confirmed")
    && (!starting || o.start >= from)     // leave out runs that began before the range
    && (!category || o.category === category)
    && (!genre || o.genres.some(g => fold(g).includes(fold(genre))))
    && [o.name, o.place.name].some(v => fold(v).includes(fold(q)))
    && (!cursor || key(o) > cursor));
  const results = hits.slice(0, limit);
  return {
    schemaVersion: SCHEMA, query: {from, to, limit},
    coverage: coverage(data, rows, today), results,
    nextCursor: hits.length > limit ? key(results.at(-1)) : null
  };
}

// An empty result is only meaningful when the area has coverage. "none" means
// we hold no records there at all, which says nothing about what is happening.
function coverage(data, rows, today) {
  const warnings = [], held = [...new Set(rows.map(o => o.collection))].sort().map(name => data.collections[name]);
  // with nothing held for the area, report the oldest check so the answer is never fresher than the data
  const retrieved = (held.length ? held : Object.values(data.collections)).map(c => c.retrieved).sort()[0];
  if (!rows.length) warnings.push("No coverage for this area. An empty list does not mean nothing is happening there.");
  if (retrieved < addDays(today, -30)) warnings.push("Sources were last checked on " + retrieved + ". Dates may have changed.");
  return {status: rows.length ? "partial" : "none", scope: held.map(c => c.scope).join(" ") || "None for this area.",
    records: rows.length, retrieved, warnings};
}
export const getCoverage = (data, query, today) => {
  if ([...query.keys()].some(k => !["country", "near", "radius_km"].includes(k))) throw bad("coverage accepts country, near and radius_km");
  return coverage(data, area(data, query), today);
};

export function getOccurrence(data, key) {
  const hit = data.results.find(o => o.id === key) ?? data.results.findLast(o => o.slug === fold(key));
  if (!hit) throw Object.assign(new Error("No occurrence with that id or slug"), {status: 404});
  return hit;
}

export function searchChanges(log, query, today) {
  if ([...query.keys()].some(k => k !== "since") || query.getAll("since").length > 1) throw bad("changes accepts one since");
  const since = query.get("since") ?? addDays(today, -30);
  if (!validDate(since)) throw bad("since is YYYY-MM-DD");
  return {schemaVersion: SCHEMA, since, results: log.results.filter(c => c.date >= since)};
}

// Previous and next projections in, change entries out. Used by the generator only.
export function diff(before, after, date) {
  const old = new Map(before.map(o => [o.id, o])), out = [];
  const entry = (o, type, extra = {}) => out.push({date, id: o.id, slug: o.slug, name: o.name, type, ...extra});
  for (const o of after) {
    const was = old.get(o.id);
    old.delete(o.id);
    if (!was) entry(o, "added");
    else if (was.status !== o.status) entry(o, o.status === "cancelled" ? "cancelled" : "status_changed", {from: was.status, to: o.status});
    else if (was.start !== o.start || was.end !== o.end)
      entry(o, "dates_changed", {from: was.start + "/" + was.end, to: o.start + "/" + o.end});
    else if (was.certainty !== o.certainty) entry(o, "certainty_changed", {from: was.certainty, to: o.certainty});
  }
  for (const o of old.values()) entry(o, "withdrawn");
  return out;
}
