// The /2027/ pages: a directory of the year, "things to do", and one page per phrase the SEO worker found
// (seo/demand.json). Called by build_guide.mjs; no network and no clock, so a rebuild changes nothing by itself.
import fs from "node:fs";
import {KINDS, PLACES, YEAR, candidates} from "./seo/topics.mjs";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const read = p => JSON.parse(fs.readFileSync(p, "utf8"));

export function build2027({doc, crumbs, esc, EV, SITE, LIVE, CAL, fmt, maplibre, maplibreJs}) {
  fs.rmSync("2027", {recursive: true, force: true});
  const demand = read("seo/demand.json"), year = EV.filter(e => e.end >= YEAR + "-01-01" && e.start <= YEAR + "-12-31");
  const sub = Object.fromEntries(LIVE.flatMap(c => c.subcategories.map(s => [c.id + "/" + s.id, {...s, cat: c}]))), of = e => sub[e.category + "/" + e.subcategory];
  const facts = Object.fromEntries(LIVE.flatMap(c => c.subcategories.filter(s => s.kind === "events").flatMap(s => read(s.data.slice(1)).map(r => [`${c.id}/${s.id}/${r.slug}`, r])))), fact = e => facts[`${e.category}/${e.subcategory}/${e.slug}`] || {};
  const href = e => e.page.replace(SITE, ""), month = e => e.start < YEAR ? 1 : +e.start.slice(5, 7), when = e => `${fmt(e.start, e.end)} ${e.end.slice(0, 4)}`;
  const count = (list, f) => Object.entries(list.reduce((m, e) => (m[f(e)] = (m[f(e)] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const names = (list, n) => list.slice(0, n).map(e => e.name.replace(", ", " as ")).join(", ");
  // the ones to name first in a sentence; everything else follows by date
  const FIRST = ["total-solar-eclipse-luxor", "fifa-womens-world-cup", "expo-belgrade", "mens-rugby-world-cup", "liepaja-european-capital-of-culture", "utmb-mont-blanc", "green-expo-yokohama", "mens-cricket-world-cup"];
  const lead1st = list => [...FIRST.flatMap(s => list.filter(e => e.slug === s)), ...list.filter(e => !FIRST.includes(e.slug))];
  const est = e => e.certainty === "confirmed" ? "" : '<span class="tag est">Date estimated</span>';
  const attrs = e => `data-id="${e.id}" data-m="${month(e)}" data-k="${e.category}/${e.subcategory}" data-c="${e.place.country}" data-ok="${e.certainty === "confirmed" ? 1 : ""}" data-end="${e.end}"`;
  const row = e => `<div class="li" ${attrs(e)}><time datetime="${e.start}">${fmt(e.start, e.end)}</time><div><div class="t"><i class="dot" style="--c:var(--${e.category})"></i><a href="${href(e)}">${esc(e.name)}</a>${est(e)}</div><div class="p">${esc(e.place.name)}, ${esc(e.place.countryName)}</div></div><a class="btn alt" href="${href(e)}" aria-label="Open ${esc(e.name)}">Open</a></div>`;
  const pickCard = e => `<article class="card" ${attrs(e)}><div class="top"><span class="eyebrow"><i class="dot" style="--c:var(--${e.category})"></i>${esc(of(e).name)}</span>${est(e)}</div><h3><a href="${href(e)}">${esc(e.name)}</a></h3><div class="small muted">${esc(e.place.name)}, ${esc(e.place.countryName)}</div><div class="small" style="font-weight:500;margin-top:4px">${when(e)}</div>${fact(e).note ? `<p class="small muted">${esc(fact(e).note)}</p>` : ""}<div class="acts cal-box"><button class="btn" data-event="${esc(e.slug)}">Add to calendar</button><a class="small" style="font-weight:500" href="${href(e)}">Open guide →</a><div class="cal-slot"></div><p class="cal-note" role="status"></p></div></article>`;

  // the filters and the globe are the same on every page; the list is plain HTML, the script only hides and shows
  const chips = (key, all, list) => list.length > 1 ? `<div class="wrap scroll" role="group" aria-label="${all}"><button class="chip" data-f="${key}" data-v="" aria-pressed="true">${all}</button>${list.map(([v, label, n]) => `<button class="chip" data-f="${key}" data-v="${v}" aria-pressed="false">${esc(label)} <b>${n}</b></button>`).join("")}</div>` : "";
  const filters = rows => {
    const names = Object.fromEntries(rows.map(e => [e.place.country, e.place.countryName])), c = count(rows, e => e.place.country).sort((a, b) => names[a[0]].localeCompare(names[b[0]]));
    return chips("m", "Any month", MONTHS.map((m, i) => [i + 1, m.slice(0, 3), rows.filter(e => month(e) === i + 1).length]).filter(x => x[2])) + chips("k", "Every kind", count(rows, e => e.category + "/" + e.subcategory).map(([k, n]) => [k, sub[k].name, n])) +
      `<div class="wrap">${c.length > 1 ? `<label class="chip">Country <select data-f="c" style="border:0;background:none;font:inherit;max-width:160px"><option value="">All ${c.length}</option>${c.map(([k, n]) => `<option value="${k}">${esc(names[k])} (${n})</option>`).join("")}</select></label>` : ""}<button class="chip" data-f="ok" data-v="1" aria-pressed="false">Confirmed dates only</button><button class="btn" data-lucky>Surprise me</button><span class="small muted" id="n" role="status">${rows.length} events</span></div>`;
  };
  const byMonth = (rows, item, box) => MONTHS.map((m, i) => [m, rows.filter(e => month(e) === i + 1)]).filter(x => x[1].length).map(([m, list]) => `<div class="stack" data-month style="--g:8px"><h2>${m} ${YEAR}</h2><div class="${box}">${list.map(item).join("")}</div></div>`).join("");
  const LD = (name, url, rows, faq) => ({"@context": "https://schema.org", "@graph": [{"@type": "CollectionPage", name, url}, {"@type": "ItemList", name, numberOfItems: rows.length, itemListElement: rows.slice(0, 100).map((e, i) => ({"@type": "ListItem", position: i + 1, name: e.name, url: e.page}))},
    {"@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({"@type": "Question", name: q, acceptedAnswer: {"@type": "Answer", text: a}}))}]});
  const written = [];
  const page = (slug, {title, h1, crumb, lead, rows, faq, more, item = row, box = "list", top = ""}) => {
    const path = `/${YEAR}/${slug ? slug + "/" : ""}`, desc = lead.length > 290 ? lead.slice(0, lead.lastIndexOf(" ", 287)) + "…" : lead; written.push(path.slice(1));
    doc(path, {title, desc, on: "/events/", head: maplibre + "\n", ld: LD(h1, SITE + path, rows, faq),
      body: `<section class="sec split"><div class="stack">${crumbs(["CIV FM", "/"], ["Events", "/events/"], ...(slug ? [[YEAR, `/${YEAR}/`]] : []), [crumb])}<h1>${esc(h1)}</h1><p class="lead">${esc(lead)}</p></div>
<div><div class="map" id="map"></div><p class="cap muted" style="text-align:center;margin-top:16px">Drag to turn the globe. Tap a dot for the event.</p></div></section>
${top}<section class="sec soft stack" id="find"><h2>Find yours</h2>${filters(rows)}<div class="stack" id="rows" style="--g:40px">${byMonth(rows, item, box)}</div><p class="muted" id="none" hidden>Nothing matches. Try another month or country.</p></section>
<section class="sec stack"><h2>Questions</h2><div class="faq">${faq.map(([q, a]) => `<details name="faq"><summary><h3>${esc(q)}</h3></summary><p>${esc(a)}</p></details>`).join("")}</div></section>
<section class="sec line stack"><h2>More of ${YEAR}</h2>${more}<p class="cap muted">Every event page links to the source of its dates. "Date estimated" means we did not find it on an official page: it comes from a listing or from past editions.</p></section>`,
      tail: `${maplibreJs}<script src="/week.js"></script><script src="/map.js"></script><script src="/account.js" defer></script><script src="/seo/page.js"></script>\n`});
  };

  // ---------- the phrases the worker chose ----------
  const chosen = candidates(year).filter(c => demand.pages[c.slug]);
  const label = c => c.kind.name + (c.place.name ? " in " + c.place.name : "");
  const pill = c => `<a class="pill" href="/${YEAR}/${c.slug}/">${esc(label(c))} <b>${c.rows.length}</b></a>`;
  const hubPill = k => { const s = Object.values(sub).find(s => s.path === k.hub); return s ? `<a class="pill" href="${k.hub}">${esc(k.name)} worldwide</a>` : ""; };
  const base = `<a class="pill" href="/${YEAR}/">Everything in ${YEAR}</a><a class="pill" href="/${YEAR}/things-to-do/">Things to do in ${YEAR}</a>`;
  for (const c of chosen) {
    const rows = c.rows, n = rows.length, conf = rows.filter(e => e.certainty === "confirmed").length, countries = count(rows, e => e.place.countryName), months = count(rows, e => MONTHS[month(e) - 1]), kinds = count(rows, e => of(e).name);
    const what = c.kind.name, where = c.place.name ? ` in ${c.place.name}` : " around the world", noun = what.replace(/^(?!EDM|AI)./, x => x.toLowerCase()), one = countries.length === 1;
    const lead = `${n} ${noun}${where} in ${YEAR}${one ? "" : `, in ${countries.length} countries`}, from ${rows[0].name} (${fmt(rows[0].start, rows[0].end)}) to ${rows.at(-1).name} (${fmt(rows.at(-1).start, rows.at(-1).end)}). ${conf} have confirmed dates. The busiest month is ${months[0][0]}, with ${months[0][1]}.`;
    const h1 = `${what}${c.place.name ? where : ""} ${YEAR}`, title = [`${h1}: dates, map and calendar`, `${h1}: dates and map`, h1].find(t => t.length <= 62) || h1;
    const long = [...rows].sort((a, b) => (Date.parse(b.end) - Date.parse(b.start)) - (Date.parse(a.end) - Date.parse(a.start)))[0];
    page(c.slug, {title, h1, crumb: label(c), lead, rows,
      faq: [[`What ${noun} are on${where} in ${YEAR}?`, `${n} are listed here, among them ${names(rows.filter(e => e.certainty === "confirmed").concat(rows), 6)}.`],
        [`Which month is best for ${noun}${where}?`, `${months.slice(0, 3).map(([m, k]) => `${m} (${k})`).join(", ")} have the most starting then.`],
        ...(one ? [[`Which places host the most?`, count(rows, e => e.place.name).slice(0, 5).map(([p, k]) => `${p} (${k})`).join(", ") + "."]] : [[`Which countries have the most ${noun}?`, countries.slice(0, 5).map(([p, k]) => `${p} (${k})`).join(", ") + "."]]),
        ...(kinds.length > 1 ? [[`What kinds are included?`, kinds.map(([k, x]) => `${k} (${x})`).join(", ") + "."]] : []),
        [`Which one lasts the longest?`, `${long.name} in ${long.place.name}, ${long.place.countryName}: ${when(long)}.`],
        [`Are the ${YEAR} dates confirmed?`, `${conf} of ${n} were found on an official page. The other ${n - conf} come from a listing or from past editions, and are marked.`]],
      more: `<div class="wrap">${base}${chosen.filter(x => x !== c && (x.kind === c.kind || x.place === c.place)).map(pill).join("")}${c.kind.hub ? hubPill(c.kind) : ""}</div>`});
  }

  // ---------- things to do: a short list per month, chosen by rule (rare first, then the biggest of its kind) ----------
  const is = (...k) => e => k.includes(e.category + "/" + e.subcategory), size = e => fact(e).capacity || 0, used = new Set();
  const take = (list, n) => list.filter(e => !used.has(e.id)).slice(0, n).map(e => (used.add(e.id), e));
  const picks = MONTHS.flatMap((_, i) => {
    const m = year.filter(e => month(e) === i + 1), sure = m.filter(e => e.certainty === "confirmed");
    return [...take(lead1st(m.filter(is("gatherings/moments"))), 4), ...take(lead1st(sure.filter(is("sport/championships"))), 2), ...take(sure.filter(is("celebrations/carnivals")), 1), ...take(m.filter(e => fact(e).topic === "finals"), 1),
      ...take(sure.filter(is("music/festivals")).sort((a, b) => size(b) - size(a)), 1), ...take(sure.filter(is("sport/traditional", "food/festivals", "gatherings/alternative")), 1)].sort((a, b) => a.start.localeCompare(b.start));
  });
  const monthsMore = `<div class="wrap">${CAL.months.map(p => `<a class="pill" href="${p}">${p.split("/")[3].replace(/^./, x => x.toUpperCase())}</a>`).join("")}</div>`;
  const all = `<div class="wrap">${chosen.map(pill).join("")}${KINDS.filter(k => k.hub).map(hubPill).join("")}</div>`;
  const rare = year.filter(is("gatherings/moments", "sport/championships"));
  page("things-to-do", {title: `Things to do in ${YEAR}: ${picks.length} events worth a trip`, h1: `Things to do in ${YEAR}`, crumb: "Things to do", rows: picks, item: pickCard, box: "cards",
    lead: `${picks.length} things worth a trip in ${YEAR}, month by month, in ${new Set(picks.map(e => e.place.country)).size} countries: ${names(lead1st(picks), 4)} and more. Filter by month or country, or let the globe surprise you.`,
    faq: [[`What are the best things to do in ${YEAR}?`, `Some that will not come back soon: ${names(lead1st(rare.length ? rare : picks), 6)}.`],
      ...MONTHS.map((m, i) => [`What is there to do in ${m} ${YEAR}?`, picks.filter(e => month(e) === i + 1).map(e => `${e.name} (${e.place.name}, ${fmt(e.start, e.end)})`).join("; ") + "."]).filter(x => x[1].length > 1),
      ["How was this list made?", "By a rule, not by payment: rare events and world championships first, then the biggest carnival, music festival and local tradition of each month. Nobody can pay to be on it."]],
    more: `<div class="wrap"><a class="pill" href="/${YEAR}/">Everything in ${YEAR}</a></div>${monthsMore}${all}`});

  // ---------- the year ----------
  const hot = demand.trending.map(t => year.find(e => e.id === t.id)).filter(Boolean), big = rare.length ? rare : picks;
  page("", {title: `World events ${YEAR}: what is happening, month by month`, h1: `What is happening in ${YEAR}`, crumb: YEAR, rows: big,
    lead: `The ${big.length} biggest and rarest events of ${YEAR} on one globe: ${names(lead1st(big), 4)} and more. Behind them are ${year.length} festivals, races and conferences in ${new Set(year.map(e => e.place.country)).size} countries.`,
    top: `<section class="sec line stack"><div class="between"><h2>Pick what you love</h2></div>${hot.length ? `<div class="wrap"><span class="eyebrow">Trending in search, ${demand.checked}</span>${hot.map(e => `<a class="pill" href="${href(e)}">${esc(e.name)}</a>`).join("")}</div>` : ""}<div class="wrap"><a class="pill on" href="/${YEAR}/things-to-do/">Things to do in ${YEAR}</a><a class="pill on" href="/sport/utmb/">UTMB World Series ${YEAR}</a></div>${all}</section>\n`,
    faq: [[`What is happening in the world in ${YEAR}?`, `Among the big ones: ${lead1st(big).slice(0, 8).map(e => `${e.name} (${e.place.countryName}, ${fmt(e.start, e.end)})`).join("; ")}.`],
      [`Which month of ${YEAR} has the most events?`, count(year, e => MONTHS[month(e) - 1]).slice(0, 3).map(([m, n]) => `${m} (${n})`).join(", ") + " starting that month."],
      [`Which countries host the most events in ${YEAR}?`, count(year, e => e.place.countryName).slice(0, 6).map(([c, n]) => `${c} (${n})`).join(", ") + "."]],
    more: `<h3>By month</h3>${monthsMore}`});
  return written;
}
