# NEXUS RBAC Increment 8 — Legacy containment and write fencing

Status: NOT READY; safe containment slice implemented, full migration/audit remains incomplete. Branch codex/nexus-rbac-implementation. Baseline D:/nexus-baselines/rbac-increment7-20261010T204327Z. User edits preserved; no restore/commit/push/deploy/external requests/production migrations or secret reads. Normative files unchanged. No real Increment7 authorizer enabled.

## Inventory and evidence boundary

Recount: 70 actual app/api route files, 92 exported method handlers plus 11 Worker Figura/image entries = 103 inventory rows. Corrected previous /app/api labels to real /api routes and split methods. Source and direct-delegate extraction covers authentication markers, gates, SQL tables, scope/ownership, mutations/external side effects, rate/CSRF markers, audit, concurrency and tests. It is source inventory, not proof that every listed route was dynamically verified or completely migrated. Each unverified row explicitly remains SOURCE_INVENTORIED_NOT_FULLY_MIGRATED. 60 source legacy markers include UI/schema fields and helpers; occurrence alone is not proof of an exploitable bypass. Tables extracted from shared modules may include shared infrastructure; marker absence/presence is not a semantic proof.

## Confirmed findings and fixes

| Path / decision | Before | After / evidence |
|---|---|---|
| admin/accounts GET/PATCH | isAdmin alone allowed PII list/password reset, separate audit/write | unconditional 403 before auth/DB/business actions; actual handler test |
| admin/launcher-builds GET/PATCH | isAdmin allowed configuration read/mutation | unconditional 403; actual handler test |
| db/controlPlane.ts principal/requireCapability | is_admin inferred ADMIN; legacy reviewer/publisher/admin capabilities | flag no longer adds ADMIN; only existing explicit CREATOR user capabilities retained; review/decision/publication always deny, including forged capability object; real helper test |
| db/nicknameAccess.ts | is_admin bypassed own nickname entitlement | actual entitlement required; existing granted user test passes, legacy flag test denies |
| Website/Launcher login | account status snapshot before session insert | INSERT SELECT rechecks active account; no session issued if offboarding wins; existing real auth/D1 registration/login/session regression passes |
| profile/setup POST | nickname CAS lacked current session/status at write | active account and exact live Website session inside UPDATE; cached principal/block interleaving test leaves empty nick, no whitelist action |
| launcher/game-ticket POST | stale authenticated principal could insert after session revoke | exact token hash, active account, current nick/session expiry in fenced D1 delete/insert batch; rejection doesn't mint a credential |
| minecraft/game-ticket/verify POST | ticket + Launcher session could validate a blocked user | active user required; real D1 verification test |
| Worker Figura mint/read | bridge key minted arbitrary/unregistered UUID; Figura token checked only own expiry | mint requires matching active account UUID; session reads join active account UUID; actual Worker handler tested with local D1 and fixture key |

Admin code replaced by explicit denial, not a fake permission grant; store policy gate unchanged. The disabled PII/reset/build operations require proper permission classification, verified lifecycle/MFA/scope and mandatory audit before enabling. Control-plane review/tech/publish handlers reach the denied capability boundary before privileged writes/R2/PII. Explicit CREATOR permissions remain legacy user workflow, not a claim of normative RBAC migration. No existing is_admin flags or ranks converted into assignments.

## Security and race limits

Fresh sessions are actual server identity; client role/user/header cannot open contained staff gates. Tests intentionally inject a cached authenticated snapshot to place D1 account/session changes between initial auth and write, then execute real route SQL. Normal actual auth is separately exercised by account-flow. Profile setup and ticket creation deny stale snapshot writes; account-status fencing also protects credential creation after offboarding. Wrong resource/project/unknown permission/explicit deny/missing migrations and audit outages remain covered by existing evaluator/support/lifecycle suites. New tests do not demonstrate every such condition on every legacy route.

Not globally atomic: external whitelist/R2/payment/provider actions can race after local checks. Figura R2 writes and background cleanup are not transactionally bound to account status, even though new requests read current status. Figura service key remains a configured bridge identity, not a per-staff RBAC principal; no remote key revoked. Existing tokens remain stored and could become usable if an account is manually restored active. No restore/unblock endpoint added; approved restoration must invalidate all dependent credentials and legacy flags/roles, not simply change status. Website/Launcher session write guards are status checks, not password-reset hash-CAS proof; a full concurrent password reset/login contract remains open.

Ordinary nickname rename still has external-before-local whitelist coordination; entitlement and identity snapshot race requires a dedicated durable workflow/fence. Other profile cosmetics/skin/R2 and store checkout writes, payment event processing and creator upload/finalize paths retain legacy concurrency windows. Payment webhook checks configured HMAC and amount/currency/order; replay lookup/event/process are separate steps and no new financial RBAC policy or globally atomic recovery guarantee is inferred. Existing purchased-entitlement user operations were preserved.

## Consumers and unknowns

Website: live cookie session/account; Launcher: hashed token/live account; game tickets: active nick/account + live Launcher session; Figura: separate token plus active UUID join; support: account identity or server bridge credential by handler path, staff actions remain deliberately denied. These systems are not interchangeable credentials. No new permission cache added; already-authorized in-flight operations outside the changed SQL remain unresolved.
D:/nexus-work/app bridge_client.py/account_security.py/access_control.py and launcher/Java bridge sources were discovered locally; restricted symbol-only source scan avoids config/credentials. No Python/Discord runtime started or external API contacted. These components were not fully semantically audited or changed, so remote staff/principal revocation remains BLOCKED/unknown. No claim Website database status revokes their credentials automatically.

## Checks

Commands in D:/nexus-work/website_NexusMC:
```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-legacy-containment.test.mjs tests/account-flow.test.mjs tests/nickname-access.test.mjs
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded}|Sort-Object Name|ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=2 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/legacyContainment.ts db/controlPlane.ts db/nicknameAccess.ts app/api/admin/accounts/route.ts app/api/admin/launcher-builds/route.ts app/api/profile/setup/route.ts app/api/launcher/game-ticket/route.ts app/api/minecraft/game-ticket/verify/route.ts app/api/auth/login/route.ts app/api/launcher/auth/login/route.ts worker/index.ts tests/rbac-legacy-containment.test.mjs tests/nickname-access.test.mjs
```
Initial focused 7 PASS, 16323.5533ms. Initial broad 81 tests: 80 PASS/1 SKIP, 39803.5612ms. Figura fixture initially used wrong Bearer header; corrected to existing token header, no auth condition relaxed. Final focused (containment/auth) 4 PASS, 15379.2037ms. Final broad 82 tests: 81 PASS/1 SKIP/0 FAIL, 33942.8225ms. Final TypeScript exit 0. Final changed-source ESLint exit 0 after existing Worker let->const cleanup. Earlier temporary unreachable old admin code caused TypeScript errors; final routes contain explicit denial only and pass.

Real components: isolated D1, actual route/Worker SQL and control-plane capability helper; account-flow exercises actual auth routes. Dependencies such as vinext app dispatch, auth timing hook/limiter and external Minecraft adapter are explicit local fixtures. New Figura fixture key/token exists only locally in test memory and is never printed or loaded from saved credentials. No fixture represents real external provider proof. Full suite includes existing support ownership/deny/version/replay and staff/store refusal regression.

Unrun: locale SSR and web-shell need Website running; local-migrator invokes Wrangler whose external behavior isn't independently sandboxed; four Python/Qt bridge suites require runtimes and staff-success assumptions incompatible with closed staff routes. Python preflight unchanged/not rerun. No production build/start, real browser, Launcher GUI, external Telegram/Discord/payment/R2 integration, migration or deploy. No migration added in Increment8.

## Status and remaining work

69 permission rows remain 0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY. Derived permission evidence updated without changing normative matrices. Source/method and legacy inventories refreshed; unresolved service/user flows are not marked implemented. Staff access and grant/revoke API remain closed. Containment means denial, not production audit completeness; denied legacy endpoints do not yet produce independently witnessed mandatory privileged audit.

Owner/infrastructure decisions: exact reset/build/store/creator policy mappings; approved restoration; independent audit/assurance; service principal/key lifecycle and external consumer scope; account-wide versus selective revocation. Engineering work still required without claiming these are policy-only blockers: complete per-route semantic review, profile/payment/upload fencing and idempotent external recovery, comprehensive race tests, consumer review, UI alignment for closed admin actions. Full Increment8 migration and RBAC NOT READY.

Artifacts: increment8-delta.patch and increment8-files.json under baseline directory. No production readiness claim.
