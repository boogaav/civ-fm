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
