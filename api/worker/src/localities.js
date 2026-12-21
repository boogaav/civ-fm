import { activitiesFor } from "./activities.js";

// Public geography only. Keep merchant and launch-site data in separate contracts.
const records = [
  {
    id: "1e47466d-b38f-4b5a-b474-3449a07643f9", name: "Phan Rang",
    longitude: 108.98858, latitude: 11.56432,
    sourceKey: "geonames:1571067", path: "1571067/phan-rang-thap-cham.html"
  },
  {
    id: "b75f3df5-7109-4b2f-9ffb-687691edec45", name: "Mui Ne",
    longitude: 108.28327, latitude: 10.93314,
    sourceKey: "geonames:7304197", path: "7304197/mui-ne.html"
  }
].map(row => ({
  ...row, kind: "locality", status: "reviewed", country: "VN",
  timezone: "Asia/Ho_Chi_Minh", reviewed: "2026-12-18"
}));

export function project(rows) {
  const ids = new Set(), sources = new Set();
  const features = [];
  for (const row of rows) {
    if (row.status !== "reviewed" || row.kind !== "locality") continue;
    const {id, name, longitude, latitude, country, timezone, sourceKey, path, reviewed} = row;
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) || ids.has(id)
        || typeof name !== "string" || !name.trim() || !/^[A-Z]{2}$/.test(country)
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180
        || !Number.isFinite(latitude) || Math.abs(latitude) > 90
        || typeof timezone !== "string" || !timezone.includes("/")
        || !/^\d{4}-\d{2}-\d{2}$/.test(reviewed)
        || new Date(reviewed).toISOString().slice(0,10) !== reviewed
        || !/^\d+\/[a-z0-9-]+\.html$/.test(path)
        || sourceKey !== "geonames:" + path.split("/")[0] || sources.has(sourceKey)) {
      throw new Error("Invalid or duplicate locality");
    }
    new Intl.DateTimeFormat("en", {timeZone: timezone});
    ids.add(id);
    sources.add(sourceKey);
    features.push({
      type: "Feature", id,
      geometry: {type: "Point", coordinates: [longitude, latitude]},
      properties: {
        name, country, timezone, kind: "locality", precision: "locality_centroid",
        sourceKey, source: "GeoNames", sourceUrl: "https://www.geonames.org/" + path,
        license: "CC BY", terms: "https://www.geonames.org/export/",
        reviewed, retrieved: reviewed, method: "editorial review", status: "reviewed",
        editor: "CIV.FM", sourceFields: ["name", "country", "timezone", "coordinates"]
      }
    });
  }
  return {type: "FeatureCollection", features};
}

export const localities = project(records);
for (const point of localities.features) {
  point.properties.activities = activitiesFor(point.id);
}
const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function searchLocalities(query) {
  for (const key of query.keys()) {
    if (!["country", "q", "vertical"].includes(key) || query.getAll(key).length !== 1)
      throw Object.assign(new Error("Expected one value per supported filter"), {status: 400});
  }
  const country = query.get("country");
  const vertical = query.get("vertical");
  if (vertical !== null && vertical !== "kitesurfing")
    throw Object.assign(new Error("Unsupported vertical"), {status: 400});
  const term = query.get("q") ?? "";
  if ((country !== null && !/^[a-z]{2}$/i.test(country)) || term.length > 100)
    throw Object.assign(new Error("Expected ISO alpha-2 country and q up to 100 characters"), {status: 400});
  const needle = normalize(term);
  return {type: "FeatureCollection", features: localities.features.filter(({properties: p}) =>
    (!country || p.country === country.toUpperCase()) &&
    (!vertical || p.activities.some(a => a.vertical === vertical)) &&
    [p.name, ...p.activities.map(a => a.area)].some(name => normalize(name).includes(needle)))};
}
