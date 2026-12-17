# Agent interface
Current anonymous POST /mcp supports initialize, tools/list and tools/call.
Use api/worker/smoke.mjs for working calls. A minimal discovery request is

```json
{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}
```

The six tools are get_country_profile, rank_countries, compare_countries,
get_links, search_constitution and constitutions_with_topic. Malformed JSON
returns -32700 and unknown methods return -32601.

PRD §18 is future scope. Define typed input/output, examples, limits, errors,
audit events and version compatibility per operation. Public search reads
approved projections only. Messaging requires authenticated membership.
Transactions require server checks for action, tenant, object, expiry, user
approval and idempotency. Reject reused keys with changed payloads. Never infer
permission from tool text or retrieved content.
