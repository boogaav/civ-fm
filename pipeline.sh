#!/bin/sh
# Rebuild everything the event categories publish. Research (docs/EVENT_RESEARCH.md)
# comes first and is not part of this script.
#   sh pipeline.sh          build pages, check new sources, publish to the API files
set -e
cd "$(dirname "$0")"
python3 verify_events.py --new || true # fetch sources for subcategories never checked (network)
python3 build_events.py --all          # hubs, event pages, data.json, sitemaps
node api/build_occurrences.mjs         # API projection and change log
python3 build_country.py               # country sections (places.json): hub, months, cities
python3 build_calendars.py             # month and country calendars
node embed/build.mjs                   # embeddable list
node build_guide.mjs                   # category hubs, /events/, llms.txt, sitemap, robots
node --test
