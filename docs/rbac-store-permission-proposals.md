# Store permission proposals — NOT APPROVED

These additions require owner approval. The normative v1.6.2 files are unchanged.
No role grants these IDs. The local store administration routes return
`403 RBAC_POLICY_UNAPPROVED` before authentication/database/business logic.
This closes legacy `is_admin` access while policy is unresolved.

| Proposed matrix row | Proposed scope | Endpoint-map row / method |
| --- | --- | --- |
| `store.product.read` | Explicit project + catalogue; staff projection only | `/api/admin/store/products` GET |
| `store.product.create` | Explicit project + catalogue | `/api/admin/store/products` POST |
| `store.product.update` | Explicit project + product IDs or approved catalogue | `/api/admin/store/products` PATCH |
| `store.product.archive` | Explicit project + product IDs | No dedicated method; PATCH currently accepts status/available |
| `store.entitlement.grant` | Explicit project + approved product IDs + target-account scope | `/api/admin/store/entitlements` POST |
| `store.entitlement.revoke` | Explicit project + approved product IDs + target-account scope | `/api/admin/store/entitlements` DELETE |

Proposed matrix role cells: **pending approval, no grants** for every role.
Catalogue authority must not imply authority over account entitlements.
No implicit cross-domain NEXUS/Gearmorph access, rank inheritance, Owner
wildcard, or legacy administrator fallback is proposed.

Normative constraints applicable to future staff enablement: WebAuthn/TOTP,
current agreement/test (Owner Charter/checklist/recovery prerequisites for
Owner), explicit scope and deny precedence, immediate revocation and mandatory
audit. Role/grant management requires fresh re-authentication within five
minutes; this does not automatically define a re-auth rule for store actions.

Blocking policy questions: eligible roles per ID; account-target restrictions;
whether store grant/revoke requires fresh re-authentication or independent
approval; permitted expiry/product limits; archive classification when PATCH
combines content/status changes. Scopes above are proposals, not approved rules.

## Local implementation boundaries

`db/rbac/permissions.ts` records canonical IDs only; it does not grant access.
`db/rbac/evaluator.ts` is an offline foundation, not yet a server guard for all
routes. It implements only User-owned ticket-read evaluation. Other known
permissions deny with `POLICY_NOT_IMPLEMENTED`; unknown IDs deny. No persistent
roles, bootstrap, MFA verification, mandatory independent audit, critical-change
approval, or full route migration has been implemented in this increment.
Existing support ownership checks remain in effect; this evaluator is not
claimed to replace them. Full RBAC implementation remains NOT READY.
