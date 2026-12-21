import {localities} from "../api/worker/src/localities.js";
import {spots} from "../api/worker/src/spots.js";

// Routes are explicit so a label correction never changes a URL.
const slugs = new Map([
  ["1e47466d-b38f-4b5a-b474-3449a07643f9", "phan-rang"],
  ["b75f3df5-7109-4b2f-9ffb-687691edec45", "mui-ne"]
]);
export function route(id) {
  const slug = slugs.get(id);
  if (!slug) throw new Error("Assign a reviewed town route for " + id);
  return "vietnam/" + slug + "/";
}

// Only public-safe pages can enter the preview set. Indexing is an explicit
// second decision. Bind it to the reviewed entity and route, never a slug alone.
export function indexPolicy(previews, approvals) {
  const paths = new Map(), ids = new Set(), indexed = new Set();
  for (const {id, path} of previews) {
    if (typeof path !== "string" || !/^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*$/.test(path) ||
        typeof id !== "string" || !id || ids.has(id) || paths.has(path))
      throw new Error("Invalid or duplicate discovery page");
    ids.add(id);
    paths.set(path, id);
  }
  for (const {id, path} of approvals) {
    if (!paths.has(path) || paths.get(path) !== id || indexed.has(path))
      throw new Error("Stale or duplicate indexing approval for " + path);
    indexed.add(path);
  }
  return {
    routes: [...paths.keys()],
    robots: path => indexed.has(path) ? "index,follow" : "noindex,follow",
    sitemap(base) {
      if (base.some(path => path === "discover" || path.startsWith("discover/")))
        throw new Error("Discovery entries must come from indexing approvals");
      return [...base, ...[...indexed].sort().map(path => "discover/" + path)];
    }
  };
}

const previews = [
  {id: "directory-vietnam", path: ""},
  ...localities.features.filter(f => f.properties.country === "VN")
    .map(f => ({id: f.id, path: route(f.id)})),
  ...spots.map(s => ({id: s.id, path: "spots/" + s.slug + "/"}))
];

// No indexing release has been approved. Catalog templates remain in memory.
export const policy = indexPolicy(previews, []);
