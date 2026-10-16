# Global RBAC inventory — working checkpoint

Branch: codex/nexus-rbac-implementation. Baseline: D:/nexus-baselines/rbac-global-20261010T205336Z. This inventory supplements, and does not replace, normative v1.6.2. No secrets, credentials or external resources inspected.

## Evidence boundary

70 app/api route files, 92 method handlers and 11 Worker entries are represented by 103 rows in rbac-global-endpoints.csv. Rows inherited from Increment 8 are source-marker inventory, not a claim of complete semantic review. The new concurrency evidence identifies the specific tested paths; all remaining rows retain incomplete migration status. Thus checkpoint A is PARTIAL, not PASS. Existing 60 legacy occurrences remain in rbac-legacy-check-inventory.csv; schema/UI occurrences are not by themselves grants.

## Current identity boundaries

Website: db/auth.ts authenticatedUser resolves cookie session and active account. Launcher: authenticatedLauncherUser resolves hashed bearer token and active account. Game credential is separately verified by app/api/minecraft/game-ticket/verify/route.ts. Figura uses a bridge credential for minting and an account UUID-bound token for access (worker/index.ts). Support bridge uses server credential plus configured destination; public staff actions are denied by db/support/http.ts. Repository-only support(db) is not an authentication boundary: production user HTTP constructs a bound UserWriteContext; unbound instances are bridge/internal callers and explicit local fixtures.

## Verified independent write slices

- profile/tag and name-style: SQL rechecks exact current cookie session, active account, actual entitlement/subscription and credit/glyph eligibility. Setting, user_activity receipt and credit debit are a single D1 batch. This is ordinary activity, not immutable privileged audit. No new store permission or grant. Idempotency receipts are not yet implemented.
- Website/Launcher login: session insertion compares the exact successfully verified hash/salt and active account. A concurrent password reset cannot mint a session with the superseded verifier. Rehash output is explicitly passed without mutating the original snapshot.
- Support create/message/close/reopen user HTTP: account/session/role/explicit-deny predicates are part of the first mutation. Message/status also check version permission. Version/ownership/outbox semantics retained. Failed status SQL cannot append a success-looking status receipt via a matching later snapshot.
- Evaluator: unknown equal project names no longer pass scope validation.
- Passive assignment request errors: only exact known public error codes propagate; arbitrary provider suffixes cannot escape through the previous prefix regex.

## Other entry points and remaining review

worker/index.ts service/asset endpoints, db/community/ingress.ts callbacks and leased inbox, db/support/service.ts outbox/event/reconcile, db/store.ts payment/entitlement activation, db/controlPlane.ts creator upload/finalize, db/rbac/revocation.ts internal offboarding and audit append/witness interfaces remain separate boundaries. Existing containment is not full migration. External side effects cannot be atomic with D1.

Known related sources: D:/nexus-work/app/access_control.py, bridge_client.py and account_security.py. No Python/Discord/Launcher process started. No new claim of full consumer audit; precise provider identity, scope/revocation contracts and deployment topology remain unverified.

## Unclosed engineering and policy blockers

Complete semantic review of every row; cosmetics request replay receipts and bounded name-style body; profile rename/skin/upload/store payment durable workflows; denial/success mandatory privileged auditing at every contained route; dependent credential invalidation on approved recovery; actual external assurance and independent witness. Store proposals remain unapproved; no role assignment or operational grant/revoke API enabled. Missing authority must not be inferred from is_admin or rank.

## Same Global Increment continuation — semantic entry classification

The original source-only checkpoint above is historical. All 103 entry rows now have an explicit boundary review and a residual limitation in rbac-global-endpoints.csv: 92 identity/private/service/global-write boundaries and 11 public read/derived-display boundaries. This is an audit classification, not 103 tested/fully secured routes. 49 rows have source-only or mixed source/test evidence, explicitly marked SOURCE; 54 have narrower transaction/containment/regression evidence. No normative permission is promoted.

Actual fixes now include atomic provider/order/ref/price/currency-bound settlement, recoverable payment event receipts, closed unverified grant helpers, atomic limiter, creator ownership/session/role/version and EDIT/MANAGE fences, local create/finalize/withdraw/upload audit+replay transactions, frame/background/tag/name-color and skin selection fences, session entry CAS, closed legacy technical bypass, and Figura token-bound immutable-object references. Existing D1 tables remain the source of truth.

Known remaining paths: external nickname/whitelist concurrency and credential transport; cookie cosmetics GET fallback is snapshot CAS rather than linearizable entitlement enforcement; game tickets are not bound to their exact issuing launcher session; R2 multipart/garbage collection and orphan recovery not implemented; mirrored legacy grants/revocation need reconciliation. Payment initiation lacks durable client retry keys and an authoritative provider reconciliation adapter. Historical partial PAID or pending orders without trusted snapshots are explicitly denied, not silently repaired. Staff events/reconcile/catalogue/admin routes remain closed; dormant privileged code must be hardened and fully audited before enabling.

Related Python/Launcher consumers have not been semantically audited in this continuation; no process was started. Independent audit witness, real assurance and service credential lifecycle remain blocked. Route classification does not certify cross-system transactions or remote integration.
