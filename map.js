// The event card shown on every map, and the MapLibre globe of event dots used by the home and category pages.

// Card fields from a section's data.json row (build_events.py).
const civItem = (f, path, section) => ({ name: f.name, href: `${path}/${f.slug}/`, when: f.when, start: f.start, end: f.end, where: `${f.city}, ${f.country}`,
  kind: section, color: f.color, icon: f.icon, estimated: !f.confirmed, about: [...f.genres, f.capacity && f.capacity.toLocaleString("en") + " a day"].filter(Boolean).slice(0, 3).join(" · ") });

// "Starts in 12 days", "On now, day 2 of 4". Dates are ISO days, end inclusive.
function civTiming(start, end, today) {
  const n = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), d = n(today, start), long = n(start, end) + 1, days = k => k + (k === 1 ? " day" : " days");
  if (end < today) return "Finished";
  if (d <= 0) return long > 1 ? `On now, day ${1 - d} of ${long}` : "Today";
  return (d === 1 ? "Starts tomorrow" : `Starts in ${days(d)}`) + (long > 1 ? `, lasts ${days(long)}` : "");
}

// Clicking dots of `layer` opens a card on the map. Dots carry a `slug` property; item(slug) gives the card fields.
// Several events under the finger share one card with a ‹ › stepper. civCard(...).close() hides it.
function civCard(map, layer, item, onShow) {
  const esc = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
  // closeOnClick stays off: MapLibre would also close the card this same click has just opened
  const pop = new maplibregl.Popup({ closeButton: true, closeOnClick: false, anchor: "bottom", offset: 14, maxWidth: "300px", className: "evcard", locationOccludedOpacity: 0 });
  const show = (hits, i) => {
    const e = hits[i], est = "tag" in e ? "" : !e.start ? '<span class="tag new">Every week</span>' : e.estimated ? '<span class="tag est">Date estimated</span>' : '<span class="tag">Confirmed</span>';
    pop.setHTML(`<div class="eyebrow">${e.icon ? `<svg class="ic" style="--c:${esc(e.color)}" aria-hidden="true"><use href="/icons.svg#${esc(e.icon)}"/></svg>` : `<i class="dot" style="--c:${esc(e.color)}"></i>`}${esc(e.kind)}</div><h3>${esc(e.name)}</h3>
<div class="ev-when">${esc(e.when)}</div>${e.start ? `<div class="small muted">${esc(civTiming(e.start, e.end, new Date().toLocaleDateString("en-CA")))}</div>` : ""}
<div class="small">${esc(e.where)}</div>${e.about ? `<div class="cap muted">${esc(e.about)}</div>` : ""}<div class="ev-tag">${est}</div>
<div class="ev-foot"><a class="btn" href="${esc(e.href)}">${e.start || "tag" in e ? "Open guide" : "Source ↗"}</a>${hits.length > 1 ? `<span class="ev-step"><button type="button" data-n="-1" aria-label="Previous event here">‹</button>${i + 1} of ${hits.length}<button type="button" data-n="1" aria-label="Next event here">›</button></span>` : ""}</div>${window.civBind && e.end >= new Date().toLocaleDateString("en-CA") ? `<div class="cal-box"><button class="btn alt" type="button" data-event="${esc(e.slug)}">Add to calendar</button><div class="cal-slot"></div><p class="cal-note" role="status"></p></div>` : ""}`)
      .setLngLat(e.at).addTo(map);
    pop.getElement().querySelectorAll("[data-n]").forEach(b => (b.onclick = () => { show(hits, (i + +b.dataset.n + hits.length) % hits.length); pop.getElement().querySelector(`[data-n="${b.dataset.n}"]`).focus(); }));
    window.civBind && civBind(pop.getElement());
    onShow && onShow(e.slug);
  };
  map.on("click", ev => {
    const { x, y } = ev.point, at = p => map.queryRenderedFeatures(p, { layers: [layer] }), seen = new Set(), exact = at(ev.point);
    const hits = (exact.length ? exact : at([[x - 10, y - 10], [x + 10, y + 10]]))   // a near miss still counts: dots are small for a thumb
      .filter(f => !seen.has(f.properties.slug) && seen.add(f.properties.slug))
      .map(f => ({ ...item(f.properties.slug), slug: f.properties.slug, at: f.geometry.coordinates })).sort((a, b) => (a.start || "").localeCompare(b.start || ""));   // weekly things have no date and come first
    if (!hits.length) return pop.remove();
    show(hits, 0);
    const h = map.getContainer().clientHeight, y1 = Math.min(pop.getElement().offsetHeight + 40, h - 40);
    map.easeTo({ center: hits[0].at, offset: [0, y1 - h / 2], duration: 500 });   // low enough for the card to fit above the dot
  });
  map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer")); map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
  map.getContainer().addEventListener("keydown", e => e.key === "Escape" && pop.remove());
  return { close: () => pop.remove() };
}

// civMap(el).set(occurrences) redraws the dots.
function civMap(el) {
  const COL = { music: "#7a5cd6", sport: "#e8590c", arts: "#c2417a", tech: "#2f6fdf", food: "#d9a21b", celebrations: "#c43c3c", gatherings: "#2aa5b8" };
  const col = e => e.subcategory === "utmb" ? "#0f62d6" : COL[e.category] || "#0d0d0d", kind = e => e.subcategory.replace(/-/g, " ");
  const fc = list => ({ type: "FeatureCollection", features: list.map(e => ({ type: "Feature", geometry: { type: "Point", coordinates: [e.place.longitude, e.place.latitude] }, properties: { slug: e.id, color: col(e), hot: e.subcategory === "utmb" } })) });
  let map;
  // No WebGL, or maplibre did not load: say so in the globe's place and keep the page's lists and filters working.
  try { map = new maplibregl.Map({ container: el, style: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json", center: [10, 25], zoom: 1.2, attributionControl: false, cooperativeGestures: true }); }
  catch (e) {
    const box = typeof el === "string" ? document.getElementById(el) : el;
    if (box) { box.style.cssText += ";display:flex;align-items:center;justify-content:center;text-align:center;padding:15%;box-sizing:border-box";
      box.innerHTML = `<p class="small muted" style="margin:0">${typeof maplibregl === "undefined" ? "The globe did not load. Reload the page to try again." : "The globe needs WebGL, which this browser has turned off."} The list works without it.</p>`; }
    return { set() {} };
  }
  let byId = new Map(), data = fc([]), card, icons = {};
  fetch("/api/v1/taxonomy.json").then(r => r.json()).then(t => t.categories.forEach(c => c.subcategories.forEach(s => (icons[c.id + "/" + s.id] = s.icon)))).catch(() => {});   // without it the card shows a dot
  map.on("style.load", () => map.setProjection({ type: "globe" }));
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  map.on("load", () => {
    map.addSource("e", { type: "geojson", data });
    map.addLayer({ id: "e", type: "circle", source: "e", paint: { "circle-radius": ["case", ["get", "hot"], 8, 6], "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
    card = civCard(map, "e", id => { const e = byId.get(id); return { name: e.name, href: e.page.replace("https://civ.fm", ""), when: `${civWeek.fmt(e.start, e.end)} ${e.end.slice(0, 4)}`, start: e.start, end: e.end,
      where: `${e.place.name}, ${e.place.countryName}`, kind: kind(e), color: col(e), icon: icons[e.category + "/" + e.subcategory], estimated: e.certainty === "estimated", about: e.genres.slice(0, 3).join(" · ") }; });
  });
  return { set(list) { byId = new Map(list.map(e => [e.id, e])); data = fc(list); if (card) { card.close(); map.getSource("e").setData(data); } } };
}
