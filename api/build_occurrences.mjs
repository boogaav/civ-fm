// Writes api/v1/occurrences.json (the public projection) and appends to
// api/v1/changes.json when a rebuild differs from the tracked projection.
// Inputs: music/festivals/raw_*.json, data.json (published confirmation
// flag and page), evidence.json and policy.json in the same folder.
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
const published = new Map(read("../music/festivals/data.json").map(f => [f.slug, f]));
const dir = new URL("../music/festivals/", import.meta.url);
const rows = readdirSync(dir).filter(f => /^raw_.*\.json$/.test(f)).sort()
  .flatMap(f => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).map(r => {
    const slug = r.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const live = published.get(slug), c = countries.get(r.iso3);
    return {
      slug, name: r.name, start: r.start, end: r.end, status: r.status, genres: r.genres ?? [],
      eventId: stableId("festival:" + slug), id: stableId("festival:" + slug + ":" + r.start.slice(0, 4)),
      // the published hub already downgrades thinly sourced dates; stay in step with it
      confirmed: live ? live.confirmed : r.date_status === "confirmed",
      city: r.city, country: c?.cca2, countryName: c?.name.common, latitude: r.lat, longitude: r.lng,
      website: r.website, source: r.source, ...(live ? {page: "https://civ.fm/music/festivals/" + slug + "/"} : {})
    };
  });

const data = project(rows, read("../music/festivals/evidence.json"), read("../music/festivals/policy.json"));
const out = new URL("v1/occurrences.json", import.meta.url), logFile = new URL("v1/changes.json", import.meta.url);
const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, "utf8")) : {schemaVersion: data.schemaVersion, results: []};
if (existsSync(out)) log.results.push(...diff(JSON.parse(readFileSync(out, "utf8")).results, data.results, data.retrieved));
writeFileSync(out, JSON.stringify(data, null, 1) + "\n");
writeFileSync(logFile, JSON.stringify(log, null, 1) + "\n");
const count = f => data.results.filter(f).length;
console.log(`${data.results.length} of ${rows.length} records published: ${count(o => o.certainty === "confirmed")} confirmed, `
  + `${count(o => o.verified)} machine-verified, ${count(o => o.status === "cancelled")} cancelled, ${log.results.length} logged changes`);
