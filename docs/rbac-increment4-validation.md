# Increment 4 — infrastructure preparation, NOT READY

Branch: codex/nexus-rbac-implementation. Increment 3 snapshot:
`D:/nexus-baselines/rbac-increment3-20261010T175557Z/manifest.json`.
No normative files, staff/store gates, production settings or working databases
changed. No grant API, seeded role, is_admin conversion, deployment or external
request. Existing uncommitted sources were snapshotted rather than restored.

## Assignment/scope lifecycle

Matrix role.assign and role.revoke are Owner-only; role.scope.manage concerns
the Co-owner template, not a general permission to rewrite arbitrary scopes.
The existing 0022 assignment table is an authorization-read boundary, not proof
of authorized issuance. It lacks issuer/approval/manifest provenance and verified
staff assurance evidence. Creation/change/revoke APIs remain absent.

New assignmentPreflight.ts is rejection-only, with tests: self-assignment,
non-Owner issuer, disabled/unknown target, Owner bootstrap, unknown project,
invalid/expired timestamps and client condition flags cannot issue a grant.
Even an otherwise valid Owner intent returns
VERIFIED_LIFECYCLE_PREREQUISITES_UNAVAILABLE. It neither authenticates the actor
nor persists or modifies assignments. No assignment max TTL was invented.
Resource/team/subject scope expansion, self-escalation, re-auth, Owner Charter,
cooling-off/independent approval and audit must all be implemented before a
working lifecycle can exist. Revocation/offboarding must coordinate sessions,
bindings, service grants and alerts; merely setting revoked_at is not that
workflow. Current staff remains fail-closed in HTTP.

## MFA, re-auth and staff agreement

The specification supports WebAuthn/TOTP and requires <=5-minute re-auth for
role/grant management. Existing account-session expiry does not prove either.
No boolean completion fields, fake factor proofs, acceptance API or enrollment
bypass were introduced. Verified factor enrollment/challenge/replay prevention
and session-bound assurance remain NOT_IMPLEMENTED. Owner also needs a verified
Charter/checklist/recovery-check lifecycle and protected bootstrap.

Owner decisions required before agreement/test implementation:
which version/content is authoritative, which 3–5 questions are approved,
what exact pass criteria apply, and when changed policy invalidates prior
acceptance. No scores or answers were invented. staff.agreement.accept is now
BLOCKED_BY_POLICY; this does not assert that acceptance alone enables privileges.

## Audit foundation and its limits

0023_rbac_audit_foundation.sql creates a separate chain with explicit sequence,
previous hash, canonical metadata and current hash. UPDATE/DELETE triggers deny
ordinary writes. appendDenial uses conditional INSERT to fence concurrent
appenders; five unsuccessful attempts fail, not silently drop an event.
Storage errors return a fixed code without provider exception text. Unknown
fields, bodies and extra token properties are rejected by the record schema.

verifyChain checks canonical records, contiguous sequence, previous/hash links
and an optional separately trusted checkpoint. With no checkpoint it returns
UNANCHORED. A checkpoint from the same DB is not an independent witness.
The return VERIFIED_TO_CHECKPOINT does not prove retention beyond that point.

Real local D1 tests cover concurrent append, blocked SQL UPDATE/DELETE, altered
payload, tail truncation and full chain replacement. The latter deliberately
removes triggers in the disposable test DB and recomputes a self-consistent
history: no checkpoint => UNANCHORED; fixture checkpoint held outside that DB =>
failure. This proves the local detection algorithm, not a deployed independent
witness or immutable journal. A DB administrator can drop the triggers.

The helper is **not wired into mandatory staff audit or a new audit API**.
It adds no audit-policy management authority. Existing support audit remains
ordinary D1 transactional business/denial audit. audit.integrity.manage stays
NOT_IMPLEMENTED. Independent witness/storage, ACL separation, audit reader
authorization/auditing, retention/alerts and key lifecycle remain blockers.
Staff-success audit is untested because all staff operations remain disabled.

## Message/ticket version contract

POST messages accepts optional positive integer version. When supplied, its
version/text are part of the idempotency request hash. Matching replay returns
the original result, even after the ticket advances; changing version/text
under the same key conflicts. A new stale request returns VERSION_CONFLICT.
The message INSERT checks owner, open state AND expected version inside the
atomic message/outbox/ticket-update/audit batch. Concurrent losing writes leave
no message or outbox row. Legacy requests without version still use server-read
version CAS and remain compatible, but cannot detect a stale client snapshot.

Close/reopen retain mandatory version and existing state/owner/rate/transactional
checks. Staff Telegram actions remain blocked; they have no safe expected-version
contract. New tests send two distinct replies with one expected version: one
succeeds and one conflicts; matching repeat creates no duplicate or version
increment. Conflicted requests do not create partial rows. Existing parallel
message regression now asserts conflict and retries its failed intents explicitly
instead of assuming all simultaneous writes must succeed.

To require client version globally, coordinate Website/Launcher migration:
retain original idempotency key AND body on an ambiguous network retry;
on a confirmed stale conflict, reread and let the user submit a new intent with
fresh version/key. Do not silently retry ambiguous sends with a new key.
This contract/rollout decision remains a concrete owner review item.

## Permission and endpoint inventory

All 69 normative IDs and 70 route files remain inventoried. Current status:
0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY.
PARTIAL still means User slices only, not all staff/role/workflow cases.
Grant/audit foundations do not count as implemented permissions merely because
helpers exist. Store proposal IDs remain outside the normative catalogue and
blocked. Derived endpoint/permission CSVs changed; normative CSVs did not.

## Exact commands and results

Cwd D:/nexus-work/website_NexusMC:

```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object { $_.Name -notin $taskTestExcluded } | Sort-Object Name | ForEach-Object { $_.FullName })
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=2 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/auditChain.ts db/rbac/assignmentPreflight.ts db/support/service.ts db/support/http.ts tests/rbac-infrastructure.test.mjs tests/rbac-ticket-read.test.mjs tests/support-http.test.mjs
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -I -B tests/support-cloudflare-inventory-preflight.py --selftest
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -I -B tests/test_support_inventory_offline.py
```

Final Node result: 73 tests, 72 PASS, 1 SKIP, zero failures;
24264.7821 ms. TypeScript/ESLint exit 0, no diagnostics.
Python offline selftest PASS; unittest 13 cases, 12 PASS, 1 SKIP.
Python skipped redirect test has no transport implementation; not a network
success claim. Node skip is locale SSR requiring a running Website.

Excluded suites are explicitly unrun:
web-shell needs a running Website; local-migrator invokes Wrangler whose network
behavior was not independently sandboxed; the four Python/Qt bridge suites
require their fixture runtime and successful staff-flow expectations incompatible
with deliberate HTTP staff disabling. No legacy staff e2e PASS is claimed.
Ordinary production build/start was not run: shared configuration can load
production bindings/secret environments; the isolated test bundling is not a
full application build. No external Telegram/Discord/Cloudflare test ran.

Actual components: real bundled Worker/auth/D1 for support, fresh isolated D1
for audit and auth/migration tests; mail/Telegram payloads/provider failures are
fixtures. New infrastructure tests assert zero outbound attempts. Existing
release tests read local metadata and handlers; their names do not mean a
production endpoint was contacted. 0023 ran only on a new local test database;
no application database was migrated.

## Remaining launch blockers

Verified MFA/re-auth and Owner/bootstrap; approved agreement/test content;
authorized role/grant issuance and scope lifecycle; approval/cooling-off and
independent alerts; trusted audit witness/ACL/retention; coordinated client
version migration; service principal/offboarding and remaining route migrations.
These are not bypassed by new tables, flags or hash helpers. Full RBAC NOT READY.
