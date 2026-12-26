// The Contact button, fixed bottom right on every page. Styles live here because the older tools do not load ds.css.
// The form at /feedback/ reads the page the visitor came from out of the referrer.
if (location.pathname !== "/feedback/" && window === top) {
  document.head.insertAdjacentHTML("beforeend", `<style>
.civ-contact{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:30;display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:17px;background:#0d0d0d;color:#fff;border:1px solid rgba(255,255,255,.3);box-shadow:0 6px 20px rgba(0,0,0,.22);transition:scale .16s cubic-bezier(.23,1,.32,1);font:600 15px/1 Inter,system-ui,sans-serif;text-decoration:none}
.civ-contact:active{scale:.97}
.civ-contact:hover{background:#2d2d2d;color:#fff}
.civ-contact:focus-visible{outline:3px solid #4c8dff;outline-offset:2px}
@media (min-width:721px){body>#map .maplibregl-ctrl-bottom-right,.pm-map .maplibregl-ctrl-bottom-right{right:130px}}
@media print{.civ-contact{display:none}}
</style>`);
  document.body.insertAdjacentHTML("beforeend", '<a class="civ-contact" href="/feedback/">Contact</a>');
  // phones: sit above whatever is docked to the bottom of the screen (tab bar, map panels), whose heights change
  const button = document.body.lastElementChild, docked = document.querySelectorAll("nav.tabs,#dial,.dial,#here-panel,#future-bar,.pm-panel");
  const place = () => {
    const tops = innerWidth > 720 ? [] : [...docked].map(e => e.getBoundingClientRect()).filter(r => r.height && r.top > innerHeight / 3).map(r => r.top);
    button.style.bottom = tops.length ? innerHeight - Math.min(...tops) + 12 + "px" : "";
  };
  const seen = new ResizeObserver(place);
  docked.forEach(e => seen.observe(e));
  addEventListener("resize", place);
}
