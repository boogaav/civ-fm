// Filters, "Surprise me" and the globe on the /2027/ pages. Everything is already in the HTML; this hides, shows and draws.
{
  const rows = [...document.querySelectorAll("#rows [data-id]")], F = { m: "", k: "", c: "", ok: "" }, map = civMap("map"), today = new Date().toLocaleDateString("en-CA"); let all = [];
  const draw = () => {
    const on = new Set();
    for (const r of rows) { const d = r.dataset; r.hidden = d.end < today || Object.entries(F).some(([k, v]) => v && d[k] !== v); if (!r.hidden) on.add(d.id); }
    document.querySelectorAll("#rows [data-month]").forEach(s => (s.hidden = !s.querySelector("[data-id]:not([hidden])")));
    document.getElementById("none").hidden = on.size > 0; document.getElementById("n").textContent = on.size + (on.size === 1 ? " event" : " events");
    map.set(all.filter(e => on.has(e.id)));
  };
  document.getElementById("find").addEventListener("click", e => {
    const b = e.target.closest("button[data-f]");
    if (b) { const { f, v } = b.dataset; F[f] = f === "ok" && F.ok ? "" : v; document.querySelectorAll(`button[data-f="${f}"]`).forEach(x => x.setAttribute("aria-pressed", x.dataset.v === F[f])); return draw(); }
    if (e.target.closest("[data-lucky]")) {
      const open = rows.filter(r => !r.hidden), r = open[Math.floor(Math.random() * open.length)]; if (!r) return;
      rows.forEach(x => (x.style.outline = "")); r.style.outline = "2px solid var(--ink)"; r.style.outlineOffset = "4px"; r.style.borderRadius = "12px";
      r.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); r.querySelector("a").focus({ preventScroll: true });
    }
  });
  document.querySelector("select[data-f=c]")?.addEventListener("change", e => { F.c = e.target.value; draw(); });
  draw(); fetch("/api/v1/occurrences.json").then(r => r.json()).then(o => { all = o.results; draw(); });
}
