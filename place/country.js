// Country, month and city pages (build_country.py): the map, and one set of filters for the map and the list.
// The list is plain HTML already; this only hides rows and draws dots, so the page works without it.
(() => {
  const iso = d => d.toLocaleDateString("en-CA"), plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  // [first day, last day] of the chosen time, or null for the whole year. A weekend is Friday to Sunday; on a Saturday or Sunday it is the one under way.
  const range = (w, now = new Date()) => {
    if (w === "today") return [iso(now), iso(now)];
    if (w === "30") return [iso(now), iso(plus(now, 29))];
    if (w === "weekend") { const wd = (now.getDay() + 6) % 7 + 1, fri = plus(now, 5 - wd); return [iso(wd > 5 ? now : fri), iso(plus(fri, 2))]; }
    return null;
  };
  const month = m => [`2027-${String(m).padStart(2, "0")}-01`, `2027-${String(m).padStart(2, "0")}-31`];
  const weekdays = ([a, b]) => { const s = new Set(); for (let d = new Date(a + "T12:00"); iso(d) <= b && s.size < 7; d = plus(d, 1)) s.add(String((d.getDay() + 6) % 7 + 1)); return s; };
  // a month, a quick time (Today, This weekend, Next 30 days) and your own dates each replace the other two, so only one time filter is ever on
  const choose = (F, key, v) => {
    F[key] = key === "m" ? (F.m === +v ? 0 : +v) : v;
    if (key === "m" && F.m || key === "w" && v) F.a = F.b = "";
    if (key === "w" && v) F.m = 0;
    if ((key === "m" || key === "a" || key === "b") && F[key]) F.w = "";
    if (key === "a" || key === "b") F.m = 0;
    return F;
  };
  if (typeof document === "undefined") { module.exports = { range, weekdays, choose }; return; }

  const el = document.getElementById("map"); if (!el) return;
  const scope = new URLSearchParams(el.dataset.scope), base = el.dataset.base, city = scope.get("c"), all = (s, r = document) => [...r.querySelectorAll(s)];
  const F = { m: +scope.get("m") || 0, k: "", w: "", c: "", a: "", b: "" };   // month, kind, when, city, first and last day
  const things = el.dataset.kind === "things", byId = id => document.getElementById(id), one = scope.get("x");

  let map, data, cards = [];
  const shown = new Set();
  function apply(move) {
    const mine = F.a || F.b ? [F.a || F.b, F.b || F.a].sort() : null, r = mine || range(F.w) || (F.m ? month(F.m) : null), days = (F.w || mine) && weekdays(r);
    shown.clear(); let n = 0;
    all("#events .ev").forEach(x => {
      const ok = (things ? !days || !x.dataset.d || [...x.dataset.d].some(d => days.has(d)) : !r || (x.dataset.a <= r[1] && x.dataset.b >= r[0])) && (!F.c || x.dataset.c === F.c) && (!F.k || x.dataset.k === F.k);
      x.hidden = !ok; if (ok) { n++; shown.add(x.dataset.s); }
    });
    all("#regular .wk").forEach(x => (x.hidden = !!days && ![...x.dataset.d].some(d => days.has(d))));
    const c = document.getElementById("count");
    if (c) {
      const f = s => new Date(s + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      const when = r && (F.w || mine) ? ` · ${r[0] === r[1] ? f(r[0]) : f(r[0]) + " to " + f(r[1])}` : "";
      c.textContent = things ? (n ? `${n} ${n === 1 ? "thing" : "things"} to do` : "Nothing matches") + when : (n ? `${n} ${n === 1 ? "event" : "events"}` : "No dated events") + (when ? when : F.m ? " in " + new Date(2027, F.m - 1, 1).toLocaleDateString("en-GB", { month: "long" }) : " in 2027")
        + (F.w && !n && document.getElementById("weekly") ? ". See what is on every week below." : "");
    }
    if (byId("events")) byId("events").hidden = !n;
    const clear = byId("fClear"); if (clear) clear.hidden = !(F.k || F.m || F.w || F.c || mine);
    if (byId("also")) also(mine);
    draw(move);
  }
  // things to do: the dated events of the chosen days, above the list
  let evs;
  async function also(r) {
    const box = byId("also"); box.hidden = true; if (!r) return;
    evs = evs || await fetch(base + "events.json").then(x => x.json()).catch(() => null); if (!evs || r[0] !== [F.a || F.b, F.b || F.a].sort()[0]) return;
    const esc = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";"), short = e => Date.parse(e.end) - Date.parse(e.start) < 31 * 864e5;
    const hit = evs.events.filter(e => e.start <= r[1] && e.end >= r[0] && (!F.c || e.in === F.c || e.in === "*")).sort((a, b) => short(b) - short(a) || a.start.localeCompare(b.start)), more = `${base}#a=${r[0]}&b=${r[1]}`;
    box.innerHTML = `<div class="between" style="flex-direction:row;align-items:center"><h2>On during your dates</h2>${hit.length > 6 ? `<a class="small muted" href="${more}">All ${hit.length}</a>` : ""}</div>` + (hit.length ? `<div class="list clist">${hit.slice(0, 6).map(e => `<a class="li" href="${esc(e.page.replace("https://civ.fm", ""))}"><time>${esc(e.when)}</time><div><div class="t"><svg class="ic" style="--c:${esc(e.color)}" aria-hidden="true"><use href="/icons.svg#${esc(e.icon)}"/></svg>${esc(e.name)}</div><div class="p">${esc(e.city)}${e.confirmed ? "" : " · date estimated"}</div></div></a>`).join("")}</div>` : `<p class="small muted">No dated events found for those days.</p>`) + "<h2>Things to do</h2>";
    box.hidden = false;
  }
  const press = (sel, key, attr, on) => all(sel).forEach(b => (b.onclick = () => {
    choose(F, key, b.dataset[attr]); on(); apply(true); keep();
  }));
  const paint = () => {
    all("#fMonth button").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.m === F.m)));
    all("#fKind button").forEach(b => b.classList.toggle("on", b.dataset.k === F.k)); all("#fWhen button").forEach(b => b.classList.toggle("on", b.dataset.w === F.w));
    for (const [id, k] of [["fCity", "c"], ["fFrom", "a"], ["fTo", "b"]]) if (byId(id)) byId(id).value = F[k];
  };
  press("#fMonth button", "m", "m", paint); press("#fKind button", "k", "k", paint); press("#fWhen button", "w", "w", paint);
  const clear = document.getElementById("fClear"); if (clear) clear.onclick = () => { F.m = 0; F.k = F.w = F.c = F.a = F.b = ""; paint(); apply(true); keep(); };
  for (const [id, k] of [["fCity", "c"], ["fFrom", "a"], ["fTo", "b"]]) if (byId(id)) byId(id).onchange = e => { if (k === "c") F.c = e.target.value; else choose(F, k, e.target.value); paint(); apply(true); keep(); };
  // the address keeps the choice, so a filtered view can be shared
  function keep() {
    const p = new URLSearchParams(); if (F.m && !scope.get("m")) p.set("m", F.m); if (F.k) p.set("k", F.k); if (F.w) p.set("w", F.w); for (const k of "cab") if (F[k]) p.set(k, F[k]);
    history.replaceState(null, "", location.pathname + location.search + (String(p) ? "#" + p : ""));
  }
  const h = new URLSearchParams(location.hash.slice(1)), has = (sel, a, v) => all(sel).some(b => b.dataset[a] === v);
  if (has("#fMonth button", "m", h.get("m"))) F.m = +h.get("m"); if (has("#fKind button", "k", h.get("k"))) F.k = h.get("k"); if (has("#fWhen button", "w", h.get("w"))) F.w = h.get("w");
  if (byId("fFrom")) for (const k of "ab") if (/^\d{4}-\d\d-\d\d$/.test(h.get(k))) F[k] = h.get(k);
  if (byId("fCity")) F.c = [...byId("fCity").options].some(o => o.value === h.get("c")) ? h.get("c") : "";
  paint(); apply();

  function draw(move) {
    if (!map || !data || !map.getSource("e")) return;
    const r = F.w && range(F.w), days = r && weekdays(r), dots = data.events.filter(e => shown.has(e.slug) && e.in !== "*" && !e.area).map(e => ({ slug: e.slug, color: e.color, lng: e.lng, lat: e.lat }));
    const week = F.k ? [] : data.regular.map((e, i) => ({ slug: "wk" + i, color: e.color, lng: e.lng, lat: e.lat, e })).filter(({ e }) => (!city || e.in === city) && (!days || e.days.some(d => days.has(String(d)))));
    const fc = list => ({ type: "FeatureCollection", features: list.map(({ slug, color, lng, lat }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { slug, color } })) });
    map.getSource("e").setData(fc(dots)); map.getSource("w").setData(fc(week));
    cards.forEach(c => c.close()); if (city) dots.push(...week);
    if (move && dots.length) fit(dots);
  }
  function fit(dots) {
    const b = new maplibregl.LngLatBounds(); dots.forEach(d => b.extend([d.lng, d.lat]));
    map.fitBounds(b, { padding: 60, maxZoom: city ? 13 : 9, duration: matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 600 });
  }
  try { map = new maplibregl.Map({ container: el, style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json", center: [106, 16], zoom: 4.6, attributionControl: { compact: true }, cooperativeGestures: true }); }
  catch (e) { el.parentElement.hidden = true; el.closest(".cview").style.gridTemplateColumns = "minmax(0,1fr)"; return; }   // no WebGL: the list takes the full width
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  Promise.all([fetch(base + (things ? "experiences.json" : "events.json")).then(r => r.json()), new Promise(ok => map.on("load", ok))]).then(([d]) => {
    if (things) { d.events = d.experiences; d.regular = []; if (one) d.events.forEach(e => shown.add(e.slug)); }
    data = d; const by = new Map(d.events.map(e => [e.slug, e])), name = days => days.length === 7 ? "Every day" : days.map(n => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][n - 1]).join(", ");
    // seen from afar, events in one place become one numbered dot; weekly things show from city zoom, as rings
    const empty = { type: "FeatureCollection", features: [] }, FONT = ["Montserrat Medium", "Open Sans Bold", "Noto Sans Regular", "HanWangHeiLight Regular", "NanumBarunGothic Regular"];
    map.addSource("w", { type: "geojson", data: empty }); map.addSource("e", { type: "geojson", data: empty, cluster: true, clusterMaxZoom: 9, clusterRadius: 34 });
    map.addLayer({ id: "w", type: "circle", source: "w", minzoom: 9, paint: { "circle-radius": 6, "circle-color": "#fff", "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2.5 } });
    map.addLayer({ id: "n", type: "circle", source: "e", filter: ["has", "point_count"], paint: { "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 12, 40, 21], "circle-color": "#0d0d0d", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
    map.addLayer({ id: "nn", type: "symbol", source: "e", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12, "text-font": FONT, "text-allow-overlap": true }, paint: { "text-color": "#fff" } });
    map.addLayer({ id: "e", type: "circle", source: "e", filter: ["!", ["has", "point_count"]], paint: { "circle-radius": 7, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
    map.on("click", "n", ev => map.getSource("e").getClusterExpansionZoom(ev.features[0].properties.cluster_id).then(z => map.easeTo({ center: ev.features[0].geometry.coordinates, zoom: Math.min(z + .5, 11) })));
    map.on("mouseenter", "n", () => (map.getCanvas().style.cursor = "pointer")); map.on("mouseleave", "n", () => (map.getCanvas().style.cursor = ""));
    cards = [civCard(map, "w", slug => { const e = d.regular[+slug.slice(2)]; return { name: e.name, href: e.source, when: name(e.days) + (e.time ? " · " + e.time : ""), where: e.city, kind: "On every week", color: e.color, icon: e.icon, about: e.note }; }),
    civCard(map, "e", slug => {
      const e = by.get(slug); if (things) return { name: e.name, href: e.page.replace("https://civ.fm", ""), when: [e.hours && e.hours < 20 && e.hours + " h", e.price && (e.price.from ? "from " + e.price.from.toLocaleString("en") + " " + e.price.currency : "free")].filter(Boolean).join(" · "), where: e.city, kind: d.types[e.type], color: e.color, icon: e.icon, tag: "", about: e.note };
      return { ...e, href: e.page.replace("https://civ.fm", ""), where: e.city, estimated: !e.confirmed, about: e.local };
    }, slug => { all("#events .on").forEach(x => x.classList.remove("on")); document.querySelector(`#events [data-s="${slug}"]`)?.classList.add("on"); })];
    const c = one ? by.get(one) : city && d.cities.find(x => x.id === city);
    if (c) map.jumpTo({ center: [c.lng, c.lat], zoom: 11.5 }); else map.fitBounds(d.bounds, { padding: 20, duration: 0 });
    draw();
    el.dataset.ready = "1";
  });
})();
