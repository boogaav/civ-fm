// Input is curated editorial data, never a direct submission or a review queue.
// Field-level allowlists prevent extra fields from leaking through nested objects.
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}
function text(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function projectListings(rows, towns, kind) {
  if (!["spot", "school"].includes(kind)) throw new Error("Unknown listing kind");
  const known = new Map(towns.map(t => [t.id, t.properties.name]));
  const ids = new Set(), slugs = new Set();
  const results = [];
  for (const row of rows) {
    if (row.kind !== kind || row.status !== "reviewed" || row.publication !== "approved") continue;
    const {id, slug, localityId, name, retrieved, reviewed, vertical} = row;
    if (!text(id) || !uuid.test(id) || ids.has(id) || known.has(id) ||
        !text(slug) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slugs.has(slug) ||
        !known.has(localityId) || !text(name) || !validDate(retrieved) || !validDate(reviewed) ||
        retrieved > reviewed || vertical !== "kitesurfing") throw new Error("Invalid listing");
    const school = kind === "school";
    if (school && (row.identity !== "confirmed" || row.operations !== "active")) continue;
    if (!school && (row.precision !== "area" || !text(row.summary))) throw new Error("Invalid area");
    const fields = school ? ["name", "localityId", "vertical"] : ["name", "localityId", "vertical", "summary"];
    const sources = projectEvidence(row.sources, fields, school ? ["permission", "open-license"] : ["editorial"]);
    ids.add(id);
    slugs.add(slug);
    results.push({id, kind, slug, name, localityId, locality: known.get(localityId), vertical,
      retrieved, reviewed, sources, ...(school ? {} : {precision: "area", summary: row.summary})});
  }
  return results;
}

export function projectEvidence(evidence, fields, bases) {
  const covered = new Set();
  const sources = evidence.map(({url, label, basis, supports}) => {
    if (!text(url)) throw new Error("Invalid evidence URL");
    const link = new URL(url);
    if (link.protocol !== "https:" || link.username || link.password || !text(label) ||
        !bases.includes(basis) ||
        !Array.isArray(supports) || !supports.length || !supports.every(f => fields.includes(f)))
      throw new Error("Invalid field evidence");
    supports.forEach(f => covered.add(f));
    return {url: link.href, label, basis, supports: [...supports]};
  });
  if (covered.size !== fields.length || !sources.length) throw new Error("Missing field evidence");
  return sources;
}
