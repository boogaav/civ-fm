// "This week on Earth": one renderer for the home page. build_guide.mjs runs it to write the
// plain-HTML week into index.html; the browser runs it again for the visitor's own week and filters.
(() => {
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const MONTH = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const WD = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], SITE = "https://civ.fm";
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
  const iso = d => d.toISOString().slice(0, 10);
  const day = (s, n = 0) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d; };
  const monday = s => iso(day(s, -((day(s).getUTCDay() + 6) % 7)));
  const fmt = (s, e) => { const a = day(s), b = day(e || s), A = `${a.getUTCDate()} ${MON[a.getUTCMonth()]}`, B = `${b.getUTCDate()} ${MON[b.getUTCMonth()]}`;
    return s === (e || s) ? A : a.getUTCFullYear() !== b.getUTCFullYear() ? `${A} ${a.getUTCFullYear()} – ${B}` : a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${B}` : `${A} – ${B}`; };
  const isoWeek = w0 => { const t = day(w0, 3), y = Date.UTC(t.getUTCFullYear(), 0, 4); return 1 + Math.round(((t - y) / 864e5 - 3 + ((new Date(y).getUTCDay() + 6) % 7)) / 7); };
  const href = e => e.page.replace(SITE, "");
  // pictures: names live in the taxonomy ("icon", "scene"), drawings in /icons.svg and /scenes.svg
  const ic = (name, c, cls = "ic") => `<svg class="${cls}" style="--c:${c}" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;
  const art = (s, c) => `<div class="art" style="--c:${c}"><svg class="scene" aria-hidden="true"><use href="/scenes.svg#${s.scene}"/></svg>${ic(s.icon, c, "ic lg")}</div>`;
  function status(e, d) { if (e.start === d) return "Starts today"; if (e.end === d) return "Last day"; if (e.start > d) return "From " + fmt(e.start);
    const n = Math.round((day(d) - day(e.start)) / 864e5) + 1, t = Math.round((day(e.end) - day(e.start)) / 864e5) + 1; return t > 21 ? "Until " + fmt(e.end) : `Day ${n} of ${t}`; }

  // ev: published occurrences (scheduled, with a page), sorted by start. cal: events/calendars.json. S: {off, day, cat}. today: ISO date.
  function render(ev, tax, cal, S, today) {
    const sub = {}; tax.forEach(c => c.subcategories.forEach(s => sub[c.id + "/" + s.id] = s));
    const kind = e => `${(tax.find(c => c.id === e.category) || {}).name || e.category} · ${(sub[e.category + "/" + e.subcategory] || {}).name || e.subcategory}`;
    const of = e => sub[e.category + "/" + e.subcategory] || {}, col = e => `var(--${e.category})`, ice = e => ic(of(e).icon, col(e));
    const where = e => `${e.place.name}, ${e.place.countryName}`;
    const card = (e, st) => `<article class="card">${art(of(e), col(e))}<div class="top"><span class="eyebrow">${esc(kind(e))}</span>${st ? `<span class="tag">${st}</span>` : e.certainty === "estimated" ? `<span class="tag est">Date estimated</span>` : ""}</div>
<h3><a href="${href(e)}">${esc(e.name)}</a></h3><div class="small muted">${esc(where(e))}</div><div class="small" style="font-weight:500;margin-top:4px">${fmt(e.start, e.end)} ${e.end.slice(0, 4)}</div>
<div class="acts cal-box"><button class="btn" data-event="${esc(e.slug)}">Add to calendar</button><a class="small" style="font-weight:500" href="${href(e)}">Open guide →</a><div class="cal-slot"></div><p class="cal-note" role="status"></p></div></article>`;
    const erow = e => `<a class="erow" href="${href(e)}">${ice(e)}<div>${esc(e.name)}<span>${esc(e.place.name)}${e.certainty === "estimated" ? " · date estimated" : ""}</span></div></a>`;
    const head = (t, link, to) => `<div class="between"><h2>${t}</h2>${link ? `<a class="small" style="font-weight:500" href="${to}">${link}</a>` : ""}</div>`;
    const monthPath = m => (cal.months || []).find(p => p === `/events/${m.slice(0, 4)}/${MONTH[+m.slice(5) - 1].toLowerCase()}/`);
    const countryPath = Object.fromEntries(cal.countries || []);

    const w0 = iso(day(monday(today), S.off * 7)), days = WD.map((w, i) => ({ w, d: iso(day(w0, i)) })), w1 = days[6].d;
    const inCat = e => !S.cat || e.category === S.cat, run = d => ev.filter(e => e.start <= d && e.end >= d);
    const week = ev.filter(e => e.start <= w1 && e.end >= w0), shown = week.filter(inCat), d = S.day >= w0 && S.day <= w1 ? S.day : "";
    const onDay = (d ? run(d) : shown).filter(inCat).sort((a, b) => (b.start === d) - (a.start === d) || (b.end === d) - (a.end === d) || a.end.localeCompare(b.end));
    const early = shown.filter(e => e.start < w0), next = ev.filter(e => e.start > w1).slice(0, 4);
    const dl = d ? `${WD[(day(d).getUTCDay() + 6) % 7]} ${day(d).getUTCDate()} ${MONTH[day(d).getUTCMonth()]}` : "", mp = monthPath(w0.slice(0, 7)) || monthPath(w1.slice(0, 7));
    const chips = `<div class="wrap scroll" role="group" aria-label="Kind of event"><button class="chip" data-cat="" aria-pressed="${!S.cat}">All <b>${week.length}</b></button>${tax.map(c => { const n = week.filter(e => e.category === c.id).length;
      return n ? `<button class="chip" data-cat="${c.id}" aria-pressed="${S.cat === c.id}">${ic(c.icon, `var(--${c.id})`)}${c.name} <b>${n}</b></button>` : ""; }).join("")}</div>`;

    const hero = `<div class="eyebrow"><i class="dot" style="--c:var(--live)"></i>Week ${isoWeek(w0)} · ${fmt(w0, w1)} ${w1.slice(0, 4)}</div>
<div class="stack" style="--g:16px"><h1 class="display">${S.off ? "That week" : "This week"}<br>on Earth</h1><p class="lead">${week.length ? `${week.length} event${week.length > 1 ? "s" : ""} in ${new Set(week.map(e => e.place.country)).size} countries. Pick a day, tap a dot, open the guide.` : "Nothing is listed for this week yet. The next events are below."}</p></div>
<div class="wrap"><button class="pill" data-off="-1">‹ ${fmt(iso(day(w0, -7)), iso(day(w0, -1)))}</button><button class="pill on" data-off="0">${S.off ? "Back to this week" : "This week"}</button><button class="pill" data-off="1">${fmt(iso(day(w0, 7)), iso(day(w0, 13)))} ›</button></div>
<div class="days" role="group" aria-label="Day">${days.map(x => `<button class="day" data-day="${x.d}" aria-pressed="${x.d === d}"><span class="w">${x.d === today ? "Today" : x.w}</span><span class="d">${day(x.d).getUTCDate()}</span><span class="c">${run(x.d).filter(inCat).length} on</span></button>`).join("")}</div>
${week.length ? chips : ""}`;

    const rest = `<section class="sec soft stack">${week.length ? head(d ? (d === today ? "On today · " : "On ") + dl : "On this week", mp && onDay.length > 4 ? `All of ${mp.split("/")[3][0].toUpperCase() + mp.split("/")[3].slice(1)} →` : "", mp) : head("Next up")}
<div class="grid">${(week.length ? onDay.slice(0, 4).map(e => card(e, d ? status(e, d) : "")) : next.map(e => card(e, ""))).join("") || `<p class="muted">Nothing of this kind on this day.</p>`}</div></section>
${week.length ? `<section class="sec stack">${head("The week, day by day")}
${early.length ? `<div class="stack" style="--g:12px"><div class="eyebrow">Already running · ${early.length}</div><div class="wrap">${early.map(e => `<a class="pill" href="${href(e)}">${ice(e)}${esc(e.name)} <b>until ${fmt(e.end)}</b></a>`).join("")}</div></div>` : ""}
<div class="grid week" style="--n:7;--g:8px;border-top:1px solid var(--rule);padding-top:16px">${days.map(x => { const st = shown.filter(e => e.start === x.d);
  return `<div class="stack" style="--g:8px;padding:12px;border-radius:18px;${x.d === today ? "background:var(--bg);box-shadow:var(--lift)" : ""}"><div><div class="eyebrow${x.d === today ? " live" : ""}">${x.d === today ? "Today" : x.w}</div><h3>${fmt(x.d)}</h3><div class="cap muted">${st.length ? st.length + " new" : "No new starts"}</div></div>${st.map(erow).join("") || `<div class="cap faint">${run(x.d).filter(inCat).length} still running</div>`}</div>`; }).join("")}</div></section>
<section class="sec line stack">${head("Where it's happening", "All countries →", "/events/#countries")}
<div class="wrap">${Object.entries(week.reduce((m, e) => (m[e.place.countryName] = (m[e.place.countryName] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, c]) => countryPath[n] ? `<a class="pill" href="${countryPath[n]}">${esc(n)} <b>${c}</b></a>` : `<span class="pill" style="cursor:default">${esc(n)} <b>${c}</b></span>`).join("")}</div></section>` : ""}`;
    return { hero, rest, shown: d ? onDay : shown, w0, w1 };
  }
  globalThis.civWeek = { render, fmt, ic, art };
})();
