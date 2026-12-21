import {mkdirSync, writeFileSync} from "node:fs";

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

export const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function metadata(path, title, description) {
  const url = "https://civ.fm/discover/" + path;
  return `<meta name="robots" content="noindex,follow">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${url}">`;
}

// Great-circle distance between locality centers, rounded to whole km.
function distance([x,y], [u,v]) {
  const rad = Math.PI / 180;
  const a = Math.sin((v-y)*rad/2)**2 +
    Math.cos(y*rad)*Math.cos(v*rad)*Math.sin((u-x)*rad/2)**2;
  return Math.round(12742 * Math.asin(Math.min(1, Math.sqrt(a))));
}

export function buildTown(point, points, figure, spots) {
  const {id, geometry, properties: p} = point;
  const [longitude,latitude] = geometry.coordinates;
  const name = escape(p.name);
  const path = route(id);
  const url = "https://civ.fm/discover/" + path;
  const schema = {
    "@context": "https://schema.org", "@type": "Place", "@id": url + "#town",
    name: p.name, url, sameAs: p.sourceUrl,
    geo: {"@type": "GeoCoordinates", latitude, longitude},
    address: {"@type": "PostalAddress", addressCountry: p.country}
  };
  const nearby = points.filter(other => other.id !== id).map(other => {
    const km = distance(geometry.coordinates, other.geometry.coordinates);
    return `<li><a href="../../${route(other.id)}">${escape(other.properties.name)}</a> · about ${km} km straight-line distance</li>`;
  });
  const activities = p.activities.map(a => {
    const spot = spots.find(s => s.localityId === id && s.name === a.area);
    const sources = a.sources.map(source =>
      `<a href="${escape(source.url)}">${escape(source.label)}</a>`).join(" · ");
    return `<section class="activity">
<h2>Kitesurfing · ${escape(a.area)}</h2>
<p>${escape(a.summary)}</p>
${spot ? `<p><a href="../../spots/${spot.slug}/">Plan a visit to ${escape(spot.name)} →</a></p>` : ""}
<small>Reviewed <time>${a.reviewed}</time> · ${sources}</small>
</section>`;
  });
  const folder = new URL(path, import.meta.url);
  mkdirSync(folder, {recursive:true});
  writeFileSync(new URL("index.html", folder), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${metadata(path, p.name + ", Vietnam · CIV.FM", "Locate " + p.name + " on Vietnam’s southeast coast. See the town center, time zone and distances to other towns in the atlas.")}
<link rel="stylesheet" href="../../atlas.css">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
<script defer src="../../events.js"></script>
</head>
<body data-town="${id}">
<header><a href="../../../">CIV.FM</a><span>Discover Earth &nbsp; / &nbsp; Preview</span></header>
<main>
<section>
<nav aria-label="Breadcrumb"><a href="../../">Vietnam</a> / ${name}</nav>
<h1>${name}</h1>
${activities.join("\n")}
<p>The pin marks the town center. Launch sites and schools are still under review.</p>
<dl>
<dt>Town center</dt><dd class="coords">${latitude}° N &nbsp; ${longitude}° E</dd>
<dt>Time zone</dt><dd>${escape(p.timezone)}</dd>
</dl>
<a class="globe" href="../../../?locality=${id}">Open ${name} on the globe ↗</a>
<h2>Elsewhere in Vietnam</h2>
<ul>${nearby.join("\n")}</ul>
<small>Geography reviewed <time>${p.reviewed}</time> · <a href="${p.sourceUrl}">GeoNames</a></small>
</section>
${figure}
</main>
</body>
</html>
`);
}
