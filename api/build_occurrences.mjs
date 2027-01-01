// Writes api/v1/occurrences.json (the public projection) and appends to
// api/v1/changes.json when a rebuild differs from the tracked projection.
// Inputs: for each "events" subcategory in v1/taxonomy.json, its raw_*.json,
// data.json (published confirmation flag and page) and evidence.json; plus
// music/festivals/policy.json (withdrawals, for every subcategory). The local events
// of each country in places.json join the subcategory their topic names there.
// Usage: node api/build_occurrences.mjs   (deterministic: no clock, no network)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { diff, project } from "./worker/src/occurrences.js";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
// Stable IDs: a name-based UUID (v5 layout) of a key that survives renames and date moves.
export function stableId(key) {
  const h = createHash("sha1").update("civ.fm:" + key).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), "5" + h.slice(13, 16), "8" + h.slice(17, 20), h.slice(20, 32)].join("-");
}

const countries = new Map(read("../vendor/world-countries.json").map(c => [c.cca3, c]));
// every "events" subcategory in the taxonomy that has researched records
const policy = read("../music/festivals/policy.json"), checks = {checked: "", records: {}}, slugs = new Set(), rows = [];
const places = read("../places.json"), topic = new Map(places.topics.map(t => [t.id, t]));
// a topic can send some first genres elsewhere: a golf open is not an endurance race
const target = r => { const t = topic.get(r.topic); return (t.toByGenre?.[r.genres?.[0]] ?? t.to).split("/"); };
const subs = read("v1/taxonomy.json").categories.flatMap(c => c.subcategories.map(s => ({...s, category: c.id, path: c.id + "/" + s.id})));
for (const {path, ...sub} of [...subs.filter(s => s.kind === "events"), ...places.countries.map(c => ({path: c.id}))]) {
  const dir = new URL("../" + path + "/", import.meta.url);
  const files = existsSync(dir) ? readdirSync(dir).filter(f => /^raw_.*\.json$/.test(f)).sort() : [];
  if (!files.length || !existsSync(new URL("data.json", dir))) continue;   // researched but not built yet
  const published = new Map(read("../" + path + "/data.json").map(f => [f.slug, f]));
  const evidence = existsSync(new URL("evidence.json", dir)) ? read("../" + path + "/evidence.json") : {checked: null, records: {}};
  if (evidence.checked > checks.checked) checks.checked = evidence.checked;
  for (const r of files.flatMap(f => JSON.parse(readFileSync(new URL(f, dir), "utf8")))) {
    if (typeof r.lat !== "number" || typeof r.lng !== "number" || !r.city) continue;   // no place read from a page: not published
    const slug = r.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (slugs.has(slug)) throw new Error("Slug used twice across subcategories: " + slug);
    slugs.add(slug);
    // ids must not change: festivals predate the taxonomy, and an event that moved section keeps the id it was saved under
    const ns = path === "music/festivals" ? "festival" : r.movedFrom ?? path;
    const live = published.get(slug), c = countries.get(r.iso3), key = path + ":" + slug;
    if (evidence.records[slug]) checks.records[key] = {...evidence.records[slug], checked: evidence.checked};
    const [category, subcategory] = sub.id ? [sub.category, sub.id] : target(r);
    rows.push({
      key, slug, name: r.name, start: r.start, end: r.end, status: r.status, genres: r.genres ?? [],
      category, subcategory, format: sub.noun ?? r.topic,
      eventId: stableId(ns + ":" + slug), id: stableId(ns + ":" + slug + ":" + r.start.slice(0, 4)),
      // the published hub already downgrades thinly sourced dates; stay in step with it
      confirmed: live ? live.confirmed : r.date_status === "confirmed",
      city: r.city, country: c?.cca2, countryName: c?.name.common, latitude: r.lat, longitude: r.lng,
      website: r.website, source: r.source, ...(live ? {page: "https://civ.fm/" + path + "/" + slug + "/"} : {})
    });
  }
}

const data = project(rows, checks, policy);
const out = new URL("v1/occurrences.json", import.meta.url), logFile = new URL("v1/changes.json", import.meta.url);
const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, "utf8")) : {schemaVersion: data.schemaVersion, results: []};
if (existsSync(out)) log.results.push(...diff(JSON.parse(readFileSync(out, "utf8")).results, data.results, data.retrieved));
writeFileSync(out, JSON.stringify(data, null, 1) + "\n");
writeFileSync(logFile, JSON.stringify(log, null, 1) + "\n");
const count = f => data.results.filter(f).length;
console.log(`${data.results.length} of ${rows.length} records published: ${count(o => o.certainty === "confirmed")} confirmed, `
  + `${count(o => o.verified)} machine-verified, ${count(o => o.status === "cancelled")} cancelled, ${log.results.length} logged changes`);
