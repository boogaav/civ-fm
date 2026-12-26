// One MapLibre globe of event dots, shared by the home page and the category pages.
// civMap(el).set(occurrences) redraws the dots; a click opens a small card with a link to the guide.
function civMap(el) {
  const COL = { music: "#7a5cd6", sport: "#e8590c", arts: "#c2417a", tech: "#2f6fdf", food: "#d9a21b", celebrations: "#c43c3c", gatherings: "#2aa5b8" };
  const esc = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
  const fc = list => ({ type: "FeatureCollection", features: list.map(e => ({ type: "Feature", geometry: { type: "Point", coordinates: [e.place.longitude, e.place.latitude] },
    properties: { name: e.name, where: `${e.place.name}, ${e.place.countryName}`, when: civWeek.fmt(e.start, e.end), page: e.page.replace("https://civ.fm", ""), color: COL[e.category] || "#0d0d0d" } })) });
  const map = new maplibregl.Map({ container: el, style: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json", center: [10, 25], zoom: 1.2, attributionControl: false, cooperativeGestures: true });
  let data = fc([]), ready = false;
  map.on("style.load", () => map.setProjection({ type: "globe" }));
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  map.on("load", () => {
    map.addSource("e", { type: "geojson", data });
    map.addLayer({ id: "e", type: "circle", source: "e", paint: { "circle-radius": 6, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
    const pop = new maplibregl.Popup({ closeButton: false, offset: 10 });
    map.on("click", "e", ev => { const p = ev.features[0].properties;
      pop.setLngLat(ev.features[0].geometry.coordinates).setHTML(`<b>${esc(p.name)}</b>${esc(p.where)}<br>${esc(p.when)}<br><a href="${esc(p.page)}">Open guide →</a>`).addTo(map); });
    map.on("mouseenter", "e", () => (map.getCanvas().style.cursor = "pointer")); map.on("mouseleave", "e", () => (map.getCanvas().style.cursor = ""));
    ready = true;
  });
  return { set(list) { data = fc(list); if (ready) map.getSource("e").setData(data); } };
}
