#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
scratch=$(mktemp -d /tmp/civ-db.XXXXXXXX)
trap 'pg_ctl -D "$scratch/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$scratch"' EXIT
initdb -D "$scratch/data" -U civ --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
pg_ctl -D "$scratch/data" -l "$scratch/log" -o "-k $scratch -h ''" -w start >/dev/null || { cat "$scratch/log"; exit 1; }
psql -X -h "$scratch" -U civ -d postgres -v ON_ERROR_STOP=1 -f tests/schema.sql
