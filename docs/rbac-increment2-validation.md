# RBAC increment 2 — NOT READY for full RBAC

Work stays on `codex/nexus-rbac-implementation`. Normative files and the store
gate are unchanged. No external requests, credentials, push or deployment.

## Delivered code slice

GET `/api/v1/support/tickets` and GET
`/api/v1/support/tickets/[id]/messages` now call
`db/rbac/ticketRead.ts` through `db/support/http.ts`.
Both existing authentication helpers return the actual session expiry alongside
their existing verified principal. The boundary rechecks active account status,
reads live assignments/denies, restricts resource lookup by authenticated owner,
and calls the central evaluator. User is the normative active-account baseline,
not a staff assignment. Missing staff assignments never enable privileged
permissions. Unknown/ambiguous/disabled staff roles fail closed; staff workflows
are not enabled by this increment. Foreign tickets remain indistinguishable
from nonexistent tickets (404). Resource denies conservatively block the list
as well as history, so list metadata/counts cannot bypass them.

`0022_rbac_read_boundary.sql` is additive: assignments and explicit denies,
foreign keys to users, expiry/revocation fields and indexes. No role seed,
Owner bootstrap, legacy-admin conversion or role-management API. Applied only
to fresh local test D1 instances. Missing migration produces 503 rather than
falling back to old permissions. Existing reads before migration will therefore
be unavailable; this is an intentional fail-closed dependency.

## Inventory and remaining findings

The endpoint CSV inventories all 70 route files, observed helper names and a
migration disposition per endpoint. Delegated helper names are evidence, not
proof of authorization. UNMAPPED rows remain explicit review blockers, not
newly approved permission IDs or a claim of completed semantic review.
The permission CSV lists all 69 normative IDs: seven PARTIAL, 62
NOT_IMPLEMENTED. None is claimed fully implemented across every role/workflow.
Store proposals remain outside the normative catalogue and blocked by policy.

The legacy CSV records 64 occurrences with source lines. These include DTOs,
UI and helper definitions; they are not 64 confirmed vulnerabilities.

Confirmed unresolved authorization boundaries:

- `db/controlPlane.ts`: adds ADMIN from `user.is_admin`; capability grants are
  a separate legacy model, not v1.6.2 roles. Migrate capability routes only after
  submission/review/publication permission mappings are approved and tested.
- `app/api/v1/tech/audit/route.ts`: uses `review:read` and selects `detail_json`.
  Requires event classification, `audit.read` versus security/PII permissions,
  staff prerequisites, projection and mandatory read audit before migration.
- `app/api/admin/accounts/route.ts`: legacy administrator gate and PII projection.
  Separate PII read/re-auth from each mutation and its exact policy constraints.
- `db/support/http.ts`: staff-binding mutation still uses `is_admin`. Telegram
  canReply/canManage bindings are not normative role grants. Grant lifecycle,
  MFA/re-auth, approval, target/rank and mandatory audit remain unresolved here.
- `db/nicknameAccess.ts` and launcher build access use legacy flags for product
  or build privileges. Define their relationship to RBAC before changing them.
- Client flags can change visible controls, never grant a server permission.
  Per-file occurrences and migration boundaries are in the legacy CSV.

Support mutations and bridge staff actions retain their existing guards; they
are not represented as fully migrated. This slice does not claim atomic policy
revocation during an already executing read, independent immutable audit,
signed policy state, MFA, Owner recovery or critical-change approvals.

## Exact local validation

Run from `D:/nexus-work/website_NexusMC` using
`C:/Program Files/nodejs/node.exe`:

```powershell
& 'C:/Program Files/nodejs/node.exe' --test tests/rbac-foundation.test.mjs tests/rbac-ticket-read.test.mjs tests/support-http.test.mjs tests/support-integration.test.mjs tests/account-flow.test.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/rbac db/auth.ts db/support/http.ts tests/rbac-foundation.test.mjs tests/rbac-ticket-read.test.mjs tests/helpers/rbac-read-fixture.mjs tests/support-http.test.mjs tests/account-flow.test.mjs tests/support-roundtrip.test.mjs tests/support-workerd-e2e.test.mjs tests/support-process-crash.test.mjs tests/support-launcher-ui.test.mjs
```

Tests: 9 PASS, zero failures/skips; final run duration 12774.8894 ms.
TypeScript and ESLint: exit 0, no diagnostics.
New test uses actual bundled Worker, auth helpers and fresh D1; outbound service
throws and asserts zero calls. It checks valid cookie/Bearer sessions, mixed
session rejection, forged role headers, foreign ownership, explicit global and
resource denies, revocation/expiry, legacy-admin non-bypass, wrong-project role,
unsupported staff/unknown role, inactive account, expired session and missing
policy table. Existing HTTP test uses fixture authentication and real service/
read guard/D1; account-flow tests real authentication with a fixture mailbox.
Foundation tests cover wrong resource scope and privileged permission denial
without an assignment/implemented workflow; these are evaluator tests, not
claims of complete staff-route integration.

Initial new-test failure (missing account schema migration) and fixture-loader
failure (different SupportError module identity) were fixed without weakening
assertions or the store gate. Regression fixture migrations/loaders were updated
to include the new dependency. Python roundtrip/Qt/crash suites were not executed
in this increment; their fixture setup edits received ESLint only. No browser,
ordinary build, Worker deployment or external integration was run.

## Next blockers

Approve store proposals separately. Resolve exact policy mapping of staff
binding, catalogue publication/review and build privileges. Then implement staff
assignment authority, MFA/agreement/Owner prerequisites and mandatory audit
before enabling staff access. Each migrated route requires real authorization
and resource tests; no is_admin fallback or wildcard role grants.
