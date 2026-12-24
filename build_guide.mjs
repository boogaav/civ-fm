// Builds the plain-HTML field guide (guide/index.html), llms.txt, sitemap.xml
// and robots.txt from explain.js, so the map readers and AI crawlers see always
// matches the dial. Run after changing channels or explanations:
//   node build_guide.mjs
import fs from "node:fs";
import {policy} from "./discover/index-policy.mjs";

const src = fs.readFileSync("explain.js", "utf8");
const EXPLAIN = new Function(src.slice(0, src.indexOf("\n};", src.indexOf("const EXPLAIN")) + 3) + ";return EXPLAIN")();
const SITE = "https://civ.fm";
// api/v1/taxonomy.json is the one list of categories; hubs, llms.txt, sitemaps and the API all read it.
// Only subcategories whose page has been built are linked.
const LIVE = JSON.parse(fs.readFileSync("api/v1/taxonomy.json", "utf8")).categories
  .map((c) => ({ ...c, subcategories: c.subcategories.filter((x) => fs.existsSync(x.path.slice(1) + "index.html")) })).filter((c) => c.subcategories.length);

// The seven layers in the order an outsider would learn them: each one rests on
// the one before. `why` is that dependency, said once.
const LAYERS = [
  ["earth", "Earth", "88.0", "The planet", "Everything else stands on this: air to breathe, ground that holds, water to drink.",
    "Can I breathe, is the ground safe, can I drink?", { air: "Air", ground: "Ground", water: "Water", risk: "Risk" },
    [["relief/", "Relief", "The shape of the land and where rivers flood."], ["plan/", "Survival plan", "Your country's threats, ranked, and what to do before, during and after each."]]],
  ["body", "Body", "91.0", "The species", "On that planet live eight billion bodies. How long they last, who heals them, what they put into themselves.",
    "Will this place keep me healthy, and what may I legally consume?",
    { life: "Life", care: "Care", cannabis: "Cannabis", alcohol: "Alcohol", tobacco: "Tobacco", psychedelics: "Psychedelics" }, []],
  ["home", "Home", "93.0", "The settlement", "Bodies cluster into places. A country average hides the region a person actually lives in.",
    "What is it like where you actually live, not the country average?",
    { living: "Living", health: "Health", school: "School", income: "Income", internet: "Internet", lights: "Lights" }, []],
  ["money", "Money", "98.0", "The exchange", "Settled people trade. Money is how they keep score of work, debt and value.",
    "What does a life cost here, and what is my money worth?",
    { gdp: "GDP", inflation: "Inflation", gold: "Gold", debt: "Debt", markets: "Markets", income: "Income tax", corporate: "Corporate tax" }, []],
  ["state", "State", "100.5", "The rules", "Trade needs rules, so people agree on states: who governs, who votes, who may cross a border, who pays.",
    "Who governs here, by what rules, and when do people vote?",
    { system: "System", vote: "Vote", parties: "Parties", power: "Power", tax: "Tax", passport: "Passport", citizenship: "Citizenship", immigration: "Immigration" },
    [["civic/", "Civic", "Every national constitution: read, compare, find a country's constitutional brother."],
     ["civic/atlas/", "Constitution Atlas", "What the world's constitutions agree on and where they split."],
     ["card/", "Country card", "Any country in one shareable image."],
     ["passport/", "Two passports", "Pick yours and your partner's: where you can both travel without a visa."],
     ["gov/", "Government and budget", "For every country: today's leaders and cabinet, how the state is built, where its money comes from and goes. Ukraine in full depth: each ministry's budget and programmes, city and regional budgets."]]],
  ["mind", "Mind", "103.0", "The meaning", "Above the rules sit beliefs: what people worship, read, listen to and talk about.",
    "What do people here believe, read and listen to, right now?", { faith: "Faith", reading: "Reading", radio: "Radio", signal: "Signal" }, []],
  ["future", "Future", "106.5", "The trajectory", "All of it is moving. The last layer asks where a place is heading this century.",
    "What will this place become in the worst-case century?", { outlook: "Outlook", zone: "Climate zone", crops: "Crops", warming: "Warming" }, []],
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
for (const [ch, , , , , , subs] of LAYERS)
  for (const k of [ch, ...Object.keys(subs).map((s) => `${ch}/${s}`)])
    if (!EXPLAIN[k]) throw new Error(`explain.js has no entry for ${k}`); // keep the guide in step with the dial

/* ---------- guide/index.html ---------- */
const layerHtml = LAYERS.map(([ch, name, num, kind, why, q, subs, rooms], i) => `
<section id="${ch}">
  <p class="kicker">Layer ${i + 1} · ${num} FM · ${kind}</p>
  <h2>${name}</h2>
  <p class="why">${esc(why)}</p>
  <p class="q">“${esc(q)}”</p>
  <dl>${Object.entries(subs).map(([id, label]) => `
    <dt><a href="../?ch=${ch}&amp;sub=${id}">${label}</a></dt>
    <dd>${esc(EXPLAIN[`${ch}/${id}`].what)}<span class="src">Source: ${esc(EXPLAIN[`${ch}/${id}`].src)}</span></dd>`).join("")}
  </dl>${rooms.length ? `
  <p class="rooms">${rooms.map(([href, label, d]) => `<a href="../${href}"><b>${label} ↗</b> ${esc(d)}</a>`).join("")}</p>` : ""}
</section>`).join("");

const title = "How the human world works — CIV FM field guide";
const desc = "A field guide to the human world in seven layers: the planet, the species, the settlement, the exchange, the rules, the meaning and the trajectory. Every number on CIV FM is sourced.";
const ld = {
  "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc, url: `${SITE}/guide/`,
  isPartOf: { "@type": "WebSite", name: "CIV FM", url: SITE },
  hasPart: LAYERS.map(([ch, name, , kind, why]) => ({ "@type": "WebPageElement", name: `${name}: ${kind}`, description: why, url: `${SITE}/guide/#${ch}` })),
};

fs.mkdirSync("guide", { recursive: true });
fs.writeFileSync("guide/index.html", `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/guide/">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/guide/">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='34' fill='none' stroke='%230d0d0d' stroke-width='8'/><circle cx='50' cy='50' r='8' fill='%230d0d0d'/></svg>">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
:root { --bg:#fff; --surface:#f7f7f8; --ink:#0d0d0d; --body:#353740; --muted:#6e6e80; --rule:#ececf1;
  --sans:"Inter",-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",sans-serif; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:var(--sans); font-size:16px; line-height:1.6; -webkit-font-smoothing:antialiased; }
a { color:inherit; text-decoration:none; }
.bar { display:flex; justify-content:space-between; align-items:center; max-width:880px; margin:0 auto; padding:20px 16px; }
.bar b { font-weight:600; } .bar nav { display:flex; gap:22px; font-size:14px; color:var(--muted); } .bar nav a:hover { color:var(--ink); }
main { max-width:880px; margin:0 auto; padding:24px 16px 80px; }
h1 { font-size:clamp(34px,6vw,52px); line-height:1.08; letter-spacing:-.03em; font-weight:600; margin:24px 0 16px; }
.lede { font-size:19px; color:var(--body); max-width:640px; margin:0 0 28px; }
ol.stack { list-style:none; padding:0; margin:0 0 56px; border-top:1px solid var(--rule); }
ol.stack li { border-bottom:1px solid var(--rule); } ol.stack a { display:grid; grid-template-columns:36px 110px 1fr; gap:12px; padding:12px 0; color:var(--body); }
ol.stack a:hover { background:var(--surface); } ol.stack span { color:var(--muted); } ol.stack b { color:var(--ink); font-weight:600; }
section { padding:40px 0; border-top:1px solid var(--rule); }
.kicker { font-size:13px; color:var(--muted); margin:0; letter-spacing:.02em; }
h2 { font-size:30px; letter-spacing:-.02em; font-weight:600; margin:4px 0 8px; }
.why { font-size:18px; color:var(--body); margin:0 0 6px; max-width:680px; } .q { color:var(--muted); font-style:italic; margin:0 0 20px; }
dl { margin:0; display:grid; grid-template-columns:150px 1fr; gap:14px 20px; }
dt a { font-weight:600; border-bottom:1px solid var(--rule); } dt a:hover { border-color:var(--ink); }
dd { margin:0; color:var(--body); } .src { display:block; font-size:13px; color:var(--muted); margin-top:2px; }
.rooms { display:grid; gap:8px; margin:22px 0 0; } .rooms a { display:block; padding:12px 14px; background:var(--surface); border-radius:10px; color:var(--body); }
.rooms a:hover { background:var(--rule); } .rooms b { color:var(--ink); font-weight:600; margin-right:6px; }
footer { max-width:880px; margin:0 auto; padding:24px 16px 48px; color:var(--muted); font-size:14px; border-top:1px solid var(--rule); }
@media (max-width:600px) { dl { grid-template-columns:1fr; gap:2px; } dd { margin-bottom:12px; } ol.stack a { grid-template-columns:28px 80px 1fr; } }
</style>
</head>
<body>
<header class="bar"><a href="../"><b>CIV FM</b></a><nav><a href="../">Globe</a><a href="../civic/">Civic</a><a href="../about/">About</a></nav></header>
<main>
<h1>How the human world works.</h1>
<p class="lede">If you arrived from outside, an alien or a new mind, this is the order to learn us in. Seven layers, each resting on the one below. Every layer is a station on the CIV FM dial, and every number has a source.</p>
<ol class="stack">${LAYERS.map(([ch, name, , kind, , q], i) => `
  <li><a href="#${ch}"><span>${i + 1}</span><b>${name}</b>${kind}. ${esc(q)}</a></li>`).join("")}
</ol>
${layerHtml}
</main>
<footer>Built from the same explanations the globe shows on hover. Open data, sources named at every line. <a href="../llms.txt">llms.txt</a> · <a href="https://civfm-api.boogaav.workers.dev/">Free JSON API</a> · MCP server for AI assistants: <code>https://civfm-api.boogaav.workers.dev/mcp</code></footer>
<script src="https://booga-sdk.boogaav.workers.dev/v1.js" data-app="civfm" defer></script>
<script src="../track.js" defer></script>
</body>
</html>
`);

/* ---------- llms.txt ---------- */
fs.writeFileSync("llms.txt", `# CIV FM

> CIV FM (civ.fm) is a free, open-data globe that explains how the human world works, country by country, in seven layers: Earth (the planet), Body (the species), Home (the settlement), Money (the exchange), State (the rules), Mind (the meaning) and Future (the trajectory). Every figure names its source: World Bank, WHO, Open-Meteo, USGS, NASA, Global Data Lab, Constitute Project, Wikidata, CIA World Factbook and others.

Deep links open any layer for any country: ${SITE}/?ch=<layer>&sub=<section>&c=<ISO3>, for example ${SITE}/?ch=state&sub=tax&c=DEU.

## Guide

- [How the human world works](${SITE}/guide/): the seven layers, every section, what it measures and where the data comes from

## Layers
${LAYERS.map(([ch, name, , kind, why, q, subs]) => `
### ${name}: ${kind}

${why} Question it answers: "${q}"

${Object.entries(subs).map(([id, label]) => `- [${label}](${SITE}/?ch=${ch}&sub=${id}): ${EXPLAIN[`${ch}/${id}`].what} Source: ${EXPLAIN[`${ch}/${id}`].src}`).join("\n")}`).join("\n")}

## Tools

${LIVE.flatMap((c) => c.subcategories.map((x) => "- [" + c.name + " › " + x.name + "](" + SITE + x.path + "): " + x.about + (x.kind === "events" ? " One page per event with dates (confirmed or estimated), place and travel context." : "") + " Data at " + SITE + x.data)).join("\n")}

${LAYERS.flatMap(([, , , , , , , rooms]) => rooms).map(([href, label, d]) => `- [${label}](${SITE}/${href}): ${d}`).join("\n")}
- [About](${SITE}/about/): who builds CIV FM

## Calendars

- [Events by month](${SITE}/events/2027/july/): everything on worldwide in a given month of 2027, one page per month at ${SITE}/events/2027/{month}/
- [Events by country](${SITE}/events/in/japan/): every listed event in a country, at ${SITE}/events/in/{country}/
- [All categories](${SITE}/events/): the index of every category, month and country page

## API and MCP

Free, no key. Every answer names its sources and links back to the globe.

- [API index](https://civfm-api.boogaav.workers.dev/): endpoints and examples
- [Country profile](https://civfm-api.boogaav.workers.dev/v1/country/Ukraine): government, constitution, parties, power, taxes, indicators, trade and migration links
- [Rank countries](https://civfm-api.boogaav.workers.dev/v1/rank?indicator=life_expectancy&region=Europe): by any of 19 named indicators or a World Bank code
- [Compare](https://civfm-api.boogaav.workers.dev/v1/compare?c=DEU,FRA,POL): two to six countries side by side
- [Constitution search](https://civfm-api.boogaav.workers.dev/v1/constitution/USA?q=freedom%20of%20speech): matching clauses with article headings
- [Constitutional topic](https://civfm-api.boogaav.workers.dev/v1/topic?q=right%20to%20health%20care): which constitutions cover it
- MCP (Model Context Protocol, Streamable HTTP): https://civfm-api.boogaav.workers.dev/mcp with tools get_country_profile, rank_countries, compare_countries, get_links, search_constitution, constitutions_with_topic, list_festivals, get_festival, list_categories, search_events, get_occurrence, get_coverage, get_changes

## Optional

- [Constitution comparison](${SITE}/civic/compare/): what the world's constitutions share, topic by topic
- [Constitution reader](${SITE}/civic/constitution/?c=USA): any national constitution, full text, by ISO3 code
`);

/* ---------- category hubs: /music/, /sport/ ---------- */
// the data date, not the clock, so a rebuild without new data changes nothing
const TODAY = JSON.parse(fs.readFileSync("api/v1/occurrences.json", "utf8")).retrieved;
const upcoming = (x) => {
  if (x.kind !== "events") return "";
  const rows = JSON.parse(fs.readFileSync(x.data.slice(1), "utf8")).filter((e) => e.end >= TODAY);
  return "<h2><a href=\"" + x.path + "\">" + x.title + "</a></h2><p>" + rows.length + " " + x.plural + " listed, " + rows.filter((e) => e.confirmed).length + " with confirmed dates. Next up:</p><ul>"
    + rows.slice(0, 6).map((e) => "<li><a href=\"" + x.path + e.slug + "/\">" + e.name + "</a> · " + e.when + " · " + e.city + ", " + e.country + "</li>").join("") + "</ul>";
};
for (const c of LIVE) {
  const url = SITE + c.path;
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: c.name + " on CIV FM", url, hasPart: c.subcategories.map((s) => ({ "@type": "WebPage", name: s.name, url: SITE + s.path })) };
  fs.writeFileSync(c.path.slice(1) + "index.html", [
    '<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>" + c.name + " events around the world in 2027 · CIV FM</title>",
    '<meta name="description" content="' + (c.about + " " + c.subcategories.map((s) => s.name).join(", ") + " around the world in 2027, each on a globe and a timeline with sourced dates.").slice(0, 290) + '">',
    '<link rel="canonical" href="' + url + '">', '<meta property="og:title" content="' + c.name + ' · CIV FM">', '<meta property="og:url" content="' + url + '">',
    '<script type="application/ld+json">' + JSON.stringify(ld) + "</script>",
    "<style>body{margin:0 auto;max-width:820px;padding:28px 20px 60px;font:17px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;background:#fff}nav a{margin-right:14px}a{color:#0a58ca}h1{font-size:34px;margin:18px 0 4px}.lead{color:#556;margin:0 0 24px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}.card{display:block;border:1px solid #e6e6ea;border-radius:10px;padding:16px 18px;text-decoration:none;color:#111}.card:hover,.card:focus-visible{border-color:#111}h2{font-size:20px;margin:30px 0 4px}h2 a{color:#111}ul{padding-left:20px}li{margin:3px 0}.card b{font-size:20px}.card span{display:block;color:#556;font-size:15px;margin-top:4px}footer{margin-top:34px;color:#556;font-size:14px}</style>",
    "</head>", "<body>",
    '<nav><a href="/"><b>CIV FM</b></a>' + LIVE.map((x) => '<a href="' + x.path + '">' + x.name + "</a>").join("") + "</nav>",
    "<h1>" + c.name + "</h1>", '<p class="lead">' + c.about + "</p>",
    '<div class="cards">' + c.subcategories.map((s) => '<a class="card" href="' + s.path + '"><b>' + s.name + "</b><span>" + s.about + "</span></a>").join("") + "</div>",
    ...c.subcategories.map(upcoming),
    '<footer>More sections are on the way. The same list as data: <a href="/api/v1/taxonomy.json">taxonomy.json</a> · <a href="/">CIV FM globe</a></footer>',
    '<script src="/track.js" defer></script>', "</body>", "</html>", ""].join("\n"));
}

/* ---------- /events/: every category and subcategory on one page ---------- */
fs.mkdirSync("events", { recursive: true });
fs.writeFileSync("events/index.html", [
  '<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">',
  "<title>World events calendar by category · CIV FM</title>",
  '<meta name="description" content="A world events calendar for 2027: music festivals, motorsport, marathons, carnivals, film and fashion weeks, tech conferences and more. Each on a globe and a timeline, with sourced dates.">',
  '<script type="application/ld+json">' + JSON.stringify({ "@context": "https://schema.org", "@type": "CollectionPage", name: "World events calendar", url: SITE + "/events/", hasPart: LIVE.flatMap((c) => c.subcategories.map((x) => ({ "@type": "WebPage", name: x.title || x.name, url: SITE + x.path }))) }) + "</script>",
  '<link rel="canonical" href="' + SITE + '/events/">',
  "<style>body{margin:0 auto;max-width:980px;padding:28px 20px 60px;font:17px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;background:#fff}a{color:#0a58ca}h1{font-size:34px;margin:18px 0 4px}h2{font-size:20px;margin:28px 0 10px}h2 a{color:#111;text-decoration:none}.lead{color:#556;margin:0 0 8px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.card{display:block;border:1px solid #e6e6ea;border-radius:10px;padding:14px 16px;text-decoration:none;color:#111}.card:hover,.card:focus-visible{border-color:#111}.card b{font-size:18px}.card span{display:block;color:#556;font-size:14px;margin-top:4px}footer{margin-top:34px;color:#556;font-size:14px}</style>",
  "</head>", "<body>", '<nav><a href="/"><b>CIV FM</b></a> · <a href="/calendar/">My calendar</a></nav>',
  "<h1>What is happening on Earth</h1>", '<p class="lead">Pick a kind of event. Each opens on a globe with a timeline, and every date links to its source.</p>',
  ...LIVE.map((c) => '<h2><a href="' + c.path + '">' + c.name + '</a></h2><div class="cards">' + c.subcategories.map((x) => '<a class="card" href="' + x.path + '"><b>' + (x.emoji ? x.emoji + " " : "") + x.name + "</b><span>" + x.about + "</span></a>").join("") + "</div>"),
  ...(fs.existsSync("events/calendars.json") ? ((k) => ['<h2>By month</h2><p>' + k.months.map((p) => '<a href="' + p + '">' + p.split("/")[3][0].toUpperCase() + p.split("/")[3].slice(1) + " 2027</a>").join(" · ") + "</p>",
    '<h2>By country</h2><p>' + k.countries.map(([n, p]) => '<a href="' + p + '">' + n + "</a>").join(" · ") + "</p>"])(JSON.parse(fs.readFileSync("events/calendars.json", "utf8"))) : []),
  '<footer>The same list as data: <a href="/api/v1/taxonomy.json">taxonomy.json</a> · <a href="https://civfm-api.boogaav.workers.dev/">API and MCP</a> · <a href="/embed/">Embed a calendar</a> · <a href="/">CIV FM globe</a></footer>',
  '<script src="/track.js" defer></script>', "</body>", "</html>", ""].join("\n"));

/* ---------- sitemap.xml + robots.txt ---------- */
const pages = ["", "guide/", "civic/", "civic/atlas/", "civic/compare/", "civic/constitution/", "card/", "passport/", "relief/", "plan/", "gov/", "events/", ...LIVE.flatMap((c) => [c.path.slice(1), ...c.subcategories.filter((x) => x.kind !== "events").map((x) => x.path.slice(1))]), "about/"];
fs.writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${policy.sitemap(pages).map((p) => `  <url><loc>${SITE}/${p}</loc></url>`).join("\n")}
</urlset>
`);
// shortcut: blanket allow, AI crawlers included on purpose (we want to be cited); /projects/ stays out
fs.writeFileSync("robots.txt", `User-agent: *
Allow: /
Disallow: /projects/

Sitemap: ${SITE}/sitemap.xml
${LIVE.flatMap((c) => c.subcategories.filter((x) => x.kind === "events").map((x) => "Sitemap: " + SITE + x.path + "sitemap.xml")).join("\n")}
Sitemap: ${SITE}/events/sitemap.xml
`);
console.log("guide/index.html, llms.txt, sitemap.xml, robots.txt");
