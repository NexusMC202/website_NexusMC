# Support RBAC increment 3 — staff remains disabled

Intermediate baseline: `D:/nexus-baselines/rbac-increment2-20261010T172416Z`.
Sources and SHA-256 manifest captured before changes. Branch remains
`codex/nexus-rbac-implementation`. No commit, push, deployment, external request,
working database migration or normative policy change.

## Exact operation mapping

| Operation | Normative permission | Implemented boundary / blocker |
| --- | --- | --- |
| POST tickets | No ticket-create ID in matrix | Existing authenticated account-owned create, strict fields, idempotency, limits and transactional audit preserved. No new permission or staff authority inferred. Creation mapping needs approval. |
| GET tickets / messages | ticket.read.own | User-only owner/project/active session + live denies; staff roles do not enable access. |
| POST messages | ticket.reply | User-owned reply guard added, existing state/rate/idempotency/transactional audit retained. Staff disabled. No client expected-version field: full mutation-version requirement unresolved. |
| POST close | ticket.close + ticket.version.check | User owner/live deny plus supplied version, state, rate and transactional audit. Stale version now conflicts even when already closed. |
| POST reopen | ticket.reopen + ticket.version.check | Same boundary, existing open-ticket limit and state checks retained. Staff disabled. |
| POST staff binding | No approved direct mapping | Binding identity and canReply/canManage are not role assignments. Disabled; do not silently map to role.assign or service_principal.create. |
| bridge events: reply | ticket.reply, assigned/project scope for staff | Entire HTTP staff event endpoint disabled. Existing binding/Telegram ID cannot prove MFA, current agreement/test or authorized assignment. |
| bridge events: assign | ticket.assign; ticket.reassign if replacing an assignee | Disabled. Current legacy action assigns its caller; no expected-version input or normative target eligibility/assignment scope implementation. |
| bridge events: close/reopen | ticket.close / ticket.reopen + ticket.version.check | Disabled; staff prerequisites and expected-version contract absent. |
| bridge reconcile | No approved direct mapping for delivery recovery | Disabled. Do not invent a manager permission or inherit it from canManage. |
| bridge claim/begin/result | Existing service credential and lease/fencing | Preserved without new privileges. Normative service-principal issuance, explicit scope/TTL/revocation lifecycle remains unimplemented. |

All body ownership and role claims remain untrusted. Store gate is unchanged.
No new permission IDs or roles are granted.

## Staff assignment lifecycle evidence

| Stage / normative requirement | Current evidence | Result |
| --- | --- | --- |
| Authorized issuance, permission/scope, approver, profile constraints | 0022 table has id/user/project/role/expiry/revoked_at only; no approved issuing endpoint, explicit grants or approval manifest | BLOCKED. No role is seeded or issued. |
| Project/resource/subject/team scope | Read guard queries NEXUS, ignores Gearmorph assignment; no staff team/resource assignment authority | User ownership only; staff disabled. |
| TTL/current assignment | Live reads of expires_at/revoked_at in ticketRead.ts | PARTIAL storage boundary; does not establish authorized issuance. |
| Revocation/offboarding | Role/deny rows read on each boundary; expired/revoked staff cannot grant privileges | PARTIAL. No coordinated offboard of sessions, bindings, service/technical grants or alerts. |
| Current staff agreement and knowledge test | Canonical IDs only; no verified versioned acceptance/test evidence in db/app API/migrations | BLOCKED; no client flag substitute. |
| MFA | No verified WebAuthn/TOTP enrollment/challenge/session assurance workflow | BLOCKED. Telegram ID or email code is not MFA. |
| Owner conditions | No verified Owner Charter/checklist/recovery-check/bootstrap workflow | BLOCKED. Owner assignment and is_admin do not bypass denial. |
| Fresh re-auth for role/grant management | Existing account sessions do not establish recent second-factor re-auth | BLOCKED; no management access enabled. |
| SMALL_TEAM critical-change procedure | No immutable manifest, 72h cooling-off and two independent alert routes implemented | BLOCKED; no role/grant management added. |
| Mandatory independent/integrity-protected audit | Existing nexus_support_audit is ordinary D1 table | BLOCKED for enabling staff. No immutable/append-only guarantee claimed. |

References: normative v1.6.2 sections 2, 4, 5, 9–11; matrix ticket rows.
Implementation evidence: db/rbac/evaluator.ts, db/rbac/ticketRead.ts,
drizzle/0022_rbac_read_boundary.sql, db/auth.ts, db/support/http.ts and
db/support/service.ts. Staff condition records were not fabricated as boolean
flags and no API to assert their completion was added.

## Changes and audit evidence

User reply/close/reopen/version permissions now reach the centralized evaluator
through the actual HTTP boundary. Authorization rejections append a safe
permission/project/requestId record. Authenticated staff binding, bridge events
and reconcile append rbac_staff_denied then return 403. If this append fails,
response is 503 and no privileged mutation occurs. Unauthenticated/invalid
credential requests are rejected before attributing an identity; this increment
does not claim a complete security-attempt audit pipeline for them.

Successful User mutations retain transactional business audit. Real D1 tests
verify one message audit for a concurrent idempotent reply, one close/reopen
audit and no message write when the audit table is unavailable. Neither these
records nor denial records prove normative immutable audit, retention,
independent sink or alert delivery. There are **no successful staff operations**
to claim as verified: staff-success/mandatory independent-audit tests remain
BLOCKED by absent prerequisites.

Only HTTP boundary consumers of service event/reconcile were found in app/db.
Internal service functions retain legacy primitives for compatibility; direct
service tests exercise business logic without staff RBAC and are not proof of
authorized staff access. Future callers must not expose those primitives without
the staff boundary. Python/Qt full roundtrip fixtures expecting successful staff
events are incompatible with intentional staff disabling; they were not run
or represented as passing in this increment. Their future contract must reflect
staff blocking until all prerequisites exist.

## Local verification

Exact commands, cwd D:/nexus-work/website_NexusMC:

```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-foundation.test.mjs tests/rbac-ticket-read.test.mjs tests/support-http.test.mjs tests/support-integration.test.mjs tests/account-flow.test.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac/evaluator.ts db/rbac/ticketRead.ts db/support/http.ts db/support/service.ts tests/rbac-ticket-read.test.mjs tests/support-http.test.mjs tests/support-roundtrip.test.mjs
```

The new integration assertions use actual bundled Worker/auth and fresh local
D1, fixture accounts and bridge credentials. Outbound transport throws; zero
outbound calls asserted. Covered: foreign reads/mutations, forged owner/role
claims, wrong-project assignments, absent/revoked/expired role, unavailable
staff prerequisites including Owner, expired/inactive account session, global/
resource/action/version denies, idempotent create/reply, concurrent close and
stale close/reopen, old Telegram binding non-bypass, invalid bridge credential,
denial audit and audit-outage rollback. Existing service integration tests
continue to cover queue fencing/uncertain delivery without staff authorization.

No ordinary build, browser, production database, external Telegram/Discord or
deployment ran. Full RBAC is NOT READY. Updated permission inventory has five
PARTIAL User slices and 64 NOT_IMPLEMENTED normative permissions; assign/reassign
are not counted as implemented because their HTTP path is now blocked.

## Concrete policy/implementation blockers

1. Approve mapping for create, staff identity-binding management and delivery
   reconcile; do not invent IDs or treat transport capability as staff authority.
2. Implement authorized, audited role/grant issuance/revocation under normative
   SMALL_TEAM/Owner/trust constraints with resource/subject/team scopes.
3. Implement server-verified MFA, current agreement/test and Owner conditions.
4. Provide required audit integrity/independent sink and alert guarantees before
   staff enabling; ordinary SQL append is insufficient evidence.
5. Establish expected-version contract for messages and Telegram actions,
   then implement client/bridge updates and concurrent mutation tests together.
6. Complete service-principal scope/TTL/revocation and offboarding lifecycle.
7. Revalidate previously successful full staff roundtrip fixtures only after
   those prerequisites; current 403 is intentional, not production readiness.

Final local results: 9/9 tests PASS (18521.5645 ms); TypeScript exit 0. ESLint exit 0, no diagnostics. No failures or skipped tests in the selected command. Unrun full staff roundtrip suites are separate BLOCKED checks, not part of these nine tests.
