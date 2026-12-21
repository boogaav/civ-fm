/* CIV FM v0.3 — all eight channels + GDACS multi-hazard alerts */

const PROXY = "https://civfm-proxy.boogaav.workers.dev";
// static datasets live in vendor/ on this site (see vendor/README.md):
// raw.githubusercontent.com and cdn.jsdelivr.net are blocked on some networks
const VENDOR = new URL("vendor/", document.currentScript.src).href;

const $ = (s) => document.querySelector(s);
const statusEl = $("#status-text");
const setStatus = (html) => (statusEl.innerHTML = html);
const LIVE = '<span class="live">●</span> Live';

const state = {
  channel: null,
  here: null, // {lat, lng, label, country}
  interacted: false,
  timers: {},
  cache: { wb: {} },
  subs: {}, // active sub-dial per channel
};

/* ---------------- map ---------------- */

const map = new maplibregl.Map({
  container: "map",
  style: "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json",
  center: [10, 20],
  zoom: 1.6,
  attributionControl: { compact: true },
});

new ResizeObserver(() => map.resize()).observe(document.getElementById("map"));

map.on("style.load", () => {
  map.setProjection({ type: "globe" });
  addTerminator();
  applyBorders();
  applyTheme();
  // deep links from other pages: ?ch=state&sub=parties[&c=UKR]
  const qp = new URLSearchParams(location.search);
  const ch = qp.get("ch"), sub = qp.get("sub");
  const start = ch && CHANNELS[ch] && document.querySelector(`.chan[data-ch="${ch}"]`) ? ch : "earth";
  if (sub && (CHANNELS[start].subs || []).some((s) => s.id === sub)) state.subs[start] = sub;
  tune(start);
  setStatus(LIVE);
  const locality = qp.get("locality");
  if (locality) {
    getJSON("/api/v1/localities.json").then(({ features }) => {
      if (state.interacted) return;
      const point = features.find(f => f.id === locality);
      if (!point) throw new Error("Unknown locality");
      const [lng, lat] = point.geometry.coordinates;
      state.interacted = true;
      map.jumpTo({ center: [lng, lat], zoom: 8 });
      map.addSource("locality-credit", {
        type: "geojson", data: point,
        attribution: '<a href="https://www.geonames.org/export/">GeoNames (CC BY)</a>'
      });
      map.addLayer({id: "locality-center", type: "circle", source: "locality-credit",
        paint: {"circle-radius": 16, "circle-color": "#75ffbc", "circle-opacity": 0.35}});
      return setHere(lat, lng);
    }).catch(() => setStatus('Town unavailable · <a href="/discover/">Return to directory</a>'));
    return;
  }
  const c3 = (qp.get("c") || "").toUpperCase();
  if (/^[A-Z]{3}$/.test(c3)) loadFacts().then((f) => {
    const c = f.by3[c3];
    if (!c || !c.latlng) return;
    state.interacted = true;
    map.jumpTo({ center: [c.latlng[1], c.latlng[0]], zoom: 3.2 });
    setHere(c.latlng[0], c.latlng[1]);
  }).catch(() => {});
});

/* ---------------- mobile pill placement ---------------- */
// On phones the header block (title, sub-dial, links) varies in height, so
// the alert and ballot pills anchor just below it instead of at fixed offsets.
function placePills() {
  const alerts = $("#alerts"), ballot = $("#ballot"), brand = $("#brand");
  if (!alerts || !brand) return;
  // the HERE panel grows upward and must stop below the header block
  document.documentElement.style.setProperty("--brand-bottom", `${Math.round(brand.getBoundingClientRect().bottom)}px`);
  if (window.innerWidth > 720) { alerts.style.top = ""; if (ballot) ballot.style.top = ""; return; }
  let y = brand.getBoundingClientRect().bottom + 8;
  alerts.style.top = `${y}px`;
  if (!alerts.classList.contains("hidden")) y += alerts.getBoundingClientRect().height + 8;
  if (ballot) ballot.style.top = `${y}px`;
}
new ResizeObserver(placePills).observe(document.getElementById("brand"));
window.addEventListener("resize", placePills);
new MutationObserver(placePills).observe($("#alerts"), { attributes: true, attributeFilter: ["class"] });

/* ---------------- borders toggle ---------------- */
// Off keeps the map quiet (spec rule 6). On emphasizes the basemap's own
// country lines and lifts them above the choropleths so the toggle works on
// data channels too. Remembered per-browser.

const BOUNDARY_IDS = ["boundary_county", "boundary_state", "boundary_country_outline", "boundary_country_inner"];
try { state.borders = localStorage.getItem("civfm-borders") === "on"; } catch (e) { state.borders = false; }

function applyBorders() {
  const on = state.borders;
  for (const id of BOUNDARY_IDS) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, "visibility", on && id === "boundary_country_inner" ? "visible" : "none");
  }
  const btn = $("#btn-borders");
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", String(on));
  if (!on) return;
  map.moveLayer("boundary_country_inner"); // above choropleths and rasters
  map.setPaintProperty("boundary_country_inner", "line-color", "#8b99a8");
  map.setPaintProperty("boundary_country_inner", "line-opacity", 0.75);
  map.setPaintProperty("boundary_country_inner", "line-width",
    ["interpolate", ["linear"], ["zoom"], 1, 0.5, 4, 1, 8, 1.6]);
}

$("#btn-borders").addEventListener("click", () => {
  state.borders = !state.borders;
  try { localStorage.setItem("civfm-borders", state.borders ? "on" : "off"); } catch (e) {}
  applyBorders();
});

/* ---------------- day / night ---------------- */
// Day repaints the dark basemap with Carto Positron's colours: both styles
// share the same layer ids, so only paint changes and every data layer stays.

const BASEMAP = {
  night: "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json",
  day: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json",
};
const basemapPaint = {};
const isDay = () => document.documentElement.dataset.theme === "day";

// Data palettes use near-black greys for "no data" and neutral values; by day
// those read as holes, so every colour headed for the map passes through here.
const DAY_GREYS = { "#2c2c2e": "#dcdce0", "#3a3a3c": "#c7c7cc", "#48484a": "#b5b5ba" };
const dayGrey = (v) =>
  !isDay() || v == null ? v
  : typeof v === "string" ? DAY_GREYS[v.toLowerCase()] || v
  : Array.isArray(v) ? v.map(dayGrey)
  : typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dayGrey(x)]))
  : v;
for (const [fn, wrap] of Object.entries({
  addLayer: (l, ...r) => [l && l.paint ? { ...l, paint: dayGrey(l.paint) } : l, ...r],
  setPaintProperty: (id, k, v, ...r) => [id, k, dayGrey(v), ...r],
  setFeatureState: (f, st, ...r) => [f, dayGrey(st), ...r],
})) {
  const orig = map[fn].bind(map);
  map[fn] = (...a) => orig(...wrap(...a));
}

async function applyTheme() {
  const day = isDay(), btn = $("#btn-theme");
  btn.classList.toggle("on", day);
  btn.setAttribute("aria-pressed", String(day));
  // the page loads Night's basemap, so a Night visitor needs no repaint
  if (!day && !basemapPaint.day) return;
  const mode = day ? "day" : "night";
  try {
    basemapPaint[mode] ||= (await (await fetch(BASEMAP[mode])).json()).layers;
  } catch (e) { return; } // basemap stays as is; the panels have already switched
  if (isDay() !== day) return; // toggled again while fetching
  for (const l of basemapPaint[mode]) {
    if (!map.getLayer(l.id)) continue;
    for (const [k, v] of Object.entries(l.paint || {}))
      if (k.endsWith("color")) map.setPaintProperty(l.id, k, v);
  }
  applyBorders(); // its own line colour wins over the basemap's
}

$("#btn-theme").addEventListener("click", () => {
  const day = !isDay();
  if (day) document.documentElement.dataset.theme = "day";
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem("civfm-theme", day ? "day" : "night"); } catch (e) {}
  applyTheme();
  // redraw the current section so its data layers pick up this mode's greys
  const def = CHANNELS[state.channel];
  if (def && def.applySub) def.applySub(state.subs[state.channel] || def.subs[0].id);
});

/* ---------------- idle spin ---------------- */
// The globe turns by default. Any touch pauses it; it picks up again after a
// few idle seconds, and only while zoomed out far enough to be looking at the
// planet rather than studying a place. The Spin toggle is remembered.

const SPIN = { degPerSec: 2, resumeMs: 6000, maxZoom: 3.2, last: 0, idleSince: 0, ready: false };
try {
  const saved = localStorage.getItem("civfm-spin");
  state.spin = saved ? saved === "on" : !matchMedia("(prefers-reduced-motion: reduce)").matches;
} catch (e) { state.spin = true; }

const spinTouch = () => { state.interacted = true; SPIN.idleSince = performance.now(); };
["pointerdown", "pointermove", "wheel", "touchstart", "touchmove"].forEach((ev) =>
  map.getCanvas().addEventListener(ev, (e) => {
    // moving the mouse over the globe is not a touch; dragging it is
    if (ev === "pointermove" && !e.buttons) return;
    spinTouch();
  }, { passive: true })
);
map.once("load", () => (SPIN.ready = true));

function applySpin() {
  const b = $("#btn-spin");
  if (!b) return;
  b.classList.toggle("on", state.spin);
  b.setAttribute("aria-pressed", state.spin);
}
$("#btn-spin")?.addEventListener("click", () => {
  state.spin = !state.spin;
  SPIN.idleSince = 0; // turning it on starts it at once
  try { localStorage.setItem("civfm-spin", state.spin ? "on" : "off"); } catch (e) {}
  applySpin();
});
applySpin();

(function spin(now) {
  requestAnimationFrame(spin);
  const dt = Math.min(now - SPIN.last, 100) || 0; // a tab coming back must not jump
  SPIN.last = now;
  if (!state.spin || !SPIN.ready) return;
  // a fly-to or a drag in progress owns the camera, and counts as a touch
  if (map.isMoving()) { SPIN.idleSince = now; return; }
  if (now - SPIN.idleSince < SPIN.resumeMs) return;
  // full speed zoomed out, easing to a stop on the way in
  const k = Math.max(0, Math.min(1, (SPIN.maxZoom - map.getZoom()) / 1.2));
  if (!k) return;
  const c = map.getCenter();
  map.jumpTo({ center: [c.lng + (SPIN.degPerSec * k * dt) / 1000, c.lat] });
})(performance.now());

/* ---------------- solar / terminator ---------------- */

function subsolarPoint(date) {
  const rad = Math.PI / 180;
  const d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const L = (280.46 + 0.9856474 * d) % 360;
  const g = ((357.528 + 0.9856003 * d) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * d) * rad;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda)) / rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / rad;
  const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  let lng = ((ra - gmst) % 360 + 540) % 360 - 180;
  return { lat: decl, lng };
}

function nightPolygon() {
  const sun = subsolarPoint(new Date());
  const rad = Math.PI / 180;
  const pts = [];
  for (let lng = -180; lng <= 180; lng += 2) {
    const H = (lng - sun.lng) * rad;
    const lat = Math.atan(-Math.cos(H) / Math.tan(sun.lat * rad)) / rad;
    pts.push([lng, lat]);
  }
  const pole = sun.lat > 0 ? -90 : 90;
  pts.push([180, pole], [-180, pole], pts[0]);
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}

function addTerminator() {
  map.addSource("terminator", { type: "geojson", data: nightPolygon() });
  map.addLayer({
    id: "terminator-fill",
    type: "fill",
    source: "terminator",
    paint: { "fill-color": "#000000", "fill-opacity": 0.4 },
  });
  state.timers.terminator = setInterval(() => {
    const src = map.getSource("terminator");
    if (src) src.setData(nightPolygon());
  }, 60000);
}

/* ---------------- utils ---------------- */

function haversine(a, b) {
  const rad = Math.PI / 180;
  const R = 6371;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const WMO = {
  0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "overcast",
  45: "fog", 48: "rime fog", 51: "drizzle", 53: "drizzle", 55: "drizzle",
  61: "light rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "freezing rain",
  71: "light snow", 73: "snow", 75: "heavy snow", 77: "snow grains",
  80: "showers", 81: "showers", 82: "violent showers",
  85: "snow showers", 86: "snow showers", 95: "thunderstorm", 96: "thunderstorm", 99: "hail storm",
};

const aqiClass = (aqi) =>
  aqi == null ? "" : aqi <= 50 ? "good" : aqi <= 100 ? "warn" : "bad";

async function getJSON(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const fmtTime = (s) => (s ? s.slice(11, 16) : "—");

function fmtBig(n) {
  if (n == null) return "—";
  if (n >= 1e9) return (n / 1e9).toFixed(1) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return Math.round(n / 1e3) + "k";
  return String(Math.round(n));
}

/* ---------------- data loaders (cached with TTLs) ---------------- */

// live feeds expire so the map stays current without a reload
const TTL = { quakes: 120e3, gdacs: 300e3, eonet: 900e3, cityTemps: 600e3, flights: 300e3, launches: 900e3, elections: 6 * 3600e3 };

async function cached(key, loader) {
  const e = state.cache[key];
  if (e && e.t && Date.now() - e.t < (TTL[key] ?? Infinity)) return e.v;
  const v = await loader();
  state.cache[key] = { t: Date.now(), v };
  return v;
}

async function loadCityTemps() {
  return cached("cityTemps", loadCityTempsFresh);
}

async function loadCityTempsFresh() {
  const lats = CITIES.map((c) => c[1]).join(",");
  const lngs = CITIES.map((c) => c[2]).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m&timezone=UTC`;
  const data = await getJSON(url);
  const arr = Array.isArray(data) ? data : [data];
  const features = arr.map((d, i) => ({
    type: "Feature",
    properties: { name: CITIES[i][0], temp: d.current?.temperature_2m },
    geometry: { type: "Point", coordinates: [CITIES[i][2], CITIES[i][1]] },
  }));
  return { type: "FeatureCollection", features };
}

async function loadQuakes() {
  return cached("quakes", () =>
    getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson")
  );
}

// GDACS multi-hazard alerts (floods, cyclones, droughts, quakes, fires)
// via the civfm-proxy Worker — gdacs.org itself blocks browser CORS.
const GDACS_TYPES = { EQ: "Earthquake", FL: "Flood", TC: "Cyclone", DR: "Drought", WF: "Wildfire", VO: "Volcano", TS: "Tsunami" };

async function loadGdacs() {
  return cached("gdacs", async () => {
    const raw = await getJSON(`${PROXY}/gdacs`, 20000);
    const byEvent = new Map();
    for (const f of raw.features || []) {
      if (!String(f.id || "").includes("Centroid")) continue;
      const p = f.properties;
      if (byEvent.has(p.eventid)) continue; // first episode per event = latest
      byEvent.set(p.eventid, {
        type: "Feature",
        properties: {
          name: p.name,
          level: p.alertlevel, // Green | Orange | Red
          etype: GDACS_TYPES[p.eventtype] || p.eventtype,
          country: p.country || "",
          from: p.fromdate || "",
          to: p.todate || "",
          ts: Date.parse(p.todate || p.fromdate || "") || 0,
        },
        geometry: f.geometry,
      });
    }
    return { type: "FeatureCollection", features: [...byEvent.values()] };
  });
}

const EONET_COLORS = {
  wildfires: "#ff453a",
  severeStorms: "#64d2ff",
  volcanoes: "#ff9f0a",
  seaLakeIce: "#98989d",
  earthquakes: "#bf5af2",
};

async function loadEonet() {
  return cached("eonet", loadEonetFresh);
}

async function loadEonetFresh() {
  const data = await getJSON("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=400");
  const features = [];
  for (const ev of data.events || []) {
    const cat = ev.categories?.[0]?.id || "other";
    const g = ev.geometry?.[ev.geometry.length - 1];
    if (!g) continue;
    let coords = null;
    if (g.type === "Point") coords = g.coordinates;
    else if (g.type === "Polygon") coords = g.coordinates?.[0]?.[0];
    if (!coords || coords.length < 2) continue;
    features.push({
      type: "Feature",
      properties: {
        title: ev.title, cat,
        color: EONET_COLORS[cat] || "#98989d",
        date: (g.date || "").slice(0, 10),
      },
      geometry: { type: "Point", coordinates: [coords[0], coords[1]] },
    });
  }
  return { type: "FeatureCollection", features };
}

async function loadNews() {
  if (state.cache.news) return state.cache.news;
  // via the proxy: solves CORS permanently, lights up when GDELT recovers
  const data = await getJSON(`${PROXY}/gdelt`);
  const features = (data.features || []).filter((f) => f.geometry?.type === "Point");
  state.cache.news = { type: "FeatureCollection", features };
  return state.cache.news;
}

// Flights are dormant until the Worker can reach a provider (OpenSky blocks
// datacenter egress anonymously; an OAuth secret on the Worker revives this
// with zero client changes). The renderer below extrapolates positions from
// each snapshot using velocity + heading.
async function loadFlights() {
  return cached("flights", async () => {
    const d = await getJSON(`${PROXY}/opensky`);
    if (!d.states?.length) throw new Error("no flights");
    return d; // {t, states: [[lon,lat,v_ms,track,callsign],...]}
  });
}

async function loadLaunches() {
  return cached("launches", async () => {
    const d = await getJSON("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=5", 15000);
    return (d.results || [])
      .map((r) => ({
        name: r.name,
        net: r.net,
        provider: r.launch_service_provider?.name,
        pad: r.pad?.name,
        lat: Number(r.pad?.latitude),
        lon: Number(r.pad?.longitude),
      }))
      .filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lon));
  });
}

// Wikipedia language → country centroid(s); multi-country languages spread
// their pulses across the countries where the language lives.
const WIKI_LANGS = {
  en: [[-98, 39], [-2, 54], [78, 22], [-106, 56], [134, -25], [8, 9]],
  es: [[-4, 40], [-102, 23], [-64, -34], [-74, 4], [-76, -10], [-71, -33]],
  de: [[10, 51], [14, 47], [8, 47]],
  fr: [[2, 46], [-73, 46], [3, 28], [23, -3]],
  ru: [[90, 60], [37, 55]],
  ja: [[138, 36]],
  zh: [[104, 35], [121, 24]],
  pt: [[-53, -11], [-8, 39]],
  it: [[12, 43]],
  ar: [[30, 26], [45, 24], [-7, 32], [44, 33]],
  uk: [[31, 49]],
  pl: [[19, 52]],
  nl: [[5, 52]],
  id: [[113, -1]],
  tr: [[35, 39]],
  vi: [[106, 16]],
  fa: [[53, 32]],
  ko: [[128, 36]],
  sv: [[15, 62]],
  he: [[35, 31]],
  cs: [[15, 50]],
  fi: [[26, 64]],
  hu: [[19, 47]],
  th: [[101, 15]],
  da: [[9, 56]],
  no: [[9, 61]],
  ro: [[25, 46]],
  el: [[22, 39]],
  hi: [[78, 22]],
  bn: [[90, 24]],
  uz: [[64, 41]],
  ca: [[1.5, 41.5]],
  sr: [[21, 44]],
  sk: [[19, 48]],
  bg: [[25, 43]],
};

// country polygons, id = ISO alpha-3
async function loadCountryShapes() {
  if (state.cache.shapes) return state.cache.shapes;
  state.cache.shapes = await getJSON(
    VENDOR + "countries.geo.json",
    20000
  );
  return state.cache.shapes;
}

// country facts (world-countries dataset, slimmed copy in vendor/)
async function loadFacts() {
  if (state.cache.facts) return state.cache.facts;
  const rows = await getJSON(
    VENDOR + "world-countries.json",
    20000
  );
  const by3 = {}, by2 = {};
  for (const r of rows) { by3[r.cca3] = r; by2[r.cca2] = r; }
  state.cache.facts = { by3, by2 };
  return state.cache.facts;
}

// World Bank indicator → {ISO3: {value, year, s}} where s is the yearly
// series since WB_FROM as [[year, value], …], oldest first. The latest value
// is what the maps colour; the series feeds the trend arrows and sparklines.
const WB_FROM = 2005;
const WB_LOCAL_TTL = 24 * 3600e3;

function wbCompact(data) {
  const series = {};
  for (const r of data[1] || []) {
    if (!r.countryiso3code || r.value == null) continue;
    (series[r.countryiso3code] ||= []).push([Number(r.date), r.value]);
  }
  const out = {};
  for (const [c3, s] of Object.entries(series)) {
    s.sort((a, b) => a[0] - b[0]);
    const [year, value] = s[s.length - 1];
    out[c3] = { value, year: String(year), s };
  }
  return out;
}

// The World Bank API answers in 0.2 s one minute and over a minute the next,
// so: a copy from the last 24 h in this browser wins; then the Worker, which
// compacts the series and edge-caches it for 12 h; then the API directly.
// A failure returns an empty table (readouts show "—") and never throws, so
// one slow indicator cannot blank a whole channel.
async function wb(code) {
  if (state.cache.wb[code]) return state.cache.wb[code];
  const lsKey = `civfm-wb-${code}`;
  try {
    const hit = JSON.parse(localStorage.getItem(lsKey) || "null");
    if (hit && Date.now() - hit.t < WB_LOCAL_TTL && hit.from === WB_FROM) return (state.cache.wb[code] = hit.d);
  } catch (e) {}
  let out = null;
  try {
    out = await getJSON(`${PROXY}/wb/${code}`, 30000);
  } catch (e) {
    try {
      const data = await getJSON(
        `https://api.worldbank.org/v2/country/all/indicator/${code}?format=json&per_page=20000&date=${WB_FROM}:${new Date().getUTCFullYear()}`,
        30000
      );
      out = wbCompact(data);
    } catch (e2) {}
  }
  if (!out) { state.weak = true; return {}; }
  state.cache.wb[code] = out;
  try { localStorage.setItem(lsKey, JSON.stringify({ t: Date.now(), from: WB_FROM, d: out })); } catch (e) {}
  return out;
}

/* ---------------- trends ---------------- */
// Ten-year direction for any series: change since the value ten years before
// the latest one, plus a sparkline. `pts` reports the change in points (for
// rates and years) instead of percent; `better` colours the arrow.

function tenYear(s) {
  if (!s || s.length < 3) return null;
  const last = s[s.length - 1];
  const base = s.find(([y]) => y >= last[0] - 10);
  if (!base || base[0] === last[0]) return null;
  return { d: last[1] - base[1], from: base, to: last };
}

function fmtDelta(t, pts, digits = 1) {
  if (!t) return "";
  const d = pts ? t.d : t.from[1] ? (t.d / Math.abs(t.from[1])) * 100 : NaN;
  if (!Number.isFinite(d)) return "";
  const sign = d > 0 ? "+" : d < 0 ? "−" : "";
  const n = Math.abs(d);
  return `${sign}${n >= 10 && digits <= 1 ? Math.round(n) : n.toFixed(digits)}${pts ? (digits > 1 ? "" : " pts") : "%"}`;
}

function trend(rec, { pts = false, better = null, label = "", digits = 1 } = {}) {
  const t = tenYear(rec?.s);
  if (!t) return "";
  const s = rec.s.filter(([y]) => y >= t.from[0]);
  const vals = s.map((p) => p[1]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const w = 54, h = 14;
  const pt = s.map(([y, v], i) =>
    `${((y - s[0][0]) / Math.max(1, s[s.length - 1][0] - s[0][0]) * (w - 2) + 1).toFixed(1)},${(h - 1 - ((v - min) / (max - min || 1)) * (h - 2)).toFixed(1)}`
  ).join(" ");
  const flat = (pts ? Math.abs(t.d) < 0.05 * Math.pow(10, 1 - digits) : Math.abs(t.d / (t.from[1] || 1)) < 0.005);
  const dir = flat ? "flat" : t.d > 0 ? "up" : "down";
  const tone = flat || !better ? "" : (dir === better ? " good" : " bad");
  const arrow = flat ? "→" : dir === "up" ? "↗" : "↘";
  return `<span class="tr ${dir}${tone}" title="${label || "Change"} ${t.from[0]} to ${t.to[0]}">` +
    `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pt}"/></svg>` +
    `<b>${arrow} ${fmtDelta(t, pts, digits)}</b><i>since ${t.from[0]}</i></span>`;
}

/* ---------------- choropleth engine ---------------- */

function removeChoro() {
  if (map.getLayer("choro")) map.removeLayer("choro");
  if (map.getSource("choro")) map.removeSource("choro");
}

async function addChoropleth({ values, ramp, fmt, opacity = 0.55, input, pts = false }) {
  removeChoro();
  const shapes = await loadCountryShapes();
  const features = [];
  for (const f of shapes.features) {
    const rec = values[f.id];
    if (!rec) continue;
    const t = tenYear(rec.s);
    features.push({
      ...f,
      properties: { ...f.properties, value: rec.value, year: rec.year || "", d10: t ? fmtDelta(t, pts) : "", from: t ? t.from[0] : 0 },
    });
  }
  map.addSource("choro", { type: "geojson", data: { type: "FeatureCollection", features } });
  const stops = ramp.flatMap(([v, c]) => [v, c]);
  map.addLayer(
    {
      id: "choro",
      type: "fill",
      source: "choro",
      paint: {
        "fill-color": ["interpolate", ["linear"], input || ["get", "value"], ...stops],
        "fill-opacity": opacity,
      },
    },
    "terminator-fill"
  );
  state.choroFmt = fmt;
  ensureChoroHover();
}

function ensureChoroHover() {
  if (!state.choroHoverBound) {
    state.choroHoverBound = true;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
    map.on("mousemove", "choro", (e) => {
      const p = e.features[0].properties;
      popup
        .setLngLat(e.lngLat)
        .setHTML(`<b>${p.name}</b><br>${state.choroFmt(p.value)}${p.year ? ` <span style="color:#98989d">(${p.year})</span>` : ""}` +
          (p.d10 ? `<br><span style="color:#98989d">${p.d10.startsWith("+") ? "↗" : p.d10.startsWith("−") ? "↘" : "→"} ${p.d10} since ${p.from}</span>` : ""))
        .addTo(map);
    });
    map.on("mouseleave", "choro", () => popup.remove());
  }
}

const gradientCSS = (ramp) => ramp.map(([, c]) => c).join(",");

/* ---------------- HERE ---------------- */

let herePin = null;

async function setHere(lat, lng, viaGeolocate) {
  if (typeof showPanel === "function") showPanel("here-panel"); // a new point brings a hidden panel back
  state.here = { lat, lng, label: `${lat.toFixed(2)}, ${lng.toFixed(2)}`, country: null };
  $("#here-hint").classList.add("hidden");
  $("#here-body").classList.remove("hidden");
  $("#here-place").textContent = state.here.label;

  if (!herePin) {
    const el = document.createElement("div");
    el.className = "here-pin";
    herePin = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
  } else {
    herePin.setLngLat([lng, lat]);
  }
  if (viaGeolocate) map.flyTo({ center: [lng, lat], zoom: 4, duration: 2500 });

  renderHere();

  // reverse-geocode + country facts (keyless, CORS-friendly), then re-render
  try {
    const g = await getJSON(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`
    );
    const label = [g.city || g.locality, g.countryName].filter(Boolean).join(", ");
    if (label) {
      state.here.label = label;
      $("#here-place").textContent = label;
    }
    if (g.countryCode) {
      const facts = await loadFacts();
      state.here.country = facts.by2[g.countryCode] || null;
    }
    window.civTrack?.("here", { country: g.countryCode || null, channel: state.channel, sub: state.subs[state.channel] || null, via: viaGeolocate ? "locate" : "click" });
    renderHere();
  } catch (e) {}
}

// clicking point features opens popups; anywhere else sets HERE
const CLICK_GUARD = ["air-cities", "quakes", "eonet", "gdacs", "news"];

map.on("click", (e) => {
  const hits = map.queryRenderedFeatures(e.point, {
    layers: CLICK_GUARD.filter((id) => map.getLayer(id)),
  });
  if (hits.length) return;
  setHere(e.lngLat.lat, ((e.lngLat.lng + 540) % 360) - 180);
});

$("#btn-locate").addEventListener("click", () => {
  if (!navigator.geolocation) return setStatus("Geolocation unavailable");
  setStatus("Locating…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.interacted = true;
      setHere(pos.coords.latitude, pos.coords.longitude, true);
      setStatus(LIVE);
    },
    () => setStatus("Location denied — click the globe instead"),
    { timeout: 8000 }
  );
});

function renderHere() {
  if (!state.channel) return;
  // a few cards work without a point on the globe (the passport picker);
  // a channel offers them through idle()
  if (!state.here) {
    const def = CHANNELS[state.channel];
    const idle = def.idle && def.idle();
    $("#here-hint").classList.toggle("hidden", !!idle);
    $("#here-body").classList.toggle("hidden", !idle);
    if (idle) { const el = document.createElement("div"); $("#here-body").replaceChildren(el); idle(el); }
    return;
  }
  // each render gets its own container, so a slow async renderer from a
  // previous channel writes into a detached node instead of clobbering us
  const host = $("#here-body");
  const el = document.createElement("div");
  host.replaceChildren(el);
  CHANNELS[state.channel].here(el);
  if (typeof drawLinks === "function") drawLinks(host);
}

/* ---------------- channel plumbing ---------------- */

const LAYER_IDS = ["place-line", "place", "future-line", "future", "choro", "grid-lights", "air-cities", "eonet", "gdacs-glow", "gdacs", "quakes-glow", "quakes", "news", "wiki", "flights", "iss-trail"];
const SOURCE_IDS = ["place", "future", "choro", "grid-lights", "air-cities", "quakes", "eonet", "gdacs", "news", "wiki", "flights", "iss-trail"];

function clearChannelLayers() {
  for (const id of LAYER_IDS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of SOURCE_IDS) if (map.getSource(id)) map.removeSource(id);
  for (const t of ["iss", "flights", "launch"]) {
    if (state.timers[t]) { clearInterval(state.timers[t]); state.timers[t] = null; }
  }
  stopWiki();
  if (typeof clearPeopleExtras === "function") clearPeopleExtras();
  if (typeof futureTeardown === "function") futureTeardown();
  if (typeof placeTeardown === "function") placeTeardown();
  if (typeof radioTeardown === "function") radioTeardown();
  if (issMarker) { issMarker.remove(); issMarker = null; }
  if (launchMarker) { launchMarker.remove(); launchMarker = null; }
}

function legend(title, rows) {
  $("#legend").innerHTML =
    `<div class="lg-title">${title}</div>` +
    rows
      .map((r) =>
        r.gradient
          ? `<div class="lg-row"><div class="bar" style="background:linear-gradient(90deg,${r.gradient})"></div></div><div class="lg-row" style="justify-content:space-between"><span>${r.from}</span><span style="margin-left:auto">${r.to}</span></div>`
          : `<div class="lg-row"><span class="dot" style="background:${dayGrey(r.color)}"></span><span>${r.label}</span></div>`
      )
      .join("");
  if (typeof hideButtons !== "undefined" && hideButtons.legend) $("#legend").appendChild(hideButtons.legend);
}

function ro(k, val, cls = "", sub = "", wide = false, tr = "") {
  return `<div class="ro${wide ? " wide" : ""}"><span class="k">${k}</span><span class="val ${cls}">${val}</span>${sub ? `<span class="sub">${sub}</span>` : ""}${tr}</div>`;
}

const tuningHTML = `<div class="readouts">${'<div class="ro wide"><span class="k">Tuning…</span></div>'}</div>`;

function needCountry(el) {
  if (state.here.country) return false;
  el.innerHTML = `<div class="here-hint">No country at this point — set HERE on land for national readouts.</div>`;
  return true;
}

const boundHovers = new Set();

function popupOnHover(layerId, html) {
  if (boundHovers.has(layerId)) return;
  boundHovers.add(layerId);
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
  map.on("mouseenter", layerId, (e) => {
    map.getCanvas().style.cursor = "pointer";
    popup.setLngLat(e.features[0].geometry.coordinates).setHTML(html(e.features[0].properties)).addTo(map);
  });
  map.on("mouseleave", layerId, () => {
    map.getCanvas().style.cursor = "";
    popup.remove();
  });
}

const wbHere = (code) => {
  const c3 = state.here.country?.cca3;
  return c3 ? state.cache.wb[code]?.[c3] : null;
};

/* ---------------- channels ---------------- */

let issMarker = null;
let launchMarker = null;

/* ---- Signal helpers ---- */

const BLIP_LIFE = 5000; // ms a blip stays visible — slow enough for the eye

function startWiki() {
  stopWiki();
  const w = (state.wiki = { events: [], stamps: [], es: null });
  const es = new EventSource("https://stream.wikimedia.org/v2/stream/recentchange");
  es.onmessage = (m) => {
    let d;
    try { d = JSON.parse(m.data); } catch (e) { return; }
    if (d.type !== "edit" || d.bot) return;
    const dom = d.meta?.domain || "";
    if (!dom.endsWith("wikipedia.org")) return;
    const lang = dom.split(".")[0];
    const pts = WIKI_LANGS[lang];
    if (!pts) return;
    const [lon, lat] = pts[(Math.random() * pts.length) | 0];
    w.events.push({
      lon: lon + (Math.random() - 0.5) * 7,
      lat: lat + (Math.random() - 0.5) * 4,
      t: Date.now(),
    });
    if (w.events.length > 400) w.events.splice(0, w.events.length - 400);
    w.stamps.push(Date.now());
    if (d.title) tickerPush(lang, d.title);
    plink((d.length?.new || 0) - (d.length?.old || 0));
  };
  w.es = es;
  state.timers.wiki = setInterval(() => {
    const now = Date.now();
    w.stamps = w.stamps.filter((t) => now - t < 60000);
    const src = map.getSource("wiki");
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: w.events
        .filter((e) => now - e.t < BLIP_LIFE)
        .map((e) => ({
          type: "Feature",
          properties: { age: (now - e.t) / BLIP_LIFE },
          geometry: { type: "Point", coordinates: [e.lon, e.lat] },
        })),
    });
  }, 400);
}

/* live edit ticker — the blips, in words */

function tickerPush(lang, title) {
  const lines = $("#ticker-lines");
  if (!lines) return;
  const div = document.createElement("div");
  div.className = "tline";
  const tl = document.createElement("span");
  tl.className = "tl";
  tl.textContent = lang;
  div.appendChild(tl);
  div.appendChild(document.createTextNode(title));
  lines.prepend(div);
  while (lines.children.length > 4) lines.lastChild.remove();
}

/* "Listen to Wikipedia" — one soft note per edit, pitch by edit size */

let audioCtx = null;
let lastPlink = 0;
function plink(delta) {
  if (!state.soundOn) return;
  const now = performance.now();
  if (now - lastPlink < 180) return; // don't machine-gun at high edit rates
  lastPlink = now;
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  const mag = Math.min(Math.abs(delta || 50), 2000);
  o.type = "sine";
  o.frequency.value = 720 - (mag / 2000) * 480 + Math.random() * 40; // big edits ring lower
  g.gain.setValueAtTime(0.055, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
  o.connect(g).connect(audioCtx.destination);
  o.start();
  o.stop(audioCtx.currentTime + 0.5);
}

$("#btn-sound")?.addEventListener("click", () => {
  state.soundOn = !state.soundOn;
  const b = $("#btn-sound");
  b.textContent = state.soundOn ? "🔊" : "🔈";
  b.classList.toggle("on", state.soundOn);
  if (state.soundOn) audioCtx?.resume?.();
});

/* one-sentence channel framing, fades on its own */

function signalLegend(withNews) {
  legend("Signal — right now", [
    { color: "#ffffff", label: "Each flash: a person editing Wikipedia" },
    { color: "#64d2ff", label: "ISS · live position + trail" },
    { color: "#ff9f0a", label: "Next rocket launch" },
    ...(withNews ? [{ color: "#ffd60a", label: "News events · last 60 min" }] : []),
  ]);
}

function showCaption(text) {
  document.querySelectorAll(".channel-caption").forEach((c) => c.remove());
  const div = document.createElement("div");
  div.className = "channel-caption";
  div.textContent = text;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 7000);
}

function stopWiki() {
  state.wiki?.es?.close();
  if (state.timers.wiki) { clearInterval(state.timers.wiki); state.timers.wiki = null; }
}

// dead-reckon each aircraft along its heading from the snapshot timestamp
function flightsFC() {
  const base = state.cache.flightsBase;
  if (!base) return { type: "FeatureCollection", features: [] };
  const rad = Math.PI / 180;
  const dt = Date.now() / 1000 - base.t;
  const features = [];
  for (const [lon, lat, v, track, callsign] of base.states) {
    const d = v * dt;
    const la = lat + (d * Math.cos(track * rad)) / 111320;
    const lo = lon + (d * Math.sin(track * rad)) / (111320 * Math.cos(lat * rad) || 1);
    if (Math.abs(la) > 85) continue;
    features.push({
      type: "Feature",
      properties: { callsign },
      geometry: { type: "Point", coordinates: [((lo + 540) % 360) - 180, la] },
    });
  }
  return { type: "FeatureCollection", features };
}

function fmtCountdown(net) {
  const ms = new Date(net) - Date.now();
  if (isNaN(ms)) return "—";
  if (ms <= 0) return "T−0";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600),
        m = Math.floor((s % 3600) / 60), sec = s % 60;
  return d > 0
    ? `T−${d}d ${h}h ${m}m`
    : `T−${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

// spare the SSE connection and timers while the tab is hidden
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && READING.active) scheduleReading();
  if (!signalActive()) return;
  if (document.hidden) {
    stopWiki();
    if (state.timers.flights) { clearInterval(state.timers.flights); state.timers.flights = null; }
  } else {
    startWiki();
    if (map.getSource("flights") && !state.timers.flights)
      state.timers.flights = setInterval(() => map.getSource("flights")?.setData(flightsFC()), 2000);
  }
});

/* ---------------- People sub-dials: Reading + Ballot ---------------- */

// country centroids from the shapes file: bbox centre of each country's
// largest ring (so Alaska/Hawaii don't drag the USA into the Pacific)
async function loadCentroids() {
  if (state.cache.centroids) return state.cache.centroids;
  const [shapes, facts] = await Promise.all([loadCountryShapes(), loadFacts()]);
  const out = {};
  for (const f of shapes.features) {
    const cc2 = facts.by3[f.id]?.cca2;
    if (!cc2) continue;
    const rings = f.geometry.type === "Polygon"
      ? [f.geometry.coordinates[0]]
      : f.geometry.coordinates.map((p) => p[0]);
    let best = null, bestA = -1;
    for (const r of rings) {
      let a = 0;
      for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
      a = Math.abs(a);
      if (a > bestA) { bestA = a; best = r; }
    }
    if (!best) continue;
    let minX = 180, maxX = -180, minY = 90, maxY = -90;
    for (const [x, y] of best) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    out[cc2] = { lon: (minX + maxX) / 2, lat: (minY + maxY) / 2, iso3: f.id, name: f.properties.name };
  }
  state.cache.centroids = out;
  return out;
}

function angDist(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  return Math.acos(Math.min(1, Math.max(-1,
    Math.sin(lat1 * r) * Math.sin(lat2 * r) +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r)))) / r;
}

function clearPeopleExtras() {
  for (const id of ["reading-labels", "ballot-regional-fill", "ballot-regional-line", "ballot-today"])
    if (map.getLayer(id)) map.removeLayer(id);
  for (const id of ["reading", "ballot-regional", "ballot-today"])
    if (map.getSource(id)) map.removeSource(id);
  for (const t of ["ballotTick", "ballotCycle", "ballotPulse"])
    if (state.timers[t]) { clearInterval(state.timers[t]); state.timers[t] = null; }
  $("#ballot")?.classList.add("hidden");
  READING.active = false;
}

/* ---- Reading: what each country read yesterday on Wikipedia ---- */

const READING = { data: {}, inflight: new Set(), active: false, t: null };

// the top rows of every country's list are main pages, search and
// maintenance pages in a dozen languages — strip them before taking the top 10
const READ_NOISE_NS = /^(Special|Служебная|Спеціальна|Especial|Spezial|Spécial|Speciale|Speciaal|Specjalna|特別|特殊|특수|Специални|Speciális|Toiminnot|Ειδικό|Özel|ویژه|Đặc_biệt|Wikipedia|Wikipédia|Википедия|Вікіпедія|Portal|Портал|File|Файл|Category|Категория|Категорія|Kategorie|Categoría|Catégorie|Talk|Обсуждение|Обговорення|Help|Довідка|Template|Шаблон|User|Участник|Користувач|Datei|Archivo|Fichier|Plantilla|Vorlage|Modèle|Discusión|Diskussion|Discussion|Utilisateur|Benutzer|Usuario|Ficheiro|Categoria|Usuário|Predefinição|Ajuda|Hilfe|Aide|Ayuda|Media|Медиа|Медіа):/i;
const READ_NOISE_TITLE = /main_page|search|mudanças_recentes|recent_changes|заглавная_страница|головна_сторінка|hauptseite|accueil|portada|página_principal|pagina_principale|strona_główna|メインページ|首页|首頁|대문|الصفحة_الرئيسية|anasayfa|hoofdpagina|huvudsida|صفحهٔ_اصلی|עמוד_ראשי|halaman_utama|trang_chính|hlavní_strana|kezdőlap|etusivu|κύρια_σελίδα|pagina_principală|หน้าหลัก|forside|मुखपृष्ठ|প্রধান_পাতা|bosh_sahifa|главна_страна|hlavná_stránka|начална_страница|^undefined$|^-$/i;

function isReadingNoise(a) {
  const t = a.article || "";
  if (!/wikipedia$/.test(a.project || "")) return true; // commons, wikisource, wikivoyage…
  if (READ_NOISE_NS.test(t) || READ_NOISE_TITLE.test(t)) return true;
  // footer/consent-link artifacts that top the charts in several countries
  if (/^(cookie|http_cookie|cookie_\(|cookies?_\(|wikimedia_foundation|privacy_policy|terms_of_use)/i.test(t)) return true;
  if (a.rank <= 3 && /page|sahifa|strona|strana|стор|страниц|principal|principale/i.test(t)) return true;
  return false;
}

// pageviews lag one day (UTC); fall back one more day if yesterday isn't published yet
function readingDates() {
  const f = (x) => `${x.getUTCFullYear()}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${String(x.getUTCDate()).padStart(2, "0")}`;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  const y = f(d);
  d.setUTCDate(d.getUTCDate() - 1);
  return [y, f(d)];
}

async function fetchReading(cc) {
  if (READING.data[cc]) return READING.data[cc];
  const [d1, d2] = readingDates();
  const key = `civfm-reading-${cc}-${d1.replace(/\//g, "")}`;
  try {
    const c = localStorage.getItem(key);
    if (c) return (READING.data[cc] = JSON.parse(c));
  } catch (e) {}
  // no custom headers: an Api-User-Agent header forces a CORS preflight that
  // the pageviews API doesn't answer, while the plain GET is CORS-open
  let res = null;
  try {
    for (const day of [d1, d2]) {
      const r = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top-per-country/${cc}/all-access/${day}`);
      if (r.ok) { res = { day, json: await r.json() }; break; }
      if (r.status !== 404) break;
    }
  } catch (e) {
    // network/CORS failure: remember it for this session so the scheduler
    // never spins on the same country
    return (READING.data[cc] = { date: null, articles: [], failed: true });
  }
  const items = res?.json?.items?.[0]?.articles || [];
  const articles = items.filter((a) => !isReadingNoise(a)).slice(0, 10).map((a) => ({
    title: a.article.replace(/_/g, " "),
    article: a.article,
    project: a.project,
    views: a.views_ceil,
  }));
  const rec = { date: res ? res.day.replace(/\//g, "-") : null, articles };
  READING.data[cc] = rec;
  if (res) try { localStorage.setItem(key, JSON.stringify(rec)); } catch (e) {}
  return rec;
}

// countries whose centroid is on the visible hemisphere and inside the canvas
function readingVisible() {
  const cents = state.cache.centroids || {};
  const c = map.getCenter(), z = map.getZoom();
  const canvas = map.getCanvas(), W = canvas.clientWidth, H = canvas.clientHeight;
  const maxAng = z < 2.5 ? 80 : z < 4 ? 45 : 25;
  const out = [];
  for (const [cc, p] of Object.entries(cents)) {
    if (angDist(c.lat, c.lng, p.lat, p.lon) > maxAng) continue;
    const pt = map.project([p.lon, p.lat]);
    if (pt.x < -60 || pt.y < -60 || pt.x > W + 60 || pt.y > H + 60) continue;
    out.push(cc);
  }
  return out;
}

// lazy, throttled: only what's in view (HERE first, then by population), 6 at a time
function scheduleReading() {
  if (!READING.active || document.hidden) return;
  const pop = state.cache.wb["SP.POP.TOTL"] || {};
  const cents = state.cache.centroids || {};
  const here = state.here?.country?.cca2;
  let want = readingVisible().filter((cc) => !READING.data[cc] && !READING.inflight.has(cc));
  want.sort((a, b) => (pop[cents[b]?.iso3]?.value || 0) - (pop[cents[a]?.iso3]?.value || 0));
  if (here && !READING.data[here] && !READING.inflight.has(here)) want = [here, ...want.filter((cc) => cc !== here)];
  const slots = 6 - READING.inflight.size;
  for (const cc of want.slice(0, Math.max(0, slots))) {
    READING.inflight.add(cc);
    fetchReading(cc).catch(() => {}).finally(() => {
      READING.inflight.delete(cc);
      updateReadingLabels();
      if (here === cc) renderHere();
      scheduleReading();
    });
  }
}

function updateReadingLabels() {
  const src = map.getSource("reading");
  if (!src) return;
  const cents = state.cache.centroids || {};
  const rows = [];
  for (const [cc, rec] of Object.entries(READING.data)) {
    const top = rec.articles?.[0], c = cents[cc];
    if (top && c) rows.push({ cc, c, top });
  }
  rows.sort((a, b) => b.top.views - a.top.views);
  src.setData({
    type: "FeatureCollection",
    features: rows.map((r, i) => ({
      type: "Feature",
      properties: {
        title: r.top.title, views: r.top.views, cc: r.cc, order: i,
        bucket: r.top.views >= 100000 ? 3 : r.top.views >= 20000 ? 2 : 1,
      },
      geometry: { type: "Point", coordinates: [r.c.lon, r.c.lat] },
    })),
  });
}

async function applyReading() {
  await loadCentroids();
  // muted fill so the labels carry the channel
  removeChoro();
  const [shapes, facts] = await Promise.all([loadCountryShapes(), loadFacts()]);
  map.addSource("choro", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: shapes.features
        .filter((f) => facts.by3[f.id])
        .map((f) => ({ ...f, properties: { name: f.properties.name, value: facts.by3[f.id].cca2, year: "" } })),
    },
  });
  map.addLayer(
    { id: "choro", type: "fill", source: "choro", paint: { "fill-color": "#ffffff", "fill-opacity": 0.05 } },
    "terminator-fill"
  );
  state.choroFmt = (cc) => {
    const t = READING.data[cc]?.articles?.[0]?.title;
    return t ? `Reading: ${t}` : READING.data[cc] ? "no data" : "loading…";
  };
  ensureChoroHover();

  map.addSource("reading", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "reading-labels",
    type: "symbol",
    source: "reading",
    // ~40 most-read countries at globe zoom, more as you zoom in; collision does the rest
    filter: ["<", ["get", "order"], ["step", ["zoom"], 40, 2.5, 90, 3.5, 400]],
    layout: {
      "text-field": ["get", "title"],
      "text-font": ["Noto Sans Regular", "HanWangHeiLight Regular", "NanumBarunGothic Regular"],
      "text-size": ["match", ["get", "bucket"], 3, 14, 2, 12, 10],
      "text-max-width": 8,
      "text-line-height": 1.1,
      "text-padding": 4,
      "symbol-sort-key": ["-", 0, ["get", "views"]],
    },
    paint: {
      "text-color": "#f5f5f7",
      "text-halo-color": "#0b0b0d",
      "text-halo-width": 1.3,
      "text-opacity": ["match", ["get", "bucket"], 3, 1, 2, 0.9, 0.75],
    },
  });
  legend("Mind — what each country read yesterday", [
    { color: "#f5f5f7", label: "Label = #1 Wikipedia article · size = views" },
    { color: "#636366", label: "Wikimedia pageviews · yesterday, UTC" },
  ]);
  showCaption("What each country read yesterday on Wikipedia.");
  READING.active = true;
  updateReadingLabels();
  scheduleReading();
}

map.on("moveend", () => {
  if (!READING.active) return;
  clearTimeout(READING.t);
  READING.t = setTimeout(scheduleReading, 400);
});

async function fetchTrends(cc) {
  const c = state.cache.trends?.[cc];
  if (c && Date.now() - c.t < 900e3) return c.items;
  const d = await getJSON(`${PROXY}/trends?geo=${cc}`, 10000);
  (state.cache.trends ??= {})[cc] = { t: Date.now(), items: d.items || [] };
  return d.items || [];
}

async function hereReading(el) {
  if (needCountry(el)) return;
  const c = state.here.country, cc = c.cca2;
  el.innerHTML = tuningHTML;
  let rec = null;
  try { rec = await fetchReading(cc); } catch (e) {}
  if (state.channel !== "mind" || state.subs.mind !== "reading") return;
  if (!rec || !rec.articles.length) {
    el.innerHTML = `<div class="here-hint">Wikipedia's top list for ${c.name.common} is unavailable right now.</div>`;
    return;
  }
  const items = rec.articles.map((a, i) =>
    `<li><span class="n">${i + 1}</span><a href="https://${a.project}.org/wiki/${encodeURIComponent(a.article)}" target="_blank" rel="noopener">${a.title}</a><span class="v">${fmtBig(a.views)}</span></li>`
  ).join("");
  el.innerHTML =
    `<div class="ro wide"><span class="k">${c.name.common} read yesterday · UTC ${rec.date || ""}</span>` +
    `<ul class="plist">${items}</ul>` +
    `<div class="psrc">Wikimedia pageviews · top-per-country</div></div>` +
    `<div id="trends-slot"></div>`;
  fetchTrends(cc).then((items) => {
    const slot = $("#trends-slot");
    if (!slot || !items.length) return;
    slot.innerHTML =
      `<div class="ro wide" style="margin-top:7px"><span class="k">Searching now · Google Trends</span>` +
      `<ul class="plist">${items.slice(0, 5).map((t) => `<li><a>${t.title}</a><span class="v">${t.traffic}</span></li>`).join("")}</ul></div>`;
  }).catch(() => {}); // trends are a bonus — silence is the failure mode
}

/* ---- Ballot: days until each country votes (Wikidata) ---- */

const BALLOT = { natByCc: {}, allByCc: {}, next: [], idx: 0 };

async function loadElections() {
  return cached("elections", async () => {
    try {
      const d = await getJSON(`${PROXY}/elections`, 30000);
      if (!d.elections) throw new Error("bad payload");
      try { localStorage.setItem("civfm-elections", JSON.stringify(d)); } catch (e) {}
      return d;
    } catch (e) {
      // last good copy beats a blank globe
      try { const c = localStorage.getItem("civfm-elections"); if (c) return JSON.parse(c); } catch (e2) {}
      throw e;
    }
  });
}

function daysUntil(dateStr) {
  const t = Date.UTC(+dateStr.slice(0, 4), +dateStr.slice(5, 7) - 1, +dateStr.slice(8, 10));
  const n = new Date();
  return Math.round((t - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86400000);
}

const shortKind = (label) =>
  (label.toLowerCase().match(/presidential|legislative|parliamentary|general|federal|referendum|senate|congress/) || ["election"])[0];

const ballotColor = (days) => ["interpolate", ["linear"], days, ...RAMPS.ballot.flatMap(([v, c]) => [v, c])];

async function applyBallot() {
  showCaption("Days until each country votes. Source: Wikidata.");
  let data = null;
  try { data = await loadElections(); } catch (e) {}
  const [shapes, facts] = await Promise.all([loadCountryShapes(), loadFacts(), loadCentroids()]);
  if (!data) {
    removeChoro();
    legend("State — upcoming elections", [{ color: "#636366", label: "Wikidata is unavailable right now" }]);
    return;
  }
  const natByCc = {}, allByCc = {};
  for (const e of data.elections) {
    if (!e.cc || daysUntil(e.date) < 0) continue;
    (allByCc[e.cc] ??= []).push(e);
    if (e.tier === "national" && !natByCc[e.cc]) natByCc[e.cc] = e; // list is date-sorted
  }
  BALLOT.natByCc = natByCc; BALLOT.allByCc = allByCc;

  const values = {};
  for (const [cc, e] of Object.entries(natByCc)) {
    const iso3 = facts.by2[cc]?.cca3;
    if (iso3) values[iso3] = { value: daysUntil(e.date), year: `${e.label} · ${e.date}` };
  }
  await addChoropleth({
    values, ramp: RAMPS.ballot, opacity: 0.6,
    fmt: (d) => (d === 0 ? "Votes today" : `National vote in ${d} days`),
  });

  // regional / by-election only: light tint + dashed outline, never a full fill
  const regional = [];
  for (const f of shapes.features) {
    const cc = facts.by3[f.id]?.cca2;
    if (!cc || natByCc[cc] || !allByCc[cc]) continue;
    const e = allByCc[cc][0];
    regional.push({ ...f, properties: { name: f.properties.name, days: daysUntil(e.date), label: e.label } });
  }
  map.addSource("ballot-regional", { type: "geojson", data: { type: "FeatureCollection", features: regional } });
  map.addLayer({ id: "ballot-regional-fill", type: "fill", source: "ballot-regional",
    paint: { "fill-color": ballotColor(["get", "days"]), "fill-opacity": 0.16 } }, "terminator-fill");
  map.addLayer({ id: "ballot-regional-line", type: "line", source: "ballot-regional",
    paint: { "line-color": ballotColor(["get", "days"]), "line-width": 1, "line-dasharray": [2, 2], "line-opacity": 0.8 } });

  // election day: pulse
  const today = shapes.features.filter((f) => {
    const cc = facts.by3[f.id]?.cca2;
    return cc && natByCc[cc] && daysUntil(natByCc[cc].date) === 0;
  });
  if (today.length) {
    map.addSource("ballot-today", { type: "geojson", data: { type: "FeatureCollection", features: today } });
    map.addLayer({ id: "ballot-today", type: "fill", source: "ballot-today", paint: { "fill-color": "#ff453a", "fill-opacity": 0.5 } });
    state.timers.ballotPulse = setInterval(() => {
      if (document.hidden || !map.getLayer("ballot-today")) return;
      map.setPaintProperty("ballot-today", "fill-opacity", 0.3 + 0.35 * Math.abs(Math.sin(Date.now() / 450)));
    }, 60);
  }

  legend("State — days until the next national vote", [
    { gradient: gradientCSS(RAMPS.ballot.slice(0, 5)), from: "Today", to: "1 year" },
    { color: "#3a3a3c", label: "Grey = beyond a year · dashed = regional or by-election only" },
    { color: "#636366", label: "Wikidata · scheduled elections through 2027" },
  ]);
  startBallotPill(Object.values(natByCc).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3));
}

function startBallotPill(next) {
  const pill = $("#ballot");
  BALLOT.next = next; BALLOT.idx = 0;
  if (!next.length) return pill.classList.add("hidden");
  const render = () => {
    const e = next[BALLOT.idx % next.length];
    pill.innerHTML =
      `<span class="bdot"></span><span class="bk">NEXT VOTE</span>` +
      `<span>${e.countryLabel || e.cc} ${shortKind(e.label)}</span>` +
      `<span class="bt">${fmtCountdown(e.date + "T00:00:00Z")}</span>`;
    pill.onclick = async () => {
      const c = state.cache.centroids?.[e.cc];
      if (!c) return;
      state.interacted = true;
      if (state.channel !== "state" || state.subs.state !== "vote") {
        await tune("state");
        if (state.subs.state !== "vote") await CHANNELS.state.applySub("vote");
      }
      map.flyTo({ center: [c.lon, c.lat], zoom: 4, duration: 1800 });
    };
  };
  render();
  pill.classList.remove("hidden");
  state.timers.ballotTick = setInterval(() => { if (!document.hidden) render(); }, 1000);
  state.timers.ballotCycle = setInterval(() => { BALLOT.idx++; }, 6000);
}

function hereBallot(el) {
  if (needCountry(el)) return;
  const c = state.here.country, cc = c.cca2;
  const list = BALLOT.allByCc[cc] || [];
  const nat = BALLOT.natByCc[cc];
  const head = nat
    ? ro("Next national election here", `${daysUntil(nat.date)} <small>days</small>`, daysUntil(nat.date) <= 30 ? "bad" : daysUntil(nat.date) <= 180 ? "warn" : "", `${nat.label} · ${nat.date}`, true)
    : ro("Next election here", Object.keys(BALLOT.allByCc).length ? "None" : "—", "", Object.keys(BALLOT.allByCc).length ? "no national vote scheduled on Wikidata" : "Wikidata unavailable", true);
  const items = list.slice(0, 8).map((e) =>
    `<li><span class="v">${e.date}</span><a href="https://www.wikidata.org/wiki/${e.qid}" target="_blank" rel="noopener" title="Open on Wikidata">${e.label}</a><span class="tier ${e.tier}">${e.tier}</span></li>`
  ).join("");
  el.innerHTML =
    `<div class="readouts">${head}` +
    (items ? `<div class="ro wide"><span class="k">Scheduled in ${c.name.common}</span><ul class="plist">${items}</ul><div class="psrc">Each line links to its Wikidata item</div></div>` : "") +
    `</div>`;
}


/* ---------------- Money: curated tax rates ---------------- */

function taxValues(layer) {
  const key = `tax:${layer}`;
  if (state.cache[key]) return state.cache[key];
  const facts = state.cache.facts;
  if (!facts) return {};
  const out = {};
  for (const [cc, [rate, note]] of Object.entries(TAXES[layer])) {
    const iso3 = facts.by2[cc]?.cca3;
    if (iso3) out[iso3] = { value: rate, year: note };
  }
  return (state.cache[key] = out);
}

const taxHere = (layer) => {
  const cc = state.here?.country?.cca2;
  const rec = cc && TAXES[layer][cc];
  return rec ? { rate: rec[0], note: rec[1] } : null;
};

// Signal lives inside People now; every live-feed guard asks this instead of the channel
const signalActive = () => state.channel === "mind" && state.subs.mind === "signal";

/* ---------------- Body sub-dials: what's legal here ---------------- */

const SUBST_COLORS = {
  legal: "#30d158", yes: "#30d158",
  decrim: "#66d4cf", partial: "#66d4cf",
  medical: "#ffd60a", restricted: "#ffd60a",
  mixed: "#bf5af2",
  illegal: "#48484a", no: "#48484a",
  severe: "#ff453a", banned: "#ff453a",
};

const SUBST_LAYERS = {
  cannabis: { label: "Cannabis", title: "Body — cannabis law",
    statuses: { legal: "Legal (recreational)", mixed: "Varies by state / region", decrim: "Decriminalised / tolerated", medical: "Medical only", illegal: "Illegal", severe: "Illegal · severe penalties" } },
  alcohol: { label: "Alcohol", title: "Body — alcohol law",
    statuses: { legal: "Legal", restricted: "Restricted (permits, dry regions)", banned: "Banned" } },
  tobacco: { label: "Tobacco", title: "Body — tobacco & nicotine vapes",
    statuses: { legal: "Tobacco and vapes legal", restricted: "Vapes prescription-only / tobacco sales restricted", banned: "Nicotine vapes banned" } },
  psychedelics: { label: "Psychedelics", title: "Body — psilocybin & natural psychedelics",
    statuses: { legal: "Legal / unregulated", decrim: "Decriminalised / traditional use", medical: "Medical only", mixed: "Varies by state", illegal: "Illegal", severe: "Illegal · severe penalties" } },
  decrim: { label: "Decrim", title: "Body — personal drug use decriminalised",
    statuses: { yes: "All drugs (personal use)", partial: "Cannabis only", no: "Not decriminalised" } },
};

const substStatus = (layer, cc) => {
  const table = SUBSTANCES[layer];
  const rec = cc && table[cc];
  return rec ? { status: rec[0], note: rec[1] } : { status: table.default, note: "" };
};

// categorical sibling of addChoropleth: value is a status string, "year" carries the note
async function addCategoricalChoro({ layer, opacity = 0.62 }) {
  removeChoro();
  const def = SUBST_LAYERS[layer];
  const [shapes, facts] = await Promise.all([loadCountryShapes(), loadFacts()]);
  const features = [];
  for (const f of shapes.features) {
    const cc = facts.by3[f.id]?.cca2;
    if (!cc) continue;
    const { status, note } = substStatus(layer, cc);
    features.push({ ...f, properties: { name: f.properties.name, value: status, year: note } });
  }
  map.addSource("choro", { type: "geojson", data: { type: "FeatureCollection", features } });
  const match = ["match", ["get", "value"]];
  for (const [st, col] of Object.entries(SUBST_COLORS)) match.push(st, col);
  match.push("#48484a");
  map.addLayer(
    { id: "choro", type: "fill", source: "choro", paint: { "fill-color": match, "fill-opacity": opacity } },
    "terminator-fill"
  );
  state.choroFmt = (st) => def.statuses[st] || st;
  ensureChoroHover();
  legend(def.title, [
    ...Object.entries(def.statuses).map(([st, label]) => ({ color: SUBST_COLORS[st], label })),
    { color: "transparent", label: `Curated snapshot · ${SUBSTANCES.updated} · verify locally` },
  ]);
}

function hereSubstances(el) {
  if (needCountry(el)) return;
  const c = state.here.country, cc = c.cca2;
  const rows = Object.entries(SUBST_LAYERS).map(([layer, def]) => {
    const { status, note } = substStatus(layer, cc);
    return `<li><span class="sk">${def.label}</span><span><span class="st"><i style="background:${SUBST_COLORS[status]}"></i>${def.statuses[status] || status}</span>${note ? `<span class="sn">${note}</span>` : ""}</span></li>`;
  }).join("");
  el.innerHTML =
    `<div class="ro wide"><span class="k">What's legal in ${c.name.common}</span><ul class="subst">${rows}</ul>` +
    `<div class="psrc">Curated snapshot, ${SUBSTANCES.updated}. Laws change — verify before you travel.</div></div>`;
}

/* ---- People › State and Faith: political system, religion, the constitution ---- */
// civic/civic.json is baked by civic/build_civic.py from the CIA World Factbook
// (public domain) and the Constitute Project's list of constitutions in force.

const GOV_COLORS = {
  "Parliamentary republic": "#30d158", "Semi-presidential republic": "#66d4cf", "Presidential republic": "#0a84ff",
  "Constitutional monarchy": "#bf5af2", "Absolute monarchy": "#ff9f0a", "One-party state": "#ff453a",
  "Theocracy": "#ffd60a", "Military or transitional": "#8e4b2a", "Dependency or territory": "#636366", "Other system": "#3a3a3c",
};
const FAITH_COLORS = {
  Christian: "#0a84ff", Muslim: "#30d158", Hindu: "#ff9f0a", Buddhist: "#ffd60a", Jewish: "#64d2ff",
  "Folk and traditional": "#bf5af2", Unaffiliated: "#98989d", Other: "#3a3a3c",
};

async function loadCivic() {
  if (state.cache.civic) return state.cache.civic;
  state.cache.civic = await getJSON(new URL("civic/civic.json", document.baseURI).href, 30000);
  return state.cache.civic;
}

const civicHere = () => state.here?.country && state.cache.civic?.c[state.here.country.cca3];

async function applyCivic(which) {
  removeChoro();
  const [civic, shapes] = await Promise.all([loadCivic(), loadCountryShapes()]);
  const colors = which === "state" ? GOV_COLORS : FAITH_COLORS;
  const features = [];
  for (const f of shapes.features) {
    const v = civic.c[f.id];
    if (!v) continue;
    const cls = which === "state" ? v.govClass : v.religions.major;
    const detail = which === "state" ? v.gov : (v.religions.share != null ? `${v.religions.share}% ${v.religions.major.toLowerCase()}` : v.religions.parts[0]?.[0] || "");
    features.push({ ...f, properties: { name: f.properties.name, value: cls, year: detail } });
  }
  map.addSource("choro", { type: "geojson", data: { type: "FeatureCollection", features } });
  const match = ["match", ["get", "value"]];
  for (const [k, col] of Object.entries(colors)) match.push(k, col);
  match.push("#3a3a3c");
  map.addLayer({ id: "choro", type: "fill", source: "choro", paint: { "fill-color": match, "fill-opacity": 0.62 } }, "terminator-fill");
  state.choroFmt = (v) => v;
  ensureChoroHover();
  legend(which === "state" ? "State — political system" : "Mind — largest religion", [
    ...Object.entries(colors).map(([k, color]) => ({ color, label: k })),
    { color: "transparent", label: "CIA World Factbook, public domain" },
  ]);
}

function civicRow(k, v, wide = true) {
  return v ? `<div class="ro${wide ? " wide" : ""}"><span class="k">${k}</span><span class="civ">${v}</span></div>` : "";
}

async function hereState(el) {
  if (needCountry(el)) return;
  el.innerHTML = tuningHTML;
  try { await loadCivic(); } catch (e) { el.innerHTML = `<div class="here-hint">Government data unreachable right now.</div>`; return; }
  if (!el.isConnected) return;
  const c = state.here.country, v = civicHere();
  if (!v) { el.innerHTML = `<div class="here-hint">No government record for ${c.name.common}.</div>`; return; }
  const L = v.legis || {}, K = v.const || {};
  const legis = L.name ? `${L.name}${L.structure ? `, ${L.structure}` : ""}${L.seats ? ` · ${L.seats}` : ""}${L.term ? ` · ${L.term} terms` : ""}${L.women ? ` · ${L.women} women` : ""}` : "";
  const constLine = [K.hist, K.enacted && K.title ? `In force: ${K.title}${K.amended ? ` (amended ${K.amended} times)` : ""}` : ""].filter(Boolean).join(" · ");
  el.innerHTML =
    `<div class="readouts">` +
    `<div class="ro wide"><span class="k">Political system</span><span class="val" style="font-size:15px">${v.gov || "—"}</span><span class="sub">${v.govClass}${v.legal ? ` · ${v.legal}` : ""}</span></div>` +
    civicRow("Head of state", v.chief) +
    (v.head && v.head !== v.chief ? civicRow("Head of government", v.head) : "") +
    civicRow("How leaders are chosen", v.elect) +
    civicRow("Legislature", legis) +
    civicRow("Who votes", v.suffrage) +
    civicRow("Constitution", constLine) +
    civicRow("How it is amended", K.amend) +
    (K.local ? `<a class="ro wide pm-link" href="civic/constitution/?c=${c.cca3}">Read ${c.name.common}'s constitution, full text →</a>` : "") +
    (K.local ? `<a class="ro wide pm-link" href="civic/compare/?c=${c.cca3}">How it compares with every other constitution →</a>` : "") +
    `<a class="ro wide pm-link" href="civic/#${c.cca3}">${c.name.common}'s constitutional brother and family →</a>` +
    `<a class="ro wide pm-link" href="passport/#${c.cca3}">Passport map — where ${c.name.common}'s passport can take you →</a>` +
    `<a class="ro wide pm-link" href="gov/#${c.cca3}">Government and budget — who governs ${c.name.common}, where its money goes →</a>` +
    civicRow("Independence", v.indep) +
    civicRow("National day", v.holiday) +
    `<div class="psrc">CIA World Factbook, public domain${K.local ? " · constitution text: Constitute Project, CC BY-NC" : ""}</div>` +
    `</div>`;
}

async function hereFaith(el) {
  if (needCountry(el)) return;
  el.innerHTML = tuningHTML;
  try { await loadCivic(); } catch (e) { el.innerHTML = `<div class="here-hint">Religion data unreachable right now.</div>`; return; }
  if (!el.isConnected) return;
  const c = state.here.country, v = civicHere();
  if (!v || !v.religions?.text) { el.innerHTML = `<div class="here-hint">No religion record for ${c.name.common}.</div>`; return; }
  const R = v.religions;
  const bars = R.fam.length
    ? `<ul class="faith">${R.fam.filter(([, p]) => p >= 0.5).map(([k, p]) =>
        `<li><span class="fk">${k}</span><span class="fb"><i style="width:${Math.min(100, p)}%;background:${FAITH_COLORS[k] || "#3a3a3c"}"></i></span><span class="fv">${p}%</span></li>`).join("")}</ul>`
    : "";
  const detail = R.parts.length ? `<ul class="plist">${R.parts.map(([n, p]) => `<li><a>${n}</a><span class="v">${p != null ? `${p}%` : ""}</span></li>`).join("")}</ul>` : "";
  el.innerHTML =
    `<div class="readouts">` +
    `<div class="ro wide"><span class="k">Largest religion in ${c.name.common}</span><span class="val">${R.major}${R.share != null ? ` <small>${R.share}%</small>` : ""}</span>${bars}</div>` +
    (detail ? `<div class="ro wide"><span class="k">As reported</span>${detail}</div>` : "") +
    `<div class="psrc">CIA World Factbook, public domain · ${R.text.match(/\d{4}/)?.[0] ? "latest estimate " + R.text.match(/\d{4}(?= est)/)?.[0] : "latest estimate"}</div>` +
    `</div>`;
}

/* ---- State › Parties: who sits in the lower house, and how much of it ---- */
// civic/parties.json from civic/build_parties.py: Factbook or Wikipedia seat
// lists, Wikidata logos and colours, head-of-government's party as "leads".

const PARTY_RAMP = [[20, "#30d158"], [40, "#ffd60a"], [55, "#ff9f0a"], [75, "#ff453a"], [100, "#7a0f0f"]];

async function loadParties() {
  if (state.cache.parties) return state.cache.parties;
  state.cache.parties = await getJSON(new URL("civic/parties.json", document.baseURI).href, 30000);
  return state.cache.parties;
}

async function applyParties() {
  const [P, shapes] = await Promise.all([loadParties(), loadCountryShapes()]);
  const values = {};
  for (const [iso, rec] of Object.entries(P.c)) {
    const top = rec.parties.find((p) => !p.other) || rec.parties[0];
    if (!top || top.pct == null) continue;
    values[iso] = { value: top.pct, year: `${top.name}` };
  }
  await addChoropleth({
    values, ramp: PARTY_RAMP, opacity: 0.6,
    fmt: (v) => `largest party holds ${Math.round(v)}% of seats`,
  });
  legend("State — share of seats held by the largest party", [
    { gradient: gradientCSS(PARTY_RAMP), from: "20% · fragmented", to: "100% · one party" },
    { color: "transparent", label: "Lower or single house · Factbook, Wikipedia, Wikidata" },
  ]);
}

const partyColor = (p) => (p.color && /^[0-9a-f]{6}$/i.test(p.color) ? `#${p.color}` : p.other ? "#636366" : "#4a4a4f");
const initials = (name) => name.split(/[\s\-]+/).filter((w) => /^[A-Za-z\u00C0-\u024F]/.test(w)).slice(0, 3).map((w) => w[0].toUpperCase()).join("");

async function hereParties(el) {
  if (needCountry(el)) return;
  el.innerHTML = tuningHTML;
  let P;
  try { P = await loadParties(); } catch (e) { el.innerHTML = `<div class="here-hint">Party data unreachable right now.</div>`; return; }
  if (!el.isConnected) return;
  const c = state.here.country, rec = P.c[c.cca3];
  if (!rec) { el.innerHTML = `<div class="here-hint">No seat-by-party list for ${c.name.common} yet. ${civicHere()?.legis?.name ? `Its legislature: ${civicHere().legis.name}.` : ""}</div>`; return; }
  const lead = rec.parties.find((p) => p.leads);
  const rows = rec.parties.map((p) => {
    const col = partyColor(p);
    const badge = p.logo
      ? `<img class="plogo" src="civic/logos/${p.qid}.png" alt="" loading="lazy">`
      : `<span class="plogo pini" style="background:${col}">${initials(p.name) || "·"}</span>`;
    return `<li class="${p.leads ? "leads" : ""}${p.other ? " other" : ""}">${badge}` +
      `<span class="pn"><b>${rEsc(p.name)}${p.short && p.short.toLowerCase() !== p.name.toLowerCase() ? ` <small>${rEsc(p.short)}</small>` : ""}</b>` +
      `<span class="pbar"><i style="width:${Math.min(100, p.pct || 0)}%;background:${col}"></i></span></span>` +
      `<span class="pv">${p.seats}<small>${p.pct != null ? ` · ${p.pct}%` : ""}</small>${p.leads ? `<em>leads government</em>` : ""}</span></li>`;
  }).join("");
  el.innerHTML =
    `<div class="readouts">` +
    `<div class="ro wide"><span class="k">${rEsc(rec.house)} · ${rec.total} seats${rec.date ? ` · elected ${rEsc(rec.date)}` : ""}</span>` +
    (lead ? `<span class="val" style="font-size:15px">${rEsc(lead.name)} leads the government with ${lead.pct}% of seats</span>` : `<span class="sub">Seats by party, largest first</span>`) +
    `<ul class="parties">${rows}</ul>` +
    `<div class="psrc">${rec.src === "factbook" ? "CIA World Factbook, public domain" : "English Wikipedia infobox, CC BY-SA"} · logos and colours: Wikidata and Wikimedia Commons · share of the lower or single house, not of cabinet posts</div>` +
    `</div>`;
}

/* ---- State › Tax: how much the state collects, from what, and where it goes ---- */
// World Bank (IMF Government Finance Statistics underneath). Central
// government only: in federations states and cities collect a large share on
// top, so Germany or the USA read low. The card says so.

const TAX_WB = {
  rev: "GC.REV.XGRT.GD.ZS",   // revenue excluding grants, % of GDP
  tax: "GC.TAX.TOTL.GD.ZS",   // tax revenue, % of GDP
  inc: "GC.TAX.YPKG.RV.ZS",   // taxes on income, profits and capital gains, % of revenue
  gds: "GC.TAX.GSRV.RV.ZS",   // taxes on goods and services (VAT, excise), % of revenue
  trd: "GC.TAX.INTT.RV.ZS",   // taxes on international trade, % of revenue
  oth: "GC.TAX.OTHR.RV.ZS",   // other taxes, % of revenue
  soc: "GC.REV.SOCL.ZS",      // social contributions, % of revenue
  exp: "GC.XPN.TOTL.GD.ZS",   // expense, % of GDP
  hea: "SH.XPD.GHED.GD.ZS",   // government health spending, % of GDP
  edu: "SE.XPD.TOTL.GD.ZS",   // government education spending, % of GDP
  mil: "MS.MIL.XPND.GD.ZS",   // military spending, % of GDP
  int: "GC.XPN.INTP.RV.ZS",   // interest payments, % of revenue
  gdp: "NY.GDP.MKTP.CD",      // GDP, current US$
  pop: "SP.POP.TOTL",
};
const TAX_RAMP = [[5, "#2a2a3a"], [15, "#3d4f8c"], [25, "#5e7fe0"], [35, "#a58bf0"], [48, "#f2c4ff"]];
const MIX = [
  ["inc", "Income and profits", "#0a84ff"],
  ["gds", "Goods and services (VAT, excise)", "#30d158"],
  ["soc", "Social contributions", "#bf5af2"],
  ["trd", "Trade and customs", "#ff9f0a"],
  ["oth", "Other taxes", "#ffd60a"],
];

async function applyTax() {
  await Promise.all(Object.values(TAX_WB).map(wb));
  await addChoropleth({
    values: state.cache.wb[TAX_WB.rev] || {},
    ramp: TAX_RAMP, opacity: 0.6,
    fmt: (v) => `government collects ${v.toFixed(1)}% of GDP`,
    pts: true,
  });
  legend("State — what the government collects, % of GDP", [
    { gradient: gradientCSS(TAX_RAMP), from: "5%", to: "48%+" },
    { color: "transparent", label: "Central government revenue, excluding grants · World Bank / IMF" },
  ]);
}

const usd = (v) => (v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(v >= 1e11 ? 0 : 1)}B` : v >= 1e6 ? `$${Math.round(v / 1e6)}M` : `$${Math.round(v).toLocaleString("en")}`);

function hereTax(el) {
  if (needCountry(el)) return;
  const c = state.here.country, g = (k) => wbHere(TAX_WB[k]);
  const rev = g("rev"), tax = g("tax"), gdp = g("gdp"), pop = g("pop"), exp = g("exp");
  if (!rev && !tax) {
    const inc0 = taxHere("income"), corp0 = taxHere("corporate");
    el.innerHTML = `<div class="readouts">` +
      ((inc0 || corp0) ? ro("Top income tax", inc0 ? `${inc0.rate}<small>%</small>` : "—", "", inc0?.note || "", false) + ro("Corporate tax", corp0 ? `${corp0.rate}<small>%</small>` : "—", "", corp0?.note || "", false) : "") +
      `<div class="ro wide"><span class="k">Revenue and spending</span><span class="civ">${c.name.common} does not report its government revenue to the World Bank and IMF series used here.</span></div>` +
      `<div class="psrc">Rates: CIV FM's curated table, 2026.</div></div>`;
    return;
  }
  const head = rev || tax;
  const total = gdp ? (head.value / 100) * gdp.value : null;
  const perHead = total && pop ? total / pop.value : null;
  // where the money comes from: shares of revenue; the remainder is fees, property income, grants
  const parts = MIX.map(([k, label, color]) => { const r = g(k); return r && r.value > 0.05 ? { k, label, color, v: r.value, year: r.year } : null; }).filter(Boolean).sort((a, b) => b.v - a.v);
  const sum = parts.reduce((a, p) => a + p.v, 0);
  const rest = Math.max(0, 100 - sum);
  const bar = parts.length
    ? `<div class="taxbar">${parts.map((p) => `<i style="width:${p.v}%;background:${p.color}" title="${p.label} ${p.v.toFixed(0)}%"></i>`).join("")}${rest > 0.5 ? `<i style="width:${rest}%;background:#48484a" title="Fees, property income, grants and other"></i>` : ""}</div>` +
      `<ul class="taxmix">${parts.map((p) => `<li><span class="sw" style="background:${p.color}"></span><span>${p.label}</span><b>${p.v.toFixed(0)}%</b></li>`).join("")}` +
      (rest > 0.5 ? `<li><span class="sw" style="background:#48484a"></span><span>Fees, property income, grants, other</span><b>${rest.toFixed(0)}%</b></li>` : "") + `</ul>`
    : `<div class="here-hint" style="margin:6px 0 0">No breakdown by source reported.</div>`;
  // where it goes
  const spend = [["hea", "Health"], ["edu", "Education"], ["mil", "Military"]].map(([k, l]) => [l, g(k)]).filter(([, r]) => r);
  const intr = g("int");
  const inc = taxHere("income"), corp = taxHere("corporate");
  el.innerHTML =
    `<div class="readouts">` +
    ro("Collected", `${head.value.toFixed(1)}<small>% of GDP</small>`, "", `${rev ? "all revenue" : "taxes"} · ${head.year}`, false, trend(head, { pts: true, label: "Revenue" })) +
    ro("In money", total ? usd(total) : "—", "", perHead ? `${usd(perHead)} per person a year` : "", false) +
    (rev && tax ? ro("Of which taxes", `${tax.value.toFixed(1)}<small>% of GDP</small>`, "", `${Math.round((tax.value / rev.value) * 100)}% of revenue · ${tax.year}`, false, trend(tax, { pts: true, label: "Tax revenue" })) : "") +
    (exp ? ro("Spent", `${exp.value.toFixed(1)}<small>% of GDP</small>`, exp.value > head.value + 2 ? "warn" : "", exp.value > head.value ? `${(exp.value - head.value).toFixed(1)} pts more than collected` : `within revenue · ${exp.year}`, false) : "") +
    `<div class="ro wide"><span class="k">Where the money comes from · share of revenue</span>${bar}</div>` +
    (spend.length || intr ? `<div class="ro wide"><span class="k">Where some of it goes · % of GDP</span><ul class="taxmix">` +
      spend.map(([l, r]) => `<li><span class="sw" style="background:#98989d"></span><span>${l}</span><b>${r.value.toFixed(1)}%</b><small>${r.year}</small></li>`).join("") +
      (intr ? `<li><span class="sw" style="background:#ff453a"></span><span>Interest on debt</span><b>${intr.value.toFixed(0)}%</b><small>of revenue · ${intr.year}</small></li>` : "") +
      `</ul></div>` : "") +
    ((inc || corp) ? ro("Top income tax", inc ? `${inc.rate}<small>%</small>` : "—", "", inc?.note || "", false) + ro("Corporate tax", corp ? `${corp.rate}<small>%</small>` : "—", "", corp?.note || "", false) : "") +
    `<div class="psrc">World Bank WDI from IMF Government Finance Statistics; central government only, so states and cities in federations collect more on top. Health: WHO; education: UNESCO; military: SIPRI. Rates: CIV FM's curated table.</div>` +
    `</div>`;
}

/* ---- State › Power: who holds it, and for how long ---- */
// civic/power/index.json carries each country's current leader and years in
// office (the map); civic/power/<ISO3>.json lists up to 100 office holders
// and the richest citizens, ranked by position tier and prominence.

const POWER_RAMP = [[0, "#30d158"], [5, "#ffd60a"], [10, "#ff9f0a"], [20, "#ff453a"], [40, "#7a0f0f"]];
const POWER_KINDS = { state: "Head of state", government: "Government", parliament: "Parliament", court: "Courts", money: "Money", military: "Military", region: "Regions and cities", party: "Parties", faith: "Faith", other: "Other" };

async function loadPowerIndex() {
  if (state.cache.powerIndex) return state.cache.powerIndex;
  state.cache.powerIndex = await getJSON(new URL("civic/power/index.json", document.baseURI).href, 30000);
  return state.cache.powerIndex;
}
async function loadPower(iso) {
  state.cache.power ||= {};
  if (state.cache.power[iso]) return state.cache.power[iso];
  state.cache.power[iso] = await getJSON(new URL(`civic/power/${iso}.json`, document.baseURI).href, 30000);
  return state.cache.power[iso];
}

async function applyPower() {
  const [P, shapes] = await Promise.all([loadPowerIndex(), loadCountryShapes()]);
  const values = {};
  for (const [iso, rec] of Object.entries(P.c)) {
    if (rec.years == null) continue;
    values[iso] = { value: rec.years, year: `${rec.leader} · ${rec.role}` };
  }
  await addChoropleth({
    values, ramp: POWER_RAMP, opacity: 0.6,
    fmt: (v) => `leader in office ${Math.round(v)} year${Math.round(v) === 1 ? "" : "s"}`,
  });
  legend("State — years the current leader has held power", [
    { gradient: gradientCSS(POWER_RAMP), from: "new", to: "40+ years" },
    { color: "transparent", label: "Head of government in parliamentary systems, head of state elsewhere · Wikidata" },
  ]);
}

async function herePower(el) {
  if (needCountry(el)) return;
  el.innerHTML = tuningHTML;
  const c = state.here.country;
  let P;
  try { P = await loadPower(c.cca3); } catch (e) { el.innerHTML = `<div class="here-hint">No list of office holders for ${c.name.common} yet.</div>`; return; }
  if (!el.isConnected || state.here.country !== c) return;
  const list = P.people || [];
  if (!list.length) { el.innerHTML = `<div class="here-hint">Wikidata lists no current office holders for ${c.name.common}.</div>`; return; }
  const wiki = (p) => p.w ? `https://en.wikipedia.org/wiki/${encodeURIComponent(p.w)}` : `https://www.wikidata.org/wiki/${p.q}`;
  const row = (p, i) =>
    `<li class="pk-${p.k}"><span class="n">${i + 1}</span>` +
    `<span class="pw"><a href="${wiki(p)}" target="_blank" rel="noopener">${rEsc(p.n)}</a><span class="pr">${rEsc(p.r)}${p.y ? ` · since ${p.y}` : ""}</span></span>` +
    `<span class="pk">${POWER_KINDS[p.k] || ""}</span></li>`;
  const kinds = [...new Set(list.map((p) => p.k))];
  const L = P.leader;
  el.innerHTML =
    `<div class="readouts">` +
    (L ? `<div class="ro wide"><span class="k">Holds power in ${c.name.common}</span><span class="val" style="font-size:16px"><a class="plain" href="${L.w ? `https://en.wikipedia.org/wiki/${encodeURIComponent(L.w)}` : "#"}" target="_blank" rel="noopener">${rEsc(L.name)}</a></span>` +
      `<span class="sub">${rEsc(L.role)}${L.since ? ` · since ${L.since} · ${L.years} year${L.years === 1 ? "" : "s"}` : ""}</span></div>` : "") +
    `<div class="ro wide"><span class="k">${list.length} people with power · office holders and the richest</span>` +
    `<input class="pfind" type="search" placeholder="Find a name or role…" aria-label="Find">` +
    `<div class="pkinds">${kinds.map((k) => `<button data-k="${k}">${POWER_KINDS[k] || k}</button>`).join("")}</div>` +
    `<ol class="plist power" id="power-list">${list.map(row).join("")}</ol>` +
    `<div class="psrc">Wikidata, CC0: people currently holding an office of ${c.name.common}, and citizens with a declared net worth. Ranked by the weight of the office, then by how many Wikipedia editions cover the person. Each name links to Wikipedia.</div>` +
    `</div>`;
  const ol = el.querySelector("#power-list");
  const apply = () => {
    const q = el.querySelector(".pfind").value.trim().toLowerCase();
    const on = [...el.querySelectorAll(".pkinds button.on")].map((b) => b.dataset.k);
    ol.querySelectorAll("li").forEach((li, i) => {
      const p = list[i];
      const okK = !on.length || on.includes(p.k);
      const okQ = !q || (p.n + " " + p.r).toLowerCase().includes(q);
      li.classList.toggle("hidden", !(okK && okQ));
    });
  };
  el.querySelector(".pfind").addEventListener("input", apply);
  el.querySelectorAll(".pkinds button").forEach((b) => b.addEventListener("click", () => { b.classList.toggle("on"); apply(); }));
}

/* ---- State › Passport, Citizenship, Immigration ---- */
// Shares passport-data.js with the Passport page: visa categories, curated
// naturalisation and immigration tables. The visa matrix is the CSV in vendor/.

const PD = window.PASSPORT_DATA;

async function loadVisa() {
  if (state.cache.visa) return state.cache.visa;
  const txt = await (await fetch(VENDOR + "passport-index-tidy-iso3.csv")).text();
  const visa = {};
  for (const line of txt.split("\n").slice(1)) {
    const [p, d, req] = line.trim().split(",");
    if (!p || !d) continue;
    (visa[p] ||= {})[d] = req;
  }
  state.cache.visa = visa;
  return visa;
}

// the passport being drawn: chosen in the card, else the HERE country, else
// the visitor's own country from the Worker's edge, else Ukraine
async function passportIso() {
  if (state.passport) return state.passport;
  if (state.here?.country?.cca3) return (state.passport = state.here.country.cca3);
  try {
    const w = await getJSON(`${PROXY}/whereami`, 5000);
    const facts = await loadFacts();
    const c = w.country && facts.by2[w.country];
    if (c) return (state.passport = c.cca3);
  } catch (e) {}
  return (state.passport = "UKR");
}

// a choropleth whose features carry their own colour and hover text
function addPaintedChoro(features, fmt, opacity = 0.62) {
  removeChoro();
  map.addSource("choro", { type: "geojson", data: { type: "FeatureCollection", features } });
  map.addLayer({ id: "choro", type: "fill", source: "choro", paint: { "fill-color": ["get", "color"], "fill-opacity": opacity } }, "terminator-fill");
  state.choroFmt = fmt || ((v) => v);
  ensureChoroHover();
}

async function applyPassport() {
  const [visa, shapes, facts, iso] = await Promise.all([loadVisa(), loadCountryShapes(), loadFacts(), passportIso()]);
  const reqs = visa[iso] || {};
  const counts = {};
  const features = [];
  for (const f of shapes.features) {
    const req = f.id === iso ? "-1" : reqs[f.id];
    if (req == null) continue;
    const info = PD.classify(req);
    counts[info.cat] = (counts[info.cat] || 0) + 1;
    features.push({ ...f, properties: { name: f.properties.name, value: info.label, year: "", color: PD.CATS[info.cat].color } });
  }
  addPaintedChoro(features);
  const open = PD.OPEN_CATS.reduce((n, c) => n + (counts[c] || 0), 0);
  legend(`State — where a ${facts.by3[iso]?.name.common || iso} passport can go`, [
    ...Object.entries(PD.CATS).filter(([c]) => counts[c]).map(([c, k]) => ({ color: k.color, label: `${k.label} · ${counts[c]}` })),
    { color: "transparent", label: `${open} of ${features.length - 1} destinations without a pre-arranged visa` },
  ]);
  state.passportCounts = counts;
}

async function applyCitizenship() {
  const shapes = await loadCountryShapes();
  const counts = {};
  const features = [];
  for (const f of shapes.features) {
    const rec = PD.NATURALIZATION.data[f.id];
    if (!rec) continue;
    const [years, note] = rec;
    const [, color, label] = PD.citBucket(years);
    counts[label] = (counts[label] || 0) + 1;
    features.push({ ...f, properties: { name: f.properties.name, value: years >= 99 ? "No practical route" : `${years} years of residence`, year: note, color } });
  }
  addPaintedChoro(features);
  legend("State — years of residence before citizenship", [
    ...PD.CIT_BUCKETS.filter(([, , l]) => counts[l]).map(([, color, l]) => ({ color, label: `${l} · ${counts[l]}` })),
    { color: "transparent", label: `Curated ${PD.NATURALIZATION.updated} · standard route · verify locally` },
  ]);
}

async function applyImmigration() {
  const shapes = await loadCountryShapes();
  const counts = {};
  const features = [];
  for (const f of shapes.features) {
    const rec = PD.IMMIGRATION.data[f.id];
    if (!rec) continue;
    const [approach, who] = rec;
    const [color, label] = PD.IMM_APPROACH[approach];
    counts[approach] = (counts[approach] || 0) + 1;
    features.push({ ...f, properties: { name: f.properties.name, value: label, year: who, color } });
  }
  addPaintedChoro(features);
  legend("State — who each country's immigration system attracts", [
    ...Object.entries(PD.IMM_APPROACH).filter(([k]) => counts[k]).map(([k, [color, label]]) => ({ color, label: `${label} · ${counts[k]}` })),
    { color: "transparent", label: `Curated ${PD.IMMIGRATION.updated} · dominant approach only · verify locally` },
  ]);
}

async function herePassport(el) {
  el.innerHTML = tuningHTML;
  let visa, facts, iso;
  try { [visa, facts, iso] = await Promise.all([loadVisa(), loadFacts(), passportIso()]); } catch (e) {
    el.innerHTML = `<div class="here-hint">Visa data unreachable right now.</div>`; return;
  }
  if (!el.isConnected) return;
  const names = Object.keys(visa).filter((c) => facts.by3[c]).sort((a, b) => facts.by3[a].name.common.localeCompare(facts.by3[b].name.common));
  const opts = names.map((c) => `<option value="${c}"${c === iso ? " selected" : ""}>${facts.by3[c].flag || ""} ${facts.by3[c].name.common}</option>`).join("");
  const counts = state.passportCounts || {};
  const open = PD.OPEN_CATS.reduce((n, c) => n + (counts[c] || 0), 0);
  const total = Object.values(counts).reduce((a, b) => a + b, 0) - 1;
  const here = state.here?.country;
  let toHere = "";
  if (here && here.cca3 !== iso) {
    const req = visa[iso]?.[here.cca3];
    if (req != null) {
      const info = PD.classify(req);
      toHere = `<div class="ro wide"><span class="k">To ${here.name.common}</span><span class="val" style="font-size:15px;color:${PD.CATS[info.cat].color}">${info.label}</span></div>`;
    }
  }
  const rows = Object.entries(PD.CATS).filter(([c]) => counts[c] && c !== "home")
    .map(([c, k]) => `<li><span class="n" style="color:${k.color}">●</span><a>${k.label}</a><span class="v">${counts[c]}</span></li>`).join("");
  el.innerHTML =
    `<div class="readouts">` +
    `<div class="ro wide"><span class="k">Passport</span><select id="pp-pick" class="pp-pick" aria-label="Passport">${opts}</select>` +
    `<span class="sub">${open} of ${total} destinations without a pre-arranged visa</span></div>` +
    toHere +
    `<div class="ro wide"><ul class="plist">${rows}</ul></div>` +
    `<a class="ro wide pm-link" href="passport/#${iso}">Open the Passport page for ${facts.by3[iso]?.name.common || iso} →</a>` +
    `<div class="psrc">Passport Index dataset (vendor/) · visa-free, on arrival and ETA count as open</div>` +
    `</div>`;
  $("#pp-pick")?.addEventListener("change", async (e) => {
    state.passport = e.target.value;
    await applyPassport();
    if (state.borders) applyBorders();
    renderHere();
  });
}

function hereCitizenship(el) {
  if (needCountry(el)) return;
  const c = state.here.country;
  const rec = PD.NATURALIZATION.data[c.cca3];
  if (!rec) { el.innerHTML = `<div class="here-hint">No naturalisation entry for ${c.name.common} yet.</div>`; return; }
  const [years, note, dual] = rec;
  const [, color] = PD.citBucket(years);
  const dualText = dual === "yes" ? "Dual citizenship allowed" : dual === "no" ? "Must renounce other citizenship" : "Dual citizenship restricted";
  el.innerHTML =
    `<div class="readouts">` +
    ro("Residence before citizenship", years >= 99 ? "No practical route" : `${years} <small>years</small>`, "", c.name.common, true) +
    `<div class="ro wide"><span class="k">Standard route</span><span class="civ">${note}</span></div>` +
    `<div class="ro wide"><span class="k">Dual citizenship</span><span class="civ" style="color:${dual === "yes" ? "var(--ok)" : dual === "no" ? "var(--bad)" : "var(--warn)"}">${dualText}</span></div>` +
    `<a class="ro wide pm-link" href="passport/#${c.cca3}">Passport page →</a>` +
    `<div class="psrc">Curated ${PD.NATURALIZATION.updated} · spouses, descent and investment routes are faster · verify locally</div>` +
    `</div>`;
  void color;
}

function hereImmigration(el) {
  if (needCountry(el)) return;
  const c = state.here.country;
  const rec = PD.IMMIGRATION.data[c.cca3];
  if (!rec) { el.innerHTML = `<div class="here-hint">No immigration-policy entry for ${c.name.common} yet.</div>`; return; }
  const [approach, who, why] = rec;
  const [color, label] = PD.IMM_APPROACH[approach];
  el.innerHTML =
    `<div class="readouts">` +
    `<div class="ro wide"><span class="k">${c.name.common} is built to attract</span><span class="val" style="font-size:17px;color:${color}">${label}</span></div>` +
    `<div class="ro wide"><span class="k">Who</span><span class="civ">${who}</span></div>` +
    `<div class="ro wide"><span class="k">Why</span><span class="civ">${why}</span></div>` +
    `<a class="ro wide pm-link" href="passport/#${c.cca3}">Passport page →</a>` +
    `<div class="psrc">Curated ${PD.IMMIGRATION.updated} · dominant approach; most countries run several routes · verify locally</div>` +
    `</div>`;
}

const RAMPS = {
  income: [[0, "#30d158"], [15, "#66d4cf"], [30, "#ffd60a"], [45, "#ff9f0a"], [57, "#ff453a"]],
  corporate: [[0, "#30d158"], [10, "#66d4cf"], [20, "#ffd60a"], [28, "#ff9f0a"], [35, "#ff453a"]],
  ballot: [[0, "#ff453a"], [30, "#ff453a"], [90, "#ff9f0a"], [180, "#ffd60a"], [365, "#5e8fb8"], [366, "#3a3a3c"], [900, "#3a3a3c"]],
  money: [[1000, "#1b2b40"], [5000, "#14456f"], [15000, "#0a84ff"], [40000, "#4da3ff"], [90000, "#9ecfff"]],
  inflation: [[0, "#30d158"], [4, "#ffd60a"], [10, "#ff9f0a"], [25, "#ff453a"]],
  gold: [[7, "#2a251a"], [9, "#57491d"], [10.5, "#a8871f"], [12, "#ffd60a"]], // log10 USD
  risk: [[1, "#1a9e77"], [2.5, "#5aa02c"], [4, "#ffd60a"], [5.5, "#ff9f0a"], [7, "#ff453a"]],
  markets: [[9, "#1b2b40"], [10.5, "#14456f"], [12, "#0a84ff"], [13, "#4da3ff"], [13.8, "#9ecfff"]], // log10 USD
  debt: [[20, "#30d158"], [50, "#ffd60a"], [80, "#ff9f0a"], [130, "#ff453a"]],
  body: [[55, "#ff453a"], [65, "#ff9f0a"], [73, "#ffd60a"], [80, "#30d158"], [86, "#6ae58a"]],
  care: [[0.1, "#ff453a"], [1, "#ff9f0a"], [2, "#ffd60a"], [3.5, "#30d158"], [5, "#6ae58a"]],
  water: [[0, "#30d158"], [25, "#ffd60a"], [50, "#ff9f0a"], [100, "#ff453a"]],
  people: [[2, "#231a33"], [25, "#4a2d73"], [100, "#7d4dbb"], [400, "#bf5af2"], [2000, "#e0a9ff"]],
};

/* ---- Home › Lights: Earth at night (NASA Black Marble) + access readouts ---- */
function addNightLights() {
  if (map.getSource("grid-lights")) return;
  map.addSource("grid-lights", {
    type: "raster",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png"],
    tileSize: 256,
    maxzoom: 8,
    attribution: "NASA GIBS · Black Marble",
  });
  map.addLayer({ id: "grid-lights", type: "raster", source: "grid-lights", paint: { "raster-opacity": 0.85 } }, "terminator-fill");
  legend("Home — Earth at night", [
    { color: "#ffd60a", label: "City lights = the grid, seen from orbit" },
    { color: "transparent", label: "NASA Black Marble (VIIRS)" },
  ]);
}
function removeNightLights() {
  if (map.getLayer("grid-lights")) map.removeLayer("grid-lights");
  if (map.getSource("grid-lights")) map.removeSource("grid-lights");
}
function hereLights(el) {
  if (needCountry(el)) return;
  const elec = wbHere("EG.ELC.ACCS.ZS");
  const net = wbHere("IT.NET.USER.ZS");
  el.innerHTML =
    `<div class="readouts">` +
    ro("Electricity", elec ? `${Math.round(elec.value)}<small>%</small>` : "—",
       elec ? (elec.value >= 99 ? "good" : elec.value >= 80 ? "warn" : "bad") : "",
       elec ? `with access · ${elec.year}` : "population with access", false,
       trend(elec, { pts: true, better: "up", label: "Access" })) +
    ro("Online", net ? `${Math.round(net.value)}<small>%</small>` : "—",
       net ? (net.value >= 80 ? "good" : net.value >= 50 ? "warn" : "bad") : "",
       net ? `using the internet · ${net.year}` : "population using internet", false,
       trend(net, { pts: true, better: "up", label: "Internet use" })) +
    `</div>`;
  if (typeof placeHint === "function") placeHint(el, "netf", "Download speed", (v) => `${v} <small>Mbps</small>`);
}

// national block for Home › Living: who lives in the country around the region
function nationBlock() {
  const c = state.here.country;
  if (!c) return "";
  const langs = Object.values(c.languages || {}).slice(0, 4).join(", ");
  const pop = wbHere("SP.POP.TOTL");
  const density = wbHere("EN.POP.DNST");
  return (
    ro("Population", pop ? fmtBig(pop.value) : "—", "", pop ? `${c.name.common} · ${pop.year}` : c.name.common, false,
       trend(pop, { label: "Population" })) +
    ro("Density", density ? Math.round(density.value) : "—", "", "people / km²", false,
       trend(density, { label: "Density" })) +
    ro("Languages", langs || "—", "", "", true) +
    ro("Capital", c.capital?.[0] || "—", "", "", true)
  );
}

const CHANNELS = {
  air: {
    num: "88.0", name: "Air",
    q: "Can I breathe, and what is the sky about to do to me?",
    async activate() {
      const fc = await loadCityTemps();
      map.addSource("air-cities", { type: "geojson", data: fc });
      map.addLayer({
        id: "air-cities",
        type: "circle",
        source: "air-cities",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 5, 9],
          "circle-opacity": 0.85,
          "circle-color": [
            "interpolate", ["linear"], ["coalesce", ["get", "temp"], 0],
            -30, "#5ac8fa", -10, "#64d2ff", 0, "#8ee8ff",
            10, "#30d158", 20, "#ffd60a", 30, "#ff9f0a", 40, "#ff453a",
          ],
        },
      });
      popupOnHover("air-cities", (p) => `<b>${p.name}</b><br>${p.temp}°C`);
      legend("Air — temperature now", [
        { gradient: "#5ac8fa,#8ee8ff,#30d158,#ffd60a,#ff453a", from: "−30°C", to: "40°C" },
      ]);
    },
    async here(el) {
      const { lat, lng } = state.here;
      el.innerHTML = tuningHTML;
      try {
        const [wx, aq] = await Promise.all([
          getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,uv_index&hourly=temperature_2m&daily=sunrise,sunset&timezone=auto&forecast_days=2`),
          getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi,pm2_5&timezone=auto`).catch(() => null),
        ]);
        const c = wx.current;
        const aqi = aq?.current?.us_aqi;
        el.innerHTML =
          `<div class="readouts">` +
          ro("Temperature", `${Math.round(c.temperature_2m)}°`, "", `feels ${Math.round(c.apparent_temperature)}° · ${WMO[c.weather_code] || ""}`) +
          ro("Air quality", aqi ?? "—", aqiClass(aqi), aq?.current?.pm2_5 != null ? `AQI · PM2.5 ${aq.current.pm2_5}` : "") +
          ro("UV index", c.uv_index ?? "—", c.uv_index >= 6 ? "bad" : c.uv_index >= 3 ? "warn" : "good") +
          ro("Wind", `${Math.round(c.wind_speed_10m)} <small>km/h</small>`) +
          ro("Sun", `${fmtTime(wx.daily.sunrise[0])} – ${fmtTime(wx.daily.sunset[0])}`, "", "", true) +
          `<div class="ro wide"><span class="spark-label">Next 24 hours</span><canvas id="spark"></canvas></div>` +
          `</div>`;
        drawSpark(wx.hourly.temperature_2m.slice(0, 25));
      } catch (err) {
        el.innerHTML = `<div class="here-hint">Air data unreachable right now.</div>`;
      }
    },
  },

  ground: {
    num: "90.5", name: "Ground",
    q: "Is the earth under my feet safe today?",
    async activate() {
      const [quakes, eonet, gdacs] = await Promise.all([
        loadQuakes(),
        loadEonet(),
        loadGdacs().catch(() => null),
      ]);
      map.addSource("quakes", { type: "geojson", data: quakes });
      map.addSource("eonet", { type: "geojson", data: eonet });
      if (gdacs) {
        map.addSource("gdacs", { type: "geojson", data: gdacs });
        map.addLayer({
          id: "gdacs-glow", type: "circle", source: "gdacs",
          filter: ["!=", ["get", "level"], "Green"],
          paint: {
            "circle-radius": ["match", ["get", "level"], "Red", 30, 20],
            "circle-color": ["match", ["get", "level"], "Red", "#ff453a", "#ff9f0a"],
            "circle-opacity": 0.22, "circle-blur": 0.7,
          },
        });
        map.addLayer({
          id: "gdacs", type: "circle", source: "gdacs",
          paint: {
            "circle-radius": ["match", ["get", "level"], "Red", 7, "Orange", 6, 3],
            "circle-color": ["match", ["get", "level"], "Red", "#ff453a", "Orange", "#ff9f0a", "#8e8e93"],
            "circle-opacity": ["match", ["get", "level"], "Green", 0.5, 0.95],
            "circle-stroke-width": ["match", ["get", "level"], "Green", 0, 1.5],
            "circle-stroke-color": "#ffffff",
          },
        });
        popupOnHover("gdacs", (p) => `<b>${p.name}</b><br>${p.level} alert · ${p.country}<br>${p.from.slice(0, 11)} → ${p.to.slice(0, 11)}`);
      }
      map.addLayer({
        id: "eonet", type: "circle", source: "eonet",
        paint: { "circle-radius": 4, "circle-color": ["get", "color"], "circle-opacity": 0.8 },
      });
      map.addLayer({
        id: "quakes-glow", type: "circle", source: "quakes",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "mag"], 2.5, 8, 7, 40],
          "circle-color": "#ff453a", "circle-opacity": 0.16, "circle-blur": 0.6,
        },
      });
      map.addLayer({
        id: "quakes", type: "circle", source: "quakes",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "mag"], 2.5, 3, 7, 14],
          "circle-color": ["interpolate", ["linear"], ["get", "mag"], 2.5, "#ff9f0a", 5, "#ff6b3a", 7, "#ff453a"],
          "circle-opacity": 0.9,
        },
      });
      popupOnHover("quakes", (p) => `<b>M ${p.mag}</b><br>${p.place}`);
      popupOnHover("eonet", (p) => `<b>${p.cat}</b><br>${p.title}<br>${p.date}`);
      legend("Ground — live events", [
        { color: "#ff453a", label: "Red alert (GDACS) · quakes" },
        { color: "#ff9f0a", label: "Orange alert · volcanoes" },
        { color: "#8e8e93", label: "Minor alerts (GDACS)" },
        { color: "#64d2ff", label: "Severe storms (EONET)" },
      ]);
    },
    async here(el) {
      try {
        const [quakes, eonet, gdacs] = await Promise.all([
          loadQuakes(), loadEonet(), loadGdacs().catch(() => null),
        ]);
        const me = state.here;
        let alert = null;
        if (gdacs) {
          for (const f of gdacs.features) {
            if (f.properties.level === "Green") continue;
            const d = haversine(me, { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] });
            if (!alert || d < alert.d) alert = { d, f };
          }
        }
        let nearest = null;
        for (const f of quakes.features) {
          const d = haversine(me, { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] });
          if (!nearest || d < nearest.d) nearest = { d, f };
        }
        const within = quakes.features.filter((f) =>
          haversine(me, { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] }) < 500
        ).length;
        let nearEv = null;
        for (const f of eonet.features) {
          const d = haversine(me, { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] });
          if (!nearEv || d < nearEv.d) nearEv = { d, f };
        }
        el.innerHTML =
          `<div class="readouts">` +
          ro("Quakes nearby", within, within ? "warn" : "good", "within 500 km · 24 h") +
          ro("Nearest quake", nearest ? `M${nearest.f.properties.mag}` : "—", "", nearest ? `${Math.round(nearest.d)} km away` : "") +
          ro("Nearest alert", alert ? alert.f.properties.etype : "None",
             alert ? (alert.d < 500 ? "bad" : "warn") : "good",
             alert ? `${alert.f.properties.level} · ${alert.f.properties.country.slice(0, 28)} · ${Math.round(alert.d)} km` : "no Orange/Red alerts (GDACS)", true) +
          ro("Nearest event", nearEv ? nearEv.f.properties.cat : "—", nearEv && nearEv.d < 300 ? "warn" : "", nearEv ? `${nearEv.f.properties.title.slice(0, 42)} · ${Math.round(nearEv.d)} km` : "", true) +
          `</div>`;
      } catch (err) {
        el.innerHTML = `<div class="here-hint">Ground data unreachable right now.</div>`;
      }
    },
  },

  // Earth › Risk: what is most likely to go wrong here, from plan/plan.json
  // (INFORM Risk Index 2025); the full survival plan lives at /plan/
  risk: {
    num: "88.0", name: "Risk",
    q: "What is most likely to go wrong here, and what should I do?",
    async activate() {
      if (!state.cache.plan) state.cache.plan = await getJSON("plan/plan.json");
      const values = {};
      for (const [iso, p] of Object.entries(state.cache.plan)) if (p.risk != null) values[iso] = { value: p.risk, year: "2025" };
      await addChoropleth({ values, ramp: RAMPS.risk, fmt: (v) => `Disaster risk ${v.toFixed(1)} / 10`, opacity: 0.6 });
      legend("Earth — disaster and crisis risk", [
        { gradient: gradientCSS(RAMPS.risk), from: "Very low", to: "Very high" },
        { color: "transparent", label: "INFORM Risk Index 2025 · hazards × vulnerability × coping" },
      ]);
    },
    async here(el) {
      if (needCountry(el)) return;
      const c = state.here.country, p = state.cache.plan?.[c.cca3];
      const NAMES = { earthquake: "Earthquake", flood: "River flood", tsunami: "Tsunami", cyclone: "Tropical cyclone", coastal: "Coastal flood", drought: "Drought", epidemic: "Epidemic", conflict: "Conflict risk", war: "Active war" };
      const top = Object.entries(p?.h || {}).filter(([k, s]) => s >= (k === "war" ? 6.5 : 1)).sort((a, b) => b[1] - a[1]).slice(0, 4);
      el.innerHTML =
        `<div class="readouts">` +
        ro("Overall risk", p?.risk != null ? `${p.risk.toFixed(1)}<small>/10</small>` : "—",
           p?.risk != null ? (p.risk < 3.5 ? "good" : p.risk < 5 ? "warn" : "bad") : "", p?.cls ? `${p.cls} · rank ${p.rank} of 191` : "not scored") +
        ro("Emergency", p?.n?.length ? p.n.slice(0, 3).join(" · ") : "112", "", "phone numbers") +
        top.map(([k, s]) => ro(NAMES[k], `${s.toFixed(1)}<small>/10</small>`, s < 3.5 ? "good" : s < 6.5 ? "warn" : "bad", "hazard score")).join("") +
        `</div><a class="here-link" href="plan/#${c.cca3}">Survival plan for ${c.name.common} ↗</a>`;
    },
  },

  water: {
    num: "93.0", name: "Water",
    q: "Can I drink, and will there be food?",
    async activate() {
      const stress = await wb("ER.H2O.FWST.ZS");
      await addChoropleth({
        values: stress,
        ramp: RAMPS.water,
        fmt: (v) => `Water stress ${Math.round(v)}%`,
        opacity: 0.5,
      });
      legend("Water — freshwater stress", [
        { gradient: gradientCSS(RAMPS.water), from: "Low", to: "Critical" },
        { color: "transparent", label: "Withdrawal vs. renewable supply (UN SDG 6.4.2)" },
      ]);
    },
    async here(el) {
      el.innerHTML = tuningHTML;
      const { lat, lng } = state.here;
      try {
        const [soil, flood] = await Promise.all([
          getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=soil_moisture_0_to_1cm&daily=precipitation_sum&timezone=auto&forecast_days=1`).catch(() => null),
          getJSON(`https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lng}&daily=river_discharge&forecast_days=1`).catch(() => null),
        ]);
        const stress = wbHere("ER.H2O.FWST.ZS");
        const sm = soil?.hourly?.soil_moisture_0_to_1cm?.[0];
        const rd = flood?.daily?.river_discharge?.[0];
        el.innerHTML =
          `<div class="readouts">` +
          ro("Water stress", stress ? `${Math.round(stress.value)}<small>%</small>` : "—",
             stress ? (stress.value < 25 ? "good" : stress.value < 50 ? "warn" : "bad") : "",
             stress ? `national · ${stress.year}` : "", false,
             trend(stress, { pts: true, better: "down", label: "Water stress" })) +
          ro("Soil moisture", sm != null ? sm.toFixed(2) : "—", "", "m³/m³ · topsoil") +
          ro("River discharge", rd != null ? `${Math.round(rd)} <small>m³/s</small>` : "—", "", "nearest river cell (GloFAS)") +
          ro("Rain today", soil?.daily?.precipitation_sum?.[0] != null ? `${soil.daily.precipitation_sum[0]} <small>mm</small>` : "—") +
          `</div>`;
      } catch (err) {
        el.innerHTML = `<div class="here-hint">Water data unreachable right now.</div>`;
      }
    },
  },

  earth: {
    num: "88.0", name: "Earth",
    rooms: [{ href: "relief/", label: "Relief" }, { href: "plan/", label: "Survival plan" }],
    q: "Can I breathe, is the ground safe, can I drink?",
    subs: [
      { id: "air", label: "Air" },
      { id: "ground", label: "Ground" },
      { id: "water", label: "Water" },
      { id: "risk", label: "Risk" },
    ],
    async applySub(id) {
      state.subs.earth = id;
      document.querySelectorAll("#subdial button").forEach((b) =>
        b.classList.toggle("active", b.dataset.sub === id)
      );
      clearChannelLayers();
      // day/night shading belongs to the sky and the ground, not to a data map
      map.getLayer("terminator-fill") &&
        map.setLayoutProperty("terminator-fill", "visibility", id === "water" || id === "risk" ? "none" : "visible");
      $("#freq-question").textContent = CHANNELS[id].q;
      await CHANNELS[id].activate();
      if (state.borders) applyBorders();
      renderHere();
    },
    async activate() {
      await this.applySub(state.subs.earth || "air");
    },
    here(el) {
      return CHANNELS[state.subs.earth || "air"].here(el);
    },
  },

  body: {
    num: "91.0", name: "Body",
    q: "Will this place keep me healthy — and what may I legally consume?",
    subs: [
      { id: "life", label: "Life" },
      { id: "care", label: "Care" },
      { id: "cannabis", label: "Cannabis" },
      { id: "alcohol", label: "Alcohol" },
      { id: "tobacco", label: "Tobacco" },
      { id: "psychedelics", label: "Psychedelics" },
    ],
    async applySub(id) {
      state.subs.body = id;
      document.querySelectorAll("#subdial button").forEach((b) =>
        b.classList.toggle("active", b.dataset.sub === id)
      );
      if (id === "life") {
        await addChoropleth({
          values: state.cache.wb["SP.DYN.LE00.IN"] || {},
          ramp: RAMPS.body,
          fmt: (v) => `Life expectancy ${v.toFixed(1)} yrs`,
        });
        legend("Body — life expectancy", [
          { gradient: gradientCSS(RAMPS.body), from: "55 yrs", to: "86 yrs" },
        ]);
      } else if (id === "care") {
        await addChoropleth({
          values: state.cache.wb["SH.MED.PHYS.ZS"] || {},
          ramp: RAMPS.care,
          fmt: (v) => `${v.toFixed(1)} physicians per 1,000 people`,
          pts: false,
        });
        legend("Body — physicians per 1,000 people", [
          { gradient: gradientCSS(RAMPS.care), from: "0.1", to: "5+" },
        ]);
      } else {
        await addCategoricalChoro({ layer: id });
        showCaption("What's legal here — curated, mid-2026. Laws change; verify before you travel.");
      }
      if (state.borders) applyBorders();
      renderHere();
    },
    async activate() {
      await Promise.all([wb("SP.DYN.LE00.IN"), wb("SH.MED.PHYS.ZS"), wb("SH.XPD.CHEX.GD.ZS"), loadFacts()]);
      await this.applySub(state.subs.body || "life");
    },
    async here(el) {
      if (!["life", "care"].includes(state.subs.body || "life")) return hereSubstances(el);
      if (needCountry(el)) return;
      const life = wbHere("SP.DYN.LE00.IN");
      const phys = wbHere("SH.MED.PHYS.ZS");
      const spend = wbHere("SH.XPD.CHEX.GD.ZS");
      el.innerHTML =
        `<div class="readouts">` +
        ro("Life expectancy", life ? `${life.value.toFixed(1)} <small>yrs</small>` : "—",
           life ? (life.value >= 78 ? "good" : life.value >= 68 ? "warn" : "bad") : "",
           life ? `${state.here.country.name.common} · ${life.year}` : "", false,
           trend(life, { pts: true, better: "up", label: "Years of life" })) +
        ro("Physicians", phys ? phys.value.toFixed(1) : "—", "", phys ? `per 1,000 people · ${phys.year}` : "per 1,000 people", false,
           trend(phys, { better: "up", label: "Physicians" })) +
        ro("Health spend", spend ? `${spend.value.toFixed(1)}<small>%</small>` : "—", "", spend ? `of GDP · ${spend.year}` : "of GDP", true,
           trend(spend, { pts: true, label: "Share of GDP" })) +
        `</div>`;
      if (typeof placeHint === "function") placeHint(el, "life", "Life expectancy", (v) => `${v.toFixed(1)} <small>yrs</small>`);
    },
  },

  money: {
    num: "98.0", name: "Money",
    q: "What does a life cost here, and what is my money worth?",
    subs: [
      { id: "gdp", label: "GDP", title: "Money — GDP per capita, PPP",
        ramp: "money", from: "$1k", to: "$90k",
        fmt: (v) => `$${fmtBig(v)} GDP/capita (PPP)`,
        values: () => state.cache.wb["NY.GDP.PCAP.PP.CD"] },
      { id: "inflation", label: "Inflation", title: "Money — inflation, CPI yearly",
        ramp: "inflation", from: "0%", to: "25%+",
        fmt: (v) => `Inflation ${v.toFixed(1)}%`,
        values: () => state.cache.wb["FP.CPI.TOTL.ZG"] },
      { id: "gold", label: "Gold", title: "Money — gold reserves, USD value",
        ramp: "gold", from: "$10M", to: "$1T",
        fmt: (v) => `$${fmtBig(v)} in gold`,
        input: ["log10", ["max", ["get", "value"], 1]],
        values: () => state.cache.gold },
      { id: "debt", label: "Debt", title: "Money — government debt, % of GDP",
        ramp: "debt", from: "20%", to: "130%+",
        fmt: (v) => `Debt ${Math.round(v)}% of GDP`,
        values: () => state.cache.wb["GC.DOD.TOTL.GD.ZS"] },
      { id: "markets", label: "Markets", title: "Money — stock market value, listed domestic companies",
        ramp: "markets", from: "$1B", to: "$60T",
        fmt: (v) => `${usd(v)} stock market`,
        input: ["log10", ["max", ["get", "value"], 1]],
        load: ["CM.MKT.LCAP.CD", "CM.MKT.LCAP.GD.ZS", "CM.MKT.LDOM.NO"],
        values: () => state.cache.wb["CM.MKT.LCAP.CD"] },
      { id: "income", label: "Income tax", title: "Money — top personal income-tax rate",
        ramp: "income", from: "0%", to: "57%",
        fmt: (v) => `Top income tax ${v}%`,
        values: () => taxValues("income"), curated: true },
      { id: "corporate", label: "Corporate tax", title: "Money — corporate income-tax rate",
        ramp: "corporate", from: "0%", to: "35%",
        fmt: (v) => `Corporate tax ${v}%`,
        values: () => taxValues("corporate"), curated: true },
    ],
    async applySub(id) {
      state.subs.money = id;
      const sub = this.subs.find((s) => s.id === id);
      document.querySelectorAll("#subdial button").forEach((b) =>
        b.classList.toggle("active", b.dataset.sub === id)
      );
      if (sub.load) await Promise.all(sub.load.map((code) => wb(code)));
      await addChoropleth({
        values: sub.values() || {},
        ramp: RAMPS[sub.ramp],
        fmt: sub.fmt,
        input: sub.input,
      });
      legend(sub.title, [
        { gradient: gradientCSS(RAMPS[sub.ramp]), from: sub.from, to: sub.to },
        ...(sub.curated ? [{ color: "transparent", label: `Statutory headline rates · curated ${TAXES.updated} · before deductions` }] : []),
      ]);
      if (sub.curated) showCaption("Statutory tax rates — curated, mid-2026. Effective rates differ; verify locally.");
      if (state.borders) applyBorders();
      renderHere();
    },
    async activate() {
      const [, , , resTotal, resNoGold] = await Promise.all([
        wb("NY.GDP.PCAP.PP.CD"), wb("FP.CPI.TOTL.ZG"), wb("GC.DOD.TOTL.GD.ZS"),
        wb("FI.RES.TOTL.CD"), wb("FI.RES.XGLD.CD"), loadFacts(),
      ]);
      // gold reserves (USD) = total reserves − reserves excluding gold
      if (!state.cache.gold) {
        const gold = {};
        for (const [c3, r] of Object.entries(resTotal)) {
          const x = resNoGold[c3];
          if (!x) continue;
          const v = r.value - x.value;
          if (v > 1e6) gold[c3] = { value: v, year: r.year };
        }
        state.cache.gold = gold;
      }
      await this.applySub(state.subs.money || "gdp");
    },
    async here(el) {
      if (needCountry(el)) return;
      el.innerHTML = tuningHTML;
      const c = state.here.country;
      const gdp = wbHere("NY.GDP.PCAP.PP.CD");
      const infl = wbHere("FP.CPI.TOTL.ZG");
      const curCode = Object.keys(c.currencies || {})[0];
      const cur = curCode ? c.currencies[curCode] : null;
      let fx = null;
      if (curCode) {
        try {
          if (!state.cache.fx)
            state.cache.fx = (await getJSON("https://open.er-api.com/v6/latest/USD")).rates;
          fx = state.cache.fx?.[curCode];
        } catch (e) {}
      }
      const gold = state.cache.gold?.[c.cca3];
      const debt = wbHere("GC.DOD.TOTL.GD.ZS");
      const inc = taxHere("income"), corp = taxHere("corporate");
      const mcap = wbHere("CM.MKT.LCAP.CD"), mgdp = wbHere("CM.MKT.LCAP.GD.ZS"), mlist = wbHere("CM.MKT.LDOM.NO");
      const markets = state.subs.money === "markets"
        ? ro("Stock market", mcap ? usd(mcap.value) : "—", "", mcap ? `listed domestic companies · ${mcap.year}` : "no data", false,
             trend(mcap, { better: "up", label: "Market value" })) +
          ro("Market / GDP", mgdp ? `${Math.round(mgdp.value)}<small>%</small>` : "—", "", mgdp ? `of GDP · ${mgdp.year}` : "no data") +
          ro("Listed companies", mlist ? fmtBig(mlist.value) : "—", "", mlist ? `domestic · ${mlist.year}` : "no data", false,
             trend(mlist, { better: "up", label: "Listed companies" }))
        : "";
      el.innerHTML =
        `<div class="readouts">` + markets +
        ro("GDP / capita", gdp ? `$${fmtBig(gdp.value)}` : "—", "", gdp ? `PPP · ${gdp.year}` : "", false,
           trend(gdp, { better: "up", label: "GDP per person" })) +
        ro("Inflation", infl ? `${infl.value.toFixed(1)}<small>%</small>` : "—",
           infl ? (infl.value < 4 ? "good" : infl.value < 10 ? "warn" : "bad") : "",
           infl ? `CPI · ${infl.year}` : "", false,
           trend(infl, { pts: true, better: "down", label: "Inflation" })) +
        ro("Gold reserves", gold ? `$${fmtBig(gold.value)}` : "—", "", gold ? `USD value · ${gold.year}` : "no data") +
        ro("Gov. debt", debt ? `${Math.round(debt.value)}<small>%</small>` : "—",
           debt ? (debt.value < 50 ? "good" : debt.value < 90 ? "warn" : "bad") : "",
           debt ? `of GDP · ${debt.year}` : "no data", false,
           trend(debt, { pts: true, better: "down", label: "Debt" })) +
        ro("Currency", curCode ? `${cur?.symbol || ""} ${curCode}` : "—", "", cur?.name || "") +
        ro("US dollar", fx ? `${fx.toFixed(fx > 20 ? 0 : 2)}` : "—", "", curCode ? `1 USD in ${curCode} · daily rate` : "") +
        ro("Top income tax", inc ? `${inc.rate}<small>%</small>` : "—",
           inc ? (inc.rate >= 45 ? "bad" : inc.rate >= 25 ? "warn" : "good") : "",
           inc ? inc.note : "no curated data", true) +
        ro("Corporate tax", corp ? `${corp.rate}<small>%</small>` : "—",
           corp ? (corp.rate >= 28 ? "bad" : corp.rate >= 15 ? "warn" : "good") : "",
           corp ? corp.note : "no curated data", true) +
        `</div>`;
      if (typeof placeHint === "function") placeHint(el, "gni", "Income per person", (v) => `$${fmtBig(v)}`);
    },
  },

  state: {
    num: "100.5", name: "State",
    rooms: [{ href: "civic/", label: "Civic" }, { href: "passport/", label: "Two passports" }],
    q: "Who governs here, by what rules, and when do people vote?",
    subs: [
      { id: "system", label: "System" },
      { id: "vote", label: "Vote" },
      { id: "parties", label: "Parties" },
      { id: "power", label: "Power" },
      { id: "tax", label: "Tax" },
      { id: "passport", label: "Passport" },
      { id: "citizenship", label: "Citizenship" },
      { id: "immigration", label: "Immigration" },
    ],
    async applySub(id) {
      state.subs.state = id;
      document.querySelectorAll("#subdial button").forEach((b) =>
        b.classList.toggle("active", b.dataset.sub === id)
      );
      clearChannelLayers();
      if (id === "vote") await applyBallot();
      else if (id === "parties") await applyParties();
      else if (id === "power") await applyPower();
      else if (id === "tax") await applyTax();
      else if (id === "passport") await applyPassport();
      else if (id === "citizenship") await applyCitizenship();
      else if (id === "immigration") await applyImmigration();
      else await applyCivic("state");
      if (state.borders) applyBorders();
      renderHere();
    },
    async activate() {
      await Promise.all([loadFacts(), loadCivic().catch(() => null)]);
      await this.applySub(state.subs.state || "system");
    },
    idle() {
      return (state.subs.state || "system") === "passport" ? herePassport : null;
    },
    async here(el) {
      const sub = state.subs.state || "system";
      if (sub === "vote") return hereBallot(el);
      if (sub === "parties") return hereParties(el);
      if (sub === "power") return herePower(el);
      if (sub === "tax") return hereTax(el);
      if (sub === "passport") return herePassport(el);
      if (sub === "citizenship") return hereCitizenship(el);
      if (sub === "immigration") return hereImmigration(el);
      return hereState(el);
    },
  },

  mind: {
    num: "103.0", name: "Mind",
    q: "What do people here believe, read and listen to, right now?",
    subs: [
      { id: "faith", label: "Faith" },
      { id: "reading", label: "Reading" },
      { id: "radio", label: "Radio" },
      { id: "signal", label: "Signal" },
    ],
    async applySub(id) {
      state.subs.mind = id;
      document.querySelectorAll("#subdial button").forEach((b) =>
        b.classList.toggle("active", b.dataset.sub === id)
      );
      clearChannelLayers(); // choropleths, extras, Signal's live layers and timers, Radio's layout
      const ticker = $("#ticker");
      ticker.classList.toggle("hidden", id !== "signal");
      map.getLayer("terminator-fill") &&
        map.setLayoutProperty("terminator-fill", "visibility", id === "signal" ? "visible" : "none");
      $("#freq-question").textContent = id === "signal" ? CHANNELS.signal.q : id === "radio" ? CHANNELS.radio.q : this.q;
      if (id === "signal") {
        $("#ticker-lines").innerHTML = "";
        showCaption("Every flash is a person editing Wikipedia — live.");
        await CHANNELS.signal.activate();
      } else if (id === "reading") await applyReading();
      else if (id === "radio") await CHANNELS.radio.activate();
      else await applyCivic("faith");
      if (state.borders) applyBorders();
      renderHere();
    },
    async activate() {
      await Promise.all([loadFacts(), loadCivic().catch(() => null)]);
      await this.applySub(state.subs.mind || "faith");
    },
    async here(el) {
      const sub = state.subs.mind || "faith";
      if (sub === "signal") return CHANNELS.signal.here(el);
      if (sub === "reading") return hereReading(el);
      if (sub === "radio") return CHANNELS.radio.here(el);
      return hereFaith(el);
    },
  },

  signal: {
    num: "105.5", name: "Signal",
    q: "What is humanity doing and talking about right now?",
    async activate() {
      // news via proxy (best-effort — revives automatically when GDELT does)
      loadNews()
        .then((news) => {
          if (!signalActive() || map.getSource("news")) return;
          map.addSource("news", { type: "geojson", data: news });
          map.addLayer({
            id: "news", type: "circle", source: "news",
            paint: { "circle-radius": 2.5, "circle-color": "#ffd60a", "circle-opacity": 0.6 },
          });
          popupOnHover("news", (p) => `${(p.name || "news cluster")}`);
          signalLegend(true); // only advertise news once it actually shows
          renderHere();
        })
        .catch(() => {
          state.cache.newsDown = true;
          if (signalActive()) renderHere();
        });

      // Wikipedia pulses — live SSE heartbeat
      map.addSource("wiki", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "wiki", type: "circle", source: "wiki",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "age"], 0, 4.5, 1, 1.2],
          "circle-color": "#ffffff",
          "circle-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 1, 0],
        },
      });
      startWiki();

      // flights (dormant until the proxy can reach a provider)
      loadFlights()
        .then((base) => {
          if (!signalActive() || map.getSource("flights")) return;
          state.cache.flightsBase = base;
          map.addSource("flights", { type: "geojson", data: flightsFC() });
          map.addLayer({
            id: "flights", type: "circle", source: "flights",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.3, 6, 3],
              "circle-color": "#64d2ff", "circle-opacity": 0.75,
            },
          });
          state.timers.flights = setInterval(() => {
            map.getSource("flights")?.setData(flightsFC());
          }, 2000);
          renderHere();
        })
        .catch(() => {});

      // next rocket launch — pad marker with a live countdown
      loadLaunches()
        .then((launches) => {
          const L = launches[0];
          if (!L || !signalActive() || launchMarker) return;
          state.cache.nextLaunch = L;
          const el = document.createElement("div");
          el.className = "launch-marker";
          el.innerHTML = "<span></span><b>LAUNCH</b>";
          el.title = `${L.name} · ${L.pad}`;
          launchMarker = new maplibregl.Marker({ element: el }).setLngLat([L.lon, L.lat]).addTo(map);
          const label = el.querySelector("b");
          state.timers.launch = setInterval(() => {
            label.textContent = `LAUNCH ${fmtCountdown(L.net)}`;
          }, 1000);
          renderHere();
        })
        .catch(() => {});

      // ISS + fading trail
      map.addSource("iss-trail", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "iss-trail", type: "line", source: "iss-trail",
        paint: { "line-color": "#64d2ff", "line-width": 1.5, "line-opacity": 0.35 },
      });
      const el = document.createElement("div");
      el.className = "iss-marker";
      el.innerHTML = "<span></span>ISS";
      issMarker = new maplibregl.Marker({ element: el }).setLngLat([0, 0]).addTo(map);
      state.cache.issTrail = [[]];
      const tick = async () => {
        try {
          const d = await getJSON("https://api.wheretheiss.at/v1/satellites/25544");
          state.cache.iss = d;
          issMarker.setLngLat([d.longitude, d.latitude]);
          const segs = state.cache.issTrail;
          const seg = segs[segs.length - 1];
          const prev = seg[seg.length - 1];
          if (prev && Math.abs(d.longitude - prev[0]) > 180) segs.push([[d.longitude, d.latitude]]);
          else seg.push([d.longitude, d.latitude]);
          let n = segs.reduce((a, s) => a + s.length, 0);
          while (n > 120) { if (!segs[0].length) segs.shift(); else segs[0].shift(); n--; }
          map.getSource("iss-trail")?.setData({
            type: "Feature", properties: {},
            geometry: { type: "MultiLineString", coordinates: segs.filter((s) => s.length > 1) },
          });
          if (signalActive()) renderHere();
        } catch (e) {}
      };
      tick();
      state.timers.iss = setInterval(tick, 5000);

      signalLegend(false);
    },
    async here(el) {
      const me = state.here;
      const iss = state.cache.iss;
      const sun = subsolarPoint(new Date());
      const rad = Math.PI / 180;
      const elev =
        Math.asin(
          Math.sin(me.lat * rad) * Math.sin(sun.lat * rad) +
          Math.cos(me.lat * rad) * Math.cos(sun.lat * rad) * Math.cos((me.lng - sun.lng) * rad)
        ) / rad;
      const issDist = iss ? Math.round(haversine(me, { lat: iss.latitude, lng: iss.longitude })) : null;
      const newsCount = state.cache.news?.features?.length;
      const editsPerMin = state.wiki ? state.wiki.stamps.length : null;
      let planesNear = null;
      if (state.cache.flightsBase) {
        planesNear = flightsFC().features.filter((f) =>
          haversine(me, { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] }) < 300
        ).length;
      }
      const L = state.cache.nextLaunch;
      el.innerHTML =
        `<div class="readouts">` +
        ro("UTC", new Date().toISOString().slice(11, 16)) +
        ro("Sun here", elev > 0 ? "Day" : "Night", "", `elevation ${Math.round(elev)}°`) +
        ro("Wiki edits", editsPerMin ?? "—", editsPerMin ? "good" : "",
           "per minute · live, all languages") +
        ro("Aircraft", planesNear ?? "—", "",
           planesNear != null ? "within 300 km · extrapolated" : "feed offline") +
        ro("ISS", issDist != null ? `${fmtBig(issDist)} <small>km</small>` : "—",
           issDist != null && issDist < 2000 ? "good" : "",
           iss ? `alt ${Math.round(iss.altitude)} km · ${fmtBig(Math.round(iss.velocity))} km/h` : "acquiring…", true) +
        ro("Next launch", L ? fmtCountdown(L.net) : "—", "",
           L ? `${L.name.slice(0, 44)} · ${L.provider || ""}` : "loading…", true) +
        ro("News pulses", newsCount ?? (state.cache.newsDown ? "Offline" : "—"), "",
           state.cache.newsDown ? "GDELT feed unreachable" : "geocoded events · last 60 min", true) +
        `</div>`;
    },
  },
};

/* ---------------- tuning ---------------- */

async function tune(ch) {
  if (state.channel === ch) return;
  state.channel = ch;
  if (typeof knobSync === "function") knobSync(ch);
  const def = CHANNELS[ch];
  window.civTrack?.("tune", { channel: ch, sub: state.subs[ch] || (def.subs && def.subs[0].id) || null });
  document.querySelectorAll(".chan").forEach((b) =>
    b.classList.toggle("active", b.dataset.ch === ch)
  );
  // seven channels overflow a phone's dial: keep the tuned one in view
  const track = $(".dial-track"), tuned = $(".chan.active");
  if (track && tuned) track.scrollLeft = tuned.offsetLeft - (track.clientWidth - tuned.offsetWidth) / 2;
  $("#freq-num").textContent = def.num;
  $("#freq-name").textContent = def.name;
  $("#freq-question").textContent = def.q;
  const sd = $("#subdial");
  if (def.subs) {
    const current = state.subs[ch] || def.subs[0].id;
    sd.innerHTML = def.subs
      .map((s) => `<button data-sub="${s.id}"${s.id === current ? ' class="active"' : ""}>${s.label}</button>`)
      .join("") +
      // the channel's full-page rooms sit at the end of its own sub-dial
      (def.rooms || []).map((r) => `<a class="room" href="${r.href}">${r.label} ↗</a>`).join("");
    sd.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => def.applySub(b.dataset.sub))
    );
    sd.classList.remove("hidden");
  } else {
    sd.classList.add("hidden");
  }
  setStatus("Tuning…");
  clearChannelLayers();
  $("#ticker").classList.add("hidden"); // People › Signal shows it again
  // day/night shading only where it means something; data channels get full clarity
  if (map.getLayer("terminator-fill"))
    map.setLayoutProperty(
      "terminator-fill",
      "visibility",
      ch === "earth" && !["water", "risk"].includes(state.subs.earth || "air") ? "visible" : "none"
    );
  state.weak = false;
  try {
    await def.activate();
    if (state.channel === ch) setStatus(state.weak ? "Weak signal — some data unreachable" : LIVE);
  } catch (err) {
    setStatus(`Weak signal — some data unreachable`);
  }
  renderHere();
}

document.querySelectorAll(".chan").forEach((b) =>
  b.addEventListener("click", () => tune(b.dataset.ch))
);

/* ---------------- global alert watcher ---------------- */
// GDACS Orange/Red alerts surface on every channel, not just Ground.

async function refreshAlerts() {
  try {
    const gdacs = await loadGdacs();
    const active = gdacs.features
      .filter((f) => f.properties.level !== "Green")
      .sort(
        (a, b) =>
          (b.properties.level === "Red") - (a.properties.level === "Red") ||
          b.properties.ts - a.properties.ts
      );
    const pill = $("#alerts");
    if (!active.length) return pill.classList.add("hidden");
    const red = active.filter((f) => f.properties.level === "Red").length;
    const top = active[0];
    pill.classList.toggle("red", red > 0);
    pill.innerHTML = `<span class="adot"></span>${active.length} active alert${active.length > 1 ? "s" : ""} · ${top.properties.name}`;
    pill.classList.remove("hidden");
    pill.onclick = async () => {
      state.interacted = true;
      await tune("earth");
      if (state.subs.earth !== "ground") await CHANNELS.earth.applySub("ground");
      map.flyTo({ center: top.geometry.coordinates.slice(0, 2), zoom: 4.5, duration: 2200 });
    };
  } catch (e) {
    /* proxy unreachable — pill stays as-is */
  }
}

refreshAlerts();
setInterval(refreshAlerts, 300e3);

// keep Ground's live layers fresh in place (cached() enforces the TTLs)
setInterval(async () => {
  if (state.channel !== "earth" || state.subs.earth !== "ground") return;
  try { map.getSource("quakes")?.setData(await loadQuakes()); } catch (e) {}
  try { map.getSource("gdacs")?.setData(await loadGdacs()); } catch (e) {}
}, 120e3);

/* ---------------- sparkline ---------------- */

function drawSpark(values) {
  const cv = $("#spark");
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i) => (i / (values.length - 1)) * (w - 4) + 2;
  const y = (v) => h - 6 - ((v - min) / (max - min || 1)) * (h - 14);
  ctx.beginPath();
  values.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.strokeStyle = "#0a84ff";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineTo(x(values.length - 1), h); ctx.lineTo(x(0), h); ctx.closePath();
  ctx.fillStyle = "rgba(10,132,255,.14)"; ctx.fill();
  ctx.beginPath();
  ctx.arc(x(values.length - 1), y(values[values.length - 1]), 2.5, 0, 7);
  ctx.fillStyle = "#0a84ff"; ctx.fill();
  ctx.font = "9px -apple-system, sans-serif"; ctx.fillStyle = "#98989d";
  ctx.fillText(`${Math.round(min)}°`, 2, h - 1);
  ctx.textAlign = "right";
  ctx.fillText(`${Math.round(max)}°`, w - 2, 9);
}

/* ---------------- hide any panel ---------------- */
// Every floating panel gets a small × that hides it for this session. The
// status line then shows "Show hidden (n)" to bring them all back. The HERE
// panel also comes back by itself when a new point is set: clicking the globe
// is an explicit request for its readouts.

const HIDEABLE = [
  { id: "here-panel", label: "the HERE panel", into: ".here-head" },
  { id: "legend", label: "the legend" },
  { id: "ticker", label: "the ticker" },
  { id: "future-bar", label: "the year bar" },
  { id: "alerts", label: "the alert", beside: true },
  { id: "ballot", label: "the election countdown", beside: true },
];
const hiddenPanels = new Set();
const hideButtons = {}; // id → its × (the legend re-attaches it after each rebuild)

function hidePanel(id) {
  hiddenPanels.add(id);
  document.getElementById(id)?.classList.add("user-hidden");
  document.querySelector(`.hide-x[data-for="${id}"]`)?.classList.add("user-hidden");
  updateRestore();
}

function showPanel(id) {
  if (!hiddenPanels.delete(id)) return;
  document.getElementById(id)?.classList.remove("user-hidden");
  document.querySelector(`.hide-x[data-for="${id}"]`)?.classList.remove("user-hidden");
  updateRestore();
}

function updateRestore() {
  let b = $("#btn-restore");
  if (!b) {
    b = document.createElement("button");
    b.id = "btn-restore";
    b.addEventListener("click", () => { for (const id of [...hiddenPanels]) showPanel(id); });
    $("#statusline").insertBefore(b, $("#btn-spin"));
  }
  b.textContent = `Show hidden (${hiddenPanels.size})`;
  b.classList.toggle("hidden", !hiddenPanels.size);
}

// pills are buttons, so their × sits beside them and follows them around
function placeHideX() {
  for (const { id, beside } of HIDEABLE) {
    if (!beside) continue;
    const el = document.getElementById(id), x = document.querySelector(`.hide-x[data-for="${id}"]`);
    if (!el || !x) continue;
    const on = !el.classList.contains("hidden") && !hiddenPanels.has(id);
    x.classList.toggle("hidden", !on);
    if (!on) continue;
    const r = el.getBoundingClientRect();
    x.style.left = `${Math.round(r.right + 6)}px`;
    x.style.top = `${Math.round(r.top + r.height / 2 - 10)}px`;
  }
}

for (const { id, label, into, beside } of HIDEABLE) {
  const el = document.getElementById(id);
  if (!el) continue;
  const x = document.createElement("button");
  x.className = "hide-x" + (beside ? " beside" : "");
  x.dataset.for = id;
  x.type = "button";
  x.title = "Hide";
  x.setAttribute("aria-label", `Hide ${label}`);
  x.innerHTML = `<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`;
  x.addEventListener("click", (e) => { e.stopPropagation(); hidePanel(id); });
  hideButtons[id] = x;
  if (beside) document.body.appendChild(x);
  else (into ? el.querySelector(into) : el).appendChild(x);
  if (beside) new MutationObserver(placeHideX).observe(el, { attributes: true, attributeFilter: ["class", "style"] });
}
window.addEventListener("resize", placeHideX);
new ResizeObserver(placeHideX).observe($("#brand"));
setInterval(placeHideX, 1000); // pills change text and width on their own schedule
placeHideX();



/* ---------------- tuning knob ---------------- */
// A mechanical knob beside the dial, like on an old radio: scroll over it,
// drag it round, or use the arrow keys, and the dial moves one station per
// detent. The mark on the cap points at the tuned station.

const KNOB = {
  el: $("#knob"),
  order: [...document.querySelectorAll(".chan")].map((b) => b.dataset.ch),
  angle: 0,      // current rotation in degrees
  acc: 0,        // accumulated wheel delta
  drag: null,    // {last: angle at the pointer, start: knob angle}
};
KNOB.step = 360 / KNOB.order.length;

function knobRender() {
  KNOB.el.style.transform = `rotate(${KNOB.angle}deg)`;
  const i = KNOB.order.indexOf(state.channel);
  if (i >= 0) KNOB.el.setAttribute("aria-valuenow", i);
  KNOB.el.setAttribute("aria-valuetext", CHANNELS[state.channel]?.name || "");
}

// the dial moved (by button, pill or knob): turn the knob the short way round
function knobSync(ch) {
  const i = KNOB.order.indexOf(ch);
  if (i < 0 || KNOB.drag) return;
  const target = i * KNOB.step;
  let d = ((target - KNOB.angle) % 360 + 540) % 360 - 180;
  KNOB.angle += d;
  knobRender();
}

function knobStep(n) {
  const i = KNOB.order.indexOf(state.channel);
  const j = (i + n + KNOB.order.length) % KNOB.order.length;
  state.interacted = true;
  tune(KNOB.order[j]);
}

if (KNOB.el) {
  KNOB.el.addEventListener("wheel", (e) => {
    e.preventDefault();
    KNOB.acc += Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    while (KNOB.acc >= 50) { KNOB.acc -= 50; knobStep(1); }
    while (KNOB.acc <= -50) { KNOB.acc += 50; knobStep(-1); }
  }, { passive: false });

  const pointerAngle = (e) => {
    const r = KNOB.el.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  KNOB.el.addEventListener("pointerdown", (e) => {
    KNOB.el.setPointerCapture(e.pointerId);
    KNOB.drag = { last: pointerAngle(e), start: KNOB.angle, moved: 0, index: KNOB.order.indexOf(state.channel) };
    KNOB.el.classList.add("dragging");
  });
  KNOB.el.addEventListener("pointermove", (e) => {
    if (!KNOB.drag) return;
    const a = pointerAngle(e);
    let d = a - KNOB.drag.last;
    if (d > 180) d -= 360; else if (d < -180) d += 360;
    KNOB.drag.last = a;
    KNOB.angle += d;
    KNOB.drag.moved += Math.abs(d);
    // a detent every step: tune when the mark crosses one
    const idx = Math.round(KNOB.angle / KNOB.step);
    const cur = KNOB.order.indexOf(state.channel);
    const want = ((idx % KNOB.order.length) + KNOB.order.length) % KNOB.order.length;
    if (want !== cur) { state.interacted = true; tune(KNOB.order[want]); }
    knobRender();
  });
  const release = () => {
    if (!KNOB.drag) return;
    const tap = KNOB.drag.moved < 6;
    KNOB.drag = null;
    KNOB.el.classList.remove("dragging");
    if (tap) knobStep(1);                 // a plain click advances one station
    else knobSync(state.channel);        // snap the mark onto the detent
  };
  KNOB.el.addEventListener("pointerup", release);
  KNOB.el.addEventListener("pointercancel", release);
  KNOB.el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); knobStep(1); }
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); knobStep(-1); }
  });
  knobRender();
}
