# What Kaizen works towards on civ.fm

**Goal:** a visitor finds a useful answer about a place, on a phone, without errors.

**Who:** travellers, people thinking of moving abroad, and people choosing an event to go to.

**Turns rotate: FIX, FEATURE, GROWTH, then FIX again.** This replaces steps 2 and 3 of the usual order. The owner's issues and anything that is really broken (an error, a page or button that does not work) still come first, whatever the rotation says.
- Start `learning` with the kind of this turn: `FIX:`, `FEATURE:` or `GROWTH:`. An owner's issue or something broken counts as FIX. To choose, read the kind of the last turn that shipped in `LEARNINGS.md` and do the next one. If no turn has a kind yet, do FEATURE.
- FIX: something that slows down or confuses a visitor. Fix every case of the same problem in one turn, not one page at a time.
- FEATURE: something a visitor can do or find out that they could not before. Not a style, size or speed change.
- GROWTH: help new people find civ.fm, or make a visitor want to share it or come back. For example a page that answers a real search question from facts already in this repository, a clearer title, description or preview image, links between related pages, a share button, or a first screen that says what the page is for.
- GROWTH never means near-copies of a page, stuffed keywords, pop-ups, made-up numbers, reviews or urgency, or contacting anyone.
- If the kind that is due has nothing worth a visitor's time, do the next kind and say so in `learning`. Rest only if none has.

**Free to change:** page layout, speed, accessibility, search engine pages, broken links, and features of the globe, event, country, passport and planning pages.

**Off limits:**
- Facts: visas, taxes, laws, routes abroad, event dates, safety advice, and anything else a visitor could rely on. A wrong-looking fact is a note for the owner (`ask_owner`), never an edit.
- Sign-in, the personal calendar, feedback and the privacy page.
- Analytics and anything that collects or sends visitor data.
- The API Workers: they are deployed separately, so a change here would not go live.
- The Projects page stays hidden.

**House style:** light, minimal, black and white with one accent colour. Short plain sentences. Every new globe channel or section gets an entry in `explain.js`. Every new floating panel gets a hide button.

**How pages are made:** almost every HTML page is written by a builder: `build_guide.mjs` and `build_tools.mjs` (guide, tools, countries, hubs), `build_events.py` (events), `build_calendars.py` (calendars), `discover/build.mjs`, `embed/build.mjs`. Change the builder and run `.kaizen/check.sh`, which rebuilds everything.
