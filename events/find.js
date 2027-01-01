// Calendar pages (/events/2027/<month>/, /events/in/<country>/, built by build_calendars.py): the "Find" box narrows the long list
// by event name, city or country, ignoring case and accents. Groups with no match are hidden and their counts follow the list.
// The search is kept in the address (#q=barcelona), so a shared link opens already filtered.
(() => {
  const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const withQ = (hash, q) => { const p = new URLSearchParams(String(hash).replace(/^#/, "")); q = String(q || "").trim(); q ? p.set("q", q) : p.delete("q"); return String(p) ? "#" + p : ""; };
  const readQ = (hash) => (new URLSearchParams(String(hash).replace(/^#/, "")).get("q") || "").trim().slice(0, 80);
  if (typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { plain, withQ, readQ }; return; }
  const box = document.getElementById("calFind"), none = document.getElementById("calNone"), count = document.getElementById("calCount");
  if (!box) return;
  const groups = [...document.querySelectorAll("#calList > .stack")].filter((g) => g.querySelector("h2")).map((g) => ({ g, n: g.querySelector("h2 .muted"),
    rows: [...g.querySelectorAll(".li")].map((li) => ({ li, text: plain([...li.querySelectorAll(".t, .p")].map((e) => e.textContent).join(" ")) })) }));
  const total = groups.reduce((s, x) => s + x.rows.length, 0);
  const run = () => {
    const q = plain(box.value); let shown = 0;
    for (const x of groups) {
      let k = 0;
      for (const r of x.rows) { r.li.hidden = !!q && !r.text.includes(q); if (!r.li.hidden) k++; }
      x.g.hidden = !k; if (x.n) x.n.textContent = `· ${k}`; shown += k;
    }
    none.hidden = shown > 0; count.textContent = q && shown ? `${shown} of ${total} events shown` : "";
    const h = withQ(location.hash, box.value); if (h !== location.hash) history.replaceState(null, "", location.pathname + location.search + h);
  };
  const linked = readQ(location.hash); if (linked) { box.value = linked; run(); }
  let typing;
  box.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(run, 150); });
  document.getElementById("calClear").addEventListener("click", () => { box.value = ""; run(); box.focus(); });
})();
