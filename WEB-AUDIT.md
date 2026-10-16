# NEXUS Web — Phase 0 audit and implementation plan

Audit date: 2026-10-08. Scope explicitly ends after Phase 1.

## Existing architecture

| Area | Verified owner / evidence | Reuse decision |
| --- | --- | --- |
| Framework | React 19.2.6, Vinext 0.0.50, Next 16 compatible App Router; Vite 8 | Retain framework and file routing |
| Hosting | `vite.config.ts`, `worker/index.ts`, `.openai/hosting.json`; Cloudflare Workers/Sites | Local build only; preserve hosting configuration |
| Database | Cloudflare D1; `db/schema.ts`; SQL migrations 0000–0018 | No new users or session tables |
| Browser authentication | `/api/auth/login`, register, email/request-code, logout, session | Keep existing HttpOnly Secure SameSite=Lax cookie |
| Session lifecycle | `db/auth.ts`, `app/language-runtime.tsx`; POST session consumes an entry once per browser session | Shell performs read-only GET; does not change lifecycle |
| Password recovery | password-reset/request-code and confirm | Reuse in Phase 3 |
| Verification | hashed six-digit challenge, expiry/attempts, `db/verificationMailer.ts`, Resend environment configuration | No real mailbox verification performed |
| Desktop integration | launcher/auth/*, profile, update, download, build-access, game-ticket, modpacks | Preserve every existing route and token boundary |
| Accounts | users with Minecraft identity, username/display_name/avatar/status/tester (0018), cosmetics and skins | Existing browser session returns Minecraft nick; shell uses that actual contract |
| Profile | `/profile`, customize, purchases; profile/*, me/* APIs; real activity and entitlement data | Preserve private profile; do not claim public profiles exist |
| Projects | 0017 world_projects, collaborators, submissions, uploads, review, roles; `/api/v1/*` | Existing control-plane APIs use launcher principal/capabilities, not a public browser catalogue |
| Assets | public/ world/launcher images; remote Google Fonts in globals.css | Reuse assets; no new 3D library or character implementation |
| UI | SiteHeader/FluxFooter/CreatorStack in app/components.tsx; page-local controls; globals.css | Replace header through compatibility entry point only |
| Locale | RU default; legacy LanguageRuntime text-node translation and localStorage preference | No new secret/client storage; structured locale migration deferred |
| Tests | Node tests, source contracts, Miniflare account flow, production build | Run existing checks plus live shell inspection |

## Gaps and risks

README calls authentication “ready for integration”, but implemented routes and models demonstrate an existing backend. README is stale evidence, not an instruction to replace auth.

No public global search, social graph, notification store, achievements or per-section privacy policy/API was found. Empty foundations must state this; private submissions must never become public search results accidentally.

Account status currently uses active/suspended/disabled; requested restricted/banned taxonomy and richer role model need an explicit migration/API design in later phases. Do not infer roles from UI.

Drizzle gameLoginTickets currently repeats account metadata fields although the SQL ticket table does not contain them. Existing runtime uses SQL. Recorded for a later schema reconciliation; Phase 1 does not modify backend.

Repository has substantial pre-existing local changes. Backups of the two modified existing source files are in `D:/nexus2/backups/web-phase1-before`. Do not reset other changes. Migration 0018 and beta tester release have not been verified as deployed remotely.

## Design plan and rollout

NEXUS shell acts as an instrument panel over the worlds, rather than another landing-page campaign: compact diamond wordmark, restrained blue interaction accent, legible mixed RU/EN text, exact route indicator, compact account controls. The signature is continuity between launcher and web navigation, not decorative motion.

Phase 1: establish tokens, shared header, navigation dialog, responsive disclosure, authenticated/guest/loading/unavailable states, honest entry pages, motion/controller contracts. Home and legacy content remain unchanged. Search in this phase is explicitly **section navigation**, not global entity search.

Phase 2: search-centered HeroExperience and categorized server-backed GlobalSearch with cancellable adapter and URL queries. Reuse approved catalogues; do not index private records.

Phase 3: registration/login/verification UI reuse existing routes; richer account projection; isolated mocks and eventual mailbox acceptance.

Phase 4–7: public profile projection, section permissions enforced on server, social graph/blocking, event-backed activity and notifications; incremental migrations and failure-path tests.

Phase 8–9: Discover datasets and Creator handoff to existing desktop Studio/Academy; no duplicate editor.

Phase 10: full responsive, keyboard, reduced-motion, performance and production acceptance. Live email delivery and authenticated user acceptance remain separate required checks.

No deployment, migration, email dispatch, account creation or launcher rebuild is part of Phase 1. Rollback: restore components/layout backup and remove new foundation route/style imports; backend/data unchanged.

## Verification ledger

- Production build passes; existing >500kB bundle warning remains (existing skinview3d/profile dependency). No new animation library.
- Full TypeScript check and ESLint on changed TypeScript pass without warnings.
- 16 existing rendered/auth/security/mailer tests pass. Real mail delivery was not tested.
- Desktop browser: section search, empty query result, clearing, Escape and focus restoration verified. 390px preview inspected; responsive menu expands and provides real route links.
- Local D1 is not provisioned with production user data: session endpoint fails; honest unavailable/retry shell state verified. No credentials or mock account injected.
- Strict whole-project UI audit records 13 inherited issues outside Phase 1 in `D:/nexus2/web-phase1-audit.json`. These are a baseline backlog, not a passing full-product audit. New shell has no native select, forms, textarea or actionless buttons.
- The existing LanguageRuntime remains DOM-mutating and the legacy profile still has a 3D skin viewer; this task adds no new character/rendering implementation.
- Final full Node suite: 31 tests pass, including actual Miniflare account flow and HTTP rendering of all four new entry routes. TypeScript and changed-file ESLint pass. Final production build passes.
- Official DESIGN.md CLI lint could not run: the available Node runtime has no npm/npx CLI. Token document uses the required schema but CLI conformance remains unverified. No dependency was added solely to bypass this tooling limitation.
- Reduced-motion stylesheet is present; runtime emulation of reduced-motion, authenticated shell success, production-server browser and launcher-webview acceptance have not been performed. These are explicit remaining validation items, not inferred passes.
