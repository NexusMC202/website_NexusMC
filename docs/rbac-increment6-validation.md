# NEXUS RBAC Increment 6 — Staff assurance infrastructure

Status: NOT READY. Branch: codex/nexus-rbac-implementation.
Baseline: D:/nexus-baselines/rbac-increment5-20261010T202729Z.
No network, external API, credentials, application startup, push, deployment or working/production database migration. No baseline restoration; existing user edits preserved. Normative v1.6.2 files unchanged.

## Audit before changes

| Mechanism | Confirmed source | Gap / boundary |
|---|---|---|
| Password verification/rehash | db/auth.ts verifyAndUpgradePassword; db/passwordKdf.ts | Actual password verification, not staff MFA or action-bound re-auth evidence |
| Website session creation/read/expiry | app/api/auth/login/route.ts; session/route.ts; db/auth.ts authenticatedUser | sessions have user/expiry/remaining entries; ordinary login does not establish MFA |
| Launcher sessions | app/api/launcher/auth/login/route.ts; logout/route.ts; db/auth.ts authenticatedLauncherUser | Separate hashed-token sessions; new staff infrastructure supports Website sessions only |
| Session revocation | app/api/auth/logout/route.ts; password-reset/confirm/route.ts; app/api/admin/accounts/route.ts | Reset deletes Website, Launcher and game tickets; existing legacy admin reset not migrated by this increment |
| Account status | db/schema.ts users.status; auth helpers | Active status checked server-side; no verified factor registry |
| Role assignments/scopes | 0022; assignmentPreflight.ts; assignmentLifecycle.ts; assignmentRequests.ts | Effective issuance disabled; passive intent only |
| Audit | auditChain.ts; 0023; db/store.ts audit; account_security_events/user_activity | Different existing logs; no independent trusted witness or complete mandatory privileged audit guarantee |
| MFA/re-auth evidence, staff agreements, knowledge and independent approvals | repository search in db/app/drizzle plus Increment 4/5 inventory | No operational trusted mechanism found; new interfaces default closed |

Search covered source and SQL for MFA/WebAuthn/TOTP/re-auth/agreement/knowledge/approver and session invalidation. Existing legacy UI/roles and email verification are not MFA evidence. db/schema.ts describes existing ORM tables; RBAC uses explicit D1 SQL migrations and prepared statements. No parallel existing staff assurance schema was found. No UI or new HTTP endpoints added.

## Implemented safe foundation

- db/rbac/staffAssurance.ts: strict action/project/role/subject/scope/policy/request-hash context; actual current D1 Website session/account and passive-request checks; factor adapter contract carrying mechanism, subject, session, context, timestamp, expiry and revocation. No production adapter exists. Freshness defaults null (deny). Re-auth is capped at 300000ms, grounded in specification v1.6.2 line 71; no independent MFA lifetime selected.
- staffReadiness produces allowed:false even with individually valid fixture evidence. Concrete diagnostics separate missing factors, version ambiguity, agreement absence, unavailable knowledge qualification, approver authority, independent audit and activation. Unknown dependencies/provider errors are sanitized and deny. Ordinary session/admin flags/headers cannot substitute for proof.
- db/rbac/staffRecords.ts: authenticated subject-bound versioned acceptance; content/published/effective status checks; context hash; deterministic acceptance receipt and concurrent duplicate handling. Version content identity updates rejected. Withdrawal/new applicable version invalidates old applicability. Multiple published applicable versions are ambiguous and deny, rather than assuming newest.
- Server-only question adapter and exact-answer validation. Only correct/question counts retained, no submitted answers or key returned. Result is CHECKED_NOT_QUALIFIED; no approved threshold/retry policy inferred. Default provider absent. Fixture question is an engineering scorer example, not an approved 3–5 question staff exam.
- Internal passive approval nomination bound to assignment request hash. Initiator and target cannot approve themselves; designated approver must be an active account. Nomination is not a verified approver authorization. Decisions check live actor/session, designated identity, expected version and current request hash/status/expiry, then DENY because authority is unimplemented. No APPROVED state or effective approval writer exists; no guessed role mapping or approval count.
- Acceptance/attempt writes conditionally recheck session/account, live request hash and publication at SQL write time. Audit outage blocks records. Approval intent/event creation uses a D1 batch and unique event/version; replay conflicts deny. No executable approval transition exists, so a successful decision CAS cannot be claimed.

Four states remain distinct: evidence of an individual check; role qualification; assignment-specific approval; effective active assignment. The last three do not follow automatically from records in this migration. assignmentPreflight/assignmentRequests/evaluator and all staff/store HTTP gates unchanged.

## Migration and storage

0025_rbac_staff_assurance.sql adds documents, acceptances, attempts, passive approval intents/events with account/document/request foreign keys, lookup indexes and ordinary SQL history rejection triggers. It contains no normative documents, keys, factor secrets or active grants. Only fresh in-memory Miniflare fixture D1 received 0022–0025; no working database migrated. Existing tables/data are untouched.

There is no operational publication interface, factor enrollment/revocation writer, approval authority executor, expiry scheduler or attempt-limit policy. Factor expiry/revocation is adapter-validated, not a made-up persisted proof. Direct DB-administrator tampering remains outside trigger protection; hash chains are not absolute immutability. Denial-attempt audit precedes subsequent record writes: audit may remain if a record write fails; cross-table audit+record atomicity is not claimed. Invalid early requests do not all append an audit record. Mandatory privileged audit remains blocked along with privileges.

## Actual tests and commands

All commands ran in D:/nexus-work/website_NexusMC using existing installed dependencies.
Initial focused:
```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-staff-assurance.test.mjs tests/rbac-assignment-lifecycle.test.mjs tests/rbac-infrastructure.test.mjs tests/rbac-foundation.test.mjs tests/rbac-ticket-read.test.mjs
```
12 PASS, zero fail/skip, 4332.2563ms.

Intermediate wide suite: 75 PASS, 1 FAIL, 1 SKIP. Stale re-auth fixture at 300001ms was too close to a clock captured before SQL work. Corrected to an unequivocal 400000ms age; no authorization requirement relaxed. Focused rerun: 2 PASS, 4660.4176ms. Then added SQL write-time session/request checks and tested session expiration inside the question adapter.

Final wide suite:
```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded}|Sort-Object Name|ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=2 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/staffAssurance.ts db/rbac/staffRecords.ts tests/rbac-staff-assurance.test.mjs
```
77 tests: 76 PASS, 1 SKIP, zero failures; 29000.5196ms. TypeScript and changed-source ESLint exit 0 without diagnostics. Final code had no further changes after these checks.

New tests execute actual services against isolated D1: foreign-key check/indexes, absent/revoked/stale/context-mismatched factors, default freshness deny, subject/project/policy tampering, draft/withdrawn/replaced/ambiguous agreements, forged answers and provider error sanitization, server-only scoring/no qualification, self approval, nomination replay/race, version conflict, stale request content, session invalidation mid-check, explicit deny, absent migration, audit outage and dependency failures. Effective assignment count stays zero, new test outbound counter is zero. Existing tests exercise actual auth/support boundaries and legacy header/admin/store bypass protection. Pure fixture evidence checks are not a real MFA enrollment or delivery test.

Unrun: locale SSR needs running Website; web-shell needs running Website; local-migrator invokes Wrangler whose external behavior is not independently sandboxed; four Python/Qt bridge suites require their runtimes and staff-success assumptions incompatible with closed staff routes. Python offline preflight unchanged and not rerun. Production build may load production bindings/secrets and was deliberately not run. No browser, Launcher GUI, Telegram, Discord or external identity provider test is claimed. Existing local mail/transport test responses are fixtures.

## Inventory and blockers

69 permissions: 0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY. Derived evidence updated for staff.agreement.accept and role lifecycle, without claiming a helper implements permission. 70 endpoint inventory rows unchanged and rechecked: no endpoint added, opened or migrated. Staff/admin/store remain as closed or legacy boundaries previously documented; this is not a claim that every legacy admin route is already RBAC-protected.

Owner/infrastructure decisions still required:
1. Trusted MFA and action-bound re-auth adapter, factor enrollment/revocation and assurance retention; separate Launcher session integration.
2. Owner Charter/bootstrap/checklist/recovery evidence, not ordinary staff self-acceptance.
3. Approved agreement content/version/publication authority; approved 3–5 questions, scoring, retries/waiting/renewal. No invented agreement accepted operationally.
4. Exact independent approver authority/types, separation of executor, count/cooling-off and approval TTL; decision transitions remain rejection-only.
5. Independent audit witness/checkpoint provenance/freshness, access control/retention and mandatory privilege-event atomicity.
6. Coordinated offboarding/session/binding/queue invalidation and remaining endpoint migration.

Artifacts in baseline directory: increment6-delta.patch and increment6-files.json. Full RBAC NOT READY; grant/revoke API and staff activation remain closed.
