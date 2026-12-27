# What Kaizen works towards on civ.fm

**Goal:** a visitor finds a useful answer about a place, on a phone, without errors.

**Who:** travellers, people thinking of moving abroad, and people choosing an event to go to.

**Free to change:** page layout, speed, accessibility, search engine pages, broken links, and features of the globe, event, country, passport and planning pages.

**Off limits:**
- Facts: visas, taxes, laws, routes abroad, event dates, safety advice, and anything else a visitor could rely on. A wrong-looking fact is a note for the owner (`ask_owner`), never an edit.
- Sign-in, the personal calendar, feedback and the privacy page.
- Analytics and anything that collects or sends visitor data.
- The API Workers: they are deployed separately, so a change here would not go live.
- The Projects page stays hidden.

**House style:** light, minimal, black and white with one accent colour. Short plain sentences. Every new globe channel or section gets an entry in `explain.js`. Every new floating panel gets a hide button.

**How pages are made:** almost every HTML page is written by a builder: `build_guide.mjs` and `build_tools.mjs` (guide, tools, countries, hubs), `build_events.py` (events), `build_calendars.py` (calendars), `discover/build.mjs`, `embed/build.mjs`. Change the builder and run `.kaizen/check.sh`, which rebuilds everything.
