// The Contact button, fixed bottom right on every page. Styles live here because the older tools do not load ds.css.
// The form at /feedback/ reads the page the visitor came from out of the referrer.
if (location.pathname !== "/feedback/" && window === top) {
  document.head.insertAdjacentHTML("beforeend", `<style>
.civ-contact{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:30;display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:17px;background:#0d0d0d;color:#fff;border:1px solid rgba(255,255,255,.3);box-shadow:0 6px 20px rgba(0,0,0,.22);transition:scale .16s cubic-bezier(.23,1,.32,1);font:600 15px/1 Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer}
.civ-contact:active{scale:.97}
.civ-contact:hover{background:#2d2d2d;color:#fff}
.civ-contact:focus-visible{outline:3px solid #4c8dff;outline-offset:2px}
@media (min-width:721px){body>#map .maplibregl-ctrl-bottom-right,.pm-map .maplibregl-ctrl-bottom-right{right:130px}}
.civ-help{position:fixed;inset:auto 20px 80px auto;box-sizing:border-box;width:min(360px,calc(100vw - 40px));overflow:auto;margin:0;padding:12px 20px 20px;border:0;border-radius:20px;background:#fff;color:#0d0d0d;box-shadow:0 12px 40px rgba(0,0,0,.24);font:400 14px/1.45 Inter,system-ui,sans-serif;text-align:left}
.civ-help h2{margin:18px 0 4px;font:600 17px/1.3 Inter,system-ui,sans-serif;color:inherit}
.civ-help b{display:block;font-weight:600}.civ-help h2~b{margin-top:16px}.civ-help p{margin:0;color:#5d5d6b}
.civ-help pre{margin:8px 0;padding:12px;border-radius:12px;background:#f4f4f4;color:inherit;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.civ-help button{min-height:40px;padding:0 16px;border:0;border-radius:12px;background:#0d0d0d;color:#fff;font:600 14px/1 Inter,system-ui,sans-serif;cursor:pointer}
.civ-help a{display:block;margin-top:16px;color:inherit;font-weight:500;text-decoration:none}
.civ-help .civ-write{margin:0 -8px;padding:10px 8px;border-radius:12px;font-weight:400}.civ-help .civ-write:hover{background:#f4f4f4}
.civ-help :focus-visible{outline:3px solid #4c8dff;outline-offset:2px}
@media print{.civ-contact{display:none}}
</style>`);
  const pops = "popover" in HTMLElement.prototype;   // older browsers get a plain link to the form
  const code = (title, hint, text) => `<b>${title}</b><p>${hint}</p><pre>${text}</pre><button type="button" data-copy>Copy</button>`;
  if (pops) {
    document.body.insertAdjacentHTML("beforeend", `<div class="civ-help" id="civ-help" popover role="dialog" aria-label="Contact">
<a class="civ-write" href="/feedback/"><b>Write to us</b><p>Something missing, a wrong date or an idea</p></a>
<h2>Connect your AI agent</h2><p>It can then ask CIV FM about events, visas and trips. Free, no key.</p>
${code("Claude Code", "Run once in your terminal", "claude mcp add --transport http civ-fm https://civfm-api.boogaav.workers.dev/mcp")}
${code("Claude and other apps", "Add a custom connector with this address", "https://civfm-api.boogaav.workers.dev/mcp")}
<a href="/agents/">What to ask it →</a></div>`);
    const help = document.getElementById("civ-help");
    help.addEventListener("beforetoggle", () => { place(); const top = button.getBoundingClientRect().top; help.style.bottom = innerHeight - top + 10 + "px"; help.style.maxHeight = top - 30 + "px"; });
    help.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => navigator.clipboard.writeText(b.previousElementSibling.textContent)
      .then(() => { b.textContent = "Copied"; setTimeout(() => b.textContent = "Copy", 1500); }, () => { b.textContent = "Select and copy"; }));
  }
  document.body.insertAdjacentHTML("beforeend", pops ? '<button class="civ-contact" type="button" popovertarget="civ-help">Contact</button>' : '<a class="civ-contact" href="/feedback/">Contact</a>');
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
