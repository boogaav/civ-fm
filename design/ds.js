// CIV FM site v2: design pages. One shell (index.html?p=<screen>) drawing real data from /api/v1.
// shortcut: client-rendered preview with a fixed globe view; the build writes static HTML per URL and uses the live globe.
const Q = new URLSearchParams(location.search), PAGE = Q.get("p") || "screens";
const DEMO = "2027-03-10"; // preview date: the catalogue is 2027, so "today" is pinned here
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WD = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
const L = (p, o = {}) => "?" + new URLSearchParams({ p, ...o });
const iso = d => d.toISOString().slice(0, 10);
const day = (s, n = 0) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d; };
const monday = s => { const d = day(s); return iso(day(s, -((d.getUTCDay() + 6) % 7))); };
const fmt = (s, e) => { const a = day(s), b = day(e || s), A = `${a.getUTCDate()} ${MON[a.getUTCMonth()]}`, B = `${b.getUTCDate()} ${MON[b.getUTCMonth()]}`;
  return s === (e || s) ? A : a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${B}` : `${A} – ${B}`; };
const cv = c => `style="--c:var(--${c})"`;
const count = (list, key) => list.reduce((m, x) => (m[key(x)] = (m[key(x)] || 0) + 1, m), {});
let EV = [], TAX = [], SUB = {};
const S = { off: 0, day: DEMO, cat: "", sel: "", month: "", conf: false, q: "" }; // screen state

// orthographic view matching land.js: centre 28°W 18°N, radius 300 in a 600 box
function proj(lon, lat) { const r = Math.PI / 180, l = (lon + 28) * r, p = lat * r, p0 = 18 * r;
  return { x: 300 + 300 * Math.cos(p) * Math.sin(l), y: 300 - 300 * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)),
    vis: Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l) > 0 }; }
console.assert(Math.round(proj(-95.37, 29.76).x) === 60, "projection self-check (Houston)");

function globe(list) {
  const pts = list.map(e => ({ e, ...proj(e.place.longitude, e.place.latitude) })), vis = pts.filter(p => p.vis), sel = vis.find(p => p.e.id === S.sel);
  const pop = sel ? `<div class="pop" style="left:${sel.x > 300 ? "auto" : (sel.x / 6 + 4) + "%"};right:${sel.x > 300 ? (104 - sel.x / 6) + "%" : "auto"};top:${Math.min(sel.y / 6 + 3, 62)}%">
    <div class="eyebrow"><i class="dot" ${cv(sel.e.category)}></i>${esc(catName(sel.e))}</div><h3>${esc(sel.e.name)}</h3>
    <div class="small muted">${esc(where(sel.e))}</div><div class="small muted">${fmt(sel.e.start, sel.e.end)}</div>
    <div class="rowx small" style="--g:16px;margin-top:8px;font-weight:500"><a href="${L("event", { id: sel.e.id })}">Open guide →</a><a class="muted" href="#">Add to calendar</a></div></div>` : "";
  return `<div><div class="globe"><svg viewBox="0 0 600 600" role="img" aria-label="Globe with ${vis.length} events">
    <defs><radialGradient id="gs" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#0d1426" stop-opacity=".1"/></radialGradient></defs>
    <circle cx="300" cy="300" r="300" fill="var(--sea)" stroke="var(--rule)"/><path d="${LAND}" fill="var(--land)" stroke="#fff" stroke-width=".75"/><circle cx="300" cy="300" r="300" fill="url(#gs)" pointer-events="none"/>
    ${vis.map(p => `<circle class="pin${p === sel ? " on" : ""}" data-sel="${p.e.id}" tabindex="0" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p === sel ? 9 : 6}" fill="var(--${p.e.category})"><title>${esc(p.e.name)}</title></circle>`).join("")}
    </svg>${pop}</div><p class="cap muted" style="text-align:center;margin-top:16px">${vis.length} in view · ${pts.length - vis.length} on the far side — drag to rotate</p></div>`;
}
const where = e => `${e.place.name}, ${e.place.countryName}`;
const catName = e => `${(TAX.find(c => c.id === e.category) || {}).name || e.category} · ${(SUB[e.category + "/" + e.subcategory] || {}).name || e.subcategory}`;
const tag = e => e.status === "cancelled" ? `<span class="tag bad">Cancelled</span>` : e.certainty === "estimated" ? `<span class="tag est">Date estimated</span>` : "";
function status(e, d) { if (e.start === d) return "Starts today"; if (e.end === d) return "Last day"; if (e.start > d) return "From " + fmt(e.start);
  const n = Math.round((day(d) - day(e.start)) / 864e5) + 1, t = Math.round((day(e.end) - day(e.start)) / 864e5) + 1; return t > 21 ? "Until " + fmt(e.end) : `Day ${n} of ${t}`; }
const card = (e, st) => `<article class="card"><div class="top"><span class="eyebrow"><i class="dot" ${cv(e.category)}></i>${esc(catName(e))}</span>${st ? `<span class="tag">${st}</span>` : tag(e)}</div>
  <h3><a href="${L("event", { id: e.id })}">${esc(e.name)}</a></h3><div class="small muted">${esc(where(e))}</div><div class="small" style="font-weight:500;margin-top:4px">${fmt(e.start, e.end)} ${e.start.slice(0, 4)}</div>
  <div class="acts"><button class="btn">Add to calendar</button><a class="small" style="font-weight:500" href="${L("event", { id: e.id })}">Open guide →</a></div></article>`;
const erow = e => `<a class="erow" href="${L("event", { id: e.id })}"><i class="dot" ${cv(e.category)}></i><div>${esc(e.name)}<span>${esc(e.place.name)}${e.certainty === "estimated" ? " · date estimated" : ""}</span></div></a>`;
const li = (e, act = "") => `<div class="li"><time datetime="${e.start}">${fmt(e.start, e.end)}</time><div><div class="t"><i class="dot" ${cv(e.category)}></i><a href="${L("event", { id: e.id })}">${esc(e.name)}</a>${tag(e)}</div><div class="p">${esc(where(e))} · ${esc(catName(e))}</div></div>${act || `<button class="btn alt">Add</button>`}</div>`;
const head = (t, link, href) => `<div class="between"><h2>${t}</h2>${link ? `<a class="small" style="font-weight:500" href="${href}">${link}</a>` : ""}</div>`;
const chips = (cur, list) => `<div class="wrap scroll" role="group" aria-label="Category"><button class="chip" data-cat="" aria-pressed="${!cur}">All <b>${list.length}</b></button>${TAX.map(c => { const n = list.filter(e => e.category === c.id).length;
  return n ? `<button class="chip" data-cat="${c.id}" aria-pressed="${cur === c.id}"><i class="dot" ${cv(c.id)}></i>${c.name} <b>${n}</b></button>` : ""; }).join("")}</div>`;
const crumbs = (...a) => `<nav class="crumbs" aria-label="Breadcrumb">${a.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a><span>/</span>` : `<span aria-current="page">${esc(t)}</span>`).join("")}</nav>`;
const NAV = [["home", "This week"], ["events", "Events"], ["world", "World data"], ["tools", "Tools"]];
const navOn = { category: "events", section: "events", event: "events", month: "events", country: "events", ...Object.fromEntries(["brief", "passports", "safe", "gov", "civic", "reader", "shared", "atlas", "globe"].map(p => [p, "tools"])) }[PAGE] || PAGE;
const shell = body => `<header class="nav"><div class="rowx" style="--g:40px"><a class="logo" href="${L("home")}">CIV FM</a><nav class="links">${NAV.map(([p, t]) => `<a href="${L(p)}"${navOn === p ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav></div>
  <div class="rowx"><input class="search" type="search" placeholder="Search events, cities, countries" aria-label="Search"><a class="btn alt" href="${L("my")}">My calendar</a></div></header>
  <main>${body}</main>
  <footer class="foot"><span>Every date links to its source. “Date estimated” means organisers have not confirmed yet.</span><nav><a href="#">API</a><a href="#">MCP</a><a href="#">Embed</a><a href="#">About</a><a href="${L("screens")}">All screens</a></nav></footer>
  <nav class="tabs" aria-label="Main">${[...NAV, ["my", "Me"]].map(([p, t]) => `<a href="${L(p)}"${(navOn === p || (p === "my" && PAGE === "profile")) ? ' aria-current="page"' : ""}><i class="dot" style="--c:${navOn === p ? "var(--ink)" : "var(--rule)"}"></i>${t}</a>`).join("")}</nav>`;

const P = {};
P.home = () => {
  const w0 = iso(day(monday(DEMO), S.off * 7)), days = WD.map((w, i) => ({ w, d: iso(day(w0, i)) })), w1 = days[6].d;
  const inCat = e => !S.cat || e.category === S.cat, run = d => EV.filter(e => e.start <= d && e.end >= d);
  const week = EV.filter(e => e.start <= w1 && e.end >= w0), shown = week.filter(inCat), d = S.day >= w0 && S.day <= w1 ? S.day : "";
  const onDay = (d ? run(d) : shown).filter(inCat).sort((a, b) => (b.start === d) - (a.start === d) || (b.end === d) - (a.end === d) || a.end.localeCompare(b.end));
  const wk = Math.ceil(((day(w0) - day(w0.slice(0, 4) + "-01-04")) / 864e5 + ((day(w0.slice(0, 4) + "-01-04").getUTCDay() + 6) % 7) + 1) / 7);
  const early = shown.filter(e => e.start < w0), dl = d ? `${WD[(day(d).getUTCDay() + 6) % 7]} ${day(d).getUTCDate()} ${MONTH[day(d).getUTCMonth()]}` : "";
  return `<section class="sec split"><div class="stack" style="--g:28px">
    <div class="eyebrow"><i class="dot" style="--c:var(--live)"></i>Week ${wk} · ${fmt(w0, w1)} ${w0.slice(0, 4)}</div>
    <div class="stack" style="--g:16px"><h1 class="display">This week<br>on Earth</h1><p class="lead">${week.length} events in ${new Set(week.map(e => e.place.country)).size} countries. Pick a day, tap a dot, open the guide.</p></div>
    <div class="wrap"><button class="pill" data-off="-1">‹ ${fmt(iso(day(w0, -7)), iso(day(w0, -1)))}</button><button class="pill on" data-off="0">${S.off ? "Back to this week" : "This week"}</button><button class="pill" data-off="1">${fmt(iso(day(w0, 7)), iso(day(w0, 13)))} ›</button></div>
    <div class="days" role="group" aria-label="Day">${days.map(x => `<button class="day" data-day="${x.d}" aria-pressed="${x.d === d}"><span class="w">${x.d === DEMO ? "Today" : x.w}</span><span class="d">${day(x.d).getUTCDate()}</span><span class="c">${run(x.d).filter(inCat).length} on</span></button>`).join("")}</div>
    ${chips(S.cat, week)}</div>${globe(d ? onDay : shown)}</section>
  <section class="sec soft stack">${head(d ? `On ${d === DEMO ? "today" : "the day"} · ${dl}` : "On this week", onDay.length > 4 ? `All ${onDay.length} →` : "", L("month", { m: w0.slice(0, 7) }))}
    <div class="grid">${onDay.slice(0, 4).map(e => card(e, d ? status(e, d) : "")).join("") || `<p class="muted">Nothing in this category on this day.</p>`}</div></section>
  <section class="sec stack">${head("The week, day by day", `Open ${MONTH[day(w0).getUTCMonth()]} ${w0.slice(0, 4)} →`, L("month", { m: w0.slice(0, 7) }))}
    ${early.length ? `<div class="stack" style="--g:12px"><div class="eyebrow">Already running · ${early.length}</div><div class="wrap">${early.map(e => `<a class="pill" href="${L("event", { id: e.id })}"><i class="dot" ${cv(e.category)}></i>${esc(e.name)} <b>until ${fmt(e.end)}</b></a>`).join("")}</div></div>` : ""}
    <div class="grid week" style="--n:7;--g:8px;border-top:1px solid var(--rule);padding-top:16px">${days.map(x => { const st = shown.filter(e => e.start === x.d);
      return `<div class="stack" style="--g:8px;padding:12px;border-radius:14px;${x.d === DEMO ? "background:var(--soft)" : ""}"><div><div class="eyebrow ${x.d === DEMO ? "live" : ""}">${x.d === DEMO ? "Today" : x.w}</div><h3>${fmt(x.d)}</h3><div class="cap muted">${st.length ? st.length + " new" : "No new starts"}</div></div>${st.map(erow).join("") || `<div class="cap faint">${run(x.d).filter(inCat).length} still running</div>`}</div>`; }).join("")}</div></section>
  <section class="sec line stack">${head("Where it's happening", "All countries →", L("events"))}
    <div class="wrap">${Object.entries(count(week, e => e.place.countryName)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, c]) => `<a class="pill" href="${L("country", { cc: week.find(e => e.place.countryName === n).place.country })}">${esc(n)} <b>${c}</b></a>`).join("")}</div>
    <div class="rowx wrap"><span class="eyebrow">Plan ahead</span>${[0, 1, 2, 3, 4, 5].map(i => { const m = new Date(Date.UTC(+w0.slice(0, 4), day(w0).getUTCMonth() + i, 1)); return `<a class="pill${i ? "" : " on"}" href="${L("month", { m: iso(m).slice(0, 7) })}">${MONTH[m.getUTCMonth()]}${i ? "" : " " + m.getUTCFullYear()}</a>`; }).join("")}</div></section>
  <section class="sec soft stack">${head("Explore by what you love")}<div class="grid" style="--n:7;--g:12px">${TAX.map(c => `<a class="tile" href="${L("category", { c: c.id })}"><i class="dot" style="--c:var(--${c.id});width:12px;height:12px"></i><h3>${c.name}</h3><span class="cap muted">${c.subcategories.map(s => s.name).join(" · ")}</span><span class="go">Open →</span></a>`).join("")}</div>
    <div class="rowx wrap"><span class="eyebrow">More from CIV FM</span><a class="pill" href="${L("world")}">World data →</a><a class="pill" href="${L("tools")}">Tools →</a></div></section>`;
};

P.events = () => {
  const byM = count(EV, e => e.start.slice(0, 7)), max = Math.max(...Object.values(byM)), q = S.q.toLowerCase();
  const hits = q ? EV.filter(e => (e.name + " " + where(e)).toLowerCase().includes(q)).slice(0, 8) : [];
  const cc = Object.entries(count(EV, e => e.place.country + "|" + e.place.countryName)).sort((a, b) => b[1] - a[1]);
  return `<section class="sec stack">${crumbs(["CIV FM", L("home")], ["Events"])}<h1>Every event worth the trip, 2027</h1>
    <p class="lead">${EV.length} events in ${cc.length} countries. Each on a globe and a timeline, every date linked to its source.</p>
    <input class="search" style="width:100%;max-width:560px;height:56px;border-radius:28px;font-size:16px;padding:0 24px" type="search" data-q value="${esc(S.q)}" placeholder="Find an event, a city or a country" aria-label="Find an event">
    ${q ? `<div class="list" style="max-width:860px">${hits.map(e => li(e)).join("") || `<p class="muted" style="padding:16px 0">No events match “${esc(S.q)}”. Try a city or a country.</p>`}</div>` : ""}</section>
  <section class="sec soft stack">${head("By kind")}<div class="grid" style="--n:3">${TAX.map(c => `<div class="card" style="gap:12px;padding:24px"><div class="rowx"><i class="dot" style="--c:var(--${c.id});width:12px;height:12px"></i><h3><a href="${L("category", { c: c.id })}">${c.name}</a></h3></div><p class="small muted">${esc(c.about)}</p>
      <div class="list">${c.subcategories.map(s => `<a class="li" style="grid-template-columns:1fr auto;min-height:48px;padding:10px 0" href="${L("section", { c: c.id, s: s.id })}"><span style="font-weight:500">${esc(s.name)}</span><span class="small muted">${s.kind === "events" ? EV.filter(e => e.category === c.id && e.subcategory === s.id).length + " events" : "Seasons"} ›</span></a>`).join("")}</div></div>`).join("")}</div></section>
  <section class="sec stack">${head("By month")}<div class="bars">${MONTH.map((m, i) => { const k = `2027-${String(i + 1).padStart(2, "0")}`, n = byM[k] || 0; return `<a href="${L("month", { m: k })}" title="${n} events in ${m}"><span>${n}</span><i style="height:${n / max * 80}%"></i>${MON[i]}</a>`; }).join("")}</div></section>
  <section class="sec line stack">${head("By country")}<div class="wrap">${cc.slice(0, 40).map(([k, n]) => `<a class="pill" href="${L("country", { cc: k.split("|")[0] })}">${esc(k.split("|")[1])} <b>${n}</b></a>`).join("")}${cc.length > 40 ? `<a class="pill" href="#">All ${cc.length} countries →</a>` : ""}</div></section>`;
};

P.category = () => { const c = TAX.find(x => x.id === Q.get("c")) || TAX[0], list = EV.filter(e => e.category === c.id), up = list.filter(e => e.end >= DEMO);
  return `<section class="sec split"><div class="stack">${crumbs(["CIV FM", L("home")], ["Events", L("events")], [c.name])}<div class="eyebrow"><i class="dot" ${cv(c.id)}></i>${list.length} events · 2027</div><h1>${c.name} events around the world</h1><p class="lead">${esc(c.about)}</p>
      <div class="wrap">${TAX.map(x => `<a class="pill${x.id === c.id ? " on" : ""}" href="${L("category", { c: x.id })}">${x.name}</a>`).join("")}</div></div>${globe(up.slice(0, 60))}</section>
    <section class="sec soft stack">${head("Sections")}<div class="grid" style="--n:${Math.min(c.subcategories.length, 3)}">${c.subcategories.map(s => { const l = list.filter(e => e.subcategory === s.id), nx = l.filter(e => e.end >= DEMO).slice(0, 3);
      return `<div class="card" style="padding:24px;gap:12px"><h3><a href="${L("section", { c: c.id, s: s.id })}">${esc(s.title || s.name)}</a></h3><p class="small muted">${esc(s.about || "")}</p>${s.kind === "events" ? `<div class="cap muted">${l.length} listed · ${l.filter(e => e.certainty === "confirmed").length} with confirmed dates</div><div class="stack" style="--g:8px">${nx.map(erow).join("")}</div>` : `<div class="cap muted">Places and the months they work</div>`}<a class="small" style="font-weight:500;margin-top:auto" href="${L("section", { c: c.id, s: s.id })}">Open the globe and timeline →</a></div>`; }).join("")}</div></section>
    <section class="sec stack">${head("Next up", "", "")}<div class="list">${up.slice(0, 12).map(e => li(e)).join("")}</div></section>`; };

P.section = () => { const c = TAX.find(x => x.id === Q.get("c")) || TAX[5], s = c.subcategories.find(x => x.id === Q.get("s")) || c.subcategories[0];
  const all = EV.filter(e => e.category === c.id && e.subcategory === s.id), byM = count(all, e => e.start.slice(5, 7)), max = Math.max(1, ...Object.values(byM));
  const list = all.filter(e => (!S.month || e.start.slice(5, 7) === S.month) && (!S.conf || e.certainty === "confirmed"));
  return `<section class="sec stack">${crumbs(["CIV FM", L("home")], ["Events", L("events")], [c.name, L("category", { c: c.id })], [s.name])}
      <div class="eyebrow"><i class="dot" ${cv(c.id)}></i>${c.name} · 2027</div><h1>${esc(s.title || s.name)}</h1><p class="lead">${esc(s.about || "")}</p>
      <div class="grid" style="--n:3;max-width:720px"><div class="fact"><span class="num">${all.length}</span><span class="small muted">events listed</span></div><div class="fact"><span class="num">${all.filter(e => e.certainty === "confirmed").length}</span><span class="small muted">with confirmed dates</span></div><div class="fact"><span class="num">${new Set(all.map(e => e.place.country)).size}</span><span class="small muted">countries</span></div></div></section>
    <section class="sec soft stack"><div class="between"><h2>When</h2><div class="wrap"><button class="chip" data-month="" aria-pressed="${!S.month}">All year</button><button class="chip" data-conf aria-pressed="${S.conf}">Confirmed dates only</button></div></div>
      <div class="bars" ${cv(c.id)}>${MON.map((m, i) => { const k = String(i + 1).padStart(2, "0"), n = byM[k] || 0; return `<a href="#" data-month="${k}" class="${S.month === k ? "on" : ""}" title="${n} in ${MONTH[i]}"><span>${n}</span><i style="height:${n / max * 80}%;opacity:${!S.month || S.month === k ? 1 : .3}"></i>${m}</a>`; }).join("")}</div></section>
    <section class="sec split" style="align-items:start">${globe(list)}<div class="stack" style="--g:12px"><h2>${S.month ? MONTH[+S.month - 1] : "All year"} · ${list.length}</h2><div class="list">${list.slice(0, 8).map(e => li(e)).join("") || `<p class="muted" style="padding:16px 0">Nothing listed for this month yet.</p>`}</div>${list.length > 8 ? `<button class="btn alt">Show all ${list.length}</button>` : ""}</div></section>
    <section class="sec line stack">${head("Use this calendar")}<div class="wrap"><a class="pill" href="#">Subscribe in your calendar app →</a><a class="pill" href="#">Embed on your site →</a><a class="pill" href="#">Data as JSON →</a></div></section>`; };

P.event = () => { const e = EV.find(x => x.id === Q.get("id")) || EV.find(x => x.start >= DEMO), c = TAX.find(x => x.id === e.category), s = SUB[e.category + "/" + e.subcategory] || {};
  const same = EV.filter(x => x.id !== e.id && x.start <= e.end && x.end >= e.start), near = same.filter(x => x.place.country === e.place.country), more = EV.filter(x => x.id !== e.id && x.category === e.category && x.subcategory === e.subcategory && x.start >= e.start).slice(0, 4);
  const days = Math.round((day(e.end) - day(e.start)) / 864e5) + 1, host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  return `<section class="sec side"><div class="stack">${crumbs(["Events", L("events")], [c.name, L("category", { c: c.id })], [s.name || e.subcategory, L("section", { c: c.id, s: e.subcategory })], [e.name])}
      <div class="eyebrow"><i class="dot" ${cv(e.category)}></i>${esc(catName(e))}${e.edition ? " · " + esc(e.edition) : ""}</div><h1>${esc(e.name)}</h1>
      <div class="grid" style="--n:3;--g:32px"><div class="fact"><span class="small muted">When</span><span class="num">${fmt(e.start, e.end)} ${e.start.slice(0, 4)}</span><span class="small muted">${days} day${days > 1 ? "s" : ""}</span></div>
        <div class="fact"><span class="small muted">Where</span><span class="num">${esc(e.place.name)}</span><span class="small muted">${esc(e.place.countryName)}</span></div>
        <div class="fact"><span class="small muted">Dates</span><span class="num">${e.status === "cancelled" ? "Cancelled" : e.certainty === "confirmed" ? "Confirmed" : "Estimated"}</span><span class="small muted">checked ${fmt(e.verified)} ${e.verified.slice(0, 4)}</span></div></div>
      <div class="rowx wrap"><button class="btn big">Add to calendar</button>${e.officialUrl ? `<a class="btn alt big" href="${esc(e.officialUrl)}" rel="noopener">Official site ↗</a>` : ""}<a class="small" style="font-weight:500" href="#">Share</a></div>
      ${e.certainty === "estimated" ? `<div class="note">The organisers have not announced these dates. They are our estimate from past editions. If you add this event, your calendar updates when the date is confirmed.</div>` : ""}
      ${(e.genres || []).length ? `<div class="wrap">${e.genres.map(g => `<span class="pill" style="cursor:default">${esc(g)}</span>`).join("")}</div>` : ""}
      <div class="stack" style="--g:12px"><h2>Sources</h2><div class="list">${(e.evidence || []).map(v => `<div class="li" style="grid-template-columns:1fr auto"><div><div class="t"><a href="${esc(v.url)}" rel="noopener">${esc(host(v.url))} ↗</a>${v.kind === "official" ? `<span class="tag">Official</span>` : `<span class="tag new">${esc(v.kind)}</span>`}</div><div class="p">Supports: ${esc((v.supports || []).join(", "))}${v.dateFound ? " · date found on the page" : ""}</div></div><span class="small muted">checked ${fmt(v.checked)}</span></div>`).join("") || `<p class="muted" style="padding:16px 0">No source recorded.</p>`}</div></div>
    </div><aside class="stack" style="--g:16px"><div class="card" style="background:var(--soft);border:0;padding:24px"><div class="eyebrow">Where on Earth</div><h3>${esc(where(e))}</h3><div class="small muted">${Math.abs(e.place.latitude).toFixed(2)}° ${e.place.latitude >= 0 ? "N" : "S"}, ${Math.abs(e.place.longitude).toFixed(2)}° ${e.place.longitude >= 0 ? "E" : "W"}</div><div class="note" style="margin-top:8px">Map of the venue area sits here (the live globe, zoomed to the city).</div><a class="small" style="font-weight:500;margin-top:8px" href="${L("country", { cc: e.place.country })}">All events in ${esc(e.place.countryName)} →</a></div>
      <div class="card" style="padding:24px"><div class="eyebrow">Same dates in ${esc(e.place.countryName)}</div>${near.slice(0, 3).map(erow).join("") || `<p class="small muted">Nothing else listed in the country on these dates.</p>`}</div></aside></section>
    <section class="sec soft stack">${head("On the same dates around the world", `Open ${MONTH[day(e.start).getUTCMonth()]} →`, L("month", { m: e.start.slice(0, 7) }))}<div class="grid">${same.slice(0, 4).map(x => card(x)).join("")}</div></section>
    <section class="sec stack">${head(`Next in ${esc(s.name || "")}`, "All →", L("section", { c: c.id, s: e.subcategory }))}<div class="list">${more.map(x => li(x)).join("")}</div></section>`; };

function listing(title, lead, list, bar, groupBy, label) { const shown = list.filter(e => !S.cat || e.category === S.cat), g = {}; shown.forEach(e => (g[groupBy(e)] = g[groupBy(e)] || []).push(e));
  return `<section class="sec stack">${crumbs(["CIV FM", L("home")], ["Events", L("events")], [title])}<h1>${title}</h1><p class="lead">${lead}</p>${bar}${chips(S.cat, list)}</section>
    <section class="sec line stack" style="--g:40px">${Object.keys(g).sort().map(k => `<div class="stack" style="--g:8px"><h3>${label(k)} <span class="muted" style="font-weight:400">· ${g[k].length}</span></h3><div class="list">${g[k].map(e => li(e)).join("")}</div></div>`).join("") || `<p class="muted">Nothing listed here yet.</p>`}</section>`; }
P.month = () => { const m = Q.get("m") || "2027-03", i = +m.slice(5) - 1, y = m.slice(0, 4), a = m + "-01", b = iso(new Date(Date.UTC(+y, i + 1, 0))), list = EV.filter(e => e.start <= b && e.end >= a), k = n => iso(new Date(Date.UTC(+y, i + n, 1))).slice(0, 7);
  return listing(`Events in ${MONTH[i]} ${y}`, `${list.length} events in ${new Set(list.map(e => e.place.country)).size} countries are on in ${MONTH[i]} ${y}.`, list,
    `<div class="wrap"><a class="pill" href="${L("month", { m: k(-1) })}">‹ ${MONTH[(i + 11) % 12]}</a><span class="pill on">${MONTH[i]} ${y}</span><a class="pill" href="${L("month", { m: k(1) })}">${MONTH[(i + 1) % 12]} ›</a></div>`,
    e => e.start < a ? "0" : monday(e.start), x => x === "0" ? "Already running" : `Week of ${fmt(x)}`); };
P.country = () => { const cc = Q.get("cc") || "JP", list = EV.filter(e => e.place.country === cc), n = (list[0] || { place: {} }).place.countryName || cc;
  return listing(`Events in ${esc(n)}, 2027`, `${list.length} events in ${new Set(list.map(e => e.place.name)).size} places.`, list, "", e => e.start.slice(0, 7), k => `${MONTH[+k.slice(5) - 1]} ${k.slice(0, 4)}`); };

const SAVED = () => MONTH.slice(2, 8).map((_, i) => EV.find(e => e.start.slice(5, 7) === String(i + 3).padStart(2, "0") && e.start >= DEMO)).filter(Boolean);
P.my = () => { const s = SAVED(), g = {}; s.forEach(e => (g[e.start.slice(0, 7)] = g[e.start.slice(0, 7)] || []).push(e));
  return `<section class="sec side"><div class="stack"><div class="between"><div class="stack" style="--g:8px"><h1>My calendar</h1><p class="lead">${s.length} events saved. The next one starts ${fmt(s[0].start)}.</p></div><a class="btn alt" href="${L("profile")}">Account</a></div>
      <div class="wrap"><button class="chip" aria-pressed="true">Upcoming <b>${s.length}</b></button><button class="chip" aria-pressed="false">Past <b>0</b></button></div>
      ${Object.keys(g).map(k => `<div class="stack" style="--g:8px"><h3>${MONTH[+k.slice(5) - 1]} ${k.slice(0, 4)}</h3><div class="list">${g[k].map(e => li(e, `<button class="btn alt" aria-label="Remove ${esc(e.name)}">Remove</button>`)).join("")}</div></div>`).join("")}
      <a class="btn" style="align-self:flex-start" href="${L("events")}">Browse events</a></div>
    <aside class="stack" style="--g:16px"><div class="card" style="padding:24px;gap:12px"><h3>See it in your own calendar app</h3><p class="small muted">Subscribe once. New saves and date changes appear on their own.</p><button class="btn">Add to Google Calendar</button><button class="btn alt">Apple or Outlook</button><div class="cap muted">Private link. Anyone who has it can see your saved events.</div></div>
      <div class="card" style="padding:24px;gap:10px;background:var(--soft);border:0"><div class="eyebrow">State: signed out</div><h3>Sign in to see the events you saved.</h3><button class="btn alt" style="align-self:flex-start">Continue with Google</button><p class="cap muted">Signing in stores your Google name and email address with the events you save. Nothing else is read from your Google account.</p></div>
      <div class="card" style="padding:24px;gap:10px;background:var(--soft);border:0"><div class="eyebrow">State: nothing saved</div><h3>Nothing saved yet.</h3><p class="small muted">Press “Add to calendar” on any event and it lands here.</p><a class="btn alt" style="align-self:flex-start" href="${L("home")}">See this week →</a></div></aside></section>`; };

P.profile = () => { const row = (t, d, ctl, isNew) => `<div class="li" style="grid-template-columns:1fr auto"><div><div class="t">${t}${isNew ? `<span class="tag new">Proposed</span>` : ""}</div><div class="p">${d}</div></div>${ctl}</div>`;
  return `<section class="sec stack" style="max-width:920px;margin:0 auto">${crumbs(["My calendar", L("my")], ["Account"])}
    <div class="rowx" style="--g:20px"><div style="width:72px;height:72px;border-radius:50%;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:28px;font-weight:600" aria-hidden="true">Y</div><div><h1>Your name</h1><p class="muted">you@example.com · signed in with Google</p></div></div>
    <div class="grid" style="--n:3"><div class="fact"><span class="num">${SAVED().length}</span><span class="small muted">events saved</span></div><div class="fact"><span class="num">${new Set(SAVED().map(e => e.place.country)).size}</span><span class="small muted">countries</span></div><div class="fact"><span class="num">${fmt(SAVED()[0].start)}</span><span class="small muted">next event</span></div></div>
    <div class="stack" style="--g:8px"><h2>Email</h2><div class="list">${row("Invitations", "Email me a calendar invitation for each event I save.", `<button class="toggle" role="switch" aria-checked="true" aria-label="Invitations"></button>`)}${row("Date changes", "Tell me when a saved event moves, is confirmed or is cancelled.", `<button class="toggle" role="switch" aria-checked="true" aria-label="Date changes"></button>`, 1)}${row("This week on Earth", "One email each Monday with the week's events.", `<button class="toggle" role="switch" aria-checked="false" aria-label="Weekly email"></button>`, 1)}</div></div>
    <div class="stack" style="--g:8px"><h2>Preferences</h2><div class="list">${row("Home country", "Puts events near you first.", `<button class="btn alt">Choose</button>`, 1)}${row("Kinds of events I follow", "Pre-selects your filters on the home page.", `<button class="btn alt">Choose</button>`, 1)}</div></div>
    <div class="stack" style="--g:8px"><h2>Calendar link</h2><div class="list">${row("Private link", "Anyone who has it can see your saved events.", `<button class="btn alt">Copy</button>`)}${row("Reset the link", "The old link stops working at once.", `<button class="btn alt">Reset</button>`, 1)}</div></div>
    <div class="stack" style="--g:8px"><h2>Account</h2><div class="list">${row("Sign out", "On this device.", `<button class="btn alt">Sign out</button>`)}${row("Delete my calendar and account", "Removes your name, email address and every saved event. This cannot be undone.", `<button class="btn danger">Delete</button>`)}</div></div></section>`; };

const TOOLS = [["Civic", "Every constitution on Earth", "The full text of every national constitution in force, and the tools to read them side by side.", "/civic/"], ["Who governs", "Governments and budgets", "Who governs, and where the money goes. Ukraine is in; more countries are being added.", "/gov/"],
  ["Passport power", "Visa-free travel", "Pick your passport, and your partner's, and see which countries you can each enter without a visa.", "/passport/"], ["Survival plan", "Risks where you live", "What threatens your country most, and what to do before, during and after each disaster.", "/plan/"],
  ["Live globe", "Seven channels", "The interactive globe behind the world data pages.", "/globe/"]];
P.tools = () => `<section class="sec stack">${crumbs(["CIV FM", L("home")], ["Tools"])}<h1>Tools for understanding a place</h1><p class="lead">Each one answers a single question about a country, with its sources.</p></section>
  <section class="sec soft stack"><div class="grid" style="--n:3">${TOOLS.map(t => `<a class="tile" style="min-height:200px;padding:24px" href="${t[3]}"><span class="eyebrow">${t[1]}</span><h2>${t[0]}</h2><p class="small muted">${t[2]}</p><span class="go">Open →</span></a>`).join("")}</div></section>
  <section class="sec stack">${head("For builders")}<div class="grid" style="--n:3">${[["API", "Events, places and sources as JSON."], ["MCP", "The same data for AI assistants."], ["Embed", "A live events calendar for your own site."]].map(t => `<a class="tile" href="#"><h3>${t[0]}</h3><p class="small muted">${t[1]}</p><span class="go">Read the docs →</span></a>`).join("")}</div></section>
  <section class="sec line stack">${head("Every tool page shares one frame")}<div class="card" style="padding:0;overflow:hidden"><div class="stack" style="padding:32px;--g:12px">${crumbs(["Tools", "#"], ["Passport power"])}<h1>Where your passport lets you travel</h1><p class="lead">One line that says what the tool answers.</p><div class="wrap"><button class="chip" aria-pressed="true">Your passport</button><button class="chip" aria-pressed="false">Add a second passport</button></div></div>
    <div style="background:var(--soft);min-height:260px;display:grid;place-items:center" class="muted small">The tool itself: map, table or reader</div><div class="rowx wrap" style="padding:20px 32px;justify-content:space-between"><span class="cap muted">Source and the date it was last checked</span><span class="small" style="font-weight:500">How this is worked out →</span></div></div></section>`;

const CH = [["Earth", "88.0", "Can I breathe, is the ground safe, can I drink?", ["Air", "Ground", "Water", "Risk"]], ["Body", "91.0", "Will this place keep me healthy — and what may I legally consume?", ["Life", "Care", "Cannabis", "Alcohol", "Tobacco", "Psychedelics"]],
  ["Home", "93.0", "What is it like where you actually live, not the country average?", ["Your region", "Lights"]], ["Money", "98.0", "What does a life cost here, and what is my money worth?", ["GDP", "Inflation", "Gold", "Debt", "Markets", "Income tax", "Corporate tax"]],
  ["State", "100.5", "Who governs here, by what rules, and when do people vote?", ["System", "Vote", "Parties", "Power", "Tax", "Passport", "Citizenship", "Immigration"]], ["Mind", "103.0", "What do people here believe, read and listen to, right now?", ["Faith", "Reading", "Radio", "Signal"]],
  ["Future", "106.5", "What will this place become in the worst-case century?", ["Year", "Sensitivity"]]];
P.world = () => `<section class="sec split"><div class="stack">${crumbs(["CIV FM", L("home")], ["World data"])}<div class="eyebrow">Seven channels · every country</div><h1>How the human world works, country by country</h1>
      <p class="lead">Air, water and risk, health, money, governments and beliefs. One page per country and per measure, written out in plain numbers with their sources.</p>
      <input class="search" style="width:100%;max-width:480px;height:56px;border-radius:28px;font-size:16px;padding:0 24px" type="search" placeholder="Find a country" aria-label="Find a country">
      <div class="wrap"><a class="btn" href="/globe/">Open the live globe</a><a class="btn alt" href="#channels">Browse the channels</a></div></div>
    <div><div class="globe"><svg viewBox="0 0 600 600" aria-hidden="true"><circle cx="300" cy="300" r="300" fill="var(--sea)" stroke="var(--rule)"/><path d="${LAND}" fill="var(--land)" stroke="#fff" stroke-width=".75"/></svg></div><p class="cap muted" style="text-align:center;margin-top:16px">The interactive globe moves to its own page. This page stays readable without it.</p></div></section>
  <section class="sec soft stack" id="channels">${head("The seven channels")}<div class="stack" style="--g:12px">${CH.map(c => `<div class="card" style="padding:24px;display:grid;grid-template-columns:200px minmax(0,1fr) auto;gap:24px;align-items:center"><div><div class="eyebrow">${c[1]}</div><h2>${c[0]}</h2></div><div class="stack" style="--g:10px"><p style="font-weight:500">${c[2]}</p><div class="wrap">${c[3].map(s => `<a class="pill" href="#">${s}</a>`).join("")}</div></div><a class="small" style="font-weight:500" href="#">All countries ranked →</a></div>`).join("")}</div></section>
  <section class="sec stack">${head("A country page", "Example layout")}<p class="lead">One page per country at /world/&lt;country&gt;/. The numbers are written into the page, so search engines and AI assistants read what people see.</p>
    <div class="card" style="padding:32px;gap:24px">${crumbs(["World data", "#"], ["Country"])}<div class="between"><h1>Country name</h1><a class="btn alt" href="#">See it on the globe</a></div>
      <div class="grid" style="--n:4">${["Air today", "Life expectancy", "GDP per person", "Government"].map(t => `<div class="fact"><span class="small muted">${t}</span><div class="skel" style="width:60%;height:22px"></div><div class="skel" style="width:40%"></div></div>`).join("")}</div>
      ${CH.slice(0, 3).map(c => `<div class="stack" style="--g:8px"><h3>${c[0]} <span class="muted" style="font-weight:400">· ${c[2]}</span></h3><div class="list">${c[3].slice(0, 3).map(s => `<div class="li" style="grid-template-columns:200px 1fr auto"><span style="font-weight:500">${s}</span><div class="skel" style="width:${40 + s.length * 4}%"></div><span class="small muted">source · year</span></div>`).join("")}</div></div>`).join("")}
      <div class="note">Grey bars stand for real values. They are filled from the same data the globe uses when the pages are built.</div></div></section>
  <section class="sec line stack">${head("A measure page", "Example layout")}<div class="card" style="padding:32px;gap:16px">${crumbs(["World data", "#"], ["Money", "#"], ["Inflation"])}<h1>Inflation by country</h1><p class="lead">One sentence that answers the question, then the ranked table.</p>
      <div class="list">${[1, 2, 3, 4, 5].map(i => `<div class="li" style="grid-template-columns:40px 1fr 120px"><span class="muted">${i}</span><div class="skel" style="width:${70 - i * 8}%"></div><div class="skel"></div></div>`).join("")}</div><span class="cap muted">Source, year, and the date it was last checked</span></div></section>
  <section class="sec soft stack">${head("Rooms")}<div class="wrap">${TOOLS.slice(0, 5).map(t => `<a class="pill" href="${t[3]}">${t[0]} →</a>`).join("")}</div></section>`;

const SCREENS = [["home", "This week on Earth", "/", "New home page. Opens on the current week and day."], ["events", "Events index", "/events/", "Search, kinds, months, countries."], ["category", "Category", "/tech/ and six more", "Sections of one kind of event."], ["section", "Section", "/tech/conferences/ and 15 more", "Globe, month chart and list for one section."],
  ["event", "Event", "/tech/conferences/<event>/", "Dates, place, sources and the big Add to calendar button."], ["month", "Month calendar", "/events/2027/march/", "Everything on in one month."], ["country", "Country calendar", "/events/in/japan/", "Everything in one country."],
  ["my", "My calendar", "/calendar/", "Saved events, with the signed-out and empty states."], ["profile", "Account", "/calendar/account/", "Email, preferences, link, delete. New items are marked Proposed."], ["tools", "Tools", "/tools/", "Index of tools and the frame every tool page shares."], ["world", "World data", "/world/", "The old home page as static pages; the live globe moves to /globe/."]];
P.screens = () => `<section class="sec stack"><h1>CIV FM site v2: all screens</h1><p class="lead">Same style on every page. Narrow the window to see the phone layout. Preview date is ${fmt(DEMO)} ${DEMO.slice(0, 4)}.</p>
  <div class="list">${SCREENS.map(s => `<a class="li" style="grid-template-columns:220px 1fr 260px" href="${L(s[0])}"><span style="font-weight:600">${s[1]}</span><span class="muted">${s[3]}</span><code class="small muted">${esc(s[2])}</code></a>`).join("")}</div></section>`;

function render() { document.getElementById("app").innerHTML = shell((P[PAGE] || P.home)()); document.title = ((SCREENS.find(s => s[0] === PAGE) || [])[1] || "Screens") + " · CIV FM design"; }
document.addEventListener("click", ev => { const t = ev.target.closest("[data-day],[data-cat],[data-sel],[data-off],[data-month],[data-conf]"); if (!t) return; ev.preventDefault(); const d = t.dataset;
  if ("day" in d) S.day = S.day === d.day ? "" : d.day; if ("cat" in d) S.cat = d.cat; if ("sel" in d) S.sel = S.sel === d.sel ? "" : d.sel;
  if ("off" in d) { S.off = +d.off ? S.off + +d.off : 0; S.day = S.off ? "" : DEMO; S.sel = ""; } if ("month" in d) S.month = S.month === d.month ? "" : d.month; if ("conf" in d) S.conf = !S.conf; render(); });
document.addEventListener("input", ev => { if (!ev.target.matches("[data-q]")) return; S.q = ev.target.value; render(); const i = document.querySelector("[data-q]"); i.focus(); i.setSelectionRange(S.q.length, S.q.length); });
addEventListener("load", () => Promise.all([fetch("/api/v1/occurrences.json").then(r => r.json()), fetch("/api/v1/taxonomy.json").then(r => r.json())]).then(([o, t]) => {
  EV = o.results.filter(e => e.start && e.place && e.place.longitude != null).sort((a, b) => a.start.localeCompare(b.start)); TAX = t.categories;
  TAX.forEach(c => c.subcategories.forEach(s => SUB[c.id + "/" + s.id] = s)); return toolsReady; }).then(() => go()));
