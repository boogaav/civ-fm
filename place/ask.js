// /<country>/ask/: send a request and read the offers. /<country>/offer/: a company reads a request and answers it.
// The keys live after the # in the address, which browsers do not send to servers. How it works: docs/REQUESTS.md
(() => {
  const API = location.hostname === "localhost" ? "http://localhost:8787" : "https://civfm-api.boogaav.workers.dev";
  const $ = id => document.getElementById(id), esc = s => String(s ?? "").replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
  const day = s => new Date(s + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" }), today = () => new Date().toLocaleDateString("en-CA");
  const money = o => `${o.price.toLocaleString("en")} ${esc(o.currency)}`;
  async function call(path, method = "GET", key, body) {
    let r; try { r = await fetch(API + path, { method, headers: { ...(key ? { Authorization: "Bearer " + key } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }); }
    catch { throw new Error("Could not connect. Check your connection and try again."); }
    const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
  }
  // one form, one status line: the button waits, errors show next to it and nothing typed is lost
  const sends = (form, status, work) => (form.onsubmit = async e => {
    e.preventDefault(); const b = form.querySelector(".acts button"); b.disabled = true; b.setAttribute("aria-busy", "true"); status.textContent = "Sending…";
    try { await work(Object.fromEntries(new FormData(form))); } catch (x) { status.textContent = x.message; }
    b.disabled = false; b.removeAttribute("aria-busy");
  });
  const facts = r => `<dl class="facts2">${[["Date", day(r.date)], ["Place", esc(r.city)], ["People", r.people], ["To know", esc(r.needs)], ["Language", esc(r.language)], ["Budget", esc(r.budget)]].filter(x => x[1]).map(([k, v]) => `<div><dt class="small muted">${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

  // ---- the traveller ----
  if ($("ask")) {
    const form = $("askForm"), view = $("askView"), pick = $("a-x"), want = new URLSearchParams(location.search).get("x"), KEEP = "civ-asks";
    const saved = () => { try { return JSON.parse(localStorage.getItem(KEEP)) || []; } catch { return []; } }, save = a => { try { localStorage.setItem(KEEP, JSON.stringify(a)); } catch {} };
    if ([...pick.options].some(o => o.value === want)) pick.value = want;
    const other = () => { $("a-other").hidden = !!pick.value; $("a-w").required = !pick.value; }; pick.onchange = other; other();
    $("a-d").min = today();
    const old = saved().filter(a => a.date >= today());
    if (old.length) form.insertAdjacentHTML("beforebegin", `<div class="card" style="padding:20px;gap:8px"><h3>Your requests</h3>${old.map(a => `<a href="#${esc(a.id)}.${esc(a.key)}" style="text-decoration:underline">${esc(a.what)}, ${day(a.date)}</a>`).join("")}</div>`);
    sends(form, $("a-s"), async f => {
      if (f.experience) { delete f.what; delete f.city; }
      const r = await call("/v1/requests", "POST", null, { ...f, country: $("ask").dataset.base.replace(/\//g, "") }); if (!r.id) return;
      save([{ id: r.id, key: r.key, what: r.what, date: r.date }, ...saved()].slice(0, 20)); location.hash = `${r.id}.${r.key}`;
    });
    const show = async () => {
      const [id, key] = location.hash.slice(1).split("."), on = !!(id && key);
      form.hidden = on; view.hidden = !on; if (form.previousElementSibling.matches(".card")) form.previousElementSibling.hidden = on; if (!on) return;
      view.innerHTML = '<p class="lead" role="status">Loading…</p>';
      let r; try { r = await call("/v1/requests/" + id, "GET", key); } catch (x) { view.innerHTML = `<p class="lead" role="status">${esc(x.message)}</p><div class="acts"><a class="btn" href="#">Ask again</a></div>`; return; }
      const yes = r.offers.filter(o => o.available), no = r.offers.filter(o => !o.available);
      view.innerHTML = `<h2>${esc(r.what)}</h2><p role="status">${esc(r.says)}</p>${facts(r)}
${yes.map(o => `<article class="card offer" style="padding:20px;gap:8px"><div class="between"><h3>${esc(o.name)}</h3><b class="num">${money(o)}</b></div><p>${esc(o.what)}</p><p class="small muted">${[o.time && "Time: " + esc(o.time), "For the whole group", o.ended ? "This offer has ended" : "Valid until " + day(o.until)].filter(Boolean).join(" · ")}</p>${o.note ? `<p class="small">${esc(o.note)}</p>` : ""}
<div class="wrap">${r.accepted === o.company ? '<span class="tag">Your choice</span>' : !r.accepted && !o.ended ? `<button class="btn" type="button" data-c="${esc(o.company)}">Choose this</button>` : ""}<a class="btn alt" href="${esc(o.website)}" rel="noopener nofollow">Their site ↗</a></div></article>`).join("")}
${no.length ? `<p class="small muted">Not available that day: ${no.map(o => esc(o.name)).join(", ")}.</p>` : ""}${r.offers.length ? `<p class="cap muted">${esc(r.note)}</p>` : ""}
<p class="small muted">Keep this page's address: it is the only way back to your request. We did not ask for your email, so we cannot send it to you.</p>
<div class="wrap"><button class="btn alt" type="button" id="v-r">Check again</button><button class="btn alt" type="button" id="v-d">Delete my request</button><a class="btn alt" href="#">Ask for something else</a></div><p class="small" id="v-s" role="status"></p>`;
      $("v-r").onclick = show;
      $("v-d").onclick = async e => {
        if (e.target.dataset.sure) try { await call("/v1/requests/" + id, "DELETE", key); save(saved().filter(a => a.id !== id)); location.hash = ""; location.reload(); } catch (x) { $("v-s").textContent = x.message; }
        else { e.target.dataset.sure = 1; e.target.textContent = "Press again to delete"; }
      };
      view.querySelectorAll("[data-c]").forEach(b => (b.onclick = () => {
        view.querySelector("#yes")?.remove();
        b.closest("article").insertAdjacentHTML("beforeend", `<form class="fb" id="yes"><label for="y-n">Your name</label><input id="y-n" name="name" maxlength="80" required autocomplete="name"><label for="y-c">Email, phone or WhatsApp</label><input id="y-c" name="contact" maxlength="120" required><p class="cap muted">Only this company gets them. You agree the details and pay with them directly.</p><div class="acts"><button class="btn">Confirm my choice</button><span class="small" id="y-s" role="status"></span></div></form>`);
        $("y-n").focus(); sends($("yes"), $("y-s"), async f => { await call(`/v1/requests/${id}/accept`, "POST", key, { ...f, company: b.dataset.c }); await show(); });
      }));
    };
    addEventListener("hashchange", show); show();
  }

  // ---- the company: English and Vietnamese side by side ----
  if ($("offer")) {
    const view = $("offerView"), token = location.hash.slice(1);
    const draw = d => {
      const r = d.request, o = d.offer, two = (en, vi) => `${en} <span class="muted">${vi}</span>`;
      const state = { open: two("Not answered yet.", "Chưa trả lời."), answered: two("You answered. You can still change it.", "Đã trả lời. Bạn vẫn có thể sửa."), closed: two("The traveller chose another company.", "Khách đã chọn công ty khác."), chosen: two("The traveller chose you. Please contact them.", "Khách đã chọn bạn. Vui lòng liên hệ với khách.") }[d.status];
      view.innerHTML = `<p class="lead">${esc(d.company)}</p><h2>${esc(r.what)}</h2>${facts(r)}<p role="status"><b>${state}</b></p>
${d.traveller ? `<div class="card" style="padding:20px;gap:6px"><h3>${esc(d.traveller.name)}</h3><p>${esc(d.traveller.contact)}</p></div>` : ""}
${["open", "answered"].includes(d.status) ? `<form class="fb" id="oForm"><fieldset class="wrap"><legend>${two("Can you do it?", "Bạn có nhận được không?")}</legend><label class="chip"><input type="radio" name="available" value="yes"${o?.available === false ? "" : " checked"}>Yes / Có</label><label class="chip"><input type="radio" name="available" value="no"${o?.available === false ? " checked" : ""}>No / Không</label></fieldset>
<div id="o-yes"><div class="two"><div><label for="o-p">${two("Price for the whole group", "Giá cho cả nhóm")}</label><input id="o-p" name="price" type="number" min="0" step="any" value="${esc(o?.price)}"></div><div><label for="o-c">${two("Currency", "Tiền tệ")}</label><select id="o-c" name="currency"><option>VND</option><option${o?.currency === "USD" ? " selected" : ""}>USD</option></select></div></div>
<label for="o-w">${two("What is included?", "Bao gồm những gì?")}</label><textarea id="o-w" name="what" rows="3" maxlength="300">${esc(o?.what)}</textarea>
<div class="two"><div><label for="o-t">${two("Start time", "Giờ bắt đầu")}</label><input id="o-t" name="time" maxlength="60" value="${esc(o?.time)}" placeholder="09:00"></div><div><label for="o-u">${two("Valid until", "Có giá trị đến")}</label><input id="o-u" name="until" type="date" min="${today()}" max="${esc(r.date)}" value="${esc(o?.until || r.date)}"></div></div></div>
<label for="o-n">${two("Note (optional)", "Ghi chú (không bắt buộc)")}</label><textarea id="o-n" name="note" rows="2" maxlength="500">${esc(o?.note)}</textarea>
<div class="acts"><button class="btn">Send answer / Gửi trả lời</button><span class="small" id="o-s" role="status"></span></div></form>` : ""}
<p class="cap muted">CIV FM passes this request on for free. It takes no booking, no payment and no commission. / CIV FM chuyển yêu cầu này miễn phí, không nhận đặt chỗ, không thu tiền, không lấy hoa hồng.</p>
<details class="small"><summary>For your AI agent</summary><p>Read: GET ${API}/v1/offers. Answer: POST the same address with {"price", "currency", "what", "time", "until", "note"} or {"available": false}. Send the part of this page's address after # as “Authorization: Bearer”. Or use the answer_request tool at ${API}/mcp.</p></details>`;
      const form = $("oForm"); if (!form) return;
      const yes = () => { const y = form.available.value === "yes"; $("o-yes").hidden = !y; $("o-p").required = $("o-w").required = y; }; form.onchange = yes; yes();
      sends(form, $("o-s"), async f => draw(await call("/v1/offers", "POST", token, f)));
    };
    call("/v1/offers", "GET", token).then(draw, x => (view.innerHTML = `<p class="lead" role="status">${esc(x.message)}</p><p>Liên kết này đã hết hạn hoặc chưa đầy đủ.</p>`));
  }
})();
