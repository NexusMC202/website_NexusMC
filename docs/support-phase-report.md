# NEXUS support — phase report

Date: 2026-10-10. Implementation roots: `D:/nexus2/launcher-next`, `D:/nexus-work/website_NexusMC`, `D:/nexus-work`.

Production was not accessed. No bot, polling, webhook, migration, deployment or real Telegram/Discord message was started. No real credentials, saved sessions, runtime database or `.env` contents were read. Features remain disabled without environment opt-in. Full deployed-system readiness is not claimed.

## Baseline

Verified snapshot: `D:/nexus-baselines/support-20261010T101243Z`.

`plan.json` records the source allowlists, exclusions and SHA-256 **before copying**. `verified.json` records verification of source/copy equality for 291 Launcher files, 283 Website files and 56 bot files. Runtime directories, configuration, databases, dependencies, caches, other projects and credential/session files were excluded; `.env.example` was also excluded. Pattern detection excluded potential literal Telegram/GitHub tokens/private keys without printing values. No Git config change, reset, checkout, cleanup or HEAD replacement occurred. Website's pre-existing tracked/untracked work was preserved.

The final `implementation-delta.json` records only this implementation's file hashes and baseline paths. `local-compatibility.py` compares retained bot definitions and unchanged files without importing bot startup. Do not treat an artifact hash manifest as an exhaustive credential scanner.

## Phase A — account compatibility

Implemented password + device ID in email-code request; confirmation keeps challenge/code. The legacy Python register signature remains compatible but no longer sends/validates the premature nickname/display fields. Those controls are hidden rather than deleting registration functionality. Worker Launcher login now allows an active permitted account without a Minecraft nickname. It retains password, account status, device binding and tester checks. Empty profiles skip UUID/whitelist calls. Native NexusProfile has a stable server ID and validated completion flag; structured error codes/setup URL survive the transport. Existing keyring restoration remains the session owner.

Files:

- `D:/nexus2/launcher-next/nexus_account.py`
- `D:/nexus2/launcher-next/nexus_platform/registration.py`
- `D:/nexus2/launcher-next/modern_main.py`
- `D:/nexus2/launcher-next/test_registration.py`
- `D:/nexus2/launcher-next/test_support_local.py`
- `D:/nexus-work/website_NexusMC/app/api/launcher/auth/login/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/launcher/profile/route.ts`
- `D:/nexus-work/website_NexusMC/tests/account-flow.test.mjs`

Evidence: real local auth/D1 registration, wrong/expired/consumed code, wrong password, tester/device checks, login/restore/revoke, disabled account, empty profile, real support via Bearer and cookie, game-ticket denial; actual full native launch-worker function bodies reject empty profiles before network/process operations. Native structured PROFILE_INCOMPLETE error test passes. Existing AuthState tests pass.

Existing registration test call/fake signatures were updated because request-code now necessarily includes password; an assertion verifies that field is sent. No security assertions were removed merely to obtain green tests. Initial old-signature failures and local import-path errors were fixed and rerun.

Not run: real email, whitelist, live login, saved-user credential inspection or physical game launch. Risk: packaged releases must ship the client/server contract together. Rollback: selectively remove Phase A hunks against the verified **working-source** snapshot, never HEAD; preserve older user auth changes. Game profile enforcement remains enabled in either version.

## Phase B — central support model

Implemented the account-owned ticket/message/outbox/binding/staff/event/claim/limit/audit model with foreign keys, status/source checks, message ordering and unique replay IDs. Creation and send enqueue a durable task atomically. Close/reopen use versions. The HTTP API exposes no owner override and no message-edit/delete operation. Outgoing states and staff status/assignment are real database data.

Files: `D:/nexus-work/website_NexusMC/drizzle/0021_nexus_support.sql`, `D:/nexus-work/website_NexusMC/db/support/service.ts`, `D:/nexus-work/website_NexusMC/tests/support-integration.test.mjs`.

Tests: isolated Miniflare D1 creation, hash-conflicting replay, ownership, ordered history, concurrent claims, staff revocation, close/reopen and size bounds — passed. No attachment storage was invented. Risk: live account-schema prerequisites/retention remain rollout checks. Rollback: before installation remove only the additive migration/new support model after disabling dependent code; never roll back by deleting a populated production support database. Shared B–E service hunks require dependency-aware reversal.

## Phase C — authenticated HTTP API

Implemented shared routes with current server session verification, strict allowed fields, bounded JSON bodies, same-origin cookie CSRF, server ownership, predictable error envelopes, durable rate limits and idempotency. Added ticket/messages cursors, close/reopen and safe no-store responses. Storage failures fail closed.

Files:

- `D:/nexus-work/website_NexusMC/db/support/http.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/tickets/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/tickets/[id]/messages/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/tickets/[id]/close/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/tickets/[id]/reopen/route.ts`
- `D:/nexus-work/website_NexusMC/tests/support-http.test.mjs`

Tests: auth absence, CSRF, forbidden owner JSON, oversized streaming body, eight concurrent sends, chronological and timestamp-tie pagination, limiter, unavailable DB/disabled feature — passed. HTTP fixture principal adapters are explicitly mocked; account-flow additionally uses **actual db/auth functions and actual sessions** for shared support. No real frontend token was supplied.

Not run: deployed bindings/CORS/runtime acceptance. Rollback: remove new route wrappers and HTTP owner after disabling clients; revert the service API hunks selectively rather than restoring unrelated database/auth files.

## Phase D — reliable bridge

Implemented protected claim/begin/result/events/reconcile API; 60-second fenced leases, attempt limits, exponential retry, per-ticket ordering and uncertain-delivery parking. Repeated claim requests reuse a lease. Python adds fixed HTTPS transport, durable SQLite events/receipts, GetUpdates response persistence before offset progression, acknowledgement-only restart recovery, TelegramRetryAfter handling and manual reconciliation. No second update consumer or webhook.

Files:

- `D:/nexus-work/app/support_bridge.py`
- `D:/nexus-work/app/main.py`
- `D:/nexus-work/app/bot.py`
- `D:/nexus-work/requirements.txt`
- `D:/nexus-work/pyproject.toml`
- `D:/nexus-work/tests/test_support_bridge_local.py`
- `D:/nexus-work/tests/support_roundtrip_fixture.py`
- `D:/nexus-work/website_NexusMC/db/support/service.ts`
- `D:/nexus-work/website_NexusMC/db/support/http.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/bridge/tasks/claim/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/bridge/tasks/[id]/begin/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/bridge/tasks/[id]/result/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/bridge/tasks/[id]/reconcile/route.ts`
- `D:/nexus-work/website_NexusMC/app/api/v1/support/bridge/events/route.ts`
- `D:/nexus-work/website_NexusMC/tests/support-roundtrip.test.mjs`

Tests: 8 Python tests pass, including the real aiogram 3.31.0 polling function body with failed spool commit and the maximum body/Unicode subject Telegram size bound. Actual Worker HTTP/D1 ↔ actual Python adapter/spool ↔ fake Telegram send/reply ↔ shared Website/Launcher history passes; duplicate update and restart do not duplicate messages. Lease expiry, old fencing token, interrupted dispatch and reconciliation replay pass in D1.

Compatibility: byte hashes of Discord bot, admin, access_control, models, old bridge_client, blacklist and root main remain equal to baseline. All 32 old bot top-level definitions other than the deliberately extended dispatcher match AST-for-AST. The single existing start_polling call is unchanged. `/ticket` is explicitly not intercepted; blacklist denial is tested before Worker forwarding. These are static/local checks, **not** full live Telegram/Discord regression.

Not run: installed aiogram/SQLAlchemy/Discord whole-bot suite (required dependencies unavailable), real transport/ACL/group permissions, physical power-loss test. Pinning the already-used aiogram dependency to 3.31.0 makes the tested polling contract explicit; nothing was installed. No exactly-once delivery claim. Rollback: turn support off in a reviewed isolated config; retain spool/outbox receipts; revert only optional adapter/main/router hunks and dependency pin to their source baseline. Do not delete unresolved receipts or disturb existing polling.

## Phase E — staff identity

Implemented NEXUS-admin controlled grants, active-account + numeric Telegram-ID binding, current permission checks on every operation/replay, manager assign-self/close/reopen and reconciliation, durable audit. Existing owners/UserAccess/AccessRole are not automatically trusted or migrated; local owner blacklist exemptions still require a D1 grant.

Files: service/http owners above, `D:/nexus-work/website_NexusMC/app/api/v1/support/staff/route.ts`, Python adapter/main, support integration tests and operational documentation.

Tests: unauthorized/revoked staff, exact binding, audited actions and uniqueness — passed. Production role migration not performed. Risk: person-to-ID proof must be reviewed out of band. Rollback: disable/revoke grants through a reviewed isolated admin session; remove only new grant/action handlers, keeping the existing access-control files untouched. Never import Telegram IDs as an unrestricted bypass.

## Phase F — Launcher UI

Implemented native SupportPage list/create/history/send/status/refresh/load-more, threaded network operations, draft-safe retries, visible-only timer, delivery updates, per-account QSettings selection and context restoration. Account sessions stay in native Python. The page map/sidebar and DesignHost support action use this same native page; no JS account token or duplicate auth store. An empty nickname is supported.

Files:

- `D:/nexus2/launcher-next/nexus_platform/support_page.py`
- `D:/nexus2/launcher-next/nexus_platform/window.py`
- `D:/nexus2/launcher-next/nexus_platform/design_bridge.py`
- `D:/nexus2/launcher-next/nexus_platform/widgets.py`
- `D:/nexus2/launcher-next/assets/ui2/index.html`
- `D:/nexus2/launcher-next/assets/ui2/launcher.js`
- `D:/nexus2/launcher-next/test_support_local.py`

Tests: native threaded requests, real account ID, idempotency header, timer shutdown, existing auth/registration — passed. Actual isolated Qt page rendered at 1100×700 using canonical stylesheet and explicitly loaded existing Windows fonts. Screenshot: `D:/nexus-baselines/support-20261010T101243Z/support-launcher.png`. The first offscreen screenshot lacked font registration and was corrected in the fixture, not hidden as a successful visual result.

Not run: packaged Launcher/full app using user data, physical device. No game process or saved session used. Risk: native history is loaded incrementally into memory; very long conversations need a future bounded-window client. Rollback: remove the added page/action map/rail connection hunks and only the new support page; keep the prior navigation and account code.

## Phase G — Website UI

Implemented `/support`, list/new ticket, chronological messages, statuses, delivery state, send, close/reopen, errors/login recovery, timeout/backoff/visible polling and abort cleanup. Uses shared locale/theme and the persistent public header. Pagination retains expanded list rows; account switching clears former history/drafts. User text is rendered as plain React text. No global visual redesign, mock production replies or separate auth database.

Files: `D:/nexus-work/website_NexusMC/app/support/page.tsx`, `app/support/support.css`, `app/platform/public-header.tsx`, `app/platform/app-shell.tsx`, `DESIGN.md`, `UX-CONTRACT.md` (all under the Website root).

Visual checks: actual component and current CSS tokens in a labelled loopback fixture; Light RU, Obsidian EN, 390×844 narrow view. No horizontal overflow in narrow view. Ticket selection, send, close and keyboard Enter reopening were exercised; Tab reached the message field with a visible solid outline. Saved screenshots: support-light.png, support-obsidian.png, support-mobile.png in baseline artifact directory. These checks are not authenticated full-site/header/SSR runtime screenshots.

Not run: real production login/browser privacy data, full public header responsive matrix after adding the link. Risk: generic temporary error copy and older cached delivery labels beyond the latest 200 have documented limits. Rollback: remove support link/public-route entry and only new page/CSS/context appendices. Preserve existing Light/Obsidian/background owners.

## Phase H — migrations

Inventory confirmed SQL 0000–0020, journal 0000–0006 + 0013, existing schema/runtime DDL divergence. Chose next free SQL ID 0021; did not rewrite old SQL or add journal entries blindly. Support raw SQL is documented as its schema owner. Live schema remains unknown.

Files: new 0021 SQL, `D:/nexus-work/website_NexusMC/tests/support-migrations.test.mjs`, operations guide. Existing account-foundation migration tests retained.

Tests: empty initialized account schema; additive upgrade keeps old account hashes/legacy rows; idempotent service replay; repeated DDL failure preserves messages; missing column fails closed; staff/account uniqueness conflicts — passed. No production/staging migration. Rollback: remove unapplied 0021 from the new source change; for a populated environment disable feature and review forward recovery rather than issuing destructive down-migrations. No automatic production DROP is provided.

## Phase I — verification

Final relevant groups:

| Check | Result |
| --- | --- |
| 8 reviewed Website test files, real isolated Miniflare/D1 | 31 passed, 0 failed |
| Python support unittest, no bot import/start | 8 passed, 0 failed |
| Launcher account/registration/support/AuthState pytest | 15 passed, 0 failed |
| TypeScript, full `tsc --noEmit --incremental false` | passed |
| ESLint, all changed/new TS/TSX/MJS source | passed |
| Isolated vinext/Vite production compilation | RSC/client/SSR passed |
| Static legacy bot comparison | 32 definitions + 7 retained files + single polling call unchanged |
| UI fixture checks | Light/Obsidian/narrow + native page inspected |

The bridge round-trip is part of the 31 Website tests and is not counted again. Dependency/runtime import failures in earlier environment setup were resolved by using the verified bundled Python 3.12 and existing offline library directories. An initial isolated build failed because cloudflare:workers was not externalized; the isolated build config was corrected, then all stages passed. No project source was altered to mask that build issue. Remaining build warnings include framework dynamic/static import overlap and the existing large lazy Three/skin chunk; no blanket warning-free claim.

Not run: the normal build/deploy config that reads dotenv/hosting, entire unreviewed test scripts, live Telegram/Discord tests, installed whole-bot dependency suite, production/staging acceptance. Testing did not consume real credentials. Rollback: remove only new test files and additions to existing tests if reverting the corresponding contract, not all user tests or generated data.

## Phase J — operations and rollout

Delivered architecture/API/schema/config/staff-binding/recovery/staging/rollout documentation in `D:/nexus-work/website_NexusMC/docs/support-integration.md`, this phase report, external verified baseline, screenshots, compatibility evidence and `implementation-delta.json`.

No real secret values are provided. No credentials are needed for existing local tests. Real isolated staging needs separately provisioned bindings, reviewed account schema, pinned bot dependencies, a separate bot/forum topic and staff identity verification. Attachments, automatic staff transfer and business retention remain explicit future work. Deployment and production actions remain forbidden under this task.

## Selective rollback procedure

1. Use `implementation-delta.json` to locate the exact source baseline and post-change hash, and inspect each diff. It is a source manifest, not an instruction to execute changes.
2. If a current file differs from its recorded post-change hash, preserve and merge the later edits; never overwrite it automatically.
3. Reverse only this implementation's hunks. For a file owned exclusively by one phase and unchanged since final verification, its before-copy includes all prior user work; compare before selectively restoring. Shared service/http files require method/hunk-level reversal because B–E depend on each other.
4. New files can be removed only after confirming they did not exist in the baseline and have no later edits/dependent feature. Keep durable runtime data; this task's ephemeral test DBs are already disposed.
5. No `git reset`, `git clean`, HEAD restore, Git configuration mutation, broad directory deletion or production data rollback.
