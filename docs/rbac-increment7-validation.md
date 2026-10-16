# NEXUS RBAC Increment 7 — Revocation, offboarding and audit trust

Status: NOT READY. Branch codex/nexus-rbac-implementation.
Baseline D:/nexus-baselines/rbac-increment6-20261010T203639Z. Existing user modifications preserved; no restore, commit, push/deploy, external request or production/deployed migration. No secrets read. Policy v1.6.2 unchanged.

## Existing mechanisms and limits

Reviewed Increment 4–6 reports, assignment lifecycle/requests/preflight, assurance, auditChain, 0022–0025 and existing support schema/service. Website sessions use actual D1 session/account reads (db/auth.ts, auth/session and logout); Launcher uses hashed launcher_sessions; password reset atomically deletes sessions/launcher_sessions/game_login_tickets. users.status='active' is required by current auth helpers. Admin reset is legacy authorization, not a migrated staff permission.
0022 assignments have revoked_at/expires_at, no suspended state or assignment version. Staff grants are nexus_support_staff; support message/topic bindings are ticket-level, not staff-owned. Outbox has fenced leases/dispatching/uncertain delivery; deleting a user's topic/message binding would corrupt unrelated routing. Service credentials are configuration-level and have no per-user principal registry in this implementation. No operational factor provider exists. Acceptance/attempt records are history, not effective qualifications. No permission cache was introduced by RBAC helpers; stale principals and in-flight authorization remain explicit concerns.

## New internal coordination

revocation.ts prepares stable replay-bound requests with subject/project/assignment/initiator/reason, timestamps, version and event/dependency records. Unknown assignment role, self requests and wrong assignment/project deny. Any Owner or Co-owner assignment blocks this ordinary workflow conservatively, including expired/revoked records; approved critical-account procedure is absent.
Execution requires a server-only OffboardingAuthority adapter; default null denies. No adapter registered in application code, no HTTP grant/revoke endpoint, no scheduler, no staff activation. Adapter must establish actual policy/current issuer/MFA/approval/independent audit; fixture true is only a local testing seam, not implemented authorization.

Execution semantics are ACCOUNT-WIDE OFFBOARDING, despite selecting a precise assignment as the request anchor: it blocks users.status, revokes every local assignment, removes Website/Launcher/game credentials and support staff grant, rejects pending assignment/approval intents and appends their transition history. It does NOT implement an operational selective one-assignment revoke. Owner must approve account-wide/multi-project scope before a real authorizer can enable execution. No ownership transfer or legacy admin-to-role conversion occurs.

One D1 batch fences the CAS transition and every local mutation with an execution token. Losing concurrent executors cannot repeat destructive statements. Mandatory local revocation receipt/history is in the same batch: failure rolls everything back. Replay returns LOCAL_BLOCKED_EXTERNAL_UNCONFIRMED, not COMPLETE. DB outage/missing required tables throws a sanitized failure; production success is never inferred from a missing adapter. Authority failure does not mutate access state. Invalid requests are not all audited.

| Dependency | Discovery/revocation/confirmation | Timeout/retry/partial-failure boundary |
|---|---|---|
| Local account and assignments | actual D1 account/role rows; blocked status and revoked_at; atomic receipt | CAS/token; idempotent replay; all local statements roll back on failure |
| Website/Launcher/game sessions | user_id lookup/deletion in D1; local fixture asserts zero rows | New auth reads reject blocked user; already-started legacy operations may race, not globally atomic |
| Support staff Telegram identity | nexus_support_staff user_id row deleted | Actual Bot API/polling identity revocation not confirmed; topic bindings preserved |
| Pending assignment/approval requests | subject/initiator/approver predicates; REJECTED/version/history | Atomic local invalidation; no transfer to another staff member |
| MFA/re-auth | live session/account invalidation rejects reuse; independent provider absent | FACTOR_PROVIDER BLOCKED; no fake provider success |
| Agreements/knowledge | historical records preserved; live blocked subject cannot qualify | No operational qualification existed; provider retention/cleanup unresolved |
| Service principals | no implemented per-user registry/rotation adapter | SERVICE_PRINCIPAL BLOCKED; configuration secrets untouched |
| External bindings | ticket bindings are not user grants; no external adapter | EXTERNAL_BINDINGS BLOCKED; no remote request |
| Queues | support outbox is ticket-level and transport-fenced, not staff-owned tasks | QUEUES BLOCKED; no blind cancellation/retry of dispatching/uncertain items |
| Responsibility transfer | no approved target/authority rules | RESPONSIBILITY_TRANSFER BLOCKED; no automatic scope/ownership transfer |

Five dependency states are durably BLOCKED. There is no confirmation/completion writer or automatic retry runner; future authenticated adapters/outbox decisions remain required. This avoids pretending an interface confirms external revocation. Restoration of a blocked account could revive unchanged legacy is_admin flags; no unblock/restore API was introduced, and such restoration needs approved policy.

## Audit adversarial review

Existing auditChain canonicalizes fixed non-sensitive fields as an exact array, hashes sequence/previous hash/record, verifies genesis/order/contiguity/hash, conditionally fences append and rejects SQL update/delete. Existing integration tests exercise concurrent append, gaps/duplicates/tampering/truncation, checkpoint mismatch and administrator replacement after dropping triggers. verifyCompleteChain rejects a checkpoint covering only a prefix. Existing Checkpoint alone has no provenance/freshness; it remains unsuitable as a standalone trust decision.

auditWitness.ts adds chain ID, sequence/hash, created time, monotonic version, issuer/proof and an independent authenticated provider contract. Missing provider/freshness => UNANCHORED. Wrong/extra fields, chain identity, stale/future timestamp, invalid signature verification, corrupted chain/tail and rejected high-water advance fail closed. Provider must authenticate proof against a separately configured root and atomically persist anti-rollback state outside this D1, rejecting lower version/sequence/time and same-version equivocation. No production provider/key/trust root created. Runtime cannot independently prove that an injected provider meets its contract.

Tests use conspicuously unsigned fixture-only proof and shared in-memory high-water. Reconstructed provider facade is tested with retained memory; a real process restart/independent durable witness/DB restoration remains BLOCKED. This detects some corruption, not proof of universal absence of corruption. DB administrator can replace tables/triggers or rewrite history; authenticated external checkpoint may detect anchored changes, but default witness absent means no trust claim. Current auditChain is DENY-only; local successful offboarding receipt is a transactional event, not an independently witnessed hash-chain success record. The authorizer must stay absent until mandatory privileged audit integration is actually implemented. No absolute immutability or cross-service atomicity claimed.

## Effective authorization and endpoint review boundary

Existing ticketRead re-queries account/assignments/explicit deny on each check; new test rejects a cached still-future principal after account blocking. Expired/revoked assignments cannot grant staff permissions; suspended lifecycle remains non-operational and all staff roles already deny in evaluator. Auth helper live account/session checks prevent new blocked account authentication. Not all 70 routes have database write fences against an already-authorized in-flight request. Legacy is_admin/service-key paths and community/Python/Discord consumers have not all been migrated. Existing 70-endpoint/legacy inventory remains the source of those open boundaries; no claim all legacy routes are protected. No public route/helper changed or endpoint opened.

Derived inventory: 69 permissions remain 0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY. Evidence updated for revoke/offboard/session suspension/audit integrity, not promoted because internal helpers exist. Endpoint inventory remains 70 rows and unchanged operationally.

## Migration / validation

0026 adds passive revocation requests/events/dependencies, foreign keys/index and normal history rejection triggers. Only fresh in-memory Miniflare test D1 received 0022–0026; no working database migrated. No old data conversion or effective grants seeded in application; assignments in tests are local fixtures.

Commands in D:/nexus-work/website_NexusMC:
```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-revocation.test.mjs tests/rbac-infrastructure.test.mjs
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded}|Sort-Object Name|ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=2 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/revocation.ts db/rbac/auditWitness.ts tests/rbac-revocation.test.mjs
```
Focused audit/coordinator 4 PASS, 2254.6063ms. Wide 79 tests, 78 PASS/1 SKIP/0 FAIL, 31873.18ms. After adding only critical-account/authorizer failure and witness equivocation/restart-facade assertions: final focused 2 PASS, 2273.4608ms; ESLint exit 0. TypeScript exit 0. Production code was unchanged after wide/static checks; final changes only strengthened tests.

Real local D1 proves rollback on event failure, version/token races, replay, account/credential/grant invalidation and pending-request history; actual ticket permission helper rejects stale principal. Default authority never executes. New tests make no external calls; fixture outbound counter zero. Witness authentication and persistence are fixture contracts, not real cryptography or external service evidence. Existing auth/support/legacy bypass regression suites ran.

Unrun: locale SSR/web-shell require running Website; local-migrator invokes Wrangler with external behavior not independently sandboxed; four Python/Qt bridge suites require runtimes and enabled staff assumptions incompatible with deliberate HTTP denial. Python offline preflight unchanged and unrun. No production build/start, browser/Launcher GUI, external Telegram/Discord, remote factor/principal/queue test, actual external witness, crash recovery/durable checkpoint test or deployment. Missing-schema/offline DB failures are structurally sanitized; new coordinator test specifically injects mandatory event and authorizer failures, not every missing-table permutation.

## Remaining decisions / admission conditions

Approved authority for account-wide cross-project offboarding versus selective assignment revoke; critical Owner/Co-owner recovery/transfer; verified MFA/approvals; actual independently witnessed mandatory success audit; durable witness trust root/freshness/high-water persistence; service principal/external factor/queue adapters and authenticated receipts/retry policy; legacy endpoint and in-flight write fencing; safe account restoration; responsibility reassignment rules. All external dependencies remain BLOCKED; no production-ready claim. Staff access and grant/revoke API remain closed.

Artifacts: increment7-delta.patch and increment7-files.json in baseline directory. NOT READY.
