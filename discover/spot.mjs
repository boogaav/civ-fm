import {mkdirSync, writeFileSync} from "node:fs";
import {escape, metadata, route} from "./town.mjs";

const prompts = {
  "my-hoa-lagoon": [
    "Is the meeting point in Phan Rang or beside the lagoon?",
    "Does the lesson include transport from town?",
    "Which entrance should I use to reach the meeting point?"
  ],
  "mui-ne-beach": [
    "Which landmark identifies the meeting point along the beach?",
    "Where should I collect equipment before meeting the instructor?",
    "Who will confirm the location if the meeting point changes?"
  ]
};

export function buildSpot(spot, spots) {
  const path = "spots/" + spot.slug + "/";
  const url = "https://civ.fm/discover/" + path;
  const name = escape(spot.name);
  const town = escape(spot.locality);
  const townHref = "../../" + route(spot.localityId);
  const schema = {
    "@context": "https://schema.org", "@type": "Place", "@id": url + "#area",
    name: spot.name, url, description: spot.summary
  };
  const folder = new URL(path, import.meta.url);
  mkdirSync(folder, {recursive: true});
  writeFileSync(new URL("index.html", folder), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${metadata(path, spot.name + " kitesurfing area · CIV.FM", spot.summary)}
<link rel="stylesheet" href="../../atlas.css">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
<script defer src="../../events.js"></script>
</head>
<body data-spot="${spot.id}">
<header><a href="../../../">CIV.FM</a><span>Discover Earth &nbsp; / &nbsp; Preview</span></header>
<nav aria-label="Breadcrumb"><a href="../../">Vietnam</a> / <a href="${townHref}">${town}</a> / ${name}</nav>
<main>
<section>
<p class="kicker">Kitesurfing area</p>
<h1>${name}</h1>
<p>${escape(spot.summary)}</p>
<p>Launch coordinates and current access are unverified. The globe shows the center of ${town}.</p>
<a class="globe" href="../../../?locality=${spot.localityId}">View ${town} on the globe ↗</a>
</section>
<section class="notes">
<h2>Before arranging a lesson</h2>
<ul>${prompts[spot.slug].map(q => `<li>${escape(q)}</li>`).join("\n")}</ul>
<h2>Area sources</h2>
<p>${spot.sources.map(s => `<a href="${escape(s.url)}">${escape(s.label)}</a>`).join(" · ")}</p>
<small>Reviewed <time>${spot.reviewed}</time> by CIV.FM</small>
</section>
</main>
<footer>Explore another area · ${spots.filter(s => s.id !== spot.id)
    .map(s => `<a href="../${s.slug}/">${escape(s.name)}</a>`).join(" · ")}</footer>
<script src="/contact.js" defer></script>
</body>
</html>
`);
}
