#!/usr/bin/env bash
# What must pass before a change goes live. Rebuilds every page: a page that differs from what its builder makes is a failure.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
index=$(mktemp -u)
state() { cp "$(git rev-parse --git-path index)" "$index"; GIT_INDEX_FILE=$index git add -A; GIT_INDEX_FILE=$index git write-tree; }

for f in app.js map.js radio.js account.js track.js tools/tools.js discover/atlas.js discover/events.js card/card.js future/future.js place/place.js; do node --check "$f"; done
before=$(state)
node api/bake.mjs
node api/build_localities.mjs
node discover/build.mjs
node api/build_occurrences.mjs
python3 build_events.py --all
python3 build_calendars.py
node embed/build.mjs
node build_guide.mjs
after=$(state)
if [ "$before" != "$after" ]; then
  git diff --stat "$before" "$after" | tail -15
  echo "Pages were out of step with their builders. They are rebuilt now: run this again."
  exit 1
fi
node --test
python3 seo_audit.py
echo "all checks passed"
