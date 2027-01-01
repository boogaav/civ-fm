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
      google.accounts.id.renderButton(slot, {theme: "filled_black", size: "large", shape: "pill", text: "signin_with", width: Math.min(260, slot.parentElement.clientWidth)});
    });
  }

  // ---- event pages ----
  let mine;   // one /v1/me lookup shared by every button on the page
  const bind = btn => {
    if (btn.dataset.bound) return; btn.dataset.bound = "1";
    const note = btn.parentElement.querySelector(".cal-note"), slot = btn.parentElement.querySelector(".cal-slot");
    const say = html => { note.innerHTML = html; };
    const done = r => {
      btn.textContent = "✓ In your calendar"; btn.classList.add("ok"); btn.dataset.saved = "1";
      say((r.first ? "Your CIV FM calendar is ready. " : "") + (r.emailed ? "We emailed you the invitation. " : "") + '<a href="/calendar/">Open my calendar →</a>');
    };
    const save = async () => done(await call("/v1/me/events/" + btn.dataset.event, "PUT"));
    if (session()) (mine ??= call("/v1/me")).then(me => me.events.some(o => [o.slug, o.id].includes(btn.dataset.event)) && done({})).catch(() => {});
    btn.onclick = async () => {
      if (btn.dataset.saved) return void (location.href = "/calendar/");
      btn.disabled = true; if (session()) btn.setAttribute("aria-busy", "true");
      try {
        if (!session()) { say("Sign in to save this event to your calendar:"); await signIn(slot); }
        await save();
      } catch (e) {
        if (e.status === 401) { say("Please sign in again:"); try { await signIn(slot); await save(); } catch (x) { say(esc(x.message)); } }
        else if (e.status === 503) say("Saving events needs an account, and sign-in is not open yet. Please try again soon.");
        else say(esc(e.message));
      }
      btn.disabled = false; btn.removeAttribute("aria-busy");
    };
  };
  // pages that draw event cards after load (the home page) call this on the new markup
  (window.civBind = root => root.querySelectorAll("button[data-event]").forEach(bind))(document);

  // ---- /calendar/ ----
  const box = document.getElementById("mycal");
  if (!box) return;
  const fmt = new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
  function show(me) {
    const feed = API + me.feed;
    const row = (t, d, ctl) => `<div class="li" style="grid-template-columns:1fr auto"><div><div class="t">${t}</div><div class="p">${d}</div></div>${ctl}</div>`;
    box.innerHTML = (me.events.length ? '<div class="list">' + me.events.map(o => `<div class="li"><time>${esc(fmt.formatRange(new Date(o.start), new Date(o.end)))}</time><div><div class="t"><a href="${esc(o.page || o.officialUrl || "#")}">${esc(o.name)}</a>${o.status === "cancelled" ? '<span class="tag bad">Cancelled</span>' : o.certainty === "confirmed" ? "" : '<span class="tag est">Dates not confirmed</span>'}</div><div class="p">${esc(o.place.name)}, ${esc(o.place.countryName)}</div></div><button class="btn alt" data-rm="${esc(o.id)}" aria-label="Remove ${esc(o.name)}">Remove</button></div>`).join("") + "</div>"
        : '<div class="card" style="padding:24px"><h3>Nothing saved yet.</h3><p class="small muted">Press “Add to calendar” on any event and it lands here.</p><div class="acts"><a class="btn" href="/">See this week</a><a class="btn alt" href="/events/">Browse events</a></div></div>') +
      `<div class="faq"><details><summary><h3>Settings</h3></summary><div class="stack" style="padding:8px 0 16px"><div class="card" style="padding:24px;gap:12px"><h2>See it in your own calendar app</h2><p class="muted">Subscribe once and saved events appear in Google Calendar, Apple Calendar or Outlook, and stay up to date.</p>
<div class="acts"><a class="btn" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed.replace("https:", "webcal:"))}" target="_blank" rel="noopener">Add to Google Calendar</a><a class="btn alt" href="${esc(feed.replace("https:", "webcal:"))}">Apple or Outlook</a></div>
<p class="cap muted">Private link, anyone who has it can see your saved events: <code style="word-break:break-all">${esc(feed)}</code></p></div>
<div class="stack" style="--g:8px"><h2>Account</h2><div class="list">${row(esc(me.name || "Signed in"), esc(me.email) + " · signed in with Google", '<button id="out" class="btn alt">Sign out</button>')}${row("Delete my calendar and account", "Removes your name, email address and every saved event. This cannot be undone.", '<button id="forget" class="btn danger">Delete</button>')}</div></div></div></details></div>`;
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => show(await call("/v1/me/events/" + b.dataset.rm, "DELETE")));
    document.getElementById("out").onclick = async () => { await call("/v1/auth/session", "DELETE").catch(() => {}); localStorage.removeItem(KEY); start(); };
    document.getElementById("forget").onclick = async () => { if (confirm("Delete your saved events and account? This cannot be undone.")) { await call("/v1/me", "DELETE"); localStorage.removeItem(KEY); start(); } };
  }
  async function start() {
    try {
      if (session()) return show(await call("/v1/me"));
    } catch (e) { if (e.status !== 401) return void (box.textContent = e.message); }
    box.innerHTML = '<div class="card" style="padding:24px;gap:12px"><h3>Sign in to see the events you saved.</h3><div id="gsi"></div><p class="small muted" id="msg"></p><p class="small muted">Signing in stores your Google name and email address with the events you save, so we can show your calendar and email you invitations. Nothing else is read from your Google account. You can delete it all here at any time.</p></div>';
    signIn(document.getElementById("gsi")).then(show, e => { document.getElementById("msg").textContent = e.status === 503 ? "Sign-in is not open yet. Please try again soon." : e.message; });
  }
  start();
})();
