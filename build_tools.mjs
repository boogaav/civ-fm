// Builds the traveller tools: /tools/, /country/ and one page per country, /passport/, /plan/. Called by build_guide.mjs,
// which passes its page frame. The browser half (maps, pickers) is tools/tools.js.
import fs from "node:fs";

const J = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const run = (p, name) => new Function("window", fs.readFileSync(p, "utf8") + `;return typeof ${name} === "undefined" ? window.${name} : ${name}`)({});
export const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); // same rule as build_calendars.py
const nice = (s) => String(s || "").replace(/(?<![\p{L}])\p{Lu}[\p{Lu}'’]+(?![\p{L}])/gu, (w) => w[0] + w.slice(1).toLowerCase());
const cap = (s) => s && s[0].toUpperCase() + s.slice(1);

const KIT = [
  ["The 72-hour kit", "Most help arrives within three days. Keep this ready in one bag by the door.", ["Water: 4 litres per person per day, for three days", "Food that needs no cooking, and a manual can opener", "Medicines for two weeks, copies of prescriptions, glasses", "First-aid kit, and know how to stop bleeding", "Torch, battery or wind-up radio, spare batteries, power bank", "Cash in small notes: card machines fail when the grid does", "Copies of passports and IDs: paper in a zip bag, and digital", "Phone numbers written on paper, including one contact outside your region", "Warm layer, rain cover, sturdy shoes, gloves", "N95 or FFP2 masks, for smoke, ash and disease", "Whistle, to signal if you are trapped", "Sanitation: wet wipes, bin bags, water purification tablets", "Spare keys for home and car; keep the car's tank at least half full", "For children, older people and pets: their food, medicines and comfort items"]],
  ["The family plan", "Ten minutes of talking now saves hours of panic later.", ["Agree two meeting points: one near home, one outside your neighbourhood", "Pick one out-of-area contact everyone calls or texts to say they are safe", "Know two ways out of your home and your street", "Learn where to shut off gas, water and electricity", "Find your nearest shelter, high ground and evacuation route", "Sign up for your country's official alert app or SMS service", "Text rather than call after a disaster: texts get through when networks jam", "Foreign citizens: register with your embassy"]],
];

export function buildTools({ doc, crumbs, esc, EV, SITE }) {
  const { classify, OPEN_CATS } = run("passport-data.js", "PASSPORT_DATA"), SUB = run("substances.js", "SUBSTANCES"), GUIDE = run("plan/guide.js", "PLAN_GUIDE"), ANY = run("plan/guide.js", "PLAN_ANYWHERE");
  const PLAN = J("plan/plan.json"), CIVIC = J("civic/civic.json").c, ATLAS = J("civic/atlas/atlas.json");
  const visa = {};
  for (const l of fs.readFileSync("vendor/passport-index-tidy-iso3.csv", "utf8").trim().split(/\r?\n/).slice(1)) { const [a, b, r] = l.replaceAll("XKX", "UNK").split(","); (visa[a] ||= {})[b] = r; }
  const list = J("vendor/world-countries.json").filter((c) => visa[c.cca3]).map((c) => ({ ...c, n: c.name.common, slug: slug(c.name.common.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")) })).sort((a, b) => a.n.localeCompare(b.n, "en"));
  if (new Set(list.map((c) => c.slug)).size !== list.length) throw new Error("two countries share an address");
  const url = (c) => `/country/${c.slug}/`;
  const options = (val, extra = () => "") => list.map((c) => `<option value="${val(c)}"${extra(c)}>${c.flag} ${esc(c.n)}</option>`).join("");
  const pick = (id, label, first, opts) => `<label class="pick-in"><span class="cap muted">${label}</span><select id="${id}" autocomplete="off">${first ? `<option value="">${first}</option>` : ""}${opts}</select></label>`;
  const byIso = options((c) => c.cca3), src = (t) => `<p class="cap muted">${t}</p>`;
  const list3 = (g, live) => `<div class="steps3">${["Before", "During", "After"].map((t, n) => `<div><div class="eyebrow${n === 1 ? " live" : ""}">${t}</div><ul class="steps">${g[3 + n].map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div>`;
  const fact = (k, v, s = "", id = "") => `<div class="fact"><span class="small muted">${k}</span><span class="num"${id && ` id="${id}"`}>${v}</span><span class="cap muted"${id && ` id="${id}Note"`}>${s}</span></div>`;
  const head = (t, more, href) => `<div class="between"><h2>${t}</h2>${more ? `<a class="small" style="font-weight:500" href="${href}">${more}</a>` : ""}</div>`;
  const page = (name, title, desc, path) => ({ title, desc, on: "/tools/", ld: { "@context": "https://schema.org", "@type": "WebPage", name, description: desc, url: SITE + path } });

  /* ---------- /country/<name>/ ---------- */
  const LAW = [["alcohol", "Alcohol"], ["cannabis", "Cannabis"], ["tobacco", "Tobacco and vapes"], ["psychedelics", "Psychedelics"]];
  const WORD = { decrim: "decriminalised", dry: "dry" };
  const lawTag = (s) => `<span class="tag ${s === "legal" ? "" : ["illegal", "banned", "dry"].includes(s) ? "bad" : "est"}">${cap(WORD[s] || s)}</span>`;
  const meter = (v) => `<span class="meter"><i style="width:${v * 10}%;background:${v >= 6.5 ? "var(--live)" : v >= 4 ? "#d9822b" : "#7cc39a"}"></i></span>`;
  // INFORM counts lower-level violence too; air-raid advice only fits real war (same rule as /plan/)
  const threats = (iso) => Object.entries(PLAN[iso]?.h || {}).filter(([k, v]) => GUIDE[k] && v >= (k === "war" ? 6.5 : 1)).sort((a, b) => b[1] - a[1]);
  for (const c of list) {
    const p = PLAN[c.cca3] || {}, g = CIVIC[c.cca3] || {}, con = ATLAS.cons.find((x) => x.iso === c.cca3), ev = EV.filter((e) => e.place.country === c.cca2), cur = Object.entries(c.currencies || {})[0];
    const free = list.filter((x) => x !== c && OPEN_CATS.includes(classify(visa[x.cca3][c.cca3]).cat)).length, th = threats(c.cca3), cal = `/events/in/${slug(ev[0]?.place.countryName || "-")}/`;
    const nums = p.n?.length ? p.n : ["112"], day = (e) => { const f = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }); return `${e.start === e.end ? f(e.start) : `${f(e.start)} – ${f(e.end)}`} ${e.end.slice(0, 4)}`; };
    const row = (k, v) => v ? `<tr><th scope="row">${k}</th><td>${v}</td></tr>` : "";
    const desc = `${c.n} before you go: whether you need a visa, the emergency numbers${p.n?.length ? ` (${p.n.slice(0, 3).join(", ")})` : ""}, the main risks, alcohol and drug laws, money, who is in charge and what is on.`;
    doc(url(c), { ...page(`${c.n} travel brief`, c.n.length > 12 ? `${c.n} travel brief: visa, safety, laws · CIV FM` : `${c.n} travel brief: visa, safety, laws and money · CIV FM`, desc, url(c)), tail: `<script src="/passport-data.js"></script>\n<script src="/tools/tools.js"></script>\n`,
      body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["Tools", "/tools/"], ["Countries", "/country/"], [c.n])}<h1>${c.flag} ${esc(c.n)} for a traveller</h1><p class="lead">What to know before you land.</p>
<div class="go-box">${pick("from", "Your passport", "Choose your passport", options((x) => x.cca3, (x) => ` data-r="${x === c ? -1 : visa[x.cca3][c.cca3]}"`))}<button class="btn alt big" onclick="print()">Print or save</button></div>
<div class="grid" style="--n:4">${fact("Can I enter?", `${free} of ${list.length - 1}`, "passports get in with no visa to arrange first. Choose yours above.", "enter")}${fact("Emergency", nums.map((x) => `<a href="tel:${esc(x)}">${esc(x)}</a>`).join(" · "), "Save these before you fly")}${fact("Money", cur ? `${esc(cur[1].symbol || "")} ${cur[0]}` : "—", cur ? esc(cur[1].name) : "")}${fact("Language", esc(Object.values(c.languages || {}).slice(0, 2).join(", ") || "—"), c.capital?.[0] ? `Capital: ${esc(c.capital[0])}` : "")}</div></section>
<section class="sec"><div class="grid" style="--n:2;align-items:start"><div class="card" style="padding:24px"><div class="between"><h2>Stay safe</h2>${p.cls ? `<span class="tag ${p.risk >= 5 ? "bad" : p.risk >= 3.5 ? "est" : ""}">${esc(p.cls)} risk</span>` : ""}</div>
${th.length ? `<div class="list">${th.slice(0, 5).map(([k, v]) => `<div class="li thr"><span class="t">${GUIDE[k][1]}</span>${meter(v)}<b class="small">${v.toFixed(1)}</b></div>`).join("")}</div>` : `<p class="muted">No hazard scored above 1 out of 10.</p>`}<a class="small" style="font-weight:500" href="/plan/#${c.cca3}">What to do in each →</a>${src("Hazard scores from 0 to 10, INFORM Risk Index 2025.")}</div>
<div class="card" style="padding:24px"><h2>What the law says</h2><div class="list">${LAW.map(([k, t]) => { const v = SUB[k][c.cca2]; return `<div class="li" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t">${t}</div><div class="p">${esc(v?.[1] || "The usual rule worldwide; no note for this country.")}</div></div>${lawTag(v?.[0] || SUB[k].default)}</div>`; }).join("")}</div>${src(`Summary from ${SUB.updated}. Not legal advice: laws change, so check locally.`)}</div></div></section>
<section class="sec"><div class="grid" style="--n:2;--g:40px;align-items:start"><div class="stack">${head("Who runs it", "Government and budget →", `/gov/#${c.cca3}`)}<table class="kv">${row("System", esc(cap(g.gov)))}${row("Head of state", esc(nice(g.chief)))}${row("Head of government", esc(nice(g.head)))}${row("Who votes", esc(cap(g.suffrage)))}${row("Highest law", con ? `<a href="/civic/constitution/?c=${c.cca3}">Constitution${con.year ? ` of ${con.year}` : ""}</a>` : "")}</table>${src(`CIA World ${g.leadersUpdated ? `Leaders directory, ${new Date(g.leadersUpdated).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}` : "Factbook, February 2026"}. Leaders may have changed since.`)}</div>
<div class="stack">${head("What is on", fs.existsSync("." + cal) ? "All events →" : "", cal)}${ev.length ? `<div class="places" style="grid-template-columns:minmax(0,1fr)">${ev.slice(0, 5).map((e) => `<a class="erow" href="${e.page.replace(SITE, "")}"><i class="dot" style="--c:var(--${e.category});margin:0"></i><div>${esc(e.name)}<span>${day(e)}${e.certainty === "confirmed" ? "" : ", estimated"} · ${esc(e.place.name)}</span></div></a>`).join("")}</div>` : `<p class="muted">No events listed here yet. <a href="/feedback/" style="text-decoration:underline">Tell us about one</a>.</p>`}
<div class="wrap"><a class="pill" href="/passport/">Compare two passports →</a><a class="pill" href="/globe/?ch=earth&amp;sub=risk&amp;c=${c.cca3}">See it on the globe →</a></div></div></div></section>` });
  }

  /* ---------- /country/ ---------- */
  const regions = [...new Set(list.map((c) => c.region))].sort();
  doc("/country/", { ...page("Country briefs", "Country briefs for travellers: visa, safety, laws · CIV FM", `One page per country for ${list.length} countries: can you enter, what to watch for, emergency numbers, laws, money, who is in charge and what is on.`, "/country/"), tail: `<script src="/tools/tools.js"></script>\n`,
    body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["Tools", "/tools/"], ["Countries"])}<h1>Pick a country</h1><p class="lead">One page for each: can you enter, what to watch for, what the law says, who is in charge and what is on.</p><input class="search" id="findCountry" style="width:100%;max-width:560px;height:54px;border-radius:18px;background:var(--bg);box-shadow:var(--lift);font-size:16px" type="search" placeholder="Find a country" aria-label="Find a country"><p id="noCountry" class="muted" hidden>No country matches. Check the spelling.</p></section>
${regions.map((r) => `<section class="sec stack" data-region><h2>${r}</h2><div class="places">${list.filter((c) => c.region === r).map((c) => `<a class="erow" href="${url(c)}"><span class="flag" aria-hidden="true">${c.flag}</span><div>${esc(c.n)}<span>${esc(c.capital?.[0] || "")}</span></div></a>`).join("")}</div></section>`).join("\n")}` });

  /* ---------- /passport/ ---------- */
  doc("/passport/", { ...page("Two passports", "Two passports: where you can both go visa-free · CIV FM", "Pick your passport, and your partner's, and see on a world map which countries you can each enter without a visa, with a visa on arrival, or only with a visa.", "/passport/"),
    tail: `<script src="/passport-data.js"></script>\n<script src="/tools/tools.js"></script>\n`,
    body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["Tools", "/tools/"], ["Two passports"])}<h1 id="ppTitle">Where can you both go?</h1><p class="lead" id="ppLead">Pick your passport, and your partner's, to see which countries let you in with no visa to arrange first.</p>
<div class="go-box">${pick("from", "Your passport", "", byIso)}${pick("with", "Your partner's passport", "Travelling alone", byIso)}</div>
<div class="wrap" role="group" aria-label="What the map shows" id="ppModes">${[["visa", "Visa"], ["citizenship", "Citizenship"], ["immigration", "Moving there"], ["tax", "Taxes"]].map(([k, t]) => `<button class="chip" data-mode="${k}" aria-pressed="${k === "visa"}">${t}</button>`).join("")}</div></section>
<section class="sec stack"><div class="stage-map"><div id="ppMap" style="aspect-ratio:1000/480"></div><p id="ppPicked" class="small" aria-live="polite">Tap a country for details.</p></div>
<div class="wrap scroll" role="group" aria-label="Filter" id="ppKeys"></div><div class="places" id="ppList"></div><div><button class="btn alt" id="ppAll" hidden></button></div>
<p class="cap muted" id="ppSrc">Visa rules: Passport Index data. Always confirm with the embassy before you book.</p></section>` });

  /* ---------- /plan/ ---------- */
  doc("/plan/", { ...page("Stay safe", "Stay safe abroad: emergency numbers and risks · CIV FM", "What threatens each country most, ranked by the INFORM Risk Index, and what to do before, during and after: earthquake, flood, tsunami, cyclone, epidemic, war, blackout. Emergency numbers for 226 countries.", "/plan/"),
    tail: `<script src="/plan/guide.js"></script>\n<script src="/tools/tools.js"></script>\n`,
    body: `<section class="sec stack">${crumbs(["CIV FM", "/"], ["Tools", "/tools/"], ["Stay safe"])}<h1 id="safeTitle">Stay safe anywhere</h1><p class="lead">What is most likely to go wrong, ranked, and the right thing to do before, during and after.</p>
<div class="go-box">${pick("to", "Country", "", byIso)}<button class="btn alt big" onclick="print()">Print or save</button></div></section>
<section class="sec"><div class="grid" style="--n:2"><div class="card sosbox"><span class="eyebrow">Call in an emergency</span><div class="wrap" id="sos"><a class="sosbig" href="tel:112">112</a></div><span class="cap muted">112 also connects from most mobile phones, even without a SIM in many countries.</span></div>
<div class="card" style="padding:24px"><span class="eyebrow">Overall risk</span><div class="rowx" id="risk"><span class="display">—</span><span class="muted">of 10</span></div><span class="cap muted" id="riskNote">INFORM Risk Index 2025</span></div></div></section>
<section class="sec"><div class="side" style="grid-template-columns:360px minmax(0,1fr);gap:32px"><div class="stack threats" style="--g:8px"><h2 style="margin-bottom:8px">Threats, ranked</h2><div class="stack" style="--g:8px" id="threats"></div></div><div id="threatCards"></div></div></section>
<section class="sec stack"><h2>Anywhere on Earth</h2><p class="muted">Not scored by country, because they can reach anyone.</p><div class="faq wide">${Object.values(ANY).map((g) => `<details name="any"><summary><h3>${g[1]}</h3></summary>${list3(g)}</details>`).join("")}</div></section>
<section class="sec"><div class="grid" style="--n:2;align-items:start">${KIT.map(([t, d, items]) => `<div class="stack" style="--g:12px"><h2>${t}</h2><p class="muted">${d}</p><ul class="steps kit" style="columns:1">${items.map((x) => `<li>${x}</li>`).join("")}</ul></div>`).join("")}</div></section>
<section class="sec">${src(`Hazard scores: <a href="https://data.humdata.org/dataset/inform-risk-index">INFORM Risk Index 2025</a> (European Commission Joint Research Centre and IASC, CC BY). Emergency numbers: <a href="https://www.wikidata.org/wiki/Property:P2852">Wikidata</a> (CC0). Guidance adapted from <a href="https://www.ready.gov">Ready.gov</a> (FEMA), the <a href="https://www.ifrc.org">IFRC</a> and the <a href="https://www.who.int">WHO</a>. This is general preparedness advice: in an emergency, follow your local authorities first.`)}</section>` });

  /* ---------- /tools/ ---------- */
  const big = (href, eye, t, d, body) => `<a class="tile" style="padding:24px" href="${href}"><span class="eyebrow">${eye}</span><h2>${t}</h2><p class="small muted">${d}</p>${body}<span class="go">Open →</span></a>`;
  const FAMC = ["#2f6fdf", "#d9822b", "#1a9e77", "#c2417a", "#7a5cd6", "#5aa02c", "#c43c3c", "#2aa5b8", "#a0782a", "#6b7a8f", "#e05aa8", "#3a8f5a", "#8f5a3a", "#4b5bd6"];
  const TOOLS = [["/country/", "One page per country", "Country brief", "Entry, safety, law, money, people in charge and events, on one page."], ["/passport/", "One traveller or two", "Two passports", "Where you and your partner can both go without arranging a visa."], ["/plan/", "Emergency numbers", "Stay safe", "What is most likely to go wrong there, and what to do in the moment."],
    ["/gov/", "People and money", "Who governs", "Leaders, parliament and where public money goes."], ["/civic/", `${ATLAS.cons.length} texts`, "Constitutions", "What the highest law promises, in full and side by side."], ["/globe/", "Seven layers", "Live globe", "Air, health, prices, laws, power grids and beliefs on one globe."]];
  const extra = { "/plan/": `<div class="rowx">${["110", "112", "911"].map((x) => `<b class="sos">${x}</b>`).join("")}</div>`, "/civic/": `<div class="bar4">${ATLAS.families.map((f, i) => `<i style="flex:${f.n};background:${FAMC[i % 14]}"></i>`).join("")}</div>`, "/passport/": `<div class="bar4"><i style="flex:5;background:#1f8f4e"></i><i style="flex:2;background:#2f6fdf"></i><i style="flex:1;background:#7a5cd6"></i><i style="flex:4;background:#c9ced6"></i></div>` };
  const tiles = (a, b) => `<div class="grid" style="--n:3">${TOOLS.slice(a, b).map((t) => big(...t, extra[t[0]] || "")).join("")}</div>`;
  doc("/tools/", { title: "Travel tools: visa, safety and laws for every country · CIV FM", on: "/tools/",
    desc: "Free tools for travellers: can you enter, what to watch for, what the law says and what is on, for every country. Visa checker for two passports, emergency numbers, constitutions and a live globe.",
    ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: "CIV FM tools", url: SITE + "/tools/", hasPart: TOOLS.map(([h, , n, d]) => ({ "@type": "WebPage", name: n, description: d, url: SITE + h })) },
    tail: `<script src="/passport-data.js"></script>\n<script src="/tools/tools.js"></script>\n`,
    body: `<section class="sec split"><div class="stack">${crumbs(["CIV FM", "/"], ["Tools"])}<h1>Know before you go</h1><p class="lead">Can you enter, what to watch for, what the law says and what is on. Every country, with sources, no account.</p>
<div class="go-box">${pick("from", "Your passport", "Choose your passport", byIso)}${pick("to", "Going to", "Choose a country", options((c) => c.cca3, (c) => ` data-to="${url(c)}" data-at="${c.latlng}"`))}<a class="btn big" id="goBrief" href="/country/">Open the brief</a></div><p class="small" id="goLine" aria-live="polite">Choose your passport to colour the globe by visa rule.</p></div>
<div class="globe" id="goBall"></div></section>
<section class="sec stack">${head("Before you travel")}${tiles(0, 3)}</section>
<section class="sec stack">${head("Understand the place")}${tiles(3, 6)}</section>
<section class="sec tight"><div class="between"><span class="small muted">For builders</span><div class="wrap"><a class="pill" href="https://civfm-api.boogaav.workers.dev/">API and MCP server</a><a class="pill" href="/embed/">Embed the calendar</a></div></div></section>` });

  return ["country/", ...list.map((c) => url(c).slice(1))];
}
