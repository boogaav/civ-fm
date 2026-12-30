// What a 2027 search page can be about: a kind of event, and a place. Used by the worker (which phrases do
// people search?) and by build_2027.mjs (which events belong on the page?).
import {readFileSync} from "node:fs";
const REGION = Object.fromEntries(JSON.parse(readFileSync(new URL("../vendor/world-countries.json", import.meta.url), "utf8")).map(c => [c.cca2, c.region]));
export const YEAR = "2027", MIN = 8;   // fewer real events than this is a thin page: never built
const sub = (...s) => e => s.includes(e.category + "/" + e.subcategory), tag = (test, ...g) => e => test(e) && e.genres.some(x => g.some(y => x.includes(y)));
const music = sub("music/festivals"), conf = sub("tech/conferences"), exact = (test, g) => e => test(e) && e.genres.includes(g);

// hub: the worldwide page that already answers the phrase without a place, so no second one is made
export const KINDS = [
  {id: "festivals", name: "Festivals", test: sub("music/festivals", "food/festivals", "celebrations/carnivals", "arts/film")},
  {id: "music-festivals", name: "Music festivals", test: music, hub: "/music/festivals/"},
  {id: "edm-festivals", name: "EDM festivals", test: tag(music, "electronic", "edm", "techno", "trance", "house")},
  {id: "rock-festivals", name: "Rock festivals", test: tag(music, "rock", "metal", "punk")},
  {id: "jazz-festivals", name: "Jazz festivals", test: tag(music, "jazz")},
  {id: "food-festivals", name: "Food festivals", test: sub("food/festivals"), hub: "/food/festivals/"},
  {id: "film-festivals", name: "Film festivals", test: sub("arts/film"), hub: "/arts/film/"},
  {id: "art-fairs", name: "Art fairs", test: sub("arts/art-design"), hub: "/arts/art-design/"},
  {id: "carnivals", name: "Carnivals", test: sub("celebrations/carnivals"), hub: "/celebrations/carnivals/"},
  {id: "pride", name: "Pride events", ask: "pride", test: sub("celebrations/pride"), hub: "/celebrations/pride/"},
  {id: "sporting-events", name: "Sporting events", test: e => e.category === "sport"},
  {id: "marathons", name: "Marathons", test: tag(sub("sport/endurance"), "marathon", "road running")},
  {id: "trail-running", name: "Trail running races", ask: "trail running", hub: "/sport/utmb/", test: e => e.category === "sport" && e.genres.includes("trail running")},
  {id: "hyrox", name: "HYROX races", ask: "hyrox", test: sub("sport/hyrox"), hub: "/sport/hyrox/"},
  {id: "spartan-race", name: "Spartan races", ask: "spartan race", test: exact(sub("sport/obstacle"), "spartan race")},
  {id: "tough-mudder", name: "Tough Mudder events", ask: "tough mudder", test: exact(sub("sport/obstacle"), "tough mudder")},
  {id: "ironman", name: "Ironman races", ask: "ironman", test: tag(sub("sport/triathlon"), "ironman")},
  {id: "triathlons", name: "Triathlons", ask: "triathlon", test: sub("sport/triathlon"), hub: "/sport/triathlon/"},
  {id: "gran-fondo", name: "Gran fondos", ask: "gran fondo", test: sub("sport/gran-fondo"), hub: "/sport/gran-fondo/"},
  {id: "gravel-races", name: "Gravel races", test: sub("sport/gravel"), hub: "/sport/gravel/"},
  {id: "salsa-festivals", name: "Salsa and bachata festivals", ask: "salsa festival", test: exact(sub("gatherings/dance"), "salsa and bachata")},
  {id: "tango-festivals", name: "Tango festivals", ask: "tango festival", test: exact(sub("gatherings/dance"), "tango")},
  {id: "swing-festivals", name: "Swing dance festivals", ask: "swing dance festival", test: exact(sub("gatherings/dance"), "swing and blues")},
  {id: "motorcycle-rallies", name: "Motorcycle rallies", ask: "motorcycle rally", test: exact(sub("gatherings/road"), "motorcycles")},
  {id: "tattoo-conventions", name: "Tattoo conventions", ask: "tattoo convention", test: exact(sub("arts/tattoo"), "tattoo conventions")},
  {id: "chess-tournaments", name: "Chess tournaments", test: exact(sub("gatherings/games"), "chess and board classics")},
  {id: "poker-tournaments", name: "Poker and card festivals", ask: "poker tournaments", test: exact(sub("gatherings/games"), "poker and cards")},
  {id: "air-shows", name: "Air shows", test: exact(sub("gatherings/sky"), "air shows")},
  {id: "balloon-festivals", name: "Hot-air balloon festivals", ask: "balloon festival", test: exact(sub("gatherings/sky"), "hot-air balloons")},
  {id: "light-festivals", name: "Light festivals", test: exact(sub("gatherings/sky"), "lights and fireworks")},
  {id: "digital-nomad-events", name: "Digital nomad events", ask: "digital nomad", test: exact(sub("gatherings/nomads"), "digital nomads")},
  {id: "tech-conferences", name: "Tech conferences", test: conf, hub: "/tech/conferences/"},
  {id: "ai-conferences", name: "AI conferences", test: exact(conf, "ai")},
  {id: "crypto-conferences", name: "Crypto conferences", test: exact(conf, "crypto")},
  {id: "gaming-events", name: "Gaming events", test: sub("tech/gaming"), hub: "/tech/gaming/"},
  {id: "events", name: "Events", test: () => true, cityOnly: true},        // countries already have /events/in/<country>/
];
const country = (id, name, code, ask = id) => ({id, name, ask, test: e => e.place.country === code});
const city = name => ({id: name.toLowerCase().replaceAll(" ", "-"), name, ask: name.toLowerCase(), city: true, test: e => e.place.name === name || e.place.name.startsWith(name + ",")});
export const PLACES = [
  {id: "", name: "", ask: "", test: () => true},
  {id: "europe", name: "Europe", ask: "europe", test: e => REGION[e.place.country] === "Europe"},
  {id: "asia", name: "Asia", ask: "asia", test: e => REGION[e.place.country] === "Asia"},
  country("usa", "the USA", "US"), country("uk", "the UK", "GB"), country("canada", "Canada", "CA"), country("australia", "Australia", "AU"), country("india", "India", "IN"),
  country("japan", "Japan", "JP"), country("france", "France", "FR"), country("germany", "Germany", "DE"), country("spain", "Spain", "ES"), country("italy", "Italy", "IT"), country("brazil", "Brazil", "BR"),
  country("netherlands", "the Netherlands", "NL"), country("south-africa", "South Africa", "ZA", "south africa"), country("switzerland", "Switzerland", "CH"), country("mexico", "Mexico", "MX"),
  ...["London", "Paris", "New York", "Las Vegas", "Los Angeles", "San Francisco", "Berlin", "Barcelona", "Amsterdam", "Tokyo", "Singapore", "Dubai", "Hong Kong", "Sydney", "Miami", "Lisbon", "Milan"].map(city),
];
// every phrase we could serve, with the events that would be on its page
export function candidates(events) {
  const out = [];
  for (const k of KINDS) for (const p of PLACES) {
    if (k.cityOnly ? !p.city : !p.id && k.hub) continue;
    const rows = events.filter(e => e.end >= YEAR + "-01-01" && e.start < +YEAR + 1 + "-01-01" && k.test(e) && p.test(e));
    if (rows.length >= MIN) out.push({slug: k.id + (p.id ? "-" + p.id : ""), phrase: [k.ask || k.name.toLowerCase(), YEAR, p.ask].filter(Boolean).join(" "), kind: k, place: p, rows});
  }
  return out;
}
export const same = (a, b) => { const A = new Set(a.map(e => e.id)), n = b.filter(e => A.has(e.id)).length; return n / (a.length + b.length - n); };
