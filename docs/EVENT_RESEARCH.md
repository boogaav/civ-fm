# Researching a subcategory of dated events

One researcher fills one file: `<category>/<subcategory>/raw_2027.json`.
Nothing else is written. The build, the source check and the publication
rules are separate steps (see "Pipeline" at the end).

## What to collect

Real events with an edition between 2027-01-01 and 2027-12-31, the ones a
traveller would cross a border for. Aim for 30 to 40, spread across
continents. Fewer, well-sourced records beat a long list.

## Rules

1. Open pages. Never answer from memory. Every record cites the page that
   was read.
2. `date_status` is `confirmed` only when a page from the organiser, the
   governing body or a reputable news outlet states the 2027 dates, and
   `source` is that page.
3. If 2027 dates are not announced, the event may still be listed with
   `date_status: "estimated"`: project the dates from the usual pattern
   (same weekend, same lunar or religious calendar rule) and make `source`
   the page that shows the pattern or the last edition. Say so in `note`.
   Dates fixed by a calendar rule that an authority publishes (Easter,
   lunar new year, a national holiday) count as confirmed when the cited
   page states the 2027 date.
4. Cancelled or paused for 2027: keep it with `status: "cancelled"`.
   Unclear whether it happens at all: `status: "uncertain"`.
5. Never invent prices, attendance, coordinates or links. Leave a field
   null when it is not on a page you read. Coordinates are the venue or the
   city centre, to two or three decimals.
6. Do not get around bot checks, paywalls or logins. Skip the page.
7. `website` is the event's own site. `source` and `website` are https.

## Record

```json
{
  "name": "Rio Carnival",
  "slug": "rio-carnival",
  "city": "Rio de Janeiro",
  "country": "Brazil",
  "iso3": "BRA",
  "lat": -22.91,
  "lng": -43.2,
  "start": "2027-02-05",
  "end": "2027-02-13",
  "date_status": "confirmed",
  "status": "scheduled",
  "genres": ["carnival", "parade", "samba"],
  "capacity": null,
  "founded": 1723,
  "website": "https://…",
  "source": "https://…",
  "note": "One factual sentence a visitor needs, in plain English."
}
```

- `slug`: lowercase letters, digits and hyphens, unique in the file, no year.
- `start` and `end`: local calendar dates, inclusive. A one-day event has
  the same date twice. A series (a racing season, a tour) is one record per
  round, each with its own slug, city and dates.
- `genres`: two to four lowercase tags describing the kind of event.
- `seen` (optional): the day you read the date on a page that shows it only
  with JavaScript, for example "2026-12-29". The check then counts it as found.
- `note`: at most 200 characters. No sales language.

## Before finishing

Run `python3 -c "import json;d=json.load(open('<path>/raw_2027.json'));print(len(d))"`
and check that every record has every field, dates parse, `end >= start`,
slugs are unique and `iso3` is a three-letter code.

Report: how many records, how many confirmed and estimated, which sources
were blocked, and anything doubtful.

## Pipeline

1. Research writes `raw_2027.json` (this document).
2. `python3 build_events.py <category>/<subcategory>` builds the hub, one
   page per event, `data.json` and `sitemap.xml`.
3. `python3 music/festivals/verify.py <category>/<subcategory>` fetches each
   cited page and records whether the date is on it.
4. `node api/build_occurrences.mjs` publishes eligible records to the API.
5. `node build_guide.mjs` refreshes hubs, sitemap and llms.txt.

## Known gaps (2026-12-29)

The list is not complete. To research next, with an official 2027 date where one exists:

- Series: second half of the HYROX season, Transcontinental Race (start town), Race Across America, PWA windsurf, XTERRA, racket sports.
- Gatherings: World Ducati Week, Distinguished Gentleman's Ride, Fleadh Cheoil, magic and puppetry, falconry, cat shows, horse endurance.
- Dance is a selection: community calendars list several hundred more tango, swing, West Coast Swing and kizomba weekends.
- Regions that are thin in most sections: Asia, Africa and Latin America.
- Third-party dates to recheck with the organiser: Ironman and 70.3 races, reenactments, book fairs.
