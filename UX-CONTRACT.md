# NEXUS Web — shared behavior

Visual owner: DESIGN.md. Business evidence: WEB-AUDIT.md, db/auth.ts, auth routes, 0017/0018 migrations.

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
| --- | --- | --- | --- | --- |
| Navigation | platform/navigation.ts + NexusAppShell | App Router destinations | desktop / narrow disclosure | routes, keyboard, narrow browser |
| Dialog | NexusAppShell native dialog | interaction contract | navigation search / unavailable notifications | Escape, Tab, focus return |
| Form | Existing login/profile controls | existing auth/profile APIs | existing behavior / light presentation | existing regression suite |
| Scrollbar | Browser native via globals.css | user requested no scrollbar design | dialog internal geometry | browser overflow |
| Session | Existing auth/session + LanguageRuntime | HttpOnly cookie, server status | loading / guest / authenticated / unavailable | account tests, retry |
| Support | app/support/page.tsx + db/support/http.ts | server-authenticated account, D1 tickets/messages/outbox | cookie Website / Bearer native Launcher | isolated D1, Python bridge round trip, native Qt fixture |
| Search | Navigation destination registry + light-home.tsx | existing reachable public routes | local command search / home combobox | clear, no results, arrows, Enter, Escape, links |

The home combobox/listbox is owned by light-home.tsx; canonical native selects on legacy forms keep their existing behavior. This reset adds no CRUD, table selection, date or toast capability.

Session GET must not consume an entry. Never display email/token in header. Abort superseded reads and show retry on unavailable API; 401 leads to guest access. Existing POST entry lifecycle remains owned by LanguageRuntime.

Support uses explicit ticket pagination and monotonically increasing message cursors. Create/send retain one idempotency key across ambiguous retries; an acknowledged save clears the draft. Closed tickets disable sending and allow explicit reopening with version checks. Plain text rendering owns message safety. Visible screens poll every five seconds with backoff, cancellation and a request timeout. Authentication loss clears private history; a server account change clears previous selection/drafts. Native selection persists per account without storing text or credentials. Delivery is described as queued/delivered/under review, never as proof that staff have read a message. No attachments, browser chat token or simulated production replies are introduced.

Ctrl/Cmd+K opens section navigation; IME composition suppresses shortcut. Escape closes dialog; native modal behavior traps focus and isolates background. Search clearing returns focus; no matching section displays a recovery hint. No production mock user/project/notification data.

Narrow menu is a non-modal disclosure, with aria-expanded and a stable controlled nav ID. Escape closes; selecting link closes. It does not claim a focus trap.

Each new entry page has its own document title and accessible navigation. Existing routes remain reachable. Public metadata contains only public descriptions. Future route guards/privacy need server enforcement before private entity pages ship.

Motion uses CSS transform/opacity and a very subtle head/body response on the supplied rig. The original skin owns all eye pixels; no additional eye, pupil or eyelid geometry is permitted. Eye tracking is disabled pending a technique that preserves the original face. Cursor restores bounded .25 rad yaw / .09 rad pitch per user request; Search hover/focus takes priority at 3.5° / 1.75° using the world-space input-center target, and typing adds no impulse. Look settles to 95% in ~300ms, neutral in ~333ms; Search and cursor blend smoothly without a target snap. Pointer leave/blur removes look influence and leaves idle; re-entry restores Search focus priority. Rest × idle × damped look avoids rotation accumulation. 2.75-second breathing, opposite head compensation and 4.5-second micro sway stay small; seeded breathing variation is smooth and runs only every 4–8 seconds. Shared route transitions own a 200ms exit and 440ms entrance with up to 130ms staggering. NexusPublicHeader stays mounted across the main public routes. Navigation closes the menu and modal through the nexus:navigate event. Reduced motion bypasses delayed navigation, transitions and pointer tracking. Touch disables cursor tracking. WebGL pauses rendering offscreen and while hidden; unmount aborts loads and releases the context. Never intercept wheel events.

The gateway search is local destination navigation, not a public entity API. It does not persist unfinished queries in the URL. Arrow keys change the active suggestion, Enter opens it, Escape dismisses the list, and clearing restores input focus. Focus within the suggestion panel keeps it open. Users without a public directory see an empty state. No private catalogue or fixture activity is presented as production data.

The session read has an eight-second frontend timeout and a retry control. Authenticated users receive a nickname initial and a profile link; guests see login and registration. Social notifications, friends, achievements and public rankings retain explicit unavailable states. Existing authentication mutations, D1, permissions and profile editing remain their existing owners.

Localization: current surface uses RU explanations and established English product section names. The legacy language runtime is preserved; complete structured RU/EN translation belongs to the following frontend migration.



Search feedback never replaces native query/caret/selection/composition or submit ownership. Long and selected text use native rendering; mirrors are decorative and inaccessible to assistive technology. Grapheme identities survive append and partial replacement; bulk paste is silent and unanimated. Sound is opt-in and persistent, disabled by default; reduced motion affects bounce independently of sound. Existing Enter/arrow/Escape/category navigation is unchanged.

Character pose: original GLB/skin/face remain unchanged. Only exported shoulders and torso create the relaxed panel support pose; no elbow or pupil geometry. Resize fitting preserves hand contact across cameras, and reduced motion retains a static fitted pose. Search behavior, letter bounce and sound remain owned by existing components.

Global background owner: platform/global-background.tsx and .css, mounted once by RootLayout outside NexusPageTransition. Search, forms, dialogs, navigation and data contracts remain unchanged. Route changes adjust scene contrast without remounting animation nodes. Latest home brief removes character mounting.

Polish pass 2: ForceCore Production is the user-facing company name. Technical Flux exports, domains and integrations retain identity. Home layout and Creator image treatment change presentation only; search, auth, launcher links, route transitions and catalog content keep existing contracts. Accent color is owned by design/tokens.css.

Theme | platform/theme.tsx + obsidian.css | data-theme light/obsidian and nexus.theme storage | Light default, explicit saved choice, storage failure falls back to session | theme unit tests, route SSR; live browser acceptance pending. Theme changes must not remount forms/search or alter navigation/session state. ThemeToggle owns accessible name, pressed state, keyboard-native activation and focus indication.

Registration | email/password → six-digit confirmation → /profile/setup | verified user row plus server-derived nickname completion | account survives leaving setup; next email login resumes; nickname races handled by D1 unique indexes | isolated D1 end-to-end and migration tests; browser visual acceptance unavailable. Migration 0019 is required before deploying to existing databases.

Locale | app/i18n/provider + server + ru/en dictionaries | nexus_locale SSR cookie, nexus-language tab preference | ru default; en explicit; request-safe and independent of nexus.theme | dictionary/SSR/persistence tests and 20-route HTTP matrix. Language changes refresh RSC at the same URL; client form ownership, drafts, query, dialogs and auth remain with their existing components. Built-in field validation is localized without changing constraints. Unknown technical error text uses a shared localized fallback; user content is preserved.

Checkout intent owner: app/checkout-operation.ts and app/api/store/checkout/route.ts. Persist the account-derived operation key in sessionStorage before POST, retain on unknown/202, send the frozen account ID for server comparison. D1 receipts bind canonical payload and order atomically. GET status is authenticated and account-scoped; it never retries provider delivery. Existing purchase feedback/navigation remains unchanged. Missing/corrupt browser storage blocks dispatch. Provider reconciliation of STARTED/UNCERTAIN requires an approved authoritative provider contract; no new staff grant is introduced.

Checkout receipt completion requires readable, validated 201 JSON with an order ID and HTTPS checkout URL or explicit local DEV result. Failed bodies retain an UNCERTAIN journal. Recovery checks account-scoped status before dispatch; only an absent receipt permits retry with the original key. Confirmed completion clears that intent so a deliberate later purchase receives a new key. Browser-close/cross-tab recovery is not guaranteed by sessionStorage.
