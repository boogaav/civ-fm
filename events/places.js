// The /events/ search box (built by build_guide.mjs): when the words name a country, offer its events calendar and travel brief
// above the single events. Each place is [name, flag, calendar path or "", brief path or ""]. Case and accents are ignored.
(() => {
  // ø, ł, ß and æ have no accent to strip, so "roros", "lodz" and "strasse" need them spelled out
  const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/g, "o").replace(/[łđ]/g, (c) => c === "ł" ? "l" : "d").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/[^a-z0-9]+/g, " ").trim();
  // "ger" and "germany" match Germany as you type; "festivals in germany" matches too. Exact names come first, at most three.
  const match = (places, q) => {
    const v = plain(q); if (v.length < 3) return [];
    return places.map((p) => [p, plain(p[0])]).filter(([, n]) => n.startsWith(v) || ` ${v} `.includes(` ${n} `))
      .sort(([, a], [, b]) => (b === v) - (a === v) || a.localeCompare(b)).slice(0, 3).map(([p]) => p);
  };
  if (typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { match, plain }; return; }
  window.civPlaces = { match, plain };
})();
