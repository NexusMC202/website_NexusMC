# Global RBAC threat model — working checkpoint

| Threat | Actual control / evidence | Residual risk |
|---|---|---|
| Forged identity/role/is_admin | Actual auth routes; closed staff/store/admin gates; rbac-foundation and legacy containment tests | Not all legacy consumers reviewed |
| Foreign/project scope | own-ticket ownership; evaluator known project validation; real Worker/D1 ticket tests | All normative scopes not implemented |
| Revocation between authorization and mutation | Support SQL exact session/account/live deny/role fence; cosmetics exact session/account/current entitlement; game-ticket fences | Other legacy writes and external side effects pending |
| Password reset racing login | Exact verified verifier bound to session insertion; password-session-fence test | Post-issuance external whitelist/device effects remain separate |
| Partial style purchase / credit race | Real D1 transaction: setting/activity/debit; last-credit race and abort tests | Retry without idempotency key can represent a new purchase |
| Privileged self assignment / fake assurance | Passive requests only, default assurance/authority unavailable, no grant API | No operational provider or approved authorizer |
| Audit tamper / truncation / rollback | Canonical hash chain, append CAS, update/delete triggers, independent witness contract | D1 administrator can drop triggers; no independent deployed witness/proof or immutable claim |
| Provider error leaks | Exact assignment error allowlist; sentinel provider error test | Full error/log review pending |
| Bridge duplicate / uncertain send | Durable outbox, leases/fencing, replay IDs, uncertain state; existing isolated tests | Real Telegram/Discord consumer identity/revoke unverified; fixtures are not integrations |

No new staff success path is reachable. No production data, stored secrets, network API or real service was used. This is an evolving threat model, not a declaration that all threats are eliminated.

## Continuation controls and residuals

- Signed replay/amount/ref spoofing: strict bounded exact-byte HMAC; local intent snapshot and stored reference; unique event/hash, random order CAS token; grants, subscription, mirrors, credits and ordinary audit share one D1 batch. Actual HTTP+D1 fixture tests include races, audit abort and lost response after commit.
- Direct grant bypass: activateOrder/grantProduct/revokeOrderEntitlements fail closed; existing staff/store HTTP gates remain closed. Refund/chargeback policy is not inferred.
- Foreign creator project/revocation: owner, exact session, live CREATOR and current project/state/version checked in SQL; VIEW collaborators cannot write; event/audit/receipt rolled back together. External R2 remains a fixture and orphan/multipart recovery is unverified.
- Shared-object overwrite: skin and Figura PUT use unique immutable keys; blocked commit cannot replace current reference. Unreferenced R2 objects may remain. No real R2 was contacted.
- Session entry race: decrement is conditional and atomic, not a stale read/write. Cross-origin cookie mutations rejected before limiter writes. Legacy technical flags no longer open maintenance/closed builds.
- Remaining blockers: nickname/whitelist external ordering; game-ticket issuer linkage; mirrored legacy revocation; replay contracts for checkout/cosmetics; provider uncertain reconciliation; missing independent audit witness and assurance. Ordinary store/control-plane/activity tables are not called immutable.
