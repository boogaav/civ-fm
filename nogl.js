// Full-screen maps need maplibre and WebGL. When either is missing, say so where the map would be,
// so a visitor does not stare at a blank screen. Returns true when the map cannot start.
function civNoMap(el) {
  let gl = false;
  try { const c = document.createElement("canvas"); gl = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) {}
  const lib = typeof maplibregl !== "undefined";
  if (gl && lib) return false;
  const why = lib ? "<b>This map needs WebGL</b>, which is turned off or not supported in this browser. Try another browser, or turn on hardware acceleration."
    : "<b>The map did not load.</b> Check your connection and reload the page.";
  el.innerHTML = `<div style="position:absolute;top:28%;left:50%;transform:translate(-50%,-50%);width:min(320px,86vw);text-align:center;font-size:15px;line-height:1.5">
<p style="margin:0 0 10px">${why}</p><p style="margin:0"><a href="/tools/" style="color:inherit">Tools</a> and <a href="/events/" style="color:inherit">events</a> work without it.</p></div>`;
  return true;
}
