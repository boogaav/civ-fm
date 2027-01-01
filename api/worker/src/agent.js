// Short answers for AI agents: one call, few tokens, plain names in, links out. index.js serves each as
// an MCP tool and a REST route. `site` reads a file from civ.fm; `need` turns a name or code into a country.
import { getOccurrence, searchOccurrences } from "./occurrences.js";

const SITE = "https://civ.fm";
const params = a => new URLSearchParams(Object.entries(a).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));

// what an agent needs to choose an event; get_occurrence has the evidence
export const brief = o => ({
  name: o.name, start: o.start, end: o.end, where: o.place.name + ", " + o.place.countryName, kind: o.category + "/" + o.subcategory,
  tags: o.genres.slice(0, 3), confirmed: o.certainty === "confirmed", ...(o.status === "cancelled" ? {cancelled: true} : {}),
  ...(o.distanceKm !== undefined ? {distanceKm: o.distanceKm} : {}), url: o.page, ...(o.officialUrl ? {official: o.officialUrl} : {})
});

export async function events({detail, region, ...a}, {data, need, inRegion, today}) {
  if (region) { const codes = await inRegion(region); data = {...data, results: data.results.filter(o => codes.has(o.place.country))}; }
  if (a.country) a.country = (await need(a.country)).cca2;
  const full = searchOccurrences(data, params(a), today);
  if (detail === "full") return full;
  const {query, coverage, total, results, nextCursor} = full;
  return {total, from: query.from, to: query.to, events: results.map(brief), nextCursor, ...(coverage.warnings.length ? {warnings: coverage.warnings} : {})};
}

export function categories(tax, data, today) {
  const n = {};
  for (const o of data.results) if (o.end >= today && o.status === "scheduled") { const k = o.category + "/" + o.subcategory; n[k] = (n[k] || 0) + 1; }
  return {categories: tax.categories.map(c => ({id: c.id, name: c.name, sections: c.subcategories.map(s => ({id: s.id, name: s.name, upcoming: n[c.id + "/" + s.id] ?? null, url: SITE + s.path}))}))};
}

// The row of the visa table is "PASSPORT,DESTINATION,rule": a number is days without a visa
export function visaRule(csv, passport, destination) {
  if (passport === destination) return {rule: "own passport"};
  const at = csv.indexOf(`\n${passport},${destination},`);
  if (at < 0) return {rule: "unknown"};
  const v = csv.slice(at + 9, (csv.indexOf("\n", at + 1) + 1 || csv.length + 1) - 1).trim();
  return /^\d+$/.test(v) ? {rule: "visa free", days: Number(v)} : {rule: v};
}

const routesOf = (d, checked) => d.routes.map(r => ({r, c: checked[d.iso + "|" + r.name] ?? ["blocked"]})).filter(x => x.c[0] !== "dead");

export async function trip({country, passport, from, to}, {site, need, data, today}) {
  const c = await need(country), iso = c.cca3, p = passport ? await need(passport) : null;
  const [plan, csv, move] = await Promise.all([site("/plan/plan.json"), p && site("/vendor/passport-index-tidy-iso3.csv", 86400), site(`/immigration/data/${iso}.json`).catch(() => null)]);
  const local = (await site("/places.json", 3600).catch(() => null))?.countries.find(x => x.iso3 === iso);   // a country with its own section
  const guide = local && await site(`/${local.id}/events.json`, 900).catch(() => null), m = +(from ?? today).slice(5, 7) - 1;
  const risk = plan[iso], on = searchOccurrences(data, params({country: c.cca2, from, to, limit: 10}), today);
  return {
    country: c.name.common, iso3: iso, capital: c.capital?.[0] ?? null,
    currency: Object.entries(c.currencies ?? {}).map(([code, x]) => `${x.name} (${code})`), languages: Object.values(c.languages ?? {}),
    visa: p ? {passport: p.name.common, ...visaRule(csv, p.cca3, iso), note: "Tourist entry, from a public table. Check with the embassy before booking."} : "Give a passport to get the entry rule.",
    emergency: risk?.n ?? [],
    risk: risk ? {score: risk.risk, of: 10, level: risk.cls, top: Object.entries(risk.h).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(h => h[1] > 0).map(h => ({hazard: h[0], score: h[1]}))} : null,
    events: {total: on.total, from: on.query.from, to: on.query.to, first: on.results.map(brief)},
    ...(guide ? {
      weather: guide.cities.map(x => ({city: x.name, month: m + 1, high: x.climate.high[m], low: x.climate.low[m], rainMm: x.climate.rain[m], rainDays: x.climate.days[m], usually: {some: "some rain"}[x.verdict[m]] ?? x.verdict[m]})),
      everyWeek: guide.regular.map(x => ({name: x.name, city: x.city, days: x.days, time: x.time, source: x.source})),
      thingsToDo: "Ask find_experiences (GET /v1/things) for tours, classes, shows and parks with prices; request_offers asks local companies."
    } : {}),
    links: {...(guide ? {whatsOn: `${SITE}/${local.id}/`, allAsData: `${SITE}/${local.id}/events.json`, thingsToDo: `${SITE}/${local.id}/things-to-do/`} : {}), visa: `${SITE}/passport/#${iso}`, safety: `${SITE}/plan/#${iso}`, government: `${SITE}/gov/#${iso}`},
    ...(move ? {movingThere: `Ask immigration_routes for ${c.name.common}: ${move.routes.filter(r => r.status === "open").length} open routes.`} : {}),
    sources: ["Passport Index dataset (visa)", "INFORM Risk Index (risk)", "Wikidata (emergency numbers)", "CIV FM event calendars"]
  };
}

export async function immigration({country, type}, {site, need}) {
  const c = await need(country);
  const [d, checked] = await Promise.all([site(`/immigration/data/${c.cca3}.json`).catch(() => null), site("/immigration/checked.json")]);
  if (!d) throw Object.assign(new Error(`CIV FM has not researched immigration routes for ${c.name.common} yet. That does not mean there are none.`), {status: 404});
  const all = routesOf(d, checked), types = [...new Set(all.map(x => x.r.type))];
  if (type && !types.includes(type)) throw Object.assign(new Error(`No ${type} route listed for ${c.name.common}. Types here: ${types.join(", ")}.`), {status: 404});
  return {
    country: c.name.common, authority: d.authority,
    routes: all.filter(x => !type || x.r.type === type).map(({r, c: [state, day]}) => ({type: r.type, name: r.name, who: r.who, needs: r.needs, stay: r.stay, permanent: r.leads, status: r.status, official: r.url, pageChecked: state === "ok" ? day : null})),
    note: "A guide, not legal advice. pageChecked is the day we last read the government page; null means that site blocks automated checks."
  };
}

// "sport/utmb/utmb-mont-blanc", its page address, a slug or an id
export const occurrence = (data, ref) => {
  const path = String(ref ?? "").replace(SITE, "").replace(/^\/|\/$/g, "");
  return path.includes("/") ? data.results.find(o => o.page === `${SITE}/${path}/`) ?? getOccurrence(data, path) : getOccurrence(data, path);
};
