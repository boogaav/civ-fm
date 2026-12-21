import {compileCatalog} from "../api/worker/src/catalog.js";
import {escape, metadata, route} from "./town.mjs";

const path = row => (row.kind === "school" ? "schools/" : "experiences/") + row.slug + "/";
const months = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

function render(row, related) {
  const school = row.kind === "school";
  const name = escape(row.name);
  const url = "https://civ.fm/discover/" + path(row);
  const label = school ? "Kitesurfing school" : "Kitesurfing experience";
  const description = label + " in " + row.locality + " · " + row.name;
  const schema = {
    "@context": "https://schema.org", "@type": school ? "Organization" : "Service",
    name: row.name, url, areaServed: row.locality
  };
  if (!school) schema.provider = {"@type": "Organization", name: related[0].name,
    url: "https://civ.fm/discover/" + path(related[0])};
  const links = related.map(item =>
    `<li><a href="../../${path(item)}">${escape(item.name)}</a></li>`).join("\n");
  const evidence = row.sources.map(s =>
    `<a href="${escape(s.url)}">${escape(s.label)}</a>`).join(" · ");
  const facts = school ? "" : `<dl>
<dt>Seasonal months</dt><dd>${row.months?.map(n => months[n - 1]).join(", ") ?? "Unknown"}</dd>
<dt>Skill levels</dt><dd>${row.skills?.join(", ") ?? "Unknown"}</dd>
</dl>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${metadata(path(row), row.name + " · " + row.locality + " | CIV.FM", description)}
<link rel="stylesheet" href="../../atlas.css">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
</head>
<body>
<header><a href="../../../">CIV.FM</a><span>Discover Earth / Preview</span></header>
<main>
<section>
<nav aria-label="Breadcrumb"><a href="../../">Vietnam</a> / <a href="../../${route(row.localityId)}">${escape(row.locality)}</a></nav>
<p class="kicker">${label}</p>
<h1>${name}</h1>
${facts}
<p>Price and availability are unconfirmed.</p>
</section>
<section class="notes">
<h2>${school ? "Experiences" : "School"}</h2>
${links ? `<ul>${links}</ul>` : "<p>No reviewed experiences yet.</p>"}
<h2>Sources</h2><p>${evidence}</p>
<small>Reviewed <time>${row.reviewed}</time> by CIV.FM</small>
</section>
</main>
</body>
</html>
`;
}

// Render in memory until a release process can remove expired static pages.
export function catalogPages(rows, today) {
  const {schools, experiences} = compileCatalog(rows, today);
  const pages = new Map();
  for (const school of schools) {
    const lessons = experiences.filter(item => item.schoolId === school.id);
    pages.set(path(school), render(school, lessons));
    for (const lesson of lessons) pages.set(path(lesson), render(lesson, [school]));
  }
  return pages;
}
