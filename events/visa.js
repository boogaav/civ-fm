// Event guides: "Check with your passport". The visa rules live in the country brief's passport list (built by build_tools.mjs),
// so this reads that page instead of loading the whole visa table. The choice is shared with the country briefs through localStorage.
(() => {
  const LABEL = { "visa free": ["Visa-free", "#1f8f4e"], "visa on arrival": ["Visa on arrival", "#7cc39a"], eta: ["Online travel permit", "#2f6fdf"], "e-visa": ["e-Visa", "#e0b64a"], "visa required": ["Visa needed first", "#c9ced6"], "no admission": ["No admission", "#c43c3c"] };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // the brief's <select id="from"> as [{ iso, r, name }]
  const options = (html) => [...(html.match(/<select id="from"[^>]*>([\s\S]*?)<\/select>/)?.[1] || "").matchAll(/<option value="([A-Z]{3})" data-r="([^"]*)">([^<]*)<\/option>/g)].map(([, iso, r, name]) => ({ iso, r, name }));
  // the same reading of a rule as the country brief: a number is days visa-free, -1 is your own country, anything unknown counts as visa needed
  const rule = (r) => r === "-1" ? { home: true, text: "Your country", note: "This is your own passport." }
    : /^\d+$/.test(r) ? { cat: "visa free", text: "Visa-free", note: `Up to ${r} days. Check the embassy before booking.` }
    : { cat: LABEL[r] ? r : "visa required", text: (LABEL[r] || LABEL["visa required"])[0], note: "Check the embassy before booking." };
  if (typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { options, rule }; return; }

  const box = document.getElementById("myVisa"); if (!box) return;
  const KEY = "civfm-passport", saved = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  let list;
  const show = (iso) => {
    const o = list.find((x) => x.iso === iso), out = box.querySelector("output");
    if (!o) { out.innerHTML = ""; return; }
    const v = rule(o.r);
    out.innerHTML = `<b>${v.home ? "" : `<i class="dot" style="--c:${LABEL[v.cat][1]}"></i> `}${esc(v.text)}</b> <span class="muted">${esc(v.note)}</span>`;
  };
  const open = async () => {
    const btn = box.querySelector("button");
    btn.disabled = true;
    try {
      list = options(await fetch(box.dataset.brief).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }));
      if (!list.length) throw new Error("no list");
    } catch (e) { btn.disabled = false; btn.textContent = "Did not load. Try again"; return; }
    box.innerHTML = `<label class="pick-in"><span class="cap muted">Your passport</span><select autocomplete="off"><option value="">Choose your passport</option>${list.map((o) => `<option value="${o.iso}">${esc(o.name)}</option>`).join("")}</select></label><output class="small" aria-live="polite"></output>`;
    const sel = box.querySelector("select");
    if (list.some((o) => o.iso === saved())) sel.value = saved();
    sel.onchange = () => { try { localStorage.setItem(KEY, sel.value); } catch (e) {} show(sel.value); };
    show(sel.value);
    if (!saved()) sel.focus();
  };
  box.querySelector("button").onclick = open;
  if (saved()) open(); // someone who picked a passport on a country brief sees their answer straight away
})();
