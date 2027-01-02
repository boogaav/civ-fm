// Builds the home page, /world/ (the field guide), /tools/, /events/, the category hubs, /calendar/, llms.txt, sitemap.xml
// and robots.txt from explain.js, so the map readers and AI crawlers see always
// matches the dial. Run after changing channels or explanations:
//   node build_guide.mjs
import fs from "node:fs";
import {policy} from "./discover/index-policy.mjs";
import {buildTools, slug} from "./build_tools.mjs";
import {build2027} from "./build_2027.mjs";

const src = fs.readFileSync("explain.js", "utf8");
const EXPLAIN = new Function(src.slice(0, src.indexOf("\n};", src.indexOf("const EXPLAIN")) + 3) + ";return EXPLAIN")();
const SITE = "https://civ.fm";
// api/v1/taxonomy.json is the one list of categories; hubs, llms.txt, sitemaps and the API all read it.
// Only subcategories whose page has been built are linked.
const PLACES = JSON.parse(fs.readFileSync("places.json", "utf8")); // countries with their own section: /vietnam/
const TRADITION = new Set(PLACES.topics.filter((t) => t.to === "celebrations/traditions").map((t) => t.id));
const LIVE = JSON.parse(fs.readFileSync("api/v1/taxonomy.json", "utf8")).categories
  .map((c) => ({ ...c, subcategories: c.subcategories.filter((x) => fs.existsSync(x.path.slice(1) + "index.html")) })).filter((c) => c.subcategories.length);

// The seven layers in the order an outsider would learn them: each one rests on
// the one before. `why` is that dependency, said once.
const LAYERS = [
  ["earth", "Earth", "88.0", "The planet", "Everything else stands on this: air to breathe, ground that holds, water to drink.",
    "Can I breathe, is the ground safe, can I drink?", { air: "Air", ground: "Ground", water: "Water", risk: "Risk" },
    [["country/", "Country briefs", "One page per country for travellers: entry, safety, laws, money, who is in charge and what is on."],
     ["plan/", "Stay safe", "Emergency numbers, a country's threats, ranked, and what to do before, during and after each."]]],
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
    [["civic/", "Constitutions", "Every national constitution: read, compare, find a country's constitutional brother."],
     ["civic/atlas/", "Constitution Atlas", "What the world's constitutions agree on and where they split."],
     ["immigration/", "Moving abroad", "The legal ways to live in each country, linked to the government pages."],
     ["passport/", "Two passports", "Pick yours and your partner's: where you can both travel without a visa."],
     ["gov/", "Who governs", "For every country: today's leaders and cabinet, how the state is built, where its money comes from and goes. Ukraine in full depth: each ministry's budget and programmes, city and regional budgets."]]],
  ["mind", "Mind", "103.0", "The meaning", "Above the rules sit beliefs: what people worship, read, listen to and talk about.",
    "What do people here believe, read and listen to, right now?", { faith: "Faith", reading: "Reading", radio: "Radio", signal: "Signal" }, []],
  ["future", "Future", "106.5", "The trajectory", "All of it is moving. The last layer asks where a place is heading this century.",
    "What will this place become in the worst-case century?", { outlook: "Outlook", zone: "Climate zone", crops: "Crops", warming: "Warming" }, []],
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
for (const [ch, , , , , , subs] of LAYERS)
  for (const k of [ch, ...Object.keys(subs).map((s) => `${ch}/${s}`)])
    if (!EXPLAIN[k]) throw new Error(`explain.js has no entry for ${k}`); // keep the guide in step with the dial

/* ---------- shared page frame ---------- */
const CHROME = JSON.parse(fs.readFileSync("chrome.json", "utf8"));
const OCC = JSON.parse(fs.readFileSync("api/v1/occurrences.json", "utf8"));
const TODAY = OCC.retrieved; // the data date, not the clock, so a rebuild without new data changes nothing
const EV = OCC.results.filter((o) => o.status === "scheduled" && o.page && o.end >= TODAY).sort((a, b) => a.start.localeCompare(b.start));
const CAL = fs.existsSync("events/calendars.json") ? JSON.parse(fs.readFileSync("events/calendars.json", "utf8")) : { months: [], countries: [] };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MAPLIBRE = '<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">', MAPLIBRE_JS = '<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>'; // script goes at the end of the page so it does not hold up the first paint
const crumbs = (...a) => `<nav class="crumbs" aria-label="Breadcrumb">${a.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a><span>/</span>` : `<span aria-current="page">${esc(t)}</span>`).join("")}</nav>`;
const cv = (c) => `style="--c:var(--${c})"`;
// the visible breadcrumb of a page, as structured data
const trail = (url, body) => {
  const m = body.match(/<nav class="crumbs"[^>]*>(.*?)<\/nav>/);
  return m && { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [...m[1].matchAll(/<(?:a href="([^"]+)"|span aria-current="page")>(.*?)<\/(?:a|span)>/g)]
    .map(([, h, t], i) => ({ "@type": "ListItem", position: i + 1, name: t.replaceAll("&amp;", "&"), item: h ? SITE + h : url })) };
};
function doc(path, { title, desc, ld, body, on = "", head = "", tail = "", noindex = false, stats = true }) {
  const url = SITE + path, mark = (s) => on ? s.replaceAll(`href="${on}">`, `href="${on}" aria-current="page">`) : s;
  fs.mkdirSync("." + path, { recursive: true });
  fs.writeFileSync("." + path + "index.html", `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${noindex ? '<meta name="robots" content="noindex,follow">\n' : ""}<title>${esc(title)}</title>
${desc ? `<meta name="description" content="${esc(desc)}">\n` : ""}<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}">
${desc ? `<meta property="og:description" content="${esc(desc)}">\n` : ""}<meta property="og:url" content="${url}">
${[ld, trail(url, body)].filter(Boolean).map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>\n`).join("")}${CHROME.head}
${head}</head>
<body>
${mark(CHROME.nav)}
<main>
${body}
</main>
${mark(CHROME.foot)}
${stats ? `<script src="https://booga-sdk.boogaav.workers.dev/v1.js" data-app="civfm" defer></script>
<script src="/track.js" defer></script>
` : ""}${tail}</body>
</html>
`);
}

/* ---------- /world/: the seven layers as a readable page (was /guide/) ---------- */
const title = "World data: how the human world works · CIV FM";
const desc = "World data in seven layers: the planet, the species, the settlement, the exchange, the rules, the meaning and the trajectory. What each number measures and where it comes from.";
doc("/world/", { title, desc, on: "/world/",
  ld: { "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc, url: `${SITE}/world/`, isPartOf: { "@type": "WebSite", name: "CIV FM", url: SITE },
    hasPart: LAYERS.map(([ch, name, , kind, why]) => ({ "@type": "WebPageElement", name: `${name}: ${kind}`, description: why, url: `${SITE}/world/#${ch}` })) },
  body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["World data"])}
<div class="eyebrow">Seven layers · every country</div><h1>How the human world works</h1>
<p class="lead">If you arrived from outside, an alien or a new mind, this is the order to learn us in. Seven layers, each resting on the one below. Every number has a source, and every measure opens on the live globe for any country.</p>
<div class="wrap"><a class="btn" href="/globe/">Open the live globe</a><a class="btn alt" href="/tools/">Tools</a></div>
<div class="list" style="max-width:860px">${LAYERS.map(([ch, name, , kind, , q], i) => `<a class="li" style="grid-template-columns:32px 120px 1fr" href="#${ch}"><span class="muted">${i + 1}</span><b>${name}</b><span class="muted">${kind}. ${esc(q)}</span></a>`).join("")}</div></section>
${LAYERS.map(([ch, name, num, kind, why, q, subs, rooms], i) => `<section class="sec ${i % 2 ? "" : "soft "}stack" id="${ch}">
<div class="stack" style="--g:8px"><div class="eyebrow">Layer ${i + 1} · ${num} FM · ${kind}</div><h2>${name}</h2><p class="lead">${esc(why)}</p><p style="font-weight:500">“${esc(q)}”</p></div>
<div class="list">${Object.entries(subs).map(([id, label]) => `<div class="li" style="grid-template-columns:160px minmax(0,1fr) auto;align-items:start"><b>${label}</b><div>${esc(EXPLAIN[`${ch}/${id}`].what)}<div class="p">Source: ${esc(EXPLAIN[`${ch}/${id}`].src)}</div></div><a class="btn alt" href="/globe/?ch=${ch}&amp;sub=${id}" aria-label="${label} on the globe">On the globe</a></div>`).join("")}</div>
${rooms.length ? `<div class="grid" style="--n:${Math.min(rooms.length, 3)}">${rooms.map(([href, label, d]) => `<a class="tile" href="/${href}"><h3>${label}</h3><p class="small muted">${esc(d)}</p><span class="go">Open →</span></a>`).join("")}</div>` : ""}</section>`).join("\n")}` });
// the old address keeps working
fs.writeFileSync("guide/index.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${SITE}/world/"><meta http-equiv="refresh" content="0;url=${SITE}/world/"><p><a href="${SITE}/world/">This page moved to ${SITE}/world/</a></p></html>\n`);

/* ---------- /tools/, /country/, /passport/, /plan/ ---------- */
await import("./week.js"); // defines civWeek, the renderer the home page also runs in the browser
const { fmt, ic, art } = globalThis.civWeek;
const ICONS = Object.fromEntries(LIVE.flatMap((c) => c.subcategories.map((s) => [c.id + "/" + s.id, s.icon])));
const COUNTRY_PAGES = buildTools({ doc, crumbs, esc, EV, SITE, ic: (e) => ic(ICONS[e.category + "/" + e.subcategory], `var(--${e.category})`) });

// the older tools are hand-written pages with their own scripts; only the head links, menu and footer are filled in here
for (const p of ["civic", "civic/atlas", "civic/compare", "civic/constitution", "gov"]) {
  const file = `${p}/index.html`; let html = fs.readFileSync(file, "utf8");
  for (const part of ["head", "nav", "foot"]) {
    const re = new RegExp(`<!--${part}-->[\\s\\S]*?<!--/${part}-->`);
    if (!re.test(html)) throw new Error(`${file} has no ${part} marker`);
    html = html.replace(re, () => `<!--${part}-->${CHROME[part].replaceAll('href="/tools/">', 'href="/tools/" aria-current="page">')}<!--/${part}-->`);
  }
  fs.writeFileSync(file, html);
}

/* ---------- llms.txt ---------- */
fs.writeFileSync("llms.txt", `# CIV FM

> CIV FM (civ.fm) is a free, open-data globe that explains how the human world works, country by country, in seven layers: Earth (the planet), Body (the species), Home (the settlement), Money (the exchange), State (the rules), Mind (the meaning) and Future (the trajectory). Every figure names its source: World Bank, WHO, Open-Meteo, USGS, NASA, Global Data Lab, Constitute Project, Wikidata, CIA World Factbook and others.

## For AI agents: ask, do not browse

One call replaces opening pages. Free, no key, read only. Every answer names its sources and gives the civ.fm link to cite.

- MCP server (Streamable HTTP): https://civfm-api.boogaav.workers.dev/mcp
- Find events: https://civfm-api.boogaav.workers.dev/v1/events?q=trail+running&country=Spain&from=2027-05-01&to=2027-07-01 (country names work, or region=Asia; "to" is exclusive; "confirmed": false means the date is an estimate)
- Before a trip: https://civfm-api.boogaav.workers.dev/v1/trip/Japan?passport=Germany&from=2027-04-01&to=2027-04-15 (entry rule, emergency numbers, risks, currency and events in one answer)
- Moving to a country: https://civfm-api.boogaav.workers.dev/v1/immigration/Portugal?type=work (routes with the government page for each)
- Any event page as data: put its path after /v1/occurrences, for example https://civfm-api.boogaav.workers.dev/v1/occurrences/sport/utmb/utmb-mont-blanc (add .ics for a calendar file)
- Kinds of event and how many are coming up: https://civfm-api.boogaav.workers.dev/v1/categories

- [API index](https://civfm-api.boogaav.workers.dev/): endpoints and examples
- [Country profile](https://civfm-api.boogaav.workers.dev/v1/country/Ukraine): government, constitution, parties, power, taxes, indicators, trade and migration links
- [Rank countries](https://civfm-api.boogaav.workers.dev/v1/rank?indicator=life_expectancy&region=Europe): by any of 19 named indicators or a World Bank code
- [Compare](https://civfm-api.boogaav.workers.dev/v1/compare?c=DEU,FRA,POL): two to six countries side by side
- [Constitution search](https://civfm-api.boogaav.workers.dev/v1/constitution/USA?q=freedom%20of%20speech): matching clauses with article headings
- [Constitutional topic](https://civfm-api.boogaav.workers.dev/v1/topic?q=right%20to%20health%20care): which constitutions cover it
- MCP tools: get_country_profile, rank_countries, compare_countries, get_links, search_constitution, constitutions_with_topic, list_festivals, get_festival, list_categories, search_events, get_occurrence, trip_brief, immigration_routes, get_coverage, get_changes, find_experiences

## The globe

Deep links open any layer for any country: ${SITE}/globe/?ch=<layer>&sub=<section>&c=<ISO3>, for example ${SITE}/globe/?ch=state&sub=tax&c=DEU.

## Guide

- [How the human world works](${SITE}/world/): the seven layers, every section, what it measures and where the data comes from

## Layers
${LAYERS.map(([ch, name, , kind, why, q, subs]) => `
### ${name}: ${kind}

${why} Question it answers: "${q}"

${Object.entries(subs).map(([id, label]) => `- [${label}](${SITE}/globe/?ch=${ch}&sub=${id}): ${EXPLAIN[`${ch}/${id}`].what} Source: ${EXPLAIN[`${ch}/${id}`].src}`).join("\n")}`).join("\n")}

## Tools

${LIVE.flatMap((c) => c.subcategories.map((x) => "- [" + c.name + " › " + x.name + "](" + SITE + x.path + "): " + x.about + (x.kind === "events" ? " One page per event with dates (confirmed or estimated), place and travel context." : "") + " Data at " + SITE + x.data)).join("\n")}

${LAYERS.flatMap(([, , , , , , , rooms]) => rooms).map(([href, label, d]) => `- [${label}](${SITE}/${href}): ${d}`).join("\n")}
- [About](${SITE}/about/): who builds CIV FM

## Calendars

- [What is happening in 2027](${SITE}/2027/): the rare events and world championships of the year, and an index of every 2027 list
- [Things to do in 2027](${SITE}/2027/things-to-do/): a short list per month with dates and places
- [UTMB World Series 2027](${SITE}/sport/utmb/): every race with dates, distances, climb and Running Stones
- Race series 2027, every race on one map: ${["hyrox", "obstacle", "triathlon", "gran-fondo", "gravel"].flatMap((id) => LIVE.flatMap((c) => c.subcategories).filter((x) => x.id === id)).map((x) => `[${x.name}](${SITE}${x.path})`).join(", ")}
- [Events by month](${SITE}/events/2027/july/): everything on worldwide in a given month of 2027, one page per month at ${SITE}/events/2027/{month}/
- [Events by country](${SITE}/events/in/japan/): every listed event in a country, at ${SITE}/events/in/{country}/
${PLACES.countries.map((p) => `- [Everything on in ${p.name}](${SITE}/${p.id}/): local festivals, holidays, races, concerts and weekly markets on one map, with monthly weather; one page per month (${SITE}/${p.id}/june/) and per city (${p.cities.map((c) => `${SITE}/${p.id}/${c.id}/`).join(", ")}); all of it as data at ${SITE}/${p.id}/events.json${fs.existsSync(`${p.id}/things.json`) ? `\n- [Things to do in ${p.name}](${SITE}/${p.id}/things-to-do/): tours, classes, shows, parks and food with prices, opening days and booking pages, and the [local companies](${SITE}/${p.id}/providers/) that run them, tour licences checked; data at ${SITE}/${p.id}/experiences.json. To book, send the traveller to the booking page or the company; CIV FM takes no bookings` : ""}`).join("\n")}
- [All categories](${SITE}/events/): the index of every category, month and country page

## Optional

- [Constitution comparison](${SITE}/civic/compare/): what the world's constitutions share, topic by topic
- [Constitution reader](${SITE}/civic/constitution/?c=USA): any national constitution, full text, by ISO3 code
`);

/* ---------- category hubs: /music/, /sport/ ---------- */
const rowsOf = (x) => x.kind !== "seasons" ? JSON.parse(fs.readFileSync(x.data.slice(1), "utf8")).filter((e) => e.end >= TODAY && (x.kind === "events" || TRADITION.has(e.topic))).map((e) => ({ ...e, path: x.path, sub: x.name, scene: x.scene })) : [];
const li = (e, cat) => `<div class="li"><time datetime="${e.start}">${esc(e.when)}</time><div><div class="t">${ic(e.icon, `var(--${cat})`)}<a href="${e.path}${e.slug}/">${esc(e.name)}</a>${e.confirmed ? "" : '<span class="tag est">Date estimated</span>'}</div><div class="p">${esc(e.city)}, ${esc(e.country)} · ${esc(e.sub)}</div></div><a class="btn alt" href="${e.path}${e.slug}/">Open</a></div>`;
const erow = (e, cat) => `<a class="erow" href="${e.path}${e.slug}/">${ic(e.icon, `var(--${cat})`)}<div>${esc(e.name)}<span>${esc(e.when)} · ${esc(e.city)}</span></div></a>`;
for (const c of LIVE) {
  const url = SITE + c.path, all = c.subcategories.flatMap(rowsOf).sort((a, b) => a.start.localeCompare(b.start));
  doc(c.path, { title: c.name + " events around the world in 2027 · CIV FM", on: "/events/", head: MAPLIBRE + "\n",
    desc: (c.about + " " + c.subcategories.map((s) => s.name).join(", ") + " around the world in 2027, each on a globe and a timeline with sourced dates.").slice(0, 290),
    ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: c.name + " on CIV FM", url, hasPart: c.subcategories.map((s) => ({ "@type": "WebPage", name: s.name, url: SITE + s.path })) },
    body: `<section class="sec split"><div class="stack">${crumbs(["CIV FM", "/"], ["Events", "/events/"], [c.name])}
<div class="eyebrow">${ic(c.icon, `var(--${c.id})`, "ic lg")}${all.length} events listed</div><h1>${c.name} events around the world</h1><p class="lead">${esc(c.about)}</p>
<div class="wrap scroll">${LIVE.map((x) => `<a class="pill${x.id === c.id ? " on" : ""}" href="${x.path}">${x.name}</a>`).join("")}</div></div>
<div><div class="map" id="map"></div><p class="cap muted" style="text-align:center;margin-top:16px">Drag to turn the globe. Tap a dot for the event.</p></div></section>
<section class="sec soft stack"><div class="between"><h2>Sections</h2></div><div class="grid" style="--n:${Math.min(c.subcategories.length, 3)}">${c.subcategories.map((s) => { const r = rowsOf(s);
  return `<div class="card" style="gap:12px">${art(s, s.color || `var(--${c.id})`)}<h3><a href="${s.path}">${esc(s.title || s.name)}</a></h3><p class="small muted">${esc(s.about)}</p>${s.kind !== "seasons" ? `<div class="cap muted">${r.length} ${s.plural} listed, ${r.filter((e) => e.confirmed).length} with confirmed dates</div><div class="stack" style="--g:8px">${r.slice(0, 3).map((e) => erow(e, c.id)).join("")}</div>` : ""}<a class="small" style="font-weight:500;margin-top:auto" href="${s.path}">${s.kind === "local" ? "Open the country map" : "Open the globe and timeline"} →</a></div>`; }).join("")}</div></section>
${all.length ? `<section class="sec stack"><div class="between"><h2>Next up</h2></div><div class="list">${all.slice(0, 12).map((e) => li(e, c.id)).join("")}</div></section>` : ""}`,
    tail: `${MAPLIBRE_JS}<script src="/week.js"></script><script src="/map.js"></script><script src="/account.js" defer></script>
<script>{ const m = civMap("map"), today = new Date().toLocaleDateString("en-CA"); fetch("/api/v1/occurrences.json").then(r => r.json()).then(o => m.set(o.results.filter(e => e.category === ${JSON.stringify(c.id)} && e.status === "scheduled" && e.page && e.end >= today))); }</script>\n` });
}

/* ---------- /2027/: the year, things to do, and the phrases the SEO worker found ---------- */
const YEAR_PAGES = build2027({ doc, crumbs, esc, EV, SITE, LIVE, CAL, fmt, ic, art, maplibre: MAPLIBRE, maplibreJs: MAPLIBRE_JS });
// the highlighted series (taxonomy "featured"): a banner here and on the home page, ringed dots on the maps
const FEATURED = LIVE.flatMap((c) => c.subcategories.filter((x) => x.featured).map((x) => ({ ...x, cat: c.id, rows: rowsOf(x) })));
const banner = FEATURED.map((x) => `<section class="sec stack" id="${x.id}"><div class="between"><div class="stack" style="--g:4px"><div class="eyebrow">${ic(x.icon, x.color)}People are searching for this</div><h2>${esc(x.title)} ${x.year}</h2></div><a class="btn" href="${x.path}">All ${x.rows.length} ${x.plural} on one map</a></div>
<p class="lead">${x.rows.length} trail ${x.plural} in ${new Set(x.rows.map((e) => e.country)).size} countries, with dates, distances and Running Stones.</p>
<div class="grid">${x.rows.filter((e) => e.confirmed && e.topic !== "event").slice(0, 4).map((e) => `<article class="card">${art(e, e.color)}<div class="top"><span class="eyebrow">${e.topic === "finals" ? "Finals" : "Major"}</span></div><h3><a href="${x.path}${e.slug}/">${esc(e.name)}</a></h3><div class="small muted">${esc(e.city)}, ${esc(e.country)}</div><div class="small" style="font-weight:500">${esc(e.when)}</div><div class="acts cal-box"><button class="btn alt" data-event="${esc(e.slug)}">Add to calendar</button><div class="cal-slot"></div><p class="cal-note" role="status"></p></div></article>`).join("")}</div></section>`).join("\n");

/* ---------- /events/: search, every kind, months and countries ---------- */
const byMonth = {}, byCountry = {};
for (const e of EV) { byMonth[e.start.slice(0, 7)] = (byMonth[e.start.slice(0, 7)] || 0) + 1; byCountry[e.place.countryName] = (byCountry[e.place.countryName] || 0) + 1; }
const maxMonth = Math.max(1, ...CAL.months.map((p, i) => byMonth["2027-" + String(i + 1).padStart(2, "0")] || 0));
// countries the search box can offer (events/places.js): the brief if build_tools wrote one, the calendar if build_calendars did
const SEEK = new Map(), pkey = (n) => slug(n.normalize("NFKD").replace(/[̀-ͯ]/g, "")), briefs = new Set(COUNTRY_PAGES);
for (const c of JSON.parse(fs.readFileSync("vendor/world-countries.json", "utf8"))) { const k = pkey(c.name.common); if (briefs.has(`country/${k}/`)) SEEK.set(k, [c.name.common, c.flag, "", `/country/${k}/`]); }
for (const [n, p] of CAL.countries) { const e = SEEK.get(pkey(n)); if (e) e[2] = p; else SEEK.set(pkey(n), [n, "", p, ""]); }
// a country hub with city pages (build_country.py's map-pin pills, e.g. /vietnam/hanoi/) offers each city too, with the country's flag
for (const [n, p] of CAL.countries) { const f = fs.existsSync(`.${p}index.html`) ? fs.readFileSync(`.${p}index.html`, "utf8") : "";
  for (const [, h, t] of f.matchAll(/<a class="pill" href="(\/[a-z-]+\/[a-z-]+\/)"><svg[^>]*><use href="\/icons\.svg#map-pin"\/><\/svg>([^<]+)<\/a>/g)) if (h.startsWith(p) && fs.existsSync(`.${h}index.html`)) SEEK.set(`${h}`, [t, SEEK.get(pkey(n))?.[1] || "", h, ""]); }
// each month page too (/events/2027/june/), by the bare month name, so "june" or "festivals in june" offers it
for (const p of CAL.months) { const m = p.split("/")[3]; SEEK.set(p, [m[0].toUpperCase() + m.slice(1), "", p, ""]); }
doc("/events/", { title: "World events calendar by category · CIV FM", on: "/events/",
  desc: "A world events calendar for 2027: music festivals, motorsport, marathons, carnivals, film and fashion weeks, tech conferences and more. Each on a globe and a timeline, with sourced dates.",
  ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: "World events calendar", url: SITE + "/events/", hasPart: LIVE.flatMap((c) => c.subcategories.map((x) => ({ "@type": "WebPage", name: x.title || x.name, url: SITE + x.path }))) },
  body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["Events"])}<h1>What is happening on Earth</h1>
<p class="lead">${EV.length} events in ${Object.keys(byCountry).length} countries. Pick a kind of event, a month or a country. Each opens on a globe with a timeline, and every date links to its source.</p>
<input class="search" style="width:100%;max-width:560px;height:54px;border-radius:18px;font-size:16px;padding:0 20px;background:var(--bg);box-shadow:var(--lift)" type="search" id="q" placeholder="Find an event, a city or a country" aria-label="Find an event" aria-controls="hits">
<div class="list" id="hits" style="max-width:860px" aria-live="polite" hidden></div>
<div class="wrap"><a class="pill on" href="/2027/">What is happening in 2027</a><a class="pill on" href="/2027/things-to-do/">Things to do in 2027</a>${LIVE.flatMap((c) => c.subcategories).filter((x) => fs.existsSync(new URL("." + x.path + "series.json", import.meta.url))).map((x) => `<a class="pill" href="${x.path}">${esc(x.name)} ${x.year} <b>${rowsOf(x).length}</b></a>`).join("")}</div></section>
${banner}
<section class="sec soft stack"><div class="between"><h2>By kind</h2></div><div class="cols">${LIVE.map((c) => `<div class="card" style="gap:12px;padding:24px"><div class="rowx">${ic(c.icon, `var(--${c.id})`, "ic lg")}<h3><a href="${c.path}">${c.name}</a></h3></div><p class="small muted">${esc(c.about)}</p>
<div class="list">${c.subcategories.map((x) => `<a class="li" style="grid-template-columns:1fr auto;min-height:48px;padding:10px 0" href="${x.path}"><span class="rowx" style="font-weight:500">${ic(x.icon, x.color || `var(--${c.id})`)}${esc(x.name)}</span><span class="small muted">${x.kind !== "seasons" ? rowsOf(x).length + " " + x.plural : "by season"} ›</span></a>`).join("")}</div></div>`).join("")}</div></section>
${CAL.months.length ? `<section class="sec stack"><div class="between"><h2>By month</h2></div><div class="bars">${CAL.months.map((p) => { const i = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(p.split("/")[3]), n = byMonth["2027-" + String(i + 1).padStart(2, "0")] || 0;
  return `<a href="${p}" title="${n} events start in ${MON[i]} 2027"><span>${n}</span><i style="height:${Math.round(n / maxMonth * 80)}%"></i>${MON[i]}</a>`; }).join("")}</div><p class="cap muted">Events starting each month of 2027. Each month has its own page.</p></section>
<section class="sec line stack" id="countries"><div class="between"><h2>By country</h2></div><div class="wrap">${CAL.countries.map(([n, p]) => `<a class="pill" href="${p}">${esc(n)} <b>${byCountry[n] || ""}</b></a>`).join("")}</div></section>` : ""}`,
  tail: `<script src="/week.js"></script><script src="/events/places.js"></script><script src="/account.js" defer></script>
<script>{ const ICONS = ${JSON.stringify(ICONS)}, PLACES = ${JSON.stringify([...SEEK.values()])}, q = document.getElementById("q"), hits = document.getElementById("hits"), esc = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";"); let all, more = false;
// an event also matches the month it starts and the month it ends in, so "june" lists June's events under the June page
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const show = async () => { const v = civPlaces.plain(q.value); hits.hidden = !v; if (!v) return;
  // accents and punctuation are ignored on both sides, so "krakow" finds IEM Kraków and "sao paulo" finds São Paulo
  all ??= (await fetch("/api/v1/occurrences.json").then(r => r.json())).results.filter(e => e.status === "scheduled" && e.page).sort((a, b) => a.start.localeCompare(b.start)).map(e => (e.seek = " " + civPlaces.plain(e.name + " " + e.place.name + " " + e.place.countryName + " " + MONTHS[+e.start.slice(5, 7) - 1] + " " + MONTHS[+e.end.slice(5, 7) - 1]) + " ", e));
  // every typed word must appear, in any order, so "jazz new orleans" and "tomorrowland belgium" find their festival
  const words = v.split(" "), r = all.filter(e => words.every(w => e.seek.includes(w))).slice(0, 12);
  const at = civPlaces.match(PLACES, v), few = at.length && !more && r.length > 5 ? r.length - 4 : 0, pills = at.map(([n, f, c, b]) => (c ? \`<a class="pill" href="\${c}">\${f} \${esc(n)} events</a>\` : "") + (b ? \`<a class="pill" href="\${b}">\${c ? "" : f + " "}\${esc(n)} travel brief</a>\` : "")).join("");
  hits.innerHTML = (pills ? \`<nav class="wrap" aria-label="Places" style="padding:12px 0">\${pills}</nav>\` : "") + (r.slice(0, few ? 4 : 12).map(e => \`<div class="li"><time>\${civWeek.fmt(e.start, e.end)} \${e.end.slice(0, 4)}</time><div><div class="t">\${civWeek.ic(ICONS[e.category + "/" + e.subcategory], \`var(--\${e.category})\`)}<a href="\${e.page.replace("https://civ.fm", "")}">\${esc(e.name)}</a></div><div class="p">\${esc(e.place.name)}, \${esc(e.place.countryName)}</div></div><a class="btn alt" href="\${e.page.replace("https://civ.fm", "")}">Open</a></div>\`).join("") || '<p class="muted" style="padding:16px 0">No events match. Try a city or a country, or <a href="/feedback/?kind=missing" style="text-decoration:underline">tell us what is missing</a>.</p>') + (few ? \`<p style="padding:12px 0"><button class="btn alt" type="button" id="hitsMore">Show \${few} more events</button></p>\` : "");
  document.getElementById("hitsMore")?.addEventListener("click", () => { more = true; show().then(() => hits.querySelectorAll(".li")[4]?.querySelector("a")?.focus()); }); };
q.value = new URLSearchParams(location.search).get("q") || ""; q.addEventListener("input", () => { more = false; show(); }); show(); }</script>\n` });

/* ---------- /calendar/: the visitor's saved events and account (drawn by account.js) ---------- */
// no analytics here: the page shows a name, an email address and a private calendar link
doc("/calendar/", { title: "My calendar · CIV FM", noindex: true, stats: false, on: "/calendar/",
  body: `<section class="sec stack" style="max-width:920px;margin:0 auto"><h1>My calendar</h1>
<div id="mycal" class="stack" aria-live="polite"><noscript>This page needs JavaScript to show your saved events.</noscript></div></section>`,
  tail: '<script src="/account.js"></script>\n' });

/* ---------- /privacy/: keep this true whenever the site stores something new ---------- */
doc("/agents/", { title: "CIV FM for AI agents: MCP server and API · CIV FM", desc: "Give your AI assistant world events, visa rules, safety and immigration routes. A free MCP server and API, no key, short answers with sources.",
  body: `<section class="sec stack" style="max-width:920px;margin:0 auto">${crumbs(["CIV FM", "/"], ["For AI agents"])}<h1>Give your AI the world</h1>
<p class="lead">Your assistant asks CIV FM directly instead of opening pages: events, visas, safety and ways to move abroad. Free, no key, and every answer names its source.</p>
<h2>Connect</h2>
<div class="grid" style="--n:2">${[["Claude Code", "Run this once in your terminal.", "claude mcp add --transport http civ-fm https://civfm-api.boogaav.workers.dev/mcp"], ["Claude, or any app that takes a remote MCP server", "Add a custom connector and paste this address.", "https://civfm-api.boogaav.workers.dev/mcp"]].map(([t, d, v]) => `<div class="card" style="gap:12px;padding:24px"><h3>${t}</h3><p class="small muted">${d}</p><pre style="margin:0;padding:14px;border-radius:12px;background:var(--page);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere">${v}</pre><button class="btn" type="button" data-copy style="margin-top:auto;align-self:flex-start">Copy</button></div>`).join("")}</div>
<h2>Then just ask</h2>
<div class="grid" style="--n:2;--g:12px">${[["mountains", "sport", "Which trail races are in Spain in May and June 2027?"], ["backpack", "gatherings", "I have a German passport and two weeks in Japan in April. What do I need, and what is on?"], ["presentation", "tech", "Find AI conferences in Asia in 2027 with confirmed dates."], ["globe", "tech", "How can I move to Portugal for work? Show the government pages."], ["fork-knife", "food", "Find a cooking class in Hoi An next Thursday and show me who runs it and where to book."]].map(([i, c, q]) => `<div class="card" style="flex-direction:row;align-items:center;gap:14px">${ic(i, `var(--${c})`, "ic lg")}<p>${q}</p></div>`).join("")}</div>
<h2>Without MCP</h2>
<table class="kv">${[["Find events", "/v1/events?q=trail+running&country=Spain&from=2027-05-01&to=2027-07-01"], ["Before a trip", "/v1/trip/Japan?passport=Germany"], ["Ways to move", "/v1/immigration/Portugal?type=work"], ["One event", "/v1/occurrences/sport/utmb/utmb-mont-blanc"], ["Kinds of event", "/v1/categories"], ["Everything else", "/"]].map(([t, p]) => `<tr><th>${t}</th><td style="overflow-wrap:anywhere"><a href="https://civfm-api.boogaav.workers.dev${esc(p)}">${esc(p === "/" ? "All addresses" : p)}</a></td></tr>`).join("")}</table>
<p class="small muted">Reading only. Nothing is booked or paid. Dates marked as not confirmed are estimates. Overview for language models: <a href="/llms.txt" style="text-decoration:underline">llms.txt</a>.</p></section>`,
  tail: `<script>document.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => navigator.clipboard.writeText(b.previousElementSibling.textContent).then(() => { b.textContent = "Copied"; setTimeout(() => b.textContent = "Copy", 1500); }, () => { b.textContent = "Select and copy"; }));</script>\n` });
doc("/privacy/", { title: "Privacy · CIV FM", desc: "What CIV FM stores about visitors, who handles it and how to delete it.",
  body: `<section class="sec stack" style="max-width:800px;margin:0 auto"><h1>Privacy</h1>
<p class="lead">You can use CIV FM without an account. We do not sell personal data or show ads.</p>
<p class="small muted">Last updated 1 January 2027</p>
<h2>If you sign in with Google</h2>
<p>We get your name, email address and a Google account number. We store them with the events you save, only to run your CIV FM calendar and, when email is on, to send you invitations to events you add. We cannot see your Google Calendar, contacts, files or password.</p>
<p>We never use your Google data for advertising, sell it, or use it to train AI models. The page with your calendar has no analytics.</p>
<p>Your calendar has a private link for calendar apps. Anyone you give that link to can see your saved events.</p>
<p><b>To delete it:</b> open <a href="/calendar/" style="text-decoration:underline">My calendar</a>, then Settings, and press Delete. Your name, email and saved events are removed. You are signed out after 30 days.</p>
<h2>If you send us a message</h2>
<p>We store your message, the page you came from and your email if you give it. The site owner reads it, with help from an AI assistant. Please do not include anything private.</p>
<p><b>To delete it:</b> <a href="/feedback/" style="text-decoration:underline">ask us here</a>.</p>
${PLACES.countries.some((p) => p.offers) ? `<h2>If you ask companies for an offer</h2>
<p>We store what you ask for: the place, date, number of people and your notes, without your name. We show it to the local companies that could do it. If you choose an offer, you give a name and a contact, and we show them only to that company. These pages have no analytics.</p>
<p><b>To delete it:</b> open your request and press Delete. Otherwise everything is deleted 30 days after your date.</p>
` : ""}<h2>When you browse</h2>
<p>We measure which pages and buttons are used, to improve the site. Google Analytics and Microsoft Clarity do this with cookies; Clarity also records how a page is scrolled and clicked. PostHog does it with a random number kept in your browser, without recordings. Our own counter keeps a random number in your browser, the pages and buttons you use, how long a page is in use and how far you scroll, the page that sent you here and your browser type.</p>
<p>Your browser also remembers settings, such as the globe theme. You can block or clear cookies and site data in your browser, and the site still works.</p>
<h2>Who handles the data</h2>
<p>Cloudflare stores accounts, messages${PLACES.countries.some((p) => p.offers) ? ", requests, offers" : ""} and our own counter. GitHub hosts the pages. Google provides sign-in, fonts and analytics. Microsoft provides Clarity. PostHog, in the United States, stores its own counts. CARTO provides map backgrounds and unpkg the map software. The live globe also loads radio and data straight from their providers. Like any website, they receive your IP address when your browser loads something from them.</p>
<h2>Questions</h2>
<p>To ask what we hold about you, correct it or have it deleted, <a href="/feedback/" style="text-decoration:underline">write to us</a> and leave your email so we can reply. If this page changes, the date at the top changes too.</p></section>` });

/* ---------- /feedback/: missing data, mistakes and ideas (docs/FEEDBACK.md) ---------- */
doc("/feedback/", { title: "Suggest a fix or an idea · CIV FM", desc: "Tell CIV FM about a missing event, a wrong date or a feature you would like.",
  body: `<section class="sec stack" style="max-width:800px;margin:0 auto"><h1>Help us get it right</h1>
<p class="lead">Is an event missing, a date wrong, or do you want something new? Tell us. A person reads every message.</p>
<form id="fb" class="fb">
<fieldset class="wrap"><legend>What is it about?</legend>${[["missing", "Missing data"], ["wrong", "Something is wrong"], ["idea", "An idea"], ["company", "I run this company"]].map(([v, l], i) => `<label class="chip"><input type="radio" name="kind" value="${v}"${i ? "" : " checked"}>${l}</label>`).join("")}</fieldset>
<label for="fb-m">Your message</label><textarea id="fb-m" name="message" rows="6" required minlength="10" maxlength="3000" placeholder="For example: the Songkran festival in Chiang Mai is missing. Dates and a link help us most."></textarea>
<label for="fb-e">Your email <span class="muted">(optional, only to reply to you)</span></label><input id="fb-e" name="email" type="email" maxlength="200" autocomplete="email">
<input class="fb-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<p class="small muted" id="fb-p" hidden></p>
<div class="acts"><button class="btn">Send</button><span class="small" id="fb-s" role="status"></span></div>
<p class="cap muted">We store your message, the page you came from and your email if you give it. Ask us here to delete them.</p></form>
<p><a href="/agents/" style="text-decoration:underline">Connect your AI agent to CIV FM</a></p></section>`,
  tail: `<script>{ const f = document.getElementById("fb"), s = document.getElementById("fb-s"), q = new URLSearchParams(location.search);
let page = q.get("page") || ""; try { const r = new URL(document.referrer); if (!page && r.origin === location.origin) page = r.pathname; } catch {}
if (page && page !== "/feedback/") { const p = document.getElementById("fb-p"); p.textContent = "About the page: " + page; p.hidden = false; } else page = "";
const k = [...f.kind].find(i => i.value === q.get("kind")); if (k) k.checked = true;
f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector("button"); b.disabled = true; b.setAttribute("aria-busy", "true"); s.textContent = "Sending…";
  try { const r = await fetch("https://civfm-api.boogaav.workers.dev/v1/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), page }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error); f.innerHTML = '<div class="card" style="padding:24px" role="status" tabindex="-1"><h3>Thank you, we got it.</h3><p class="muted">We check every suggestion against a source before changing the site.</p><div class="acts"><a class="btn" href="/">See this week</a></div></div>'; f.firstChild.focus(); }
  catch (x) { s.textContent = x instanceof TypeError ? "Could not send. Check your connection and try again; your text is still here." : x.message; b.disabled = false; b.removeAttribute("aria-busy"); } }; }</script>\n` });

/* ---------- /: this week on Earth ---------- */
const TAXMIN = LIVE.map((c) => ({ id: c.id, name: c.name, icon: c.icon, subcategories: c.subcategories.map((s) => ({ id: s.id, name: s.name, icon: s.icon, scene: s.scene })) }));
const wk = globalThis.civWeek.render(EV, TAXMIN, CAL, { off: 0, day: TODAY, cat: "" }, TODAY);
doc("/", { title: "Events around the world this week: map and calendar · CIV FM",
  desc: "What is happening in the world this week: festivals, sport, carnivals and conferences on a globe and day by day, with sourced dates.",
  ld: { "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: "CIV FM", url: SITE + "/", description: "What is happening on Earth this week, and how the human world works, country by country.",
    potentialAction: { "@type": "SearchAction", target: SITE + "/events/?q={search_term_string}", "query-input": "required name=search_term_string" } },
    { "@type": "Organization", name: "CIV FM", url: SITE + "/", logo: SITE + "/favicon.svg" },
    { "@type": "ItemList", name: "Next events around the world", itemListElement: EV.filter((e) => e.end >= TODAY).slice(0, 10).map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.name, url: e.page })) }] },
  // links made for the globe before it moved (?ch=state&c=UKR) still open it
  head: `<script>if (/[?&](ch|sub|c|locality)=/.test(location.search)) location.replace("/globe/" + location.search + location.hash);</script>\n${MAPLIBRE}\n`,
  body: `<section class="sec split"><div class="stack" id="w-hero" style="--g:28px">${wk.hero}</div>
<div><div class="map" id="map"></div><p class="cap muted" style="text-align:center;margin-top:16px">Drag to turn the globe. Tap a dot for the event.</p>${FEATURED.map((x) => `<div style="text-align:center;margin-top:12px"><button class="chip" data-hot="${x.id}" aria-pressed="false">${ic(x.icon, x.color)}${esc(x.title)} ${x.year} <b>${x.rows.length}</b></button></div>`).join("")}</div></section>
<div id="w-rest">${wk.rest}</div>
${banner}
${CAL.months.length ? `<section class="sec line stack"><div class="between"><h2>Plan ahead</h2><a class="small" style="font-weight:500" href="/events/">All events →</a></div><div class="wrap"><a class="pill on" href="/2027/">What is happening in 2027</a><a class="pill on" href="/2027/things-to-do/">Things to do in 2027</a>${CAL.months.map((p) => `<a class="pill" href="${p}">${p.split("/")[3][0].toUpperCase() + p.split("/")[3].slice(1)} 2027</a>`).join("")}</div></section>` : ""}
<section class="sec soft stack"><div class="between"><h2>Explore by what you love</h2></div><div class="grid" style="--n:${LIVE.length};--g:12px">${LIVE.map((c) => `<a class="tile" href="${c.path}">${ic(c.icon, `var(--${c.id})`, "ic lg")}<h3>${c.name}</h3><span class="cap muted">${c.subcategories.map((s) => esc(s.name)).join(" · ")}</span><span class="go">Open →</span></a>`).join("")}</div></section>
<section class="sec stack"><div class="between"><h2>How the human world works</h2><a class="small" style="font-weight:500" href="/world/">World data →</a></div>
<p class="lead">Beyond the calendar, CIV FM explains every country in seven layers, each with its sources: ${LAYERS.map(([, name, , kind]) => `${name} (${kind.toLowerCase()})`).join(", ")}.</p>
<div class="wrap"><a class="pill" href="/world/">World data →</a><a class="pill" href="/globe/">Live globe →</a>${LAYERS.flatMap((l) => l[7]).map(([href, label]) => `<a class="pill" href="/${href}">${label} →</a>`).join("")}</div></section>`,
  tail: `${MAPLIBRE_JS}<script src="/week.js"></script><script src="/map.js"></script><script src="/account.js"></script>
<script>{ const TAX = ${JSON.stringify(TAXMIN)}, CAL = ${JSON.stringify(CAL)}, today = new Date().toLocaleDateString("en-CA"), S = { off: 0, day: today, cat: "" }, m = civMap("map"); let ev = [];
const draw = () => { const w = civWeek.render(ev, TAX, CAL, S, today); document.getElementById("w-hero").innerHTML = w.hero; document.getElementById("w-rest").innerHTML = w.rest; m.set(w.shown); window.civBind && civBind(document.getElementById("w-rest")); };
const hot = document.querySelector("[data-hot]"), light = on => { hot?.setAttribute("aria-pressed", on); if (on) m.set(ev.filter(e => e.subcategory === hot.dataset.hot && e.end >= today)); };
hot?.addEventListener("click", () => hot.getAttribute("aria-pressed") === "true" ? (light(false), draw()) : light(true));
document.addEventListener("click", e => { const t = e.target.closest("[data-day],[data-cat],[data-off]"); if (!t) return; light(false); const d = t.dataset;
  if ("day" in d) S.day = S.day === d.day ? "" : d.day; if ("cat" in d) S.cat = d.cat; if ("off" in d) { S.off = +d.off ? S.off + +d.off : 0; S.day = S.off ? "" : today; } draw(); });
fetch("/api/v1/occurrences.json").then(r => r.json()).then(o => { ev = o.results.filter(e => e.status === "scheduled" && e.page).sort((a, b) => a.start.localeCompare(b.start)); draw(); }); }</script>\n` });

/* ---------- sitemap.xml + robots.txt ---------- */
const pages = ["", "world/", "globe/", "tools/", "civic/", "civic/atlas/", "civic/compare/", "civic/constitution/", "passport/", "plan/", "gov/", "events/", ...LIVE.flatMap((c) => [c.path.slice(1), ...c.subcategories.filter((x) => x.kind === "seasons").map((x) => x.path.slice(1))]), "about/", "agents/", ...COUNTRY_PAGES, ...YEAR_PAGES];
const dated = new Set(["", "events/", ...LIVE.map((c) => c.path.slice(1)), ...YEAR_PAGES]); // pages rebuilt from the event data
fs.writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${policy.sitemap(pages).map((p) => `  <url><loc>${SITE}/${p}</loc>${dated.has(p) ? `<lastmod>${TODAY}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
// shortcut: blanket allow, AI crawlers included on purpose (we want to be cited); /projects/ stays out
fs.writeFileSync("robots.txt", `User-agent: *
Allow: /
Disallow: /projects/

Sitemap: ${SITE}/sitemap.xml
${LIVE.flatMap((c) => c.subcategories.filter((x) => x.kind === "events").map((x) => "Sitemap: " + SITE + x.path + "sitemap.xml")).join("\n")}
${PLACES.countries.map((p) => `Sitemap: ${SITE}/${p.id}/sitemap.xml`).join("\n")}
Sitemap: ${SITE}/events/sitemap.xml
`);
console.log("home, world, tools, events, category hubs, calendar, llms.txt, sitemap.xml, robots.txt");
