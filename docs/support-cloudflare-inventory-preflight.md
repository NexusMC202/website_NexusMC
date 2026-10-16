# Phase 5 — offline Cloudflare inventory preflight

2026-10-10. Inventory NOT executed. Account ID, Zone ID, staging-only credential scope and external permission: BLOCKED. No tokens, saved sessions, network, build or application startup used. Current Phase 5 report was read. This plan does not supersede its evidence.

## Local endpoint evidence

Installed Wrangler 4.92.0 includes Cloudflare SDK 5.2.0 in node_modules/wrangler/wrangler-dist/cli.js. Its local code confirms account GET (87977), D1 GET (93521), R2 bucket GET (108600), deployments (153436), version resources.bindings and resources.script_runtime (298553–298588). These are installed implementation references, not a current authoritative OpenAPI/permission schema.

Expected API origin: https://api.cloudflare.com, prefix /client/v4. This differs from the staging application hostname. No request to either host is authorized by this preparation.

Let A be the owner-confirmed account ID and S = /accounts/A/workers/scripts/nexusmc-control-plane-staging. No guessed account IDs are allowed.

| Proposed GET allowlist | Retained response fields | Potential disclosure / permission candidate |
|---|---|---|
| /accounts/A | id, name | Account identity/name. Account Settings Read candidate; exact permission not confirmed locally |
| S/deployments | deployments[].id, created_on, versions[].version_id, percentage | Deployment history, allocation. Workers Scripts Read candidate |
| S/versions/V, V from confirmed current traffic allocation | id, resources.script_runtime.compatibility_date/flags; D1/R2 binding name/type/id/bucket_name; secret name/type | Runtime/configuration metadata; response may also contain plain-text variables and other metadata which must be discarded. Workers Scripts Read candidate |
| S/settings | Only D1/R2 binding metadata and secret name/type | Settings may contain plain-text variable values: never save raw result. Workers Scripts Read candidate |
| S/subdomain | enabled, previews_enabled | Exposure state; not proof of all routes. Workers Scripts Read candidate |
| S/secrets | name, type only | Secret names reveal integration purposes. Never values. Workers Scripts Read candidate |
| /accounts/A/d1/database/1a804a25-8425-4ab8-a0a1-d747b8d7c21a | uuid, name; resource type supplied from operation | Database identity only; no SQL/rows. D1 Read candidate |
| /accounts/A/r2/buckets/nexusmc-control-plane-staging-artifacts | name, location; resource type supplied from operation | Bucket identity/location only; no objects. Workers R2 Storage Read candidate |

Names/permissions above are candidates: authoritative permission names/IDs and resource selector granularity could not be confirmed from installed material. Do not provision broader access on this basis.

Routes/custom domains are BLOCKED and excluded from initial executable allowlist. /zones/Z/workers/routes is zone-wide; /accounts/A/workers/domains may reveal unrelated/production routes. Installed SDK confirms the latter list path (119803), but a reliable server-side staging-only filter and owner-approved zone/scope are not confirmed. Before adding either, obtain separate permission for this broader metadata visibility or a redacted owner export. Do not call either list merely to discover IDs.

## Traffic and response handling

Installed Wrangler reads result.deployments, chooses deployments.at(0), and maps every version_id/percentage. Retain the deployment list and allocation, establish which deployment is current according to confirmed API contract; if ordering/current status is ambiguous, BLOCKED. Fetch every version with percentage > 0 for the current deployment, not only latest version. Unknown pagination also blocks completeness; query strings are currently rejected rather than followed automatically.

tests/support-cloudflare-inventory-preflight.py is an offline pure parser/guard. It has no network or credential loader. The caller must pass explicit confirmed approval and IDs; that Boolean is an integration gate, not proof of credential scope. It checks GET, exact HTTPS api.cloudflare.com netloc, exact paths, no query/fragment/percent escapes and no implicit redirects. Version paths require an explicitly supplied approved version list. No transport is implemented: future transport must invoke the guard before every request, disallow redirects and retries to new URLs, reject unexpected content types/oversized bodies, never log headers/body/errors, and feed only parsed response objects to the filter. No write-to-disk of raw JSON is allowed. Only filtered_json output may be saved. Parser failure returns a fixed code without provider error text. Output strings are metadata assumed typed by the provider; do not treat this allowlist as permission to retain arbitrary extra fields.

Synthetic offline selftest covers denied POST, unconfirmed approval, wrong hostname, query and SQL path, secret/plain-text value removal, provider error suppression, 25/75 two-version allocation. This proves filtering mechanics, not actual API response compatibility or inventory.

## Required confirmations before execution

1. Owner confirms Account ID and ownership; account metadata alone cannot prove legal ownership.
2. Owner confirms staging Worker/D1/R2 IDs, approved management API hostname, exact GET scope, response fields and explicit permission.
3. Owner supplies non-secret credential-policy evidence: read permissions, resource selectors, expiry; token value remains outside chat and is not read during preflight. Account-level access may include production. No local evidence currently proves staging-only scope. If selectors cannot isolate resources, use a dedicated staging account/token or redacted owner export; do not use a broad production credential.
4. Zone ID and zone-wide exposure require separate confirmation if routes are necessary. Without it, route completeness remains BLOCKED.
5. Verify authoritative API schema/permissions using separately approved documentation access or an owner-provided local schema before first API execution. No scope expansion on access failure.

Resource identity separation does not demonstrate absence of production data, credential separation, or test-only email/Telegram destinations. SQL/R2 contents remain prohibited.

PHASE 5 NOT COMPLETE — REMAIN IN PHASE 5
