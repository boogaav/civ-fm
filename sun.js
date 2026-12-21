/* CIV FM — real-time sun coverage for every globe on the site.
   addSunShade(map, opacity) shades the half of the Earth where it is night
   right now and moves the edge once a minute. */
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

function addSunShade(map, opacity = 0.4) {
  if (map.getSource("terminator")) return;
  map.addSource("terminator", { type: "geojson", data: nightPolygon() });
  map.addLayer({ id: "terminator-fill", type: "fill", source: "terminator", paint: { "fill-color": "#000000", "fill-opacity": opacity } });
  setInterval(() => { const src = map.getSource("terminator"); if (src) src.setData(nightPolygon()); }, 60000);
}
