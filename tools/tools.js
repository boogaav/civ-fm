// The browser half of the traveller tools: /tools/, /country/, /immigration/, /passport/, /plan/. The pages come from build_tools.mjs.
(() => {
  const $ = (id) => document.getElementById(id), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PROXY = "https://civfm-proxy.boogaav.workers.dev";
  const saved = () => { try { return localStorage.getItem("civfm-passport") || ""; } catch (e) { return ""; } };
  const save = (iso) => { try { localStorage.setItem("civfm-passport", iso); } catch (e) {} };
  const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); });
  const from = $("from"), to = $("to");

  /* ---------- /immigration/: filter by reason; the choice travels in the address, so a link opens filtered ---------- */
  if ($("ways")) {
    const routes = document.querySelectorAll(".route"), rows = document.querySelectorAll("#movers .erow"), chips = [...$("ways").querySelectorAll("[data-way]")];
    // a picked reason also names the page, so a shared or bookmarked link says what it shows
    const h1 = document.querySelector("h1"), title0 = document.title, head0 = h1.textContent;
    const pick = (way) => {
      if (!chips.some((b) => b.dataset.way === way)) way = "";
      const label = way && chips.find((b) => b.dataset.way === way).firstChild.textContent.trim();
      chips.forEach((b) => b.setAttribute("aria-pressed", b.dataset.way === way));
      routes.forEach((r) => { r.hidden = !!way && r.dataset.way !== way; });
      // on a country page, a picked reason links to every country that offers it
      document.querySelectorAll("#wayMore [data-way]").forEach((a) => { a.hidden = a.dataset.way !== way; });
      let n = 0;
      rows.forEach((r) => {
        const all = JSON.parse(r.dataset.routes), mine = way ? all[way] || [] : Object.values(all).flat();
        r.hidden = !mine.length; n += !r.hidden;
        r.lastElementChild.lastElementChild.textContent = way ? mine.join(", ") : `${mine.length} ways`;
        r.href = r.href.split("#")[0] + (way && "#" + way);
      });
      if (rows.length) {
        $("wayLine").textContent = `${n} countries`;
        h1.textContent = label ? `${label}: where could you live?` : head0;
        document.title = label ? `${label}: ${n} countries with a legal way in · CIV FM` : title0;
      } else document.title = label ? `${label} · ${title0}` : title0;
    };
    $("ways").onclick = (e) => { const b = e.target.closest("[data-way]"); if (b) { history.replaceState(null, "", b.dataset.way ? "#" + b.dataset.way : location.pathname); pick(b.dataset.way); } };
    addEventListener("hashchange", () => pick(location.hash.slice(1)));
    pick(location.hash.slice(1));
    // the chosen reason is already in the address, so sharing location.href opens the same filter
    $("waysShare").onclick = async () => {
      const b = $("waysShare"), url = location.href;
      if (navigator.share) try { await navigator.share({ title: document.title, text: document.querySelector("h1").textContent, url }); return; } catch (err) { if (err.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch (err) { prompt("Copy this link", url); }
      setTimeout(() => { b.textContent = "Share this view"; }, 2000);
    };
  }
  const has = (sel, v) => !!v && [...sel.options].some((o) => o.value === v);
  const name = (sel) => sel.selectedOptions[0].textContent.replace(/^\S+\s/, "");
  const failed = (el) => { el.innerHTML = `<p class="muted">The data did not load. Check your connection and reload the page.</p>`; };

  /* ---------- visa rules ---------- */
  const VISA = { "visa free": ["Visa-free", "#1f8f4e"], "visa on arrival": ["Visa on arrival", "#7cc39a"], eta: ["Online travel permit", "#2f6fdf"], "e-visa": ["e-Visa", "#e0b64a"], "visa required": ["Visa needed first", "#c9ced6"], "no admission": ["No admission", "#c43c3c"], home: ["Your country", "#0d0d0d"] };
  const PAIRS = { both: ["Both of you", "#1f8f4e"], you: ["Only you", "#2f6fdf"], partner: ["Only your partner", "#7a5cd6"], neither: ["Neither, get a visa first", "#c9ced6"] };
  const rule = (req) => req == null ? null : PASSPORT_DATA.classify(req).cat;
  const open = (cat) => cat === "home" || PASSPORT_DATA.OPEN_CATS.includes(cat);
  const days = (req) => /^\d+$/.test(req) ? `up to ${req} days` : "";
  const dot = (c) => `<i class="dot" style="--c:${c}"></i>`;
  let matrix;
  const visas = () => matrix ||= fetch("/vendor/passport-index-tidy-iso3.csv").then((r) => { if (!r.ok) throw new Error("visa data"); return r.text(); }).then((csv) => {
    const m = {};
    for (const l of csv.trim().split(/\r?\n/).slice(1)) { const [a, b, r] = l.replaceAll("XKX", "UNK").split(","); (m[a] ||= {})[b] = r; }
    return m;
  });

  /* ---------- maps: country shapes drawn as SVG, coloured by a function of the ISO3 code ---------- */
  const rad = Math.PI / 180;
  const flat = (lo, la) => { // Natural Earth, centred on 11°E so Chukotka stays in one piece
    const p = la * rad, p2 = p * p, p4 = p2 * p2; let l = (lo - 11) * rad; if (l < -Math.PI) l += 2 * Math.PI;
    return [500 + 180 * l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))), 272 - 180 * p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))];
  };
  const ortho = (lo0, la0) => (lo, la) => {
    const l = (lo - lo0) * rad, p = la * rad, p0 = la0 * rad, c = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
    let x = Math.cos(p) * Math.sin(l), y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l);
    if (c < 0) { const h = Math.hypot(x, y) || 1; x /= h; y /= h; }
    return [300 + 298 * x, 300 - 298 * y, c >= 0];
  };
  const line = (r) => "M" + r.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L") + "Z";
  let geo;
  const shapes = () => geo ||= json("/vendor/countries.geo.json").then((g) => g.features.filter((f) => f.id !== "ATA").map((f) => ({ iso: f.id === "CS-KM" ? "UNK" : f.id, name: f.properties.name, rings: (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => p[0]) })));
  function paths(G, project, round) {
    return G.map((f) => {
      let d = "";
      for (const ring of f.rings) {
        const r = ring.map(([a, b]) => project(a, b));
        if (round) { if (r.some((q) => q[2])) d += line(r); continue; }
        const cut = [[]];
        r.forEach((q, i) => { if (i && Math.abs(q[0] - r[i - 1][0]) > 500) cut.push([]); cut[cut.length - 1].push(q); });
        d += cut.map(line).join("");
      }
      return d ? `<path d="${d}" data-iso="${f.iso}"><title>${esc(f.name)}</title></path>` : "";
    }).join("");
  }
  const paint = (el, color, sel) => el.querySelectorAll("path[data-iso]").forEach((p) => { p.style.fill = color(p.dataset.iso) || ""; p.classList.toggle("sel", p.dataset.iso === sel); });

  /* ---------- /country/<name>/ ---------- */
  if ($("enter")) {
    const base = [$("enter").innerHTML, $("enterNote").innerHTML];
    const show = () => {
      const o = from.selectedOptions[0], req = o.dataset.r, cat = rule(req);
      $("enter").innerHTML = !from.value ? base[0] : cat ? `${dot(VISA[cat][1])} ${VISA[cat][0]}` : "No data";
      $("enterNote").innerHTML = !from.value ? base[1] : cat === "home" ? "This is your own passport" : `${days(req) ? days(req) + ". " : ""}Check the embassy before booking.`;
    };
    // "Next door by land": each neighbour gets the rule for the chosen passport, read from that neighbour's own brief (fetched once, on choice)
    const near = [...document.querySelectorAll('nav[aria-label="Countries that share a land border"] a.pill')], briefs = {};
    const marks = () => near.forEach(async (a) => {
      const iso = from.value; a.querySelector(".vz")?.remove();
      if (!iso) return;
      let html; try { html = await (briefs[a.href] ||= fetch(a.href).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })); } catch (e) { delete briefs[a.href]; return; }
      const req = html.match(new RegExp(`<option value="${iso}" data-r="([^"]*)">`))?.[1], cat = rule(req);
      if (from.value !== iso || !cat || a.querySelector(".vz")) return;
      a.insertAdjacentHTML("beforeend", `<b class="vz">${cat === "home" ? "" : dot(VISA[cat][1]) + " "}${VISA[cat][0]}</b>`);
    });
    // a shared brief keeps the passport (#p=IND), and a link's passport comes before the one saved on this device
    const linked = /^#p=([A-Z]{3})$/.exec(location.hash)?.[1], want = has(from, linked) ? linked : saved();
    if (has(from, want)) from.value = want;
    const keep = () => { if (!location.hash || /^#p=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search + (from.value ? "#p=" + from.value : "")); };
    from.onchange = () => { save(from.value); show(); marks(); keep(); };
    show(); marks();
    // a travel companion gets the brief through a button, since phones hide the address bar
    $("briefShare").onclick = async () => {
      const b = $("briefShare"), url = location.href.split("#")[0] + (from.value ? "#p=" + from.value : "");
      if (navigator.share) try { await navigator.share({ title: document.title, text: document.querySelector("h1").textContent, url }); return; } catch (err) { if (err.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch (err) { prompt("Copy this link", url); }
      setTimeout(() => { b.textContent = "Share"; }, 2000);
    };
  }

  /* ---------- /country/ ---------- */
  const plain = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if ($("findCountry")) $("findCountry").oninput = (e) => {
    const q = plain(e.target.value.trim()); let n = 0;
    document.querySelectorAll("[data-region]").forEach((s) => {
      let any = 0;
      s.querySelectorAll(".erow").forEach((a) => { a.hidden = !plain(a.textContent).includes(q); any += !a.hidden; });
      s.hidden = !any; n += any;
    });
    $("noCountry").hidden = n > 0;
  };

  /* ---------- /tools/ ---------- */
  if ($("goBall")) (async () => {
    if (has(from, saved())) from.value = saved();
    const ball = $("goBall"); let G, drawn;
    function draw() { // the globe turns to the destination
      if (drawn === to.value) return; drawn = to.value;
      const [lat, lng] = (to.selectedOptions[0].dataset.at || "22,15").split(",").map(Number);
      ball.innerHTML = `<svg class="ball" viewBox="0 0 600 600" role="img" aria-label="Globe coloured by visa rule"><circle cx="300" cy="300" r="298" fill="var(--sea)"/>${paths(G, ortho(lng, Math.max(-35, Math.min(35, lat - 8))), true)}</svg>`;
    }
    async function show() {
      const o = to.selectedOptions[0];
      draw();
      $("goBrief").href = o.dataset.to || "/country/";
      if (!from.value) return paint(ball, () => "", to.value);
      const mine = (await visas())[from.value] || {}, cat = (i) => i === from.value ? "home" : rule(mine[i]);
      paint(ball, (i) => VISA[cat(i)]?.[1], to.value);
      const c = to.value && cat(to.value);
      $("goLine").innerHTML = to.value ? `${dot(VISA[c]?.[1] || "var(--rule)")} ${esc(name(from))} → ${esc(name(to))}: <b>${VISA[c]?.[0] || "No data"}</b> ${days(mine[to.value])}`
        : `<b>${Object.values(mine).filter((r) => open(rule(r)) && rule(r) !== "home").length} countries</b> let you in with no visa to arrange first.`;
    }
    const fail = () => { $("goLine").textContent = "Visa rules did not load. Check your connection and reload the page."; };
    from.onchange = () => { save(from.value); show().catch(fail); };
    to.onchange = () => show().catch(fail);
    ball.onclick = (e) => { const i = e.target.dataset.iso; if (has(to, i)) { to.value = i; show().catch(fail); } };
    try {
      G = await shapes();
      await show();
    } catch (e) { fail(); }
  })();

  /* ---------- /passport/ : #DEU opens one passport, #DEU+IND two, #DEU+IND/citizenship that view ---------- */
  if ($("ppMap")) (async () => {
    const P = PASSPORT_DATA, partner = $("with"), names = Object.fromEntries([...from.options].map((o) => [o.value, o.textContent]));
    const [, a, b, m] = location.hash.match(/^#([A-Z]{3})(?:\+([A-Z]{3}))?(?:\/([a-z]+))?$/) || [];
    from.value = [a, saved(), "UKR"].find((v) => has(from, v)); if (has(partner, b)) partner.value = b;
    let mode = "visa", key = "", all = false, tax, V;
    const TAX = [["high", "30% of the economy or more", "#0b3b8c", 30], ["mid", "20 to 30%", "#2f6fdf", 20], ["low", "12 to 20%", "#8fb3ef", 12], ["min", "Under 12%", "#d5e2f8", -1]];
    const CIT = Object.fromEntries(P.CIT_BUCKETS.map(([, color, label]) => [label, [label, color]]));
    const two = () => partner.value && partner.value !== from.value;
    const req = (who, i) => i === who ? "-1" : V[who]?.[i];
    const where = (who, i) => { const c = rule(req(who, i)); return c ? `${VISA[c][0]} ${days(req(who, i))}`.trim() : "No data"; };
    const VIEW = {
      visa: () => ({
        key: two() ? PAIRS : VISA,
        cat: (i) => { const x = rule(req(from.value, i)); if (!two()) return x; const y = rule(req(partner.value, i)); if (!x || !y) return null; return open(x) && open(y) ? "both" : open(x) ? "you" : open(y) ? "partner" : "neither"; },
        note: (i) => two() ? `You: ${where(from.value, i)}. Partner: ${where(partner.value, i)}` : where(from.value, i),
        title: two() ? "Where can you both go?" : `Where can you go with a passport from ${esc(name(from))}?`,
        lead: (n) => two() ? `With passports from ${esc(name(from))} and ${esc(name(partner))}, <b>${n.both || 0} countries</b> let you both in with no visa to arrange first.` : `<b>${P.OPEN_CATS.reduce((s, c) => s + (n[c] || 0), 0)} countries</b> with no visa to arrange first.`,
        src: "Visa rules: Passport Index data. Always confirm with the embassy before you book.",
      }),
      citizenship: () => ({
        key: CIT, cat: (i) => P.NATURALIZATION.data[i] && P.citBucket(P.NATURALIZATION.data[i][0])[2],
        note: (i) => { const [, n, dual] = P.NATURALIZATION.data[i]; return `${esc(n)}. ${dual === "yes" ? "Two passports allowed" : dual === "no" ? "You must give up your other passport" : "Two passports restricted"}`; },
        title: "How long until you can become a citizen?", lead: () => "Years of living there before you can apply, by the ordinary route.",
        src: `Checked ${P.NATURALIZATION.updated}. Marriage, family and investment routes are faster. Verify locally.`,
      }),
      immigration: () => ({
        key: Object.fromEntries(Object.entries(P.IMM_APPROACH).map(([k, [c, l]]) => [k, [l, c]])), cat: (i) => P.IMMIGRATION.data[i]?.[0],
        note: (i) => { const [, who, why] = P.IMMIGRATION.data[i]; return `Attracts ${esc(who)}. Why: ${esc(why)}`; },
        title: "Who does each country want?", lead: () => "Who each country's immigration system is built to attract.",
        src: `Checked ${P.IMMIGRATION.updated}. The main approach only; most countries run several routes. Verify locally.`,
      }),
      tax: () => ({
        key: Object.fromEntries(TAX.map(([k, l, c]) => [k, [l, c]])), cat: (i) => tax[i] && TAX.find((t) => tax[i].value >= t[3])[0],
        note: (i) => `Tax collected: ${(+tax[i].value).toFixed(1)}% of the economy, ${tax[i].year}`,
        title: "Where does the state take the most?", lead: () => "Tax collected by the central government, as a share of the whole economy.", src: "World Bank, latest year each country reports.",
      }),
    };
    async function show(keep) {
      const v = VIEW[mode](), isos = Object.keys(names).filter((i) => i && (mode !== "visa" || (i !== from.value && i !== (two() && partner.value))) && v.cat(i)), n = {};
      isos.forEach((i) => { const c = v.cat(i); n[c] = (n[c] || 0) + 1; });
      const keys = Object.keys(v.key).filter((k) => n[k]);
      if (!keys.includes(key)) key = keys[0];
      $("ppTitle").innerHTML = v.title; $("ppLead").innerHTML = v.lead(n); $("ppSrc").textContent = v.src;
      document.querySelectorAll("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.mode === mode));
      paint($("ppMap"), (i) => mode === "visa" && (i === from.value || (two() && i === partner.value)) ? "#0d0d0d" : v.key[v.cat(i)]?.[1]);
      const q = plain($("ppFind").value.trim()), label = (i) => names[i].replace(/^\S+\s/, "");
      $("ppKeys").innerHTML = keys.map((k) => `<button class="chip" data-key="${esc(k)}" aria-pressed="${!q && k === key}">${dot(v.key[k][1])}${esc(v.key[k][0])} <b>${n[k]}</b></button>`).join("");
      // typing a name searches every group, so one country can be checked without knowing its colour
      const shown = q ? isos.filter((i) => plain(label(i)).includes(q)) : isos.filter((i) => v.cat(i) === key);
      $("ppList").innerHTML = (all ? shown : shown.slice(0, 24)).map((i) => { const [, flag, t] = names[i].match(/^(\S+)\s(.*)$/); return `<a class="erow" href="${brief(i)}"><span class="flag" aria-hidden="true">${flag}</span><div>${esc(t)}<span>${q ? dot(v.key[v.cat(i)]?.[1] || "var(--rule)") + " " : ""}${v.note(i)}</span></div></a>`; }).join("");
      $("ppNone").hidden = !q || shown.length > 0;
      $("ppAll").hidden = all || shown.length <= 24; $("ppAll").textContent = `Show all ${shown.length}`;
      if (!keep) $("ppPicked").textContent = "Tap a country for details.";
      history.replaceState(null, "", "#" + from.value + (two() ? "+" + partner.value : "") + (mode === "visa" ? "" : "/" + mode));
    }
    // a country's brief opens with your passport (#p=), so its visa rule is the one that applies to you
    const brief = (i) => `/country/${plain(names[i].replace(/^\S+\s/, "")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/#p=${from.value}`;
    $("ppMap").onclick = (e) => { const i = e.target.dataset.iso; if (!i) return; const v = VIEW[mode](); $("ppPicked").innerHTML = `<b>${esc((names[i] || "").replace(/^\S+\s/, "") || e.target.textContent)}</b>: ${v.cat(i) ? v.note(i) : "no data"}${names[i] ? ` <a href="${brief(i)}">Open the brief →</a>` : ""}`; paint2(i); };
    const paint2 = (i) => $("ppMap").querySelectorAll("path").forEach((p) => p.classList.toggle("sel", p.dataset.iso === i));
    from.onchange = () => { save(from.value); all = false; show(); };
    partner.onchange = () => { mode = "visa"; key = ""; all = false; show(); };
    $("ppAll").onclick = () => { all = true; show(true); };
    $("ppFind").oninput = () => { all = false; if (V) show(true); };
    $("ppKeys").onclick = (e) => { const x = e.target.closest("[data-key]"); if (x) { key = x.dataset.key; all = false; $("ppFind").value = ""; show(true); $("ppKeys").querySelector("[aria-pressed=true]")?.focus(); } };
    $("ppModes").onclick = async (e) => {
      const x = e.target.closest("[data-mode]"); if (!x) return;
      if (x.dataset.mode === "tax" && !tax) try { tax = await loadTax(); } catch (err) { $("ppPicked").textContent = "Tax figures did not load. Try again in a minute."; return; }
      mode = x.dataset.mode; key = ""; all = false; show();
    };
    const loadTax = () => json(`${PROXY}/wb/GC.TAX.TOTL.GD.ZS`);
    // phones hide the address bar, so the link that keeps this view needs a button
    $("ppShare").onclick = async () => {
      const b = $("ppShare"), url = location.href;
      if (navigator.share) try { await navigator.share({ title: document.title, text: $("ppTitle").textContent, url }); return; } catch (err) { if (err.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch (err) { prompt("Copy this link", url); }
      setTimeout(() => { b.textContent = "Share this view"; }, 2000);
    };
    // a shared link opens the view the sender was looking at
    if (Object.hasOwn(VIEW, m)) mode = m;
    try {
      const [G, v, t] = await Promise.all([shapes(), visas(), mode === "tax" && loadTax().catch(() => { mode = "visa"; })]); V = v; tax = t || tax;
      $("ppMap").innerHTML = `<svg class="world" viewBox="0 0 1000 480" role="img" aria-label="World map">${paths(G, flat)}</svg>`;
      show();
    } catch (e) { failed($("ppMap")); }
  })();

  /* ---------- /plan/ : #JPN opens a country ---------- */
  if ($("threats")) (async () => {
    let P;
    const color = (v) => v >= 6.5 ? "var(--live)" : v >= 4 ? "#d9822b" : "#7cc39a";
    const steps = (g) => `<div class="steps3">${["Before", "During", "After"].map((t, n) => `<div><div class="eyebrow${n === 1 ? " live" : ""}">${t}</div><ul class="steps">${g[3 + n].map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div>`;
    function show(iso) {
      const p = P[iso] || {};
      to.value = iso; history.replaceState(null, "", "#" + iso);
      $("planBrief").href = to.selectedOptions[0]?.dataset.to || "/country/";
      $("safeTitle").textContent = `Stay safe in ${name(to)}`; document.title = `Stay safe in ${name(to)} · CIV FM`;
      $("sos").innerHTML = (p.n?.length ? p.n : ["112"]).map((n) => `<a class="sosbig" href="tel:${esc(n)}">${esc(n)}</a>`).join("");
      $("risk").innerHTML = `<span class="display">${p.risk?.toFixed(1) ?? "—"}</span><span class="muted">of 10</span>${p.cls ? `<span class="tag ${p.risk >= 5 ? "bad" : p.risk >= 3.5 ? "est" : ""}">${esc(p.cls)}</span>` : ""}`;
      $("riskNote").textContent = p.risk != null ? `Rank ${p.rank} of 191 on the INFORM Risk Index 2025. How exposed people are: ${p.vuln} of 10. How poorly the country could cope: ${p.cope} of 10.` : "INFORM does not score this place.";
      // INFORM conflict intensity also counts lower-level violence; air-raid advice only fits real war
      const ranked = Object.entries(p.h || {}).filter(([k, s]) => PLAN_GUIDE[k] && s >= (k === "war" ? 6.5 : 1)).sort((a, b) => b[1] - a[1]);
      $("threats").innerHTML = ranked.map(([k, v], i) => `<button class="thbtn" data-k="${k}" aria-pressed="${!i}"><span>${PLAN_GUIDE[k][1]}</span><span class="meter"><i style="width:${v * 10}%;background:${color(v)}"></i></span><b>${v.toFixed(1)}</b></button>`).join("") || `<p class="muted">No hazard scores above 1 here. The advice below still applies everywhere.</p>`;
      $("threatCards").innerHTML = ranked.map(([k], i) => `<div class="card threat" data-k="${k}" style="padding:28px;gap:14px"${i ? " hidden" : ""}><h2>${PLAN_GUIDE[k][1]}</h2><p class="muted">${esc(PLAN_GUIDE[k][2])}</p>${steps(PLAN_GUIDE[k])}</div>`).join("");
    }
    $("threats").onclick = (e) => {
      const b = e.target.closest("[data-k]"); if (!b) return;
      $("threats").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      document.querySelectorAll(".threat").forEach((x) => { x.hidden = x.dataset.k !== b.dataset.k; });
      if (innerWidth <= 1100) $("threatCards").scrollIntoView({ block: "nearest" });
    };
    to.onchange = () => show(to.value);
    // show() keeps #ISO in the address, so the shared link opens the same country
    $("planShare").onclick = async () => {
      const b = $("planShare"), url = location.href;
      if (navigator.share) try { await navigator.share({ title: document.title, text: $("safeTitle").textContent, url }); return; } catch (err) { if (err.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch (err) { prompt("Copy this link", url); }
      setTimeout(() => { b.textContent = "Share"; }, 2000);
    };
    addEventListener("hashchange", () => { const h = location.hash.slice(1).toUpperCase(); if (has(to, h) && h !== to.value) show(h); });
    try {
      P = await json("/plan/plan.json");
      let iso = location.hash.slice(1).toUpperCase();
      if (!has(to, iso)) try { const { country } = await json(`${PROXY}/whereami`); iso = (await json("/vendor/world-countries.json")).find((c) => c.cca2 === country)?.cca3; } catch (e) {}
      show(has(to, iso) ? iso : "UKR");
    } catch (e) { failed($("threats")); }
  })();
})();
