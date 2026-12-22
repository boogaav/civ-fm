# Security review
The public Worker allows wildcard CORS and caches successful public reads.
Keep private endpoints separate with explicit authorization and no shared
caching. Review error disclosure and malformed path handling before extension.
Treat merchant content as untrusted text, strip active markup, constrain
outbound fetches and prevent retrieved instructions from invoking actions.

Pages publishes the repository root. Keep customer data, credentials, raw
messages and private datasets outside Git. Review tracked Wrangler cache
metadata before future releases. Platform CI uses read-only checkout without
persisted credentials. Schema tests use a private temporary directory and no
TCP listener. No production database, credentials or payments changed.

Require tenant boundary tests, audit redaction, retention policy, revocation
and abuse throttling before authenticated launch. This review covers the
foundation diff and public interfaces only.

## Accounts · 2026-12-23
The Worker checks each Google credential with Google and accepts it only for
this site's client ID and a verified email address. It stores the person's
Google subject, name, email address and saved event IDs in a key-value store,
a random session ID for 30 days and a random calendar-feed key. The session ID
is kept in the browser's local storage. Anyone holding a feed link can read
that calendar's saved events, which the page states. A person can delete the
record, the feed key and the session from the calendar page. No secret, client
secret or user data belongs in the repository.
