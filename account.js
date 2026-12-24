// "Add to my calendar" on event pages and the /calendar/ page. No framework, no cookies:
// the session id from the API sits in localStorage.
(async () => {
  const API = "https://civfm-api.boogaav.workers.dev", KEY = "civfm_session";
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const session = () => localStorage.getItem(KEY);
  async function call(path, method = "GET", body) {
    const r = await fetch(API + path, {method, headers: {...(session() ? {Authorization: "Bearer " + session()} : {}),
      ...(body ? {"Content-Type": "application/json"} : {})}, body: body && JSON.stringify(body)});
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) localStorage.removeItem(KEY);
    if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong"), {status: r.status});
    return j;
  }
  let clientId;
  // Shows Google's own button inside `slot`; resolves with the signed-in calendar.
  async function signIn(slot) {
    clientId ??= (await call("/v1/auth/config").catch(() => ({}))).googleClientId;   // an API without accounts reads as "not set up"
    if (!clientId) throw Object.assign(new Error("Sign-in is not set up yet"), {status: 503});
    if (!window.google?.accounts) await new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"),
      {src: "https://accounts.google.com/gsi/client", onload: ok, onerror: () => no(new Error("Could not load Google sign-in"))})));
    return new Promise((ok, no) => {
      google.accounts.id.initialize({client_id: clientId, callback: async ({credential}) => {
        try { const me = await call("/v1/auth/google", "POST", {credential}); localStorage.setItem(KEY, me.session); slot.replaceChildren(); ok(me); }
        catch (e) { no(e); }
      }});
      google.accounts.id.renderButton(slot, {theme: "filled_black", size: "large", shape: "pill", text: "continue_with"});
    });
  }

  // ---- event pages ----
  for (const btn of document.querySelectorAll("button[data-event]")) {
    const note = btn.parentElement.querySelector(".cal-note"), slot = btn.parentElement.querySelector(".cal-slot");
    const say = html => { note.innerHTML = html; };
    const done = r => {
      btn.textContent = "✓ In your calendar"; btn.classList.add("ok"); btn.dataset.saved = "1";
      say((r.first ? "Your CIV FM calendar is ready. " : "") + (r.emailed ? "We emailed the invitation to " + esc(r.email) + ". " : "") + '<a href="/calendar/">Open my calendar →</a>');
    };
    const save = async () => done(await call("/v1/me/events/" + btn.dataset.event, "PUT"));
    if (session()) call("/v1/me").then(me => me.events.some(o => o.slug === btn.dataset.event) && done({})).catch(() => {});
    btn.onclick = async () => {
      if (btn.dataset.saved) return void (location.href = "/calendar/");
      btn.disabled = true;
      try {
        if (!session()) { say("Sign in with Google to keep your calendar:"); await signIn(slot); }
        await save();
      } catch (e) {
        if (e.status === 401) { say("Please sign in again:"); try { await signIn(slot); await save(); } catch (x) { say(esc(x.message)); } }
        else if (e.status === 503) { window.open(btn.dataset.gcal, "_blank", "noopener"); say("Accounts are coming soon, so we opened Google Calendar with this event filled in."); }
        else say(esc(e.message));
      }
      btn.disabled = false;
    };
  }

  // ---- /calendar/ ----
  const box = document.getElementById("mycal");
  if (!box) return;
  const fmt = new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
  function show(me) {
    const feed = API + me.feed;
    box.innerHTML = `<p class="who">${esc(me.name || me.email)} · ${esc(me.email)} · <button id="out" class="link">Sign out</button></p>` +
      (me.events.length ? "<ol>" + me.events.map(o => `<li><time>${esc(fmt.formatRange(new Date(o.start), new Date(o.end)))}</time><div><a href="${esc(o.page || o.officialUrl || "#")}"><b>${esc(o.name)}</b></a>${o.status === "cancelled" ? ' <b class="tag bad">Cancelled</b>' : o.certainty === "confirmed" ? "" : ' <b class="tag">Dates not confirmed</b>'}<span>${esc(o.place.name)}, ${esc(o.place.countryName)}</span></div><button class="link" data-rm="${esc(o.id)}" aria-label="Remove ${esc(o.name)}">Remove</button></li>`).join("") + "</ol>"
        : '<p>Nothing saved yet. <a href="/events/">Browse events</a> and press “Add to my calendar”.</p>') +
      `<h2>See it in your own calendar app</h2><p>Subscribe once and saved events appear in Google Calendar, Apple Calendar or Outlook, and stay up to date.</p>
<p><a class="cta" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed.replace("https:", "webcal:"))}" target="_blank" rel="noopener">Add to Google Calendar</a> <a class="cta alt" href="${esc(feed.replace("https:", "webcal:"))}">Apple or Outlook</a></p>
<p class="small">Private link, anyone who has it can see your saved events: <code>${esc(feed)}</code></p>
<p class="small"><button id="forget" class="link">Delete my calendar and account</button></p>`;
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => show(await call("/v1/me/events/" + b.dataset.rm, "DELETE")));
    document.getElementById("out").onclick = async () => { await call("/v1/auth/session", "DELETE").catch(() => {}); localStorage.removeItem(KEY); start(); };
    document.getElementById("forget").onclick = async () => { if (confirm("Delete your saved events and account? This cannot be undone.")) { await call("/v1/me", "DELETE"); localStorage.removeItem(KEY); start(); } };
  }
  async function start() {
    try {
      if (session()) return show(await call("/v1/me"));
    } catch (e) { if (e.status !== 401) return void (box.textContent = e.message); }
    box.innerHTML = '<p>Sign in to see the events you saved.</p><div id="gsi"></div><p class="small" id="msg"></p>';
    signIn(document.getElementById("gsi")).then(show, e => { document.getElementById("msg").textContent = e.status === 503 ? "Accounts are coming soon." : e.message; });
  }
  start();
})();
