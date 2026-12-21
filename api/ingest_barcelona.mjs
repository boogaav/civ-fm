// Barcelona city agenda → api/v1/occurrences-es-barcelona.json.
// Source: Open Data BCN "agenda-diaria", Ajuntament de Barcelona, CC BY 4.0.
// Network, so it is run by hand or on a schedule, never in CI:
//   node api/ingest_barcelona.mjs            fetch, validate, write, log changes
//   node api/ingest_barcelona.mjs --dry-run  fetch and report only
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { stableId } from "./ids.mjs";
import { check, diff, SCHEMA } from "./worker/src/occurrences.js";

const API = "https://opendata-ajuntament.barcelona.cat/data/api/action/datastore_search?";
const LANDING = "https://opendata-ajuntament.barcelona.cat/data/en/dataset/agenda-diaria";
const HOST = "opendata-ajuntament.barcelona.cat", MAX_DAYS = 120;
const dry = process.argv.includes("--dry-run");

async function pull(resource, extra) {
  const rows = [];
  for (;;) {
    const url = API + new URLSearchParams({resource_id: resource, limit: "5000", offset: String(rows.length), ...extra});
    let r;
    for (let attempt = 0; attempt < 3; attempt++) {     // the portal answers 503 under load: two spaced retries, then stop
      r = await fetch(url, {headers: {"User-Agent": "civfm-ingest/1.0 (+https://civ.fm/)"}, signal: AbortSignal.timeout(60000)});
      if (r.ok || r.status < 500) break;
      await new Promise(done => setTimeout(done, 5000 * (attempt + 1)));
    }
    if (!r.ok) throw new Error("Open Data BCN answered " + r.status);
    const {result} = await r.json();
    rows.push(...result.records);
    if (!result.records.length || rows.length >= result.total) return rows;
    await new Promise(done => setTimeout(done, 300));
  }
}
const key = r => r.register_id.replace(/\D/g, "");    // the feed prefixes ids with a byte-order mark
// first match wins; anything else stays "other" rather than being guessed
const CATEGORY = [["music", /música|concert|\bpop\b|jazz|clàssica|òpera/i], ["celebrations", /nadal|cultura popular|cercavil|festes|carnaval|reis/i],
  ["arts-culture", /teatre|exposici|cinema|literatura|dansa|arts|circ|lletres/i], ["sports", /esport/i],
  ["ideas-technology", /xerrad|col·loqui|col\.loqui|innovació|ciència|conferènc/i], ["food-lifestyle", /gastronomi|fires|mercat/i]];

const policy = JSON.parse(readFileSync(new URL("../festivals/policy.json", import.meta.url), "utf8"));
const BASIC = "877ccf66-9106-4ae2-be51-95a9f6469e4c", FULL = "ffa6d773-7998-4e0f-8e98-c80abce7126f";
const off = policy.withdrawnSources.includes(HOST);     // one request at a time: the portal rejects parallel pulls
const events = off ? [] : await pull(BASIC, {fields: "register_id,name,start_date,end_date,geo_epgs_4326_lat,geo_epgs_4326_lon,addresses_road_name,addresses_start_street_number,estimated_dates"});
const facets = off ? [] : await pull(FULL, {fields: "register_id,secondary_filters_name,addresses_place", distinct: "true"});
const links = off ? [] : await pull(FULL, {fields: "register_id,values_value", filters: JSON.stringify({values_attribute_name: "Web"}), distinct: "true"});
const today = new Date().toISOString().slice(0, 10);
const topics = new Map(), venue = new Map(), web = new Map();
for (const f of facets) {
  if (f.secondary_filters_name) topics.set(key(f), [...(topics.get(key(f)) ?? []), f.secondary_filters_name.trim()]);
  if (f.addresses_place) venue.set(key(f), f.addresses_place.replace(/\s+/g, " ").trim());
}
for (const l of links) if (!web.has(key(l)) && /^https:\/\/\S+$/.test(l.values_value) && URL.canParse(l.values_value)) web.set(key(l), l.values_value);

const skipped = {noDates: 0, ended: 0, tooLong: 0, noPlace: 0, withdrawn: 0}, ids = new Set(), results = [];
for (const e of events) {
  const id = key(e), start = e.start_date?.slice(0, 10), end = e.end_date?.slice(0, 10);
  const latitude = Number(e.geo_epgs_4326_lat), longitude = Number(e.geo_epgs_4326_lon);
  if (!start || !end) { skipped.noDates++; continue; }
  if (end < today) { skipped.ended++; continue; }
  // shortcut: standing courses and year-long shows would fill every date window, revisit with a recurrence model
  if (Date.parse(end) - Date.parse(start) > MAX_DAYS * 864e5) { skipped.tooLong++; continue; }
  // the feed carries a few broken conversions near 0,0: accept only points in the metropolitan area
  if (!(latitude > 41.2 && latitude < 41.6 && longitude > 1.9 && longitude < 2.4)) { skipped.noPlace++; continue; }
  const slug = "bcn-" + id;
  if (policy.withdrawnEvents.includes(slug)) { skipped.withdrawn++; continue; }
  const tags = [...new Set(topics.get(id) ?? [])];
  const address = [e.addresses_road_name, e.addresses_start_street_number].filter(Boolean).join(" ").trim();
  results.push(check({
    id: stableId("bcn:" + id + ":" + start.slice(0, 4)), eventId: stableId("bcn:" + id), slug,
    name: e.name.replace(/\s+/g, " ").trim(), language: "ca", edition: start.slice(0, 4),
    category: CATEGORY.find(([, re]) => tags.some(t => re.test(t)))?.[0] ?? "other", format: "event", genres: tags.slice(0, 5),
    start, end, datePrecision: "day", certainty: e.estimated_dates ? "estimated" : "confirmed", status: "scheduled", verified: today,
    place: {name: [venue.get(id), address].filter(Boolean).join(", ") || "Barcelona", locality: "Barcelona", country: "ES", countryName: "Spain",
      longitude: +longitude.toFixed(5), latitude: +latitude.toFixed(5), precision: "address"},
    ...(web.has(id) ? {officialUrl: web.get(id)} : {}),
    evidence: [{url: LANDING, kind: "official-feed", label: "Ajuntament de Barcelona, CC BY 4.0", license: "CC BY 4.0",
      supports: ["name", "dates", "place"], checked: today, reachable: true, dateFound: true}]
  }, ids));
}
results.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
console.log(`${events.length} feed rows, ${results.length} published, skipped`, skipped);
// a feed that suddenly shrinks is more likely broken than true: keep the last good file
const out = new URL("v1/occurrences-es-barcelona.json", import.meta.url);
const before = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")).results : [];
if (!off && results.length < before.length / 2) throw new Error("Feed shrank by more than half. Nothing written.");
if (!dry) {
  writeFileSync(out, JSON.stringify({schemaVersion: SCHEMA, collection: "es-barcelona", retrieved: today,
    scope: "Barcelona city agenda from the Ajuntament de Barcelona open data feed (CC BY 4.0): events of up to 120 days with a mapped address. Titles are in Catalan.", results}) + "\n");
  // a daily feed adds hundreds of rows, so only log what a subscriber must react to
  const changes = diff(before, results, today).filter(c => c.type !== "added"
    && (c.type !== "withdrawn" || before.find(o => o.id === c.id).end >= today));
  const logFile = new URL("v1/changes.json", import.meta.url), log = JSON.parse(readFileSync(logFile, "utf8"));
  log.results.push(...changes);
  writeFileSync(logFile, JSON.stringify(log, null, 1) + "\n");
  console.log(changes.length, "changes logged");
}
