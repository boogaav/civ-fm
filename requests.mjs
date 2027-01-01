#!/usr/bin/env node
// Pass travellers' requests on to companies during the pilot. How it works: docs/REQUESTS.md
//   node requests.mjs                          open requests
//   node requests.mjs invite <id> <company>    a private answer link for one company
// Same key as feedback.mjs, never from this repository. This sends nothing to anyone: you pass the link on yourself.
import fs from "node:fs";
import os from "node:os";
const key = process.env.CIVFM_FEEDBACK_KEY || fs.readFileSync(os.homedir() + "/.config/civfm/feedback-key", "utf8").trim();
const [cmd, id, company] = process.argv.slice(2);
const r = await fetch((process.env.CIVFM_API || "https://civfm-api.boogaav.workers.dev") + "/v1/requests" + (cmd === "invite" ? `/${id}/invite` : ""),
  {method: cmd === "invite" ? "POST" : "GET", headers: {Authorization: "Bearer " + key, "Content-Type": "application/json"}, body: cmd === "invite" ? JSON.stringify({company}) : undefined});
const d = await r.json();
if (!r.ok) { console.error(d.error); process.exit(1); }
if (cmd === "invite") console.log(`${d.company}\nLink: ${d.link}\nReach them at: ${d.contactPage}`);
else for (const x of d.results.sort((a, b) => a.date.localeCompare(b.date)))
  console.log(`${x.id}  ${x.status}  ${x.date}  ${x.city}  ${x.people} people: ${x.what}${x.needs ? "\n  needs: " + x.needs : ""}\n  could ask: ${x.companies.join(", ") || "nobody listed"}${x.asked.length ? "\n  asked: " + x.asked.join(", ") : ""}${x.answered.length ? "\n  answered: " + x.answered.join(", ") : ""}${x.accepted ? "\n  CHOSEN: " + x.accepted : ""}`);
