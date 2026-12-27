# CIV.FM development
Read docs/DEVELOPMENT_TRACKER.md first, then PRD §§25–32 and docs/adr.
Sprint 0 ends at founder review. Require explicit approval before Sprint 1.
Check branch, local changes, open PRs and CI before selecting one unowned task.
Keep one writer per branch. Preserve unrelated work and scheduled snapshots.
Run docs/TEST_PLAN.md, review the diff, commit evidence and push to
develop/civ-platform for PR review. Never force push or publish credentials.
GitHub Pages serves main from root. Treat every tracked file as public.
Require approval for merge, production deployment, destructive data operations,
secrets changes, paid services, payments, public statements or major changes.

## Kaizen
Booga approved on 2026-12-27 that the Kaizen workflow (.github/workflows/kaizen.yml)
merges and publishes its own checked fixes and features to main without separate
approval. This covers that workflow only. Its goal and limits are in .kaizen/, and
only the owner changes them. Everyone else still needs approval as above.
