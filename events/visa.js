// Event guides: "Check with your passport". The visa rules live in the country brief's passport list (built by build_tools.mjs),
// so this reads that page instead of loading the whole visa table. On event hubs it marks every card (see "event hubs" below). The choice is shared with the country briefs through localStorage.
(() => {
  const LABEL = { "visa free": ["Visa-free", "#1f8f4e"], "visa on arrival": ["Visa on arrival", "#7cc39a"], eta: ["Online travel permit", "#2f6fdf"], "e-visa": ["e-Visa", "#e0b64a"], "visa required": ["Visa needed first", "#c9ced6"], "no admission": ["No admission", "#c43c3c"] };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // the brief's <select id="from"> as [{ iso, r, name }]
  const options = (html) => [...(html.match(/<select id="from"[^>]*>([\s\S]*?)<\/select>/)?.[1] || "").matchAll(/<option value="([A-Z]{3})" data-r="([^"]*)">([^<]*)<\/option>/g)].map(([, iso, r, name]) => ({ iso, r, name }));
  // the same reading of a rule as the country brief: a number is days visa-free, -1 is your own country, anything unknown counts as visa needed
  const rule = (r) => r === "-1" ? { home: true, text: "Your country", note: "This is your own passport." }
    : /^\d+$/.test(r) ? { cat: "visa free", text: "Visa-free", note: `Up to ${r} days. Check the embassy before booking.` }
    : { cat: LABEL[r] ? r : "visa required", text: (LABEL[r] || LABEL["visa required"])[0], note: "Check the embassy before booking." };
  // one passport's rules from the visa table (vendor/passport-index-tidy-iso3.csv) as { destination: rule }
  const rules = (csv, iso) => Object.fromEntries(csv.split("\n").filter((l) => l.startsWith(iso + ",")).map((l) => l.trim().split(",").slice(1)));
  // the passport names from /passport/'s <select id="from"> as [{ iso, name }]
  const passports = (html) => [...(html.match(/<select id="from"[^>]*>([\s\S]*?)<\/select>/)?.[1] || "").matchAll(/<option value="([A-Z]{3})"[^>]*>([^<]*)<\/option>/g)].map(([, iso, name]) => ({ iso, name }));
  // the line a hub card shows: a dot, the rule and, when visa-free, for how long
  const line = (r) => { const v = rule(r); return v.home ? esc(v.text) : `<i class="dot" style="--c:${LABEL[v.cat][1]}"></i> ${esc(v.text)}${/^\d+$/.test(r) ? `, up to ${r} days` : ""}`; };
  // an event hub address with the passport set or removed: withP("#r=asia", "IND") is "#r=asia&p=IND"
  const withP = (hash, iso) => { const p = new URLSearchParams(String(hash).replace(/^#/, "")); iso ? p.set("p", iso) : p.delete("p"); return String(p) ? "#" + p : ""; };
  if (typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { options, rule, rules, passports, line, withP }; return; }
  const KEY = "civfm-passport", saved = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };

  // event hubs: "Visa for your passport" marks every card with the rule for that event's country. The table loads only on tap.
  const hub = document.getElementById("fVisa"), linked = new URLSearchParams(location.hash.slice(1)).get("p") || "";
  if (hub && linked) hub.textContent = "Visa for the linked passport";
  if (hub) hub.onclick = async () => {
    hub.disabled = true; hub.textContent = "Loading visa rules…";
    let csv, list;
    try {
      const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
      [csv, list] = await Promise.all([get("/vendor/passport-index-tidy-iso3.csv"), get("/passport/").then(passports)]);
      if (!list.length) throw new Error("no list");
    } catch (e) { hub.disabled = false; hub.textContent = "Did not load. Try again"; return; }
    const sel = Object.assign(document.createElement("select"), { className: "chip", id: "fPass", autocomplete: "off" });
    sel.setAttribute("aria-label", "Your passport"); sel.setAttribute("aria-controls", "cards");
    sel.innerHTML = `<option value="">Visa for your passport</option>${list.map((o) => `<option value="${o.iso}">${esc(o.name)}</option>`).join("")}`;
    const mark = () => {
      const h = withP(location.hash, sel.value); if (h !== location.hash) history.replaceState(null, "", location.pathname + location.search + h); // a shared link shows the same marks
      const mine = sel.value ? rules(csv, sel.value) : {};
      document.querySelectorAll("#cards [data-c]").forEach((card) => {
        let t = card.querySelector(".vz"); const r = mine[card.dataset.c];
        if (r == null) { if (t) t.remove(); return; }
        if (!t) t = card.appendChild(Object.assign(document.createElement("div"), { className: "cap vz" }));
        t.innerHTML = line(r);
      });
    };
    sel.onchange = () => { try { localStorage.setItem(KEY, sel.value); } catch (e) {} mark(); };
    hub.replaceWith(sel);
    const want = linked || saved(); // a link's passport (#p=IND) comes before the one saved on this device
    if (list.some((o) => o.iso === want)) { sel.value = want; mark(); } else sel.focus();
  };

  const box = document.getElementById("myVisa"); if (!box) return;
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
