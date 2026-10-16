# RBAC Increment 5 — local lifecycle foundation

Status: NOT READY. Branch: codex/nexus-rbac-implementation.
Baseline: D:/nexus-baselines/rbac-increment4-20261010T182839Z.
No network, credentials, push, deployment or application startup used. Normative documents unchanged. User changes preserved; no baseline restored.

## Before / after and integration boundary
Existing 0022 effective assignment/deny tables and current session/ownership helpers remain in place. Existing assignmentPreflight remains rejection-only. Search of db/app/drizzle found no verified staff MFA/re-auth, agreement/knowledge evidence or independent approvals suitable for activating assignments.
Added typed lifecycle and exact project/subject/resource validation, plus an internal passive request repository. It validates actual fresh D1 sessions and active target accounts, denies self-assignment and explicit deny, and checks an unexpired/unrevoked Owner candidate record before saving passive intent. Such a row is NOT proof of Owner assurance or permission to activate a role. No request record is consumed by grant evaluation. No endpoint added or opened; no effective assignment, staff binding, session or user is changed by this repository.

Engineering graph: PENDING -> ACTIVE/REJECTED/EXPIRED; ACTIVE -> SUSPENDED/REVOKED/EXPIRED; SUSPENDED -> ACTIVE/REVOKED/EXPIRED; terminal REVOKED/EXPIRED/REJECTED have no successors. ACTIVE arrows describe future state modelling, not executable authorization. Persistence supports only PENDING -> REJECTED/EXPIRED. Expiry requires the deadline to have passed; transitions use version CAS. Unknown stored states fail closed. Arbitrary client MFA/approval fields are rejected. No normative TTL or approval threshold invented.

0024 adds request and request-event tables, account foreign keys, unique request/version events and update/delete rejection triggers for history. Applied only to new disposable in-memory Miniflare D1 fixtures, alongside 0022/0023; no working or deployed database migrated. Existing assignments were not duplicated or migrated from is_admin. Repository and event writes share a D1 batch: event failure rolls back request writes. Idempotent replay and concurrent conflicting transitions were exercised. Triggers are not an immutable-history guarantee against a DB administrator.

## Audit semantics and limitations
verifyCompleteChain requires a checkpoint covering the whole supplied chain; no checkpoint or a prefix checkpoint is rejected. Caller must independently establish checkpoint provenance and freshness. No trusted external witness was implemented. Existing tests exercise altered records, gaps, truncation, concurrent append, SQL triggers and administrator replacement after dropping triggers. Hash chains and triggers alone cannot prove immutability.
Mandatory denial-attempt audit happens before the request batch: audit failure prevents request persistence. A denial attempt may remain when the later request/event batch rolls back; it is not grant approval and no cross-batch atomicity is claimed. Early invalid attempts do not all append audit records. Success/denial auditing for privileged activation is still unimplemented because activation stays closed.

## Actual validation
Initial focused command:
`node --test tests/rbac-assignment-lifecycle.test.mjs tests/rbac-infrastructure.test.mjs tests/rbac-ticket-read.test.mjs tests/rbac-foundation.test.mjs tests/support-http.test.mjs tests/support-integration.test.mjs tests/account-flow.test.mjs`
13 PASS, zero failures/skips, 14400.144 ms.

Wide PowerShell command (Node executable C:/Program Files/nodejs/node.exe):
```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded}|Sort-Object Name|ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=2 @taskTestFiles
```
75 tests: 74 PASS, 1 SKIP (locale SSR needs running Website), zero failures; 22997.5407 ms. Real local Worker/auth/D1 logic is exercised; mail/provider responses and bridge transport are fixtures, not external service evidence.

After final persisted-state validation edit:
```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-assignment-lifecycle.test.mjs tests/rbac-infrastructure.test.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/assignmentLifecycle.ts db/rbac/assignmentRequests.ts db/rbac/auditChain.ts tests/rbac-assignment-lifecycle.test.mjs tests/rbac-infrastructure.test.mjs
```
4 PASS, zero failures/skips; 1827.7267 ms. TypeScript and changed-source ESLint exit 0, no diagnostics. Wide suite preceded only the final stored-status validation; focused tests and static checks ran afterwards.

New D1 tests assert zero outbound attempts, no target effective assignment, authentic session lookup, revoked/expired issuer rejection, replay, forged assurance rejection, CAS races, event rollback, audit outage and missing request migration. Pure tests cover exact scope, unknown role/permission/state, self-assignment, session expiry and explicit deny. They do not prove actual MFA/approval validation, operational revoke/offboarding, or real concurrent active grants: these paths do not exist and remain blocked.

Unrun: web-shell requires running Website; local-migrator invokes Wrangler with network behavior not independently sandboxed; four Python/Qt bridge suites require runtime and successful staff HTTP assumptions incompatible with closed staff access. Production build may load production bindings/secrets and was not run. No real Telegram/Discord, browser, Launcher or production test is claimed. Python preflight files unchanged and not rerun in this increment.

## Permission / endpoint inventory
Derived permission CSV updated without changing normative policy: 69 permissions, 0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY. role.assign/revoke/scope.manage remain NOT_IMPLEMENTED operationally. Existing 70-endpoint inventory unchanged: no endpoint implementation changed; foundation is not an authorization grant. Staff/store gates and legacy boundaries retained.

## Owner decisions and remaining blockers
Verified Owner bootstrap and MFA/re-auth evidence; approved agreement and knowledge content/version/scoring; independently verified approvals and cooling-off; precise permitted scope/delegation transitions; operational revocation effects on sessions, bindings and queued jobs; audit witness provenance/freshness, ACL/retention and mandatory privileged audit atomicity. These require approved policy and/or missing infrastructure. No client booleans, legacy admin flag or environment switch substitutes for them.

Artifacts: increment5-delta.patch and increment5-files.json in the baseline directory. No git commit, push or rollout performed. This foundation is reviewable locally; full RBAC remains NOT READY.
