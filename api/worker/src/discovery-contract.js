// OpenAPI for the anonymous discovery subset. Relative server keeps previews local.
const ref = name => ({$ref: "#/components/schemas/" + name});
const object = (properties, optional = []) => ({
  type: "object", additionalProperties: false, properties,
  required: Object.keys(properties).filter(key => !optional.includes(key))
});
const array = items => ({type: "array", items});
const list = items => ({...array(items), minItems: 1});
const values = (...choices) => ({type: "string", enum: choices});
const text = {type: "string", minLength: 1};
const date = {type: "string", format: "date"};
const url = {type: "string", format: "uri", pattern: "^https://"};
const id = {type: "string", format: "uuid", pattern: "^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$"};
const vertical = values("kitesurfing");
const skill = values("beginner", "intermediate", "advanced");
const month = {type: "integer", minimum: 1, maximum: 12};
const editorial = {retrieved: date, reviewed: date, method: values("editorial review"), editor: text};
const citation = {label: text, url};
const listing = {
  id, slug: {type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$"},
  name: text, localityId: id, locality: text, vertical, retrieved: date, reviewed: date
};
const schemas = {
  Error: object({error: text}),
  Activity: object({...editorial, area: text, summary: text, vertical, scope: values("destination"),
    sources: list(object(citation))}),
  Locality: object({
    type: values("Feature"), id,
    geometry: object({type: values("Point"), coordinates: {
      type: "array", minItems: 2, maxItems: 2, description: "Town centroid in longitude, latitude order.",
      prefixItems: [{type: "number", minimum: -180, maximum: 180}, {type: "number", minimum: -90, maximum: 90}]
    }}),
    properties: object({
      ...editorial, name: text, country: {type: "string", pattern: "^[A-Z]{2}$"}, timezone: text,
      kind: values("locality"), precision: values("locality_centroid"), status: values("reviewed"),
      sourceKey: text, source: text, sourceUrl: url, license: text, terms: url,
      sourceFields: list(text), activities: array(ref("Activity"))
    })
  }),
  EditorialSource: object({...citation, basis: values("editorial"), supports: list(text)}),
  ProviderSource: object({...citation, basis: values("permission", "open-license"), supports: list(text)}),
  Spot: object({...listing, kind: values("spot"), precision: values("area"),
    summary: text, sources: list(ref("EditorialSource"))}),
  School: object({...listing, kind: values("school"), sources: list(ref("ProviderSource"))}),
  Experience: object({...listing, kind: values("experience"), schoolId: id, schoolName: text,
    months: {...list(month), uniqueItems: true}, skills: {...list(skill), uniqueItems: true},
    sources: list(ref("ProviderSource"))}, ["months", "skills"])
};
const param = (name, schema, example, description) => ({name, in: "query", schema, example, description});
const locationFilters = [
  param("country", {type: "string", pattern: "^[a-zA-Z]{2}$"}, "VN", "Two-letter country code."),
  param("vertical", vertical, "kitesurfing", "Reviewed activity."),
  param("q", {type: "string", maxLength: 100}, "Mỹ Hòa", "Town or area substring, case and accents ignored.")
];
const locality = param("locality", id, "1e47466d-b38f-4b5a-b474-3449a07643f9", "Locality ID from /v1/localities.");
const response = (description, schema) => ({description, content: {"application/json": {schema}}});
const failure = message => response(message, ref("Error"));
function read(operationId, summary, parameters, schema) {
  return {get: {
    operationId, summary, parameters,
    responses: {
      200: response("Matching reviewed records. Empty arrays indicate no matching approved results.", schema),
      400: failure("Unknown, repeated or malformed query filter."),
      405: failure("Unsupported HTTP method."),
      502: failure("Discovery data could not be read.")
    }
  }};
}
const results = name => object({results: array(ref(name))});
export const discoveryContract = {
  openapi: "3.1.0",
  info: {
    title: "CIV.FM discovery", version: "1.0.0",
    description: "Development preview. Anonymous reads only. Filters combine with AND and cannot repeat. " +
      "Town coordinates never identify launches. Seasonal coverage cannot establish availability. " +
      "Preserve field attribution and review dates. Unknown optional fields are omitted."
  },
  servers: [{url: "/", description: "Origin of the discovery Worker"}],
  security: [],
  paths: {
    "/v1/localities": read("searchLocalities", "Find towns and their destination coverage", locationFilters,
      object({type: values("FeatureCollection"), features: array(ref("Locality"))})),
    "/v1/spots": read("searchSpots", "Find riding areas without launch coordinates", locationFilters, results("Spot")),
    "/v1/schools": read("searchSchools", "Find reviewed schools", [locality], results("School")),
    "/v1/experiences": read("searchExperiences", "Filter experiences by provider, month and skill", [
      locality, {name: "school", in: "query", schema: id, description: "School ID from /v1/schools."},
      param("month", month, 2, "Seasonal month, decimal without leading zero."),
      param("skill", skill, "beginner", "Required skill level.")
    ], results("Experience"))
  },
  components: {schemas}
};
