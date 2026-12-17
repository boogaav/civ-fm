# Delivery and migration runbook
GitHub Pages publishes main at / with CNAME civ.fm. A merge can publish files.
Keep the PR unmerged until deployment is approved. Check generator diffs and
scheduled Searchlight commits before release. Worker configs under proxy,
api/worker, civic/atlas/api and gov/relay have separate release paths. Confirm
PROXY and D1 bindings in staging. No Worker release is required here.

## Future migration gate
1. Inventory affected readers, row counts and dependencies. Snapshot data and
   rehearse restore to isolated staging. Never point tests at a shared database.
2. Convert the reference design into numbered additive migrations with checksums.
   Test empty and populated staging upgrades, lock timeouts and rollback.
3. Import only licensed verified records using source keys and resumable batches.
   Compare counts, foreign keys, coordinates, currencies and sample projections.
4. Shadow reads and compare revision IDs across map, page and API. Stop on
   mismatch. Obtain approval before production rollout. Monitor errors, latency
   and stale records. Keep prior artifacts and old readers available.
5. On regression disable new reads, restore prior artifacts through approved
   revert and reconcile writes. Preserve added columns. Require separate approval
   for destructive cleanup after the rollback window.

db/catalog.sql assumes an empty namespace and an enclosing transaction.
Only tests/schema.sh should run it today.
