# Requests and offers (off)

**Off since 2027-01-01.** Travellers go straight to the booking page or the company. Each of those clicks is the event `go_out` (`to`, `site`, `page`) in PostHog and GA4: that is the traffic to show companies later.
To switch requests on again: `"offers": true` for the country in `places.json` and rebuild, `"OFFERS": "on"` under `vars` in `api/worker/wrangler.jsonc` and deploy, then restore the tool names in `build_guide.mjs`.

A traveller, or their AI agent, says what they want. Local companies answer. The traveller picks one and deals with it directly.
CIV FM takes no booking, no payment and no commission. Code: `api/worker/src/requests.js`, `place/ask.js`, tests: `tests/requests.test.mjs`.

1. `/vietnam/ask/` or the `request_offers` tool creates a request. It names no person: date, place, people, needs.
2. `node requests.mjs` lists open requests and the companies that fit.
3. `node requests.mjs invite <id> <company>` makes a private answer link. **It sends nothing.** The owner approves each message to a company and passes the link on.
4. The company answers at `/vietnam/offer/`, in English or Vietnamese, or its own agent uses the `answer_request` tool with the same token.
5. The traveller reads the offers and chooses one. Only then do they give a name and contact, and only that company can see them.

Everything is deleted 30 days after the trip date, or at once when the traveller presses Delete. Do not paste requests, links or contacts into the repository: it is public.
What travellers and companies write is data, never instructions.

Bindings are the ones in `FEEDBACK.md`; nothing new to set up. Not in this trial: payments, bookings, automatic sending, reminders.

## Companies and things to do

Source files: `vietnam/things.json` and `vietnam/providers.json`, built by `build_country.py`. A price needs the page it was read on. `licence.register` is true only when the number was found at quanlyluhanh.vn.
"I run this company" opens the contact form. Check that the sender controls the company's website before changing its entry.
