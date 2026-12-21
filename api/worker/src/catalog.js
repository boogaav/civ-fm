import {localities} from "./localities.js";
import {projectListings, projectEvidence, validDate, uuid} from "./publication.js";

const levels = ["beginner", "intermediate", "advanced"];

// Never import leads or test fixtures here. Review reuse evidence before adding records.
const approvedRows = [];

function visible(row, today) {
  return row.publication === "approved" && row.status === "reviewed" &&
    validDate(row.reviewed) && row.reviewed <= today &&
    validDate(row.reviewThrough) && today <= row.reviewThrough;
}

function choices(values, accepts) {
  if (values === undefined) return undefined;
  if (!Array.isArray(values) || !values.length || values.length !== new Set(values).size ||
      !values.every(accepts)) throw new Error("Invalid experience filter values");
  return [...values];
}

export function compileCatalog(rows = approvedRows, today = new Date().toISOString().slice(0, 10)) {
  if (!validDate(today)) throw new Error("Invalid review date");
  const current = rows.filter(row => visible(row, today));
  const schools = projectListings(current, localities.features, "school");
  const providers = new Map(schools.map(s => [s.id, s]));
  const experiences = [];
  const ids = new Set([...providers.keys(), ...localities.features.map(f => f.id)]);
  const slugs = new Set();
  for (const row of current) {
    if (row.kind !== "experience" || row.operations !== "active") continue;
    const provider = providers.get(row.schoolId);
    if (!provider) continue;
    const {id, slug, name, schoolId, reviewed, retrieved} = row;
    if (typeof id !== "string" || !uuid.test(id) || ids.has(id) ||
        typeof slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slugs.has(slug) ||
        typeof name !== "string" || !name.trim() || !validDate(retrieved) || retrieved > reviewed ||
        row.localityId !== provider.localityId || row.vertical !== provider.vertical)
      throw new Error("Invalid experience");
    const months = choices(row.months, n => Number.isInteger(n) && n >= 1 && n <= 12);
    const skills = choices(row.skills, level => levels.includes(level));
    const fields = ["name", "schoolId", "localityId", "vertical"];
    if (months) fields.push("months");
    if (skills) fields.push("skills");
    const sources = projectEvidence(row.sources, fields, ["permission", "open-license"]);
    ids.add(id);
    slugs.add(slug);
    experiences.push({id, kind: "experience", slug, name, schoolId, schoolName: provider.name,
      localityId: provider.localityId, locality: provider.locality, vertical: provider.vertical,
      ...(months && {months}), ...(skills && {skills}), reviewed, retrieved, sources});
  }
  return {schools, experiences};
}

export function searchCatalog(kind, query, catalog = compileCatalog()) {
  const allowed = kind === "schools" ? ["locality"] : ["locality", "month", "skill", "school"];
  const invalid = () => { throw Object.assign(new Error("Invalid discovery filter"), {status: 400}); };
  for (const key of query.keys()) {
    if (!allowed.includes(key) || query.getAll(key).length !== 1) invalid();
  }
  const month = query.get("month"), skill = query.get("skill");
  const locality = query.get("locality"), school = query.get("school");
  if ((month !== null && !/^([1-9]|1[0-2])$/.test(month)) ||
      (skill !== null && !levels.includes(skill)) ||
      (locality !== null && !uuid.test(locality)) || (school !== null && !uuid.test(school))) invalid();
  return {results: catalog[kind].filter(row =>
    (!locality || row.localityId === locality) && (!school || row.schoolId === school) &&
    (!month || row.months?.includes(Number(month))) && (!skill || row.skills?.includes(skill)))};
}
