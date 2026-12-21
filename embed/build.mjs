// Writes embed/events/index.html: the embeddable upcoming-events list.
// The page ships with a prebuilt list (the 90 days after the last source
// check) so it is useful without JavaScript; with JavaScript it runs the same
// query the API runs, on the viewer's date and the embedder's filters.
// Usage: node api/build_occurrences.mjs && node embed/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { merge, searchOccurrences } from "../api/worker/src/occurrences.js";
import { list } from "./events/render.js";

// The prebuilt list is the festival collection only: a no-JavaScript page cannot filter a city agenda.
const file = JSON.parse(readFileSync(new URL("../api/v1/occurrences.json", import.meta.url), "utf8"));
const data = {retrieved: file.retrieved};
const {results} = searchOccurrences(merge(file), new URLSearchParams({limit: "100"}), file.retrieved);

writeFileSync(new URL("events/index.html", import.meta.url), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,follow">
<title>Upcoming events · CIV FM</title>
<link rel="canonical" href="https://civ.fm/festivals/">
<style>
:root{--bg:#fff;--fg:#111;--mut:#667;--line:#e6e6ea;--acc:#0a58ca;--warn:#8a5a00;--bad:#b3261e}
html[data-theme=dark]{--bg:#111;--fg:#f2f2f2;--mut:#a0a0aa;--line:#2a2a30;--acc:#8ab4ff;--warn:#e0b050;--bad:#ff8a80}
*{box-sizing:border-box}
body{margin:0;padding:14px 16px;background:var(--bg);color:var(--fg);font:15px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
h1{font-size:16px;margin:0 0 2px}
p{margin:0 0 10px;color:var(--mut);font-size:13px}
p.warn{color:var(--warn)}
ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
li{display:grid;grid-template-columns:9.5em 1fr;gap:4px 12px;padding:10px 0;border-bottom:1px solid var(--line)}
time{color:var(--mut);font-variant-numeric:tabular-nums}
li span{display:block;color:var(--mut);font-size:13px}
a{color:var(--acc)}
a:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.tag{font-size:11px;font-weight:600;color:var(--warn);border:1px solid currentColor;border-radius:3px;padding:0 4px;white-space:nowrap}
.tag.bad{color:var(--bad)}
.off strong{text-decoration:line-through}
footer{margin-top:10px;color:var(--mut);font-size:12px}
@media (max-width:420px){li{grid-template-columns:1fr}}
</style>
</head>
<body>
<h1 id="title">Upcoming events</h1>
<p id="status" role="status" aria-live="polite">Major music festivals worldwide, ${data.retrieved} onward. Not a complete local calendar.</p>
<noscript><p>Filters by place and date need JavaScript. This is the full list.</p></noscript>
<ol id="list">
${list(results)}
</ol>
<footer>Dates come from the linked sources, last checked <span id="checked">${data.retrieved}</span>. <a href="https://civ.fm/festivals/" target="_blank" rel="noopener">Powered by CIV FM</a></footer>
<script type="module">
import { list } from "./render.js";
const API = "https://civfm-api.boogaav.workers.dev/v1/occurrences?";
const FILES = ["../../api/v1/occurrences.json", "../../api/v1/occurrences-es-barcelona.json"];
// Same query either way: the API runs this module too. The static path keeps the
// widget working if the API is down, and is what a local preview uses.
async function search(q, today) {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) try {
    const r = await fetch(API + q);
    if (r.ok) return r.json();
    if (r.status === 400) throw Object.assign(new Error((await r.json()).error), {status: 400});
  } catch (e) { if (e.status === 400) throw e; }
  const {merge, searchOccurrences} = await import("../../api/worker/src/occurrences.js");
  const files = await Promise.all(FILES.map(async f => {
    const r = await fetch(f);
    if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), {load: true});
    return r.json();
  }));
  return searchOccurrences(merge(...files), q, today);
}
const $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
const say = (text, warn) => { $("status").textContent = text; $("status").className = warn ? "warn" : ""; };
if (q.get("theme") === "dark") document.documentElement.dataset.theme = "dark";
if (q.get("title")) $("title").textContent = q.get("title").slice(0, 80);
const today = new Date().toLocaleDateString("en-CA");   // the viewer's calendar date
const days = Number(q.get("days") ?? 90);
// a calendar of what is coming: long runs that began earlier are left out unless ongoing=true is asked for
if (q.get("ongoing") !== "true") q.set("starting", "true");
for (const key of ["theme", "title", "days", "ongoing"]) q.delete(key);
if (!q.has("limit")) q.set("limit", "50");
try {
  if (![7, 30, 90].includes(days)) throw new Error("days is 7, 30 or 90");
  if (!q.has("from")) q.set("from", today);
  if (!q.has("to")) q.set("to", new Date(Date.parse(q.get("from")) + days * 864e5).toISOString().slice(0, 10));
  say("Loading events…");
  const out = await search(q, today);
  $("list").innerHTML = list(out.results);
  $("checked").textContent = out.coverage.retrieved;
  const stale = out.coverage.warnings.find(w => w.startsWith("Sources"));
  if (out.coverage.status === "none") say("We do not have event data for this area yet, so this list cannot tell you whether anything is on.", true);
  else if (!out.results.length) say("No listed events in these dates. Covered here: " + out.coverage.scope + (stale ? " " + stale : ""), !!stale);
  else say(out.results.length + (out.nextCursor ? "+" : "") + " events, " + out.query.from + " to " + out.query.to + "." + (stale ? " " + stale : ""), !!stale);
} catch (e) {
  // keep the prebuilt list on a network failure; hide it when the embed code itself is wrong
  if (e.status !== 400) say("Could not refresh this calendar. Showing the list as of " + $("checked").textContent + ".", true);
  else { $("list").innerHTML = ""; say("This calendar is set up incorrectly: " + e.message, true); }
}
</script>
</body>
</html>
`);
console.log("embed/events/index.html:", results.length, "prebuilt rows");
