/* CIV FM — analytics. One line of booga-sdk (v1.js, loaded before this
   file) counts page views per anonymous visitor id. This file adds what the
   SDK does not know: which button was clicked on which page, and a few
   events the globe raises itself (point set, channel tuned, station played,
   card shared), how long a page was in use and how far it was read. Nothing personal is sent: no names, no location beyond the
   country of a point the visitor chose to click, no IP on our side. */
(function () {
  // Google Analytics 4 + Microsoft Clarity, for every page that loads this
  // file. Blank an id to switch that tool off; both stay off until set.
  const GA_ID = "G-Q161WB5SES";     // GA4 property for civ.fm
  const CLARITY_ID = "vd20h6p3cw"; // Clarity project for civ.fm
  if (GA_ID) {
    const s = document.createElement("script");
    s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date()); gtag("config", GA_ID);
  }
  if (CLARITY_ID) {
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    const s = document.createElement("script");
    s.async = true; s.src = "https://www.clarity.ms/tag/" + CLARITY_ID;
    document.head.appendChild(s);
  }

  // PostHog: visitors, paths, funnels, people who come back. Same project as
  // goldprice.earth: filter on host civ.fm. The phc_ key is public by design.
  // Off outside civ.fm, in automated browsers, and in any browser that once
  // opened civ.fm/?team=1 (?team=0 turns it on again).
  const PH_KEY = "phc_xcAtQ5LBoHpUUd7Q96wCdYY9VHeQu9KpWd9Rz4pKALHf";
  let team = "";
  try {
    const m = /[?&]team=([01])/.exec(location.search);
    if (m) m[1] === "1" ? localStorage.setItem("civ-team", "1") : localStorage.removeItem("civ-team");
    team = localStorage.getItem("civ-team");
  } catch (e) {}
  const ph = PH_KEY && location.hostname === "civ.fm" && !navigator.webdriver && !team;
  if (ph) {
    const q = window.posthog = [];
    q.__SV = 1;
    q._i = [[PH_KEY, {
      api_host: "https://us.i.posthog.com", person_profiles: "identified_only", persistence: "localStorage",
      disable_session_recording: true,   // Clarity already records visits
      before_send: (ev) => {             // what a visitor picked in a tool lives after the #: keep it out
        for (const k in ev && ev.properties) if (/url|href/.test(k) && typeof ev.properties[k] === "string") ev.properties[k] = ev.properties[k].split("#")[0];
        return ev;
      },
    }]];
    q.capture = function () { q.push(["capture"].concat([].slice.call(arguments))); };
    const s = document.createElement("script");
    s.async = true; s.src = "https://us-assets.i.posthog.com/static/array.js";
    document.head.appendChild(s);
  }

  // one event goes to every tool that is switched on
  const t = (name, props) => {
    try { window.booga && window.booga.track(name, props); } catch (e) {}
    try { GA_ID && window.gtag("event", name.replace(/[^a-z0-9_]+/gi, "_").slice(0, 40), props || {}); } catch (e) {}
    try { CLARITY_ID && window.clarity("event", name.slice(0, 64)); } catch (e) {}
    try { ph && !name.startsWith("click:") && window.posthog.capture(name, props || {}); } catch (e) {}   // it records clicks itself
  };
  window.civTrack = t;

  // every click on a button, link, select or dial element becomes
  // "click:<label>" so the dashboard lists buttons by name
  const label = (el) =>
    (el.getAttribute("aria-label") || el.dataset.ch || el.dataset.sub || el.dataset.f || el.id || el.textContent || "")
      .replace(/\s+/g, " ").trim().slice(0, 48);
  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("button, a, [role=button], .chan, select, summary");
    if (!el) return;
    const l = label(el);
    if (!l) return;
    const props = { page: location.pathname };
    if (el.id) props.id = el.id;
    if (el.dataset.ch) props.channel = el.dataset.ch;
    if (el.dataset.sub) props.sub = el.dataset.sub;
    if (el.tagName === "A" && el.getAttribute("href")) props.href = el.getAttribute("href").slice(0, 120);
    if (el.closest(".rlist")) props.kind = "station";
    t("click:" + l, props);
    if (el.dataset.go) t("go_out", { to: el.dataset.go, site: el.hostname, page: location.pathname });   // sent on to a company or booking page
  }, true);

  // how long the page was really in use and how far it was read: running totals,
  // sent to our own counter each time the tab is hidden (the report keeps the last)
  const pv = Math.random().toString(36).slice(2, 10), page = location.pathname;
  let secs = 0, used = Date.now(), deep = 0;
  const seen = () => { deep = Math.max(deep, scrollY + innerHeight); };
  for (const e of ["scroll", "pointermove", "pointerdown", "keydown", "touchstart"])
    addEventListener(e, () => { used = Date.now(); seen(); }, { passive: true, capture: true });
  setInterval(() => { if (document.visibilityState === "visible" && Date.now() - used < 30000) secs++; }, 1000);
  document.addEventListener("visibilitychange", () => {   // on document: runs before the SDK flushes on window
    if (document.visibilityState !== "hidden") return;
    seen();
    const full = document.documentElement.scrollHeight, props = { pv, page, s: secs };
    if (full > innerHeight * 1.2) {   // a page that does not scroll has no depth
      props.d = Math.min(100, Math.round(100 * deep / full));
      const at = [...document.querySelectorAll("h1, h2")].filter((h) => h.offsetParent && h.getBoundingClientRect().top + scrollY < deep).pop();
      if (at) props.at = at.textContent.replace(/\s+/g, " ").trim().slice(0, 48);
    }
    try { window.booga && window.booga.track("leave", props); } catch (e) {}
  });

  // selects: the chosen value, not just the click
  document.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.tagName !== "SELECT") return;
    t("select:" + (el.id || el.getAttribute("aria-label") || "select"), { value: String(el.value).slice(0, 48), page: location.pathname });
  }, true);

  // the globe: a point set on the map is the one interaction that is not a click on a control
  if (typeof map !== "undefined" && map && typeof map.on === "function") {
    map.on("click", (e) => t("globe_click", { lat: +e.lngLat.lat.toFixed(1), lng: +e.lngLat.lng.toFixed(1), channel: window.state && state.channel }));
  }
})();
