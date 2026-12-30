// The SEO worker. Asks Google's public suggestion list which "2027" phrases people type, keeps the ones we can answer
// with at least 8 real, sourced events, and writes seo/demand.json. build_2027.mjs turns that file into pages.
// Phrases people search but we cannot answer yet are listed in seo/REPORT.md: that is the research list.
//   node seo/worker.mjs [--max 10]     network, about a minute; no keys. Runs weekly: .github/workflows/seo-worker.yml
// A page is never invented and never removed for a failed request: a phrase that was searched once stays.
import {existsSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {YEAR, candidates, same} from "./topics.mjs";

const at = p => new URL("../" + p, import.meta.url), read = p => JSON.parse(readFileSync(at(p), "utf8"));
const flag = process.argv.indexOf("--max"), MAX = flag > 0 ? +process.argv[flag + 1] : 10;   // new pages per run: a slow, steady site beats a burst
const words = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function suggest(q, get = fetch) {
  const r = await get("https://suggestqueries.google.com/complete/search?" + new URLSearchParams({client: "firefox", hl: "en", q}));
  if (!r.ok) throw new Error("suggest " + r.status);
  return JSON.parse(new TextDecoder("latin1").decode(await r.arrayBuffer()))[1];
}
// how many suggestions contain every word of the phrase ("music festivals 2027 europe tickets" does)
const stem = w => w.replace(/(?<=...)s$/, "");
export const score = (phrase, list) => { const need = words(phrase).map(stem); return list.filter(s => { const have = new Set(words(s).map(stem)); return need.every(w => have.has(w)); }).length; };
// events whose name is in Google's trending searches right now (search/data, refreshed by Searchlight).
// The words that make the name its own must all be in the search: "tel aviv" alone is not Tel Aviv Pride.
const DULL = new Set("the of and in by de la festival festivals week world day new film music international marathon cup open grand prix conference year race expo summit games pride carnival city park live tour global national championship championships final finals".split(" "));
export function trending(events, queries) {
  const hits = new Map(), qs = queries.map(([q, country]) => [q, country, new Set(words(q))]);
  for (const e of events) {
    const name = words(e.name).filter(w => w !== YEAR && !/^[ivxl]+$/.test(w)), place = new Set(words(e.place.name + " " + e.place.countryName));
    const own = name.filter(w => !DULL.has(w) && !place.has(w) && w.length > 2), need = own.length ? own : name;
    const hit = need.length && qs.find(([, , q]) => need.every(w => q.has(w)) && name.filter(w => q.has(w)).length >= 2);
    if (hit) hits.set(e.id, {id: e.id, name: e.name, query: hit[0], country: hit[1]});
  }
  return [...hits.values()];
}

if (process.argv[1]?.endsWith("worker.mjs")) {
  const today = new Date().toISOString().slice(0, 10), events = read("api/v1/occurrences.json").results.filter(e => e.status === "scheduled" && e.page && e.end >= today);
  const old = existsSync(at("seo/demand.json")) ? read("seo/demand.json") : {pages: {}}, found = {}, gaps = new Map(); let failed = 0;
  const cand = candidates(events), seeds = ["festivals", "sports events", "things to do", "world events", "concerts", "conferences", "marathons", "conventions", "retreats", "exhibitions", "world cup", "travel"].map(s => s + " " + YEAR);
  const queue = [...cand, ...seeds.map(phrase => ({phrase}))], known = new Set(cand.map(c => words(c.phrase).map(stem).sort().join(" ")));
  await Promise.all([0, 1, 2].map(async () => {
    for (let c; (c = queue.shift()); await sleep(250)) {
      try {
        const list = await suggest(c.phrase); if (c.slug) found[c.slug] = score(c.phrase, list);
        else for (const s of list) if (s.includes(YEAR) && !known.has(words(s).map(stem).sort().join(" "))) gaps.set(s, c.phrase);
      } catch { failed++; }
    }
  }));
  if (failed > cand.length / 2) throw new Error(failed + " of the requests failed: nothing changed");
  // strongest demand first; a page that would list almost the same events as a chosen one is skipped
  const pages = {}, rows = [], fresh = [], bySlug = Object.fromEntries(cand.map(c => [c.slug, c]));
  for (const [slug, p] of Object.entries(old.pages)) if (bySlug[slug]) { pages[slug] = {...p, score: found[slug] ?? p.score}; rows.push(bySlug[slug].rows); }
  for (const c of cand.filter(c => !pages[c.slug] && found[c.slug] >= 2).sort((a, b) => found[b.slug] - found[a.slug] || b.rows.length - a.rows.length)) {
    if (fresh.length >= MAX) break;
    if (rows.some(r => same(r, c.rows) > .8)) continue;
    pages[c.slug] = {phrase: c.phrase, score: found[c.slug], since: today}; rows.push(c.rows); fresh.push(c);
  }
  const queries = readdirSync(at("search/data/")).filter(f => f.endsWith("-google.json")).flatMap(f => (read("search/data/" + f).rows || []).map(r => [r[0], f.slice(0, 2)]));
  const hot = trending(events, queries);
  writeFileSync(at("seo/demand.json"), JSON.stringify({checked: today, source: "Google suggestions (are people typing this?) and Google trending searches", pages: Object.fromEntries(Object.entries(pages).sort()), trending: hot}, null, 1) + "\n");
  const thin = cand.filter(c => !pages[c.slug]).map(c => `- ${c.phrase}: ${c.rows.length} events, ${found[c.slug] ?? "?"} matching suggestions`);
  writeFileSync(at("seo/REPORT.md"), `# SEO worker, ${today}\n\n${Object.keys(pages).length} pages, ${fresh.length} new. ${cand.length + seeds.length - failed} phrases checked, ${failed} requests failed.\n
## New pages\n\n${fresh.map(c => `- [${c.phrase}](https://civ.fm/${YEAR}/${c.slug}/): ${c.rows.length} events`).join("\n") || "None."}\n
## Trending now, and on our calendar\n\n${hot.map(h => `- ${h.name} ("${h.query}", ${h.country})`).join("\n") || "None of our events is in Google's trending searches today."}\n
## People search for these and we have no page\n\nResearch list. Local ones ("near me") are out of reach for a world calendar.\n\n${[...gaps].map(([s]) => "- " + s).filter(s => !/near me|internship|swimsuit|cars|draft/.test(s)).sort().join("\n")}\n
## Enough events, no page: nobody searches it, too close to another page, or waiting for a later run\n\n${thin.join("\n")}\n`);
  console.log(`${Object.keys(pages).length} pages (${fresh.length} new), ${hot.length} trending, ${gaps.size} gaps, ${failed} failed`);
}
