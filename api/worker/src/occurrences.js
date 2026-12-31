// Dated occurrences (first vertical: music festivals). One projection and one
// query serve the Worker REST routes, the MCP tools and the embeddable widget,
// so every interface agrees on identity, dates and confidence.
// No Node or Worker APIs here: the widget imports this file in the browser.
import { uuid, validDate } from "./publication.js";

export const SCHEMA = "1.0.0";
export const SCOPE = "Major events worldwide by category (see /v1/taxonomy). Not a complete local events calendar.";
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

// rows: researched records. checks: automated fetch results per slug (festivals/verify.py).
// policy: {withdrawnEvents: [slug], withdrawnSources: [host]}. Fails closed: a record
// with no remaining evidence, an unknown status or a withdrawn organizer is left out.
export function project(rows, checks, policy) {
  const gone = new Set(policy.withdrawnSources), ids = new Set(), results = [];
  for (const row of rows) {
    if (!["scheduled", "cancelled"].includes(row.status) || policy.withdrawnEvents.includes(row.slug)) continue;
    const {id, eventId, slug, name, start, end, country, latitude, longitude} = row;
    if (!uuid.test(id) || !uuid.test(eventId) || ids.has(id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
        || typeof name !== "string" || !name.trim() || !validDate(start) || !validDate(end) || end < start
        || !/^[A-Z]{2}$/.test(country) || !Number.isFinite(latitude) || Math.abs(latitude) > 90
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180
        || !https(row.source) || (row.website != null && !https(row.website))) throw new Error("Invalid occurrence: " + slug);
    const official = row.website != null && !gone.has(host(row.website));
    if (gone.has(host(row.source))) continue;
    const check = checks.records[row.key ?? slug] ?? {source: {}, official: {}};
    const kind = row.website != null && host(row.source) === host(row.website) ? "official"
      : /(^|\.)wikipedia\.org$/.test(host(row.source)) ? "reference" : "press";
    const seen = check.source.date_found || (official && check.official.date_found);
    ids.add(id);
    results.push({
      id, eventId, slug, name, edition: start.slice(0, 4), category: row.category ?? "music", subcategory: row.subcategory ?? "festivals", format: row.format ?? "festival",
      genres: [...row.genres], start, end, datePrecision: "day",
      // "confirmed" is what the cited source says; "verified" is our own dated check of that claim
      certainty: row.confirmed ? "confirmed" : "estimated", status: row.status,
      verified: seen ? check.checked ?? checks.checked : null,
      place: {name: row.city, country, countryName: row.countryName, longitude, latitude, precision: "approximate"},
      ...(official ? {officialUrl: row.website} : {}),
      evidence: [{url: row.source, kind, supports: ["dates"], checked: check.checked ?? checks.checked,
        reachable: check.source.status === 200, dateFound: !!check.source.date_found}],
      ...(row.page ? {page: row.page} : {})
    });
  }
  results.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {schemaVersion: SCHEMA, retrieved: checks.checked, scope: SCOPE, results};
}

const FILTERS = ["country", "near", "radius_km", "from", "to", "category", "subcategory", "genre", "certainty", "q", "limit", "cursor"];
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
  const certainty = query.get("certainty"), genre = query.get("genre"), q = query.get("q") ?? "";
  const category = query.get("category"), subcategory = query.get("subcategory");
  if ([category, subcategory].some(v => v !== null && !/^[a-z-]{1,30}$/.test(v))) throw bad("category and subcategory are lowercase ids from /v1/taxonomy");
  if (certainty !== null && certainty !== "confirmed") throw bad("certainty accepts confirmed");
  if (q.length > 100 || (genre ?? "").length > 40) throw bad("q up to 100 characters, genre up to 40");
  const limit = Number(query.get("limit") ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw bad("limit is 1 to 100");
  const cursor = query.get("cursor");
  if (cursor !== null && !/^\d{4}-\d{2}-\d{2}_[a-f0-9-]{36}$/.test(cursor)) throw bad("cursor comes from nextCursor");
  const key = o => o.start + "_" + o.id, plain = s => " " + fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // a short word must start a word, or "ai" would find Spain
  const words = plain(q).split(" ").filter(Boolean).map(w => w.length < 4 ? " " + w : w);
  const text = o => plain([o.name, o.place.name, o.place.countryName, o.category, o.subcategory, ...o.genres].join(" "));
  const hits = rows.filter(o => o.start < to && o.end >= from
    && (!certainty || o.certainty === "confirmed")
    && (!category || o.category === category) && (!subcategory || o.subcategory === subcategory)
    && (!genre || o.genres.some(g => fold(g).includes(fold(genre))))
    && words.every(w => text(o).includes(w)));
  const rest = cursor ? hits.filter(o => key(o) > cursor) : hits;
  const results = rest.slice(0, limit);
  return {
    schemaVersion: data.schemaVersion, query: {from, to, limit},
    coverage: coverage(data, rows, today), total: hits.length, results,
    nextCursor: rest.length > limit ? key(results.at(-1)) : null
  };
}

// An empty result is only meaningful when the area has coverage. "none" means
// we hold no records there at all, which says nothing about what is happening.
function coverage(data, rows, today) {
  const warnings = [];
  if (!rows.length) warnings.push("No coverage for this area. An empty list does not mean nothing is happening there.");
  if (data.retrieved < addDays(today, -30)) warnings.push("Sources were last checked on " + data.retrieved + ". Dates may have changed.");
  return {status: rows.length ? "partial" : "none", scope: data.scope, records: rows.length, retrieved: data.retrieved, warnings};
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
