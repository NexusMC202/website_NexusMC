# NEXUS Community — architecture and stage A–B handoff

Status: **audit and durable webhook ingress implemented; news/help-desk business flows are not implemented yet.** No Telegram token was supplied, no webhook was registered, no production messages were sent and no production migration was applied. Keep the integration disabled until stages C–E are implemented and reviewed. This is the staged delivery explicitly allowed in §13 of the supplied brief.

## Architecture verified in the repository

| Area | Existing implementation | Integration decision |
| --- | --- | --- |
| Site | React 19 / vinext 0.0.50, App Router; `app/layout.tsx` owns locale, public header, theme scenes and route transition | Preserve layouts, Light/Obsidian and RU/EN; add real news only during stage C |
| Runtime | `worker/index.ts` delegates to vinext and owns Figura/image routes; `vite.config.ts` supplies local Cloudflare bindings | Use an App Router webhook on the same Worker; no separate bot database or runtime |
| Deployment | `wrangler.production.jsonc`: `nexusmc-site`, custom domain `nexusmc.flux-productions.com`; separate `wrangler.staging.jsonc` | Configuration is evidence of intended deployment, not proof of currently deployed endpoint availability |
| Canonical database | Both environments bind `DB` to separate D1 databases; migrations directory is `drizzle` | Extend the same DB; never use the production DB in automated tests |
| Sessions | `db/auth.ts`: `authenticatedUser` validates website cookie sessions, `authenticatedLauncherUser` validates hashed launcher tokens; both require active users | Community staff-link API must use the appropriate existing authenticated session and same-origin checks, not Telegram usernames |
| Roles | `control_plane_roles` migration 0017: `PLAYER`, `CREATOR`, `REVIEWER`, `ADMIN`, `PUBLISHER`; `users.is_admin` supplies administrator capability; `db/controlPlane.ts` currently targets launcher tokens | Reuse roles. Do not give review/publish-artifact roles implicit access to support or news |
| Existing Telegram | Migration 0001 has unique `telegram_links` and historical `telegram_login_challenges`; `docs/telegram-login.md` describes a former `/site` bridge | No active Telegram API route/bot implementation found in `app`, `db` or `worker`. The old document is historical, not a working API. Do not resurrect Telegram login or change account/email verification |
| Existing publications | `world_submissions`, `review_events` and staging catalogue/artifact publication are world-upload workflows, not public news | Do not overload those entities; add canonical news and translations during stage C |
| Public Community | `app/community/page.tsx`: actual Discord/Telegram invitation links, community navigation and honest social empty state | Preserve existing links; never guess a bot username |
| Chronicle | `app/chronicle/page.tsx`: empty archive and explicitly labelled illustrative examples; no news persistence/API | Replace examples with real published news only when the canonical API exists |
| R2 | Production has `SKINS`, staging has `ARTIFACTS`; neither is dedicated support/news media storage | Do not expose tickets through either existing bucket. Stage C/D need a deliberately configured private media binding if attachments are persisted |
| Delivery/retry | Existing `control_plane_jobs` describes upload/publication jobs, no Queue/scheduled consumer configured | Stage B adds a dedicated durable Telegram inbox. Stage C/D must add a delivery outbox and a real consumer/scheduler before activation |
| Tests | Node test runner, Miniflare available through existing dependency tree; isolated real D1 auth tests | Reuse Node/Miniflare; no new dependency and no external Telegram request in stage B tests |

SQL files 0000–0019 were inventoried, including the deferred game-profile migration **`0019_deferred_game_profile.sql`**. The remote migration history was not inspected: local SQL files and config do not prove they have been applied to production. `db/schema.ts` describes only part of the actual database; some auth tables/columns are historically ensured in `db/auth.ts`. Stage B does not alter that behavior.

## Stage B: implemented behavior

`POST /api/v1/community/telegram/webhook` delegates to the independent ingress service in `db/community/webhook.ts`.

1. Default-disabled, server-only configuration. Both distinct target chat IDs, bot token syntax and a strong webhook secret are required to enable test ingress. This does **not** prove ownership/access to the chats.
2. Authenticate `X-Telegram-Bot-Api-Secret-Token` before reading a body, comparing fixed-size SHA-256 digests. Header value/body/errors are never logged.
3. Require JSON, limit actual streamed bytes to 64 KiB, cancel slow reads after 5 seconds, reject malformed message/callback structures and unsafe numeric IDs.
4. Retain supported private messages and the configured support supergroup's messages/callbacks. Numeric Telegram IDs are the only stored identity. Username/name/contact/document/forward metadata is stripped; a marker preserves unsupported-attachment information. Photo file IDs/size metadata are retained, but no file is downloaded or published.
5. Save the normalized update to `community_telegram_inbox` before returning HTTP 200. The primary key is `(bot_id, update_id)`; concurrent/repeated deliveries cannot duplicate or overwrite it. Acknowledgement means **stored**, not answered/published/delivered.
6. Channel posts, edits, other groups, bot messages and unsupported update types create only ignored replay tombstones. They cannot trigger business actions.
7. D1 failure returns 503 with a fixed safe code, allowing Telegram to retry. A lost HTTP acknowledgement after a committed write is safe.
8. Future consumers can atomically claim one update with a 60-second lease/fencing token. Expired/stale workers cannot mark it finished or retry it. Retries use backoff and park an event after eight attempts without deleting it.
9. `pruneProcessedPayloads` removes processed private payloads after 30 days while retaining replay IDs; it never discards pending/failed records. This helper has no scheduler yet. Retention must be scheduled before activation.

**There is deliberately no business consumer in stage B.** Do not enable this endpoint for a real user-facing bot: pending updates would remain unanswered. No player/admin commands, staff account-link API, public news API, ticket API, support cards or outbound Telegram delivery are claimed to work.

## Migration and files

New additive migration: `drizzle/0020_community_telegram_inbox.sql`. It creates only the ingress table and indexes. It does not modify users, auth, `telegram_links`, roles, publication records or existing tickets (none found).

Implementation: `db/community/config.ts`, `protocol.ts`, `inbox.ts`, `webhook.ts`, `app/api/v1/community/telegram/webhook/route.ts`.

Tests: `tests/community-inbox.test.mjs`. Documentation: this document and the historical notice in `docs/telegram-login.md`. `.env.example` records the new configuration keys without values. No existing UI, deployment config or dependency was changed.

## Configuration

| Key | Purpose | Placement |
| --- | --- | --- |
| `NEXUS_COMMUNITY_ENABLED` | Exact string `true` enables ingress; absent/false disables it | Worker variable; remain false for this stage |
| `TELEGRAM_BOT_TOKEN` | BotFather token; server use only | Worker secret, never `NEXT_PUBLIC_*` |
| `TELEGRAM_WEBHOOK_SECRET` | Independent 32–256-character random secret using A–Z/a–z/0–9/_/- | Worker secret; pass as `secret_token` when registering webhook |
| `TELEGRAM_NEWS_CHAT_ID` | Numeric public channel ID, starting `-100` | Worker variable or secret |
| `TELEGRAM_SUPPORT_GROUP_ID` | Numeric private support supergroup ID, starting `-100`, distinct from channel | Worker variable or secret |

No administrator/helper ID allowlist or Community API secret is introduced in stage B. The bot is co-located with the API. Staff identity must be explicitly linked to NEXUS and checked against its roles in stage C/D. `TELEGRAM_LINK_SECRET` from the historical login bridge is unrelated and is not used.

Locally use an ignored `.dev.vars` file for Cloudflare bindings, then restart `npm run dev`. `.env.example` is a list of names, not proof that Node `.env` variables are bound to the Cloudflare Worker. Automated tests inject isolated configuration directly; they do not need real credentials.

## Local checks and deployment preparation

No remote/deployment commands were run. For a maintainer's later setup:

```powershell
# First inspect remote migration state; do not assume earlier migrations are present.
npx wrangler d1 migrations list nexusmc-control-plane-staging -c wrangler.staging.jsonc --remote
# Apply only after review, on staging first.
npx wrangler d1 migrations apply nexusmc-control-plane-staging -c wrangler.staging.jsonc --remote
# For isolated local setup with that named Wrangler environment:
npx wrangler d1 migrations apply nexusmc-control-plane-staging -c wrangler.staging.jsonc --local

# Store secrets through the prompt, not a token-bearing command-line argument.
npx wrangler secret put TELEGRAM_BOT_TOKEN -c wrangler.staging.jsonc
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET -c wrangler.staging.jsonc
```

The Vite development Worker uses its own local binding configuration; a named Wrangler local migration command is **not** proof the same local Vite database was migrated. The automated tests avoid that ambiguity by explicitly applying 0020 to their isolated Miniflare DB. Do not register localhost as a Telegram webhook.

After stages C–E, build/deploy staging using the repository's established vinext build and Wrangler config, confirm the real public HTTPS endpoint, check `getMe` and bot ID, `getChat` for both numeric recipients, and the bot's actual channel/group permissions. A bot created with BotFather must be a channel administrator with posting rights, and have sufficient access to support-group replies; configure privacy mode deliberately so replies reach the bot. Test only in dedicated staging chats. No real recipient or bot username is invented here.

Only then register `setWebhook` with the verified HTTPS URL, independent `secret_token`, and `allowed_updates` limited to `message` and `callback_query`. Keep token-bearing Bot API URLs in server tooling, redact HTTP traces, and do not paste them into browser history/logs. Inspect `getWebhookInfo` and pending/error counts. No registration script is shipped in this stage to accidentally activate an incomplete bot.

For rotation: disable ingress, revoke/regenerate the token through BotFather, replace the Worker secret, rotate the webhook secret, redeploy completed integration, register the verified webhook with the new secret, and check bot/recipient IDs again. Do not discard pending D1 updates or use `drop_pending_updates` casually.

## Next stages: concrete decisions, not implemented endpoints

Stage C adds `community_news` (draft/published/cancelled, canonical author/category/title/body/times), optional explicit RU/EN translation rows, durable publication deliveries and attempts, and draft-conversation state. Centralize six category keys for bot/API/site. Public API returns published records only. Staff draft/preview/confirm/cancel operations must use the service layer. Site/news payloads never return private inbox text or internal notes.

Reuse `telegram_links` only after investigating trust of historical rows. Issue a hashed short-lived one-use linking code to an authenticated NEXUS user, bind it to numeric Telegram ID in a transaction, do not silently trust legacy login links for privileged operations. Existing `ADMIN` can receive community capabilities; `PUBLISHER` requires an explicit decision because it currently publishes world artefacts, not news. Adding `HELPER` requires an additive migration rebuilding the constrained role table without losing existing assignments. Every sensitive action must re-read active-account roles.

Stage D adds canonical tickets/messages/assignments and uses existing `control_plane_audit` for non-sensitive action records. Number/owner/category/status and private group-card mapping belong in D1. Atomic `UPDATE ... WHERE assignee IS NULL` prevents assignment overwrites. Replies need a unique source-event identity and retained delivery state. Closed-ticket actions and reopening rules must be explicit, not guessed. Expose history only to the ticket owner or authorized staff.

Stage C/D delivery outbox must distinguish `pending`, `sending`, `sent`, `retryable`, `failed` and **`uncertain`**. A timeout or crash after a possible Telegram send must not blindly retry: Telegram does not supply a general send idempotency key. Record attempts, fence database commits, and require reconciliation for uncertain sends. Preserve the canonical record when delivery fails. Deterministic D1 mutations/outbox insertions must be committed atomically with the inbox state, rather than calling `finishUpdate` after arbitrary independent writes.

A real consumer and scheduler/Queue binding are required. There is no implicit Cloudflare cron in the current config. Stage E tests must cover all twelve business scenarios from the brief; stage B tests alone cannot prove news/ticket functionality.

## References and limitations

Protocol checked against [Telegram Bot API](https://core.telegram.org/bots/api#setwebhook): webhook-secret header, allowed updates and update IDs. Storage design checked against [D1 Worker API](https://developers.cloudflare.com/d1/worker-api/d1-database/) and [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/). Current Workers types 5.20261009.1 were retrieved for the used D1 signatures; the repository retains its existing generated bindings/types and adds no dependency.

Not verified: remote migration history, deployment reachability, actual bot/channel/group ownership and rights, Telegram delivery/rate limits in a real chat, or end-to-end news/help desk. No visual site change was made.

## Validation performed on this change

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit` — passed.
- Changed-source ESLint: `node node_modules/eslint/bin/eslint.js db/community app/api/v1/community/telegram/webhook/route.ts tests/community-inbox.test.mjs --max-warnings 0` — passed, zero warnings/errors. This is not a claim of globally clean legacy-source lint.
- Production build: `node node_modules/vinext/dist/cli.js build` — passed; existing large-client-chunk warning remains. New webhook route is included.
- Complete existing and new suite: `NEXUS_WEB_TEST_URL=http://localhost:3000` with `node --test tests/*.test.mjs` — **62 passed, zero failed/skipped**. This includes 17 ingress-related test results, real isolated Miniflare D1, concurrency/lease/replay tests, actual route delegation and a scan of the freshly built client JavaScript for server configuration/fixture credentials.
- Local HTTP checks: home returned 200; new webhook returned 503 with only `COMMUNITY_UNAVAILABLE` while unconfigured, as intended. No real webhook, bot account or remote service was used.
- Business-level acceptance cases 1–12 in the original brief remain stage C–E work; these ingress tests do not stand in for ticket creation, helper replies or publication/delivery tests.
