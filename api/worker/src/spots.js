import {localities, searchLocalities} from "./localities.js";
import {projectListings} from "./publication.js";

// Approval applies only to a specific revision of an area association.
const approvals = [
  {id: "4bc81b9f-1efd-4a1b-9fc5-38b0d09259ae", slug: "my-hoa-lagoon",
    localityId: "1e47466d-b38f-4b5a-b474-3449a07643f9", name: "My Hoa Lagoon", reviewed: "2026-12-21"},
  {id: "237b46ef-ec35-4f62-949f-cb26423793c8", slug: "mui-ne-beach",
    localityId: "b75f3df5-7109-4b2f-9ffb-687691edec45", name: "Mui Ne Beach", reviewed: "2026-12-21"}
];
const rows = approvals.map(record => {
  const town = localities.features.find(f => f.id === record.localityId);
  const activity = town?.properties.activities.find(a =>
    a.area === record.name && a.reviewed === record.reviewed && a.scope === "destination");
  if (!activity) throw new Error("Review spot association before rebuilding");
  return {...record, kind: "spot", status: "reviewed", publication: "approved", precision: "area",
    vertical: activity.vertical, retrieved: activity.retrieved, summary: activity.summary,
    sources: activity.sources.map((source, index) => ({...source, basis: "editorial",
      supports: index === 0 ? ["name", "localityId", "vertical", "summary"] : ["vertical"]}))};
});
export const spots = projectListings(rows, localities.features, "spot");

export function searchSpots(query) {
  const {features} = searchLocalities(query);
  const term = query.get("q") || "";
  const normalize = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const ids = new Set(features.map(f => f.id));
  return {results: spots.filter(s => ids.has(s.localityId) &&
    [s.name, s.locality].some(value => normalize(value).includes(normalize(term))))};
}
