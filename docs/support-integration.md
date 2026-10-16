# NEXUS support — implementation and local verification

Implemented 2026-10-10. This is an opt-in implementation, verified with isolated D1 and simulated Telegram. No production/staging deployment, real bot start, external request or real message was performed. Real secrets and runtime configuration were not read or changed.

## Architecture

```mermaid
flowchart LR
  Website[Website /support · existing cookie session] --> API[Worker support HTTP API]
  Launcher[Native Qt SupportPage · existing account Bearer session] --> API
  API --> D1[(D1 tickets / messages / outbox / grants / audit)]
  Python[Existing Python bot + opt-in support adapter] -->|HTTPS claim / begin / result| API
  Python -->|sendMessage, existing bot session| Telegram[Private Telegram forum topic]
  Telegram -->|single existing aiogram polling consumer| Spool[(Local durable SQLite spool)]
  Spool -->|idempotent staff event| API
  API -->|owner-filtered cursor history| Website
  API -->|owner-filtered cursor history| Launcher
```

D1 is the business source of truth. SQLite is only a transport spool/receipt store; it does not authorize staff or become a second ticket database. Website and Launcher share tickets by server-derived NEXUS account ID. An empty Minecraft profile does not prevent support, but still prevents game-ticket issuance and both native launch workers.

There is one configured private forum topic, containing multiple tickets. Replies route by the exact bot/chat/topic/message binding in D1. A topic ID alone never identifies a ticket. No webhook or second getUpdates consumer is added. Existing `/ticket`, admin commands, Discord functionality, UserAccess and AccessRole retain their owners.

## User API

Base: `/api/v1/support`. Responses are JSON with `Cache-Control: no-store` and a request ID. Error envelope: `{code,error,requestId}`. Unexpected storage errors become `503 SUPPORT_STORAGE_UNAVAILABLE`, without exception details.

Website authentication: existing `nexus_session` cookie. Mutations require same Origin and `X-Nexus-CSRF: 1`; no permissive CORS is added. Launcher authentication: existing account Bearer token in native Python. A request with both account Bearer and the website session cookie is rejected. Every call verifies the current session/account status. Owners are never accepted from JSON.

| Method / path | Input | Result |
| --- | --- | --- |
| POST `/tickets` | `{subject,category?,text}` + `Idempotency-Key` | 201 ticket row |
| GET `/tickets?cursor=…` | opaque returned composite cursor | `{accountId,tickets,nextCursor}`; 20 rows |
| GET `/tickets/:id/messages?after=…` | nonnegative integer message cursor | `{ticket,messages,deliveries,nextCursor,hasMore}`; 50 messages |
| POST `/tickets/:id/messages` | `{text}` + `Idempotency-Key` | 201 stored message |
| POST `/tickets/:id/close` | `{version}` | updated ticket |
| POST `/tickets/:id/reopen` | `{version}` | updated ticket |
| POST `/staff` | `{userId,telegramId,canReply,canManage}` | `{ok:true}`; current authenticated NEXUS administrator only |

ID: 64 lowercase hex characters. Idempotency key/event key: 8–128 characters `[A-Za-z0-9._:-]`. Body limit: 32 KiB, even without Content-Length. Unknown JSON fields are rejected. Text is plain text, nonblank, at most 4000 UTF-16 code units / 16000 UTF-8 bytes; subject max 160, category max 40. Control characters are rejected. This leaves room for the outgoing Telegram task marker within its message limit.

Messages are chronological, using a database AUTOINCREMENT sequence scoped by the ticket query; cursors cannot expose another ticket. Ticket pagination uses `(created_at,id)`, preventing timestamp-tie skips. A response also includes current delivery states for the latest 200 outgoing messages. Reloading history retrieves the current states of older messages. Current clients poll visible screens at five-second intervals, with backoff, and append cursor pages automatically; the list uses explicit load-more.

Limits: 120 user requests/minute; 60 reads/minute; 20 sends/minute; 3 new tickets/hour; at most 5 open tickets; 20 status changes/minute; 10 staff-grant changes/minute. Bridge: 180 requests/minute and 60 staff replies/minute. Expired rate buckets are removed. An idempotent create/send returns the original result; reusing its key for different content returns 409. Temporary failure retries must keep the exact original key and payload. Closing is repeat-safe; reopening uses the current version, and stale mutations return `VERSION_CONFLICT`.

Important errors: AUTH_REQUIRED 401, CSRF_REJECTED/STAFF_FORBIDDEN 403, TICKET_NOT_FOUND 404 (including another owner's ticket), IDEMPOTENCY_CONFLICT/EVENT_CONFLICT/TICKET_CLOSED/VERSION_CONFLICT/LEASE_LOST 409, BODY_TOO_LARGE 413, JSON_REQUIRED 415, INVALID_TEXT/UNKNOWN_FIELD/INVALID_CURSOR 422, RATE_LIMITED 429, SUPPORT_UNAVAILABLE/SUPPORT_STORAGE_UNAVAILABLE 503.

## Bridge API and delivery rules

All bridge routes are POST and require the separate `SUPPORT_BRIDGE_KEY` Bearer credential. Account sessions cannot authenticate bridge routes. The key has no staff-grant or general database/file access endpoint. Current and previous keys support controlled rotation. Staff event/reconciliation operations additionally check current D1 staff rights; possession of the transport key alone is not a staff grant.

| Path after `/bridge` | Input | Behavior |
| --- | --- | --- |
| `/tasks/claim` | `{requestId}` | one eligible task, with lease token and destination; repeat request ID retains the same lease |
| `/tasks/:id/begin` | `{leaseToken}` | compare-and-swap leased → dispatching |
| `/tasks/:id/result` | `{leaseToken,outcome,messageId?,errorCode?,retryAfterMs?}` | delivered / retry / uncertain / failed, with fencing |
| `/events` | `{eventId,actorId,chatId,topicId,replyToMessageId,text,action?}` | bound staff reply or assign/close/reopen |
| `/tasks/:id/reconcile` | `{eventId,actorId,outcome,messageId?}` | manager-only explicit retry or confirmed delivered |

Leases last 60 seconds. Only an unexpired current token can begin or commit. D1 atomic batches join durable message and outbox insertion, successful delivery and Telegram binding, staff event and audit. No application-level BEGIN/COMMIT transaction is invented.

Expired **leased** tasks can be reclaimed with a fresh token, up to 8 attempts. Expired **dispatching** tasks become uncertain; they are not automatically resent. A previous undelivered message blocks later messages for the same ticket, preserving ordering. Other tickets remain eligible. Claim receipts expire after 24 hours; claim IDs are transport IDs, not user message IDs.

Python starts the external send only after begin succeeds. A successful Telegram response is saved as a local receipt before the D1 acknowledgement. Restart retries the acknowledgement, not the message. TelegramRetryAfter becomes an explicit retry with its delay. A timeout/connection exception after a possible send becomes uncertain. BadRequest/Forbidden becomes failed. Unknown send exceptions conservatively become uncertain. The Worker applies bounded exponential backoff and a retry ceiling. Invalid bridge credentials back off for five minutes and need operator correction.

There is **no exactly-once Telegram promise**. A crash after Telegram accepted the message but before a local receipt, or a lost begin/result acknowledgement, may require reconciliation. The visible outgoing `[NXS:<task-id>]` marker helps an operator identify the exact task. It is not an authorization credential. Do not blindly reset all uncertain rows.

## Durable Telegram updates

The existing `dispatcher.start_polling(bot)` remains the only consumer. The opt-in Bot session middleware intercepts the GetUpdates **response**, commits all eligible forum replies to a SQLite spool with `synchronous=FULL`, and only then returns the updates to aiogram. If that disk write fails, the exception propagates and aiogram retries with its old offset.

The actual unchanged `_listen_updates` function body from the locally available **aiogram 3.31.0** wheel was executed against a fake transport and disk failure. The test observed offsets `[None,None]` and the committed spool event before the first yield. Requirements and pyproject are pinned to 3.31.0; enabling support on another installed version fails closed. No dependency installation or bot polling took place during this task.

The spool uses `telegram:<configured-bot-id>:<update-id>` replay IDs. Duplicate updates survive restart without duplicate forwarding. Worker reply IDs are also unique. Final staff rights are checked on every event, including replay; revocation takes effect before replay acknowledgement. Local project blacklist rules are additionally checked before forwarding; existing owner exemptions do not bypass D1 grants. A local blacklist database failure retains the pending event. Existing slash commands such as `/ticket` are neither spooled nor intercepted by the support router.

Unsupported chats/topics, bot senders, edited updates and nonreply messages are not support events. No untrusted topic/member/username can grant access. Worker 400/403/404/409/413/422 outcomes park the event as failed for operator review; transient errors retry with bounded backoff. A failed spool event is not silently treated as a saved user-visible reply. Successful events remove their private text while keeping their replay ID. Spool permissions must restrict its directory/database to the bot service account; failed events/receipts contain private support content and must not be exported or logged.

## Staff binding and forum operations

1. In a controlled local/staging environment, identify an active NEXUS account and independently verify the person's numeric Telegram ID. Do not use username or group membership as identity proof.
2. A currently authenticated NEXUS administrator calls POST `/staff` with the two IDs and explicit grants. Grant/audit writes are atomic; a conflicting Telegram ID fails without overwriting another user's binding. Production rights were not transferred in this task.
3. Reply to the bot's bound support message in the configured forum topic. The reply becomes a D1 message with source `telegram`, visible to the owning account in both interfaces.
4. Managers may reply to that bound message with `/support_assign` (assign self), `/support_close`, `/support_reopen`. Each action is deduplicated and audited. `canManage` operations also require `canReply`.
5. Revoke using `canReply:false, canManage:false`. Disabled NEXUS accounts are rejected even if the grant remains. Existing Telegram owners/UserAccess roles must undergo the same explicit D1 binding; no automatic ID-list import or bypass is present.

## Reconciliation and recovery

Manager commands in the configured topic:

```
/support_reconcile <task-id> delivered <telegram-message-id>
/support_reconcile <task-id> retry
```

Use delivered only after finding the exact marker and verifying the bot/chat/topic/message. Use retry only after checking that the previous send did not arrive. Resolution events are durable and idempotent. A manager cannot resolve another chat's reply by changing a username. The credential trusts the installed bot as the authenticated producer of Telegram actor IDs; never expose this credential to browsers or Launcher.

On local restart keep the same spool file. Inspect aggregate counts and safe task IDs, not payloads or credentials. Pending events retry automatically. Failed events require the original event ID/payload to be reviewed and explicitly made pending in the **isolated** spool; do not generate a fresh event ID to force a duplicate. Receipts with a lost lease remain available for manual reconciliation and do not cause a resend. Failed outgoing tasks require diagnosis of bot permissions/message rejection before a narrowly reviewed operator recovery; uncertain commands do not blindly reset failed rows. Never delete bindings/history to repair a queue.

## Schema and migration inventory

SQL files before this task: 0000–0020. Drizzle journal records only 0000–0006 and 0013, and the handwritten SQL/schema/runtime DDL already differ. Examples: `db/auth.ts` builds and upgrades account/session tables at runtime, while the Drizzle model/journal does not represent every runtime column/table. This task does not rewrite historical migrations or synthesize missing journal entries.

New migration: **`drizzle/0021_nexus_support.sql`**, additive and uniquely numbered. Raw D1 SQL is the support schema owner. Tables:

| Table | Purpose |
| --- | --- |
| nexus_support_tickets | account owner, source, subject/category, status, assignee, version and timestamps |
| nexus_support_messages | immutable-by-API chronological text, author, unique event/hash |
| nexus_support_outbox | durable task, attempts, lease, destination result and resolution event |
| nexus_support_bindings | exact bot/chat/topic/message → ticket/task mapping |
| nexus_support_staff | active account + unique Telegram ID and explicit grants |
| nexus_support_events | staff-event/reconciliation replay receipts |
| nexus_support_claims | repeated claim request fencing receipt |
| nexus_support_limits | expiring atomic rate buckets |
| nexus_support_audit | create/send/status/staff/grant/reconciliation actions, without message text |

Prerequisites: existing account schema with `users.id`, `users.status`, plus the existing authentication columns/session tables required by `db/auth.ts`. Support does not create account tables or call runtime ensureAuthTables during support requests. A completely empty database must initialize the **current reviewed account schema first**. Existing account fixtures do this locally; support migration tests check empty initialized accounts and upgrade with legacy rows. A missing required column fails closed. Existing uniqueness conflict tests for account migrations still pass.

Install 0021 once through a migration runner that records applied files, after checking prerequisites. Replaying its CREATE TABLE statements is deliberately an error, not a substitute for migration bookkeeping. The isolated test verifies repeat failure leaves existing history intact. Do not run `db:generate`, replay all old SQL or repair the journal without a separate reviewed reconciliation of actual schema/migration state. Production schema was not inspected.

## Configuration and safe local runs

Worker and bot feature flag: `NEXUS_SUPPORT_ENABLED=true`; default absent means disabled. This task did not alter an environment file or enable production.

Worker variables: `SUPPORT_BOT_ID`, `SUPPORT_CHAT_ID` (negative private group ID), `SUPPORT_TOPIC_ID`. Bot variables additionally: `NEXUS_SUPPORT_API_URL` (fixed HTTPS origin only), `NEXUS_SUPPORT_SPOOL` (persistent private directory). The configured bot ID is checked against the existing Bot object's ID before support runs.

Required secret: `SUPPORT_BRIDGE_KEY` (at least 32 characters of securely generated entropy); optional Worker rotation secret `SUPPORT_BRIDGE_PREVIOUS_KEY`. The existing Telegram bot credential remains owned by the existing bot configuration and is not duplicated. Production secrets must be provisioned through the platform secret store/service environment, outside source control, command-line arguments and chat history. Never put a real key into these examples, the fixture test constants, VITE/NEXT_PUBLIC variables or UI preferences. A separate key and bot/group/topic are mandatory for future staging.

No real credentials are needed for the checked local path. From Website:

```powershell
$env:SUPPORT_TEST_PYTHON = '<verified-local-Python-3.12-executable>'
node --test tests/support-integration.test.mjs tests/support-http.test.mjs tests/support-roundtrip.test.mjs tests/support-migrations.test.mjs tests/account-flow.test.mjs tests/account-foundation.test.mjs tests/auth-release-security.test.mjs tests/community-inbox.test.mjs
```

The subprocess fixture uses only stdin/stdout RPC, a fake Bot and temporary SQLite. Miniflare D1 is temporary/in-memory. The auth test uses a synthetic mailbox/KDF configuration and actual auth functions; no email, whitelist or production call occurs.

Bot local tests: `python -B -m unittest tests.test_support_bridge_local -v` from the bot root. They need the existing local aiogram 3.31.0 wheel as source evidence, not an installed/running bot. Launcher: reviewed targeted pytest files use patched keyring/network and temporary Qt preferences; set QT_QPA_PLATFORM=offscreen and verified local Python/PYTHONPATH.

Safe compilation script: `D:/nexus-baselines/support-20261010T101243Z/isolated-build.mjs`. It uses actual vinext/Vite source compilation with `configFile:false`, a separate empty env directory, no hosting/Cloudflare plugin and an external `cloudflare:workers` runtime import. All RSC/SSR/client stages compile; this is not a deployed Cloudflare package or runtime smoke test. The normal project build was not invoked because its config loads dotenv and packages hosting metadata. No build/dependency scripts were installed or fetched.

## Verification and limits

See `support-phase-report.md` for per-phase files, evidence, rollback and final results. Successful local integration proves the shared storage/transport contract in the isolated harness. It does not prove deployed Cloudflare bindings, physical device behavior, Telegram group permissions or real Discord regression.

UI screenshots use the real support component/styles with an explicitly labelled, loopback-only fixture server, plus actual Qt SupportPage with mocked native HTTP and temporary settings. They are not screenshots of an authenticated production service. The website scene/header and Qt whole-application startup were not used to read runtime credentials or user data.

Remaining scope: attachments, staff dashboard, retention/privacy policy for business records/failed spools, automatic entitlement-to-staff transfer, full installed-aiogram/Discord regression, packaged Launcher acceptance and a separately authorized isolated staging run. Older cached message delivery labels beyond the latest 200 refresh when history is reloaded. Production rollout remains forbidden until separate authorization.

## Future rollout checklist — not executed

1. Review baseline/patch and actual schema/migration ledger; establish a verified isolated staging account DB, bot, group/topic and separate secret.
2. Build the deployable Worker package using reviewed staging-only bindings; apply only unapplied reviewed SQL to staging. Install the pinned Python dependency in staging and run existing Telegram/Discord regression suites with fakes before external staging acceptance.
3. Bind a staging staff account through the admin API; test account-only auth, website/native clients, real staging reply, role revocation, rate limit, spool restart and uncertain-delivery reconciliation.
4. Review retention, service-account spool ACLs, monitoring for pending/uncertain/failed age, and rollback. Keep feature flags off until migrations and permissions are validated.
5. Production deployment/migration/start/rights/message operations require a separate explicit user authorization; none is implied by this checklist. Do not replace polling with a webhook.
