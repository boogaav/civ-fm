import {readFileSync, writeFileSync} from "node:fs";
import {localities} from "../api/worker/src/localities.js";

const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const points = localities.features.filter(f => f.properties.country === "VN")
  .sort((a,b) => b.geometry.coordinates[1] - a.geometry.coordinates[1]);
const borders = JSON.parse(readFileSync(new URL("../vendor/countries.geo.json", import.meta.url)));
const outline = borders.features.find(f => f.id === "VNM").geometry.coordinates[0];
const project = ([lon, lat]) => [Math.round((lon-106.9)*150), Math.round((12.5-lat)*153)];
const rows = [], pins = [];
for (const {id, geometry, properties: p} of points) {
  const [lon,lat] = geometry.coordinates;
  const [x,y] = project(geometry.coordinates);
  if (x < 100 || x > 455 || y < 32 || y > 352)
    throw new Error("Expand the regional map before adding " + id);
  const name = escape(p.name);
  const href = "../?locality=" + id;
  rows.push(`<li data-id="${id}">
    <a class="place" href="${href}"><strong>${name}</strong><span>Open globe ↗</span></a>
    <div class="coords">${lat}° N &nbsp; ${lon}° E</div>
    <small>Reviewed <time>${p.reviewed}</time> · <a href="${p.sourceUrl}">GeoNames</a></small>
  </li>`);
  pins.push(`<a href="${href}" data-pin="${id}" aria-label="Open ${name} on the globe" transform="translate(${x} ${y})">
    <circle r="26" opacity=".16"/><circle r="10" stroke="#052f3a" stroke-width="3"/>
    <text x="-18" y="6" text-anchor="end">${name}</text>
  </a>`);
}

writeFileSync(new URL("index.html", import.meta.url), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,follow">
<title>Vietnam · Kitesurfing atlas preview | CIV.FM</title>
<link rel="stylesheet" href="atlas.css">
<script defer src="atlas.js"></script>
</head>
<body>
<header><a href="../">CIV.FM</a><span>Discover Earth &nbsp; / &nbsp; Preview</span></header>
<main>
<section>
<p class="kicker">Kitesurfing &nbsp; / &nbsp; Southeast Asia</p>
<h1>Vietnam</h1>
<p>Explore two coastal towns on the globe. Pins mark town centers. Kite launches and schools are still under review.</p>
<label hidden>Find a town<input type="search" placeholder="Search by name" maxlength="100"></label>
<ul>
${rows.join("\n")}
</ul>
<p role="status"></p>
</section>
<figure>
<svg viewBox="0 0 480 384" aria-label="Southeast coast of Vietnam, north up" role="group">
  <defs><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
    <path d="M48 0H0V48" stroke="#78c7df" opacity=".24" fill="none"/>
  </pattern></defs>
  <path d="M${outline.map(project).join("L")}Z" fill="#174b48" stroke="#6eaca2" stroke-width="2"/>
  <rect width="100%" height="100%" fill="url(#grid)"/>
  <text x="434" y="40" fill="#ade5e7">↑ N</text>
  ${pins.join("\n  ")}
</svg>
<figcaption>Approximate coastline · Town centers © <a href="https://www.geonames.org/export/">GeoNames (CC BY)</a></figcaption>
</figure>
</main>
</body>
</html>
`);
