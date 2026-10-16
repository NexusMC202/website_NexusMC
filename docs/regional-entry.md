# Regional entry: preparation only

`regional-entry.example.json` is the reserved place for the future .ru public
origin and approved upstream. It is public configuration; never place credentials
here. No domain has been selected. Keep both origins null while disabled.

`db/regionalEntry.ts` validates the exact schema and canonical HTTPS origins.
It has no application consumer, network adapter, DNS operation or database access.
Even enabled=true returns CONFIGURED_NOT_ADMITTED and canForward=false.
This is not a proxy or an implemented isolation/security boundary.

Before integration: choose domain/VPS, verify routing independently, implement
authenticated gateway metadata and durable replay protection, preserve Origin/CSRF,
client IP rate limits and registration challenge binding. Never trust arbitrary
forwarded headers, automatically retry mutations, share cookies across .ru/.com,
or use the region as authorization. Preserve current launcher origin restrictions.

Required integration tests: actual ingress plus existing handlers, forged/replayed
envelopes, distinct client IP buckets, challenge continuity, cookie attributes,
credentialed redirects, oversized streams, timeout/lost replies and no secret logs.
Configuration tests alone do not cover any of these runtime properties.

Do not edit live DNS, deploy, publish updater metadata or enable real traffic from
this template. Separate real admission requires the selected infrastructure and
successful staging tests from Russian networks. One authoritative database remains
the first-stage design; there is no replicated regional account database here.
