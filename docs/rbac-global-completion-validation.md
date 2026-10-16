# NEXUS RBAC Global Increment — проверенный промежуточный checkpoint

**NOT_READY. Global Increment не завершён.** IMPLEMENTATION_COMPLETE, READY_FOR_OWNER_REVIEW и READY_FOR_INTEGRATION_TESTING не присвоены. PRODUCTION_READY не присвоен. Это сохранённый checkpoint единой задачи, а не новый инкремент и не отчёт о полном закрытии A–L.

Последний финальный прогон Continuation 3: **99 tests / 98 PASS / 0 FAIL / 1 SKIP**, TypeScript exit 0, changed-source ESLint exit 0. Актуальные результаты и ограничения — в разделе Continuation 3; предыдущие разделы сохранены как история.

## Исходное состояние

Репозиторий D:/nexus-work/website_NexusMC, ветка codex/nexus-rbac-implementation, HEAD 6bdc5897441f87590c63040164bf89076b2b0716. Baseline D:/nexus-baselines/rbac-global-20261010T205336Z содержит manifest.json, git-state.json и исходники разрешённых категорий. Существующее грязное дерево сохранено; файлы не восстанавливались, нормативные документы не менялись.

Матрица v1.6.2 SHA256 120a24d10536a91903d1f674ccb5b0782c77d104c6f73e5fd8ed58d32c542064; endpoint map v1.6.4 b859b0726335cfc8c2dfa1aff357974d3d53058965e2d81689df10c0bb6ea7d5. Оба security cases v1.6.2 имеют одинаковый SHA256 fca27e722f25e8f9c4ac98ac69e2706d6d4cce67e061161dc17e2b9b0999ab3c. Совпадение не стало поводом для изменения файлов.

## Реальные исправления

| Дефект | Исправление | Доказательство |
|---|---|---|
| tag/name-style списывали кредит до сохранения | Настройка, обычный activity receipt и debit находятся в одном D1 batch; право/кредит/глиф/точная сессия проверяются в SQL | db/cosmeticWrite.ts, оба profile route; tests/rbac-cosmetic-write.test.mjs: реальные handler и D1, rollback при ошибке receipt/debit, конкурентный последний кредит, блокировка аккаунта, чужая/отозванная сессия |
| Support permit мог устареть до commit | HTTP передаёт серверный UserWriteContext; create/message/status проверяют current account/session/role/deny в первом SQL mutation; ownership/version сохранены | db/support/http.ts, service.ts; rbac-support-write-fence: изменение сессии/аккаунта/deny/role перед batch не оставляет message/outbox/version; rbac-ticket-read: настоящие Worker/auth/D1 |
| status мог записать receipt по совпавшему snapshot после неуспешного UPDATE | INSERT status receipt требует changes()>0 | service.ts; существующие concurrent close/version tests |
| Login мог выдать сессию после конкурентного password reset | Session INSERT SELECT сравнивает активный аккаунт и точный проверенный hash/salt; rehash возвращает verifier отдельно, исходный snapshot не мутирует | db/auth.ts, Website/Launcher login; rbac-password-session-fence, account-flow и auth-release-security |
| Offboarding доверял уже устаревшей сессии issuer после ответа authorizer | Точная текущая сессия, active issuer и отсутствие role.revoke/global deny проверяются в CAS SQL; self-offboarding отклонён | db/rbac/revocation.ts, rbac-revocation: fixture authorizer отзывает сессию/добавляет deny до commit; ничего не блокируется |
| Evaluator разрешал совпадающие неизвестные project names | Known-project allowlist | evaluator.ts, rbac-foundation |
| Assignment errors пропускали произвольный uppercase suffix после разрешённого prefix | Только точные публичные коды | assignmentRequests.ts, rbac-assignment-lifecycle: sentinel provider error не выходит наружу |
| Новый cosmetic SQL builder мог принять prototype key | Object.hasOwn и allowlist credit kind | rbac-cosmetic-write: __proto__, constructor, неизвестный kind и NaN отклонены |

Никаких новых staff/store permissions не выдано. Рабочие grant/revoke endpoints, offboarding authorizer, factor provider и независимый witness не включены. Unbound support(db) — внутренний repository/bridge и явные fixtures, не auth boundary; production user HTTP всегда создаёт bound context. Обычные activity/store/support receipts не названы неизменяемым аудитом.

## Контрольные точки

| Точка | Статус | Что доказано / что осталось |
|---|---|---|
| A | PARTIAL | 70 route files, 92 handlers + 11 Worker entries = 103 строки. Source inventory обновлён; полная семантическая проверка всех строк НЕ завершена |
| B | PARTIAL | Own-ticket boundary и отдельные commit fences; evaluator остаётся закрытым для staff; единый runtime guard для всех permissions отсутствует |
| C | PARTIAL / BLOCKED | Passive intent/CAS/replay тесты; effective grant model и допустимые approvers не активированы |
| D | BLOCKED | Context-bound evidence/contracts/default deny; нет реального MFA/re-auth provider и утверждённой qualification модели |
| E | PARTIAL | Legacy containment сохранён; описанные write races закрыты; остальные user/service writes и внешние эффекты не закрыты глобально |
| F | PARTIAL / BLOCKED | Local offboard transaction + issuer fence проверены; default authority absent; нет подтверждённого внешнего revoke/recovery/transfer |
| G | BLOCKED | Hash chain/triggers/CAS и отрицательные fixture tests; нет независимого deployed witness, durable trust root/high-water и доказательства immutable storage |
| H | PARTIAL | Website/Launcher API и Support тестируются локально; реальные Python/Telegram/Discord/game consumers, GUI и external revoke не проверены |
| I | PARTIAL | SQL 0022–0026 на новой isolated D1: preservation/FK/index/trigger/repeated SQL failure PASS. Это не проверка реального migration ledger/rollback в staging |
| J | PARTIAL | Все 69 ID представлены со статусами, no helper-only promotion; нормативная effective policy не реализована полностью |
| K | PARTIAL | Новые негативные/race/rollback проверки проходят; полная attack matrix по всем маршрутам отсутствует |
| L | PARTIAL | Безопасный Node suite, TypeScript и changed-source ESLint проходят; prod-config build/start запрещены и не запускались |

Статусы permissions: **0 IMPLEMENTED, 5 PARTIAL, 63 NOT_IMPLEMENTED, 1 BLOCKED_BY_POLICY**. Полная таблица: rbac-global-permission-matrix.md. Карта: rbac-global-endpoints.csv. В текущем срезе адресно проверены 8 пользовательских HTTP mutations (2 cosmetics, 2 login, 4 support) плюс внутренние helpers/offboarding. Это не означает 8 полностью мигрированных endpoints; число всех чувствительных endpoints требует завершения семантической классификации, его нельзя вывести из 103 строк автоматически.

## Проверки и команды

Рабочая директория всех команд: D:/nexus-work/website_NexusMC. Node C:/Program Files/nodejs/node.exe. Не использовался npm test, потому что он запускает обычный build.

```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded}|Sort-Object Name|ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
```

- Focused boundary/auth/assignment suite: 11 PASS, 0 FAIL, 27500.9368ms.
- Initial broad concurrency=2: 87 tests, 83 PASS, 3 FAIL, 1 SKIP, 90120.8044ms. Исправлены: mutable rehash snapshot; неполный cosmetic payload фикстуры; новый auth import/session metadata в HTTP fixture. Условия защиты не ослаблялись.
- Subsequent concurrency=2: 88 tests, 86 PASS, 1 FAIL, 1 SKIP, 96753.4272ms. Fail внутри Miniflare SynchronousFetcher assertion message.id при prepare в account-flow, не authorization assertion. Отдельный повтор account-flow: 1 PASS, 27429.7678ms. Надёжность этого параллельного runner не доказана.
- Final broad sequential: **88 tests, 87 PASS, 0 FAIL, 1 SKIP**, 128621.9709ms.
- После последнего узкого изменения builder allowlist: `node --test tests/rbac-cosmetic-write.test.mjs tests/rbac-support-write-fence.test.mjs tests/rbac-revocation.test.mjs`: **6 PASS, 0 FAIL**, 8514.9624ms. Новый pure negative test добавлен после broad run; нельзя заявлять, что broad run содержал все 89 текущих tests.
- `node --test tests/rbac-global-migrations.test.mjs`: 1 PASS, 2371.6359ms. Только новая Miniflare D1; 0022–0026 прямым batch, без Wrangler/production/рабочей БД.
- `node --test tests/rbac-password-session-fence.test.mjs tests/account-flow.test.mjs`: 2 PASS, 23770.4272ms; после сохранения immutable snapshot focused auth/cosmetic suite: 10 PASS, 40835.6827ms.
- `node --test tests/support-http.test.mjs tests/rbac-support-write-fence.test.mjs`: 2 PASS, 9892.858ms.
- Финальный повтор TypeScript: exit 0. Финальный changed-source ESLint: exit 0.

Точная ESLint команда:
```powershell
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/cosmeticWrite.ts db/auth.ts db/rbac/evaluator.ts db/rbac/assignmentRequests.ts db/rbac/revocation.ts db/support/service.ts db/support/http.ts app/api/profile/tag/route.ts app/api/profile/name-style/route.ts app/api/auth/login/route.ts app/api/launcher/auth/login/route.ts tests/rbac-cosmetic-write.test.mjs tests/rbac-support-write-fence.test.mjs tests/rbac-password-session-fence.test.mjs tests/rbac-global-migrations.test.mjs tests/rbac-foundation.test.mjs tests/rbac-assignment-lifecycle.test.mjs tests/rbac-revocation.test.mjs tests/support-http.test.mjs
```

SKIP: localized live SSR branch при пустом NEXUS_WEB_TEST_URL. Исключены live web-shell, Wrangler local migrator, Python/Qt bridge/process/roundtrip suites: не подтверждены их runtime isolation/совместимость с closed staff; не запускать их автоматически. Production build/start, GUI/browser, реальные Telegram/Discord/email/payment/R2/game integrations не выполнялись. Outbound в новых D1 fixtures запрещён; network transport/providers заменены явно указанными test adapters. Fixture authorizer/witness не являются настоящими MFA/аудитными доказательствами.

## Остаточные проблемы и следующий checkpoint

1. **A остаётся PARTIAL. Следующий безопасный шаг: завершить семантическую карту оставшихся own-profile, payment, creator upload/finalize и non-HTTP consumers**, с классификацией permissions/scope/identity/audit/side effects. Source markers не считать подтверждением.
2. Подтверждённая незакрытая финансовая проблема: db/store.ts activateOrder отдельно меняет PAID, grants, credits, subscriptions и audit; app/api/payments/webhook/route.ts считает любой уже существующий payment_event duplicate даже при RECEIVED после ошибки. Нужны atomic local effects, durable idempotency/recovery и отдельный контракт uncertain game delivery; это инженерная работа, не только policy blocker. Код этих путей здесь не изменён.
3. profile nickname вызывает внешний rename до unfenced локального UPDATE и пишет String(error) в лог; skin overwrites фиксированный R2 key до локального UPDATE; старые name-color/cosmetics/frame/background paths не имеют новых fences. Creator upload/finalize и checkout также не закрыты глобально. Не заявлять отсутствие известных обходов/races.
4. Cosmetics без explicit idempotency receipt: повтор нового запроса с новым купленным кредитом может снова потратить его. Новый batch закрывает partial failure и last-credit race, не полный replay lifecycle.
5. Offboarding только internal/default closed, account-wide scope требует решения Owner; восстановление active может оживить Figura/legacy-dependent доступ. Не добавлен unsafe restore. Нужно approved recovery с полным invalidation и independent evidence.
6. Надлежащий успешный/отклонённый privileged audit во всех legacy gates отсутствует; append chain/triggers можно обойти DB administrator. Независимый witness и durable trust root не существуют. Не создавать self-signed fixture вместо провайдера.
7. Реальные assurance/provider integration и service credential lifecycle не подтверждены. Related Python sources известны из прежнего inventory, но полный semantic consumer audit и external revoke не доказаны.

Owner: утвердить roles/scopes/ограничения для предложенных store IDs (docs/rbac-store-permission-proposals.md), допустимых назначающих/approvers и recovery/account-wide revocation, действительную qualification и freshness/provider модель, независимый witness trust/retention и service-principal contracts. Никакие новые rules не приняты по умолчанию. Это не запрос включить доступ до завершения engineering.

Полный Global Increment и переход зависимых checkpoint gates остаются незавершёнными. Продолжение: A semantic review → исправление оставшихся доказанных user/service races → relevant tests/diff → обновление карты, затем зависимые B–L только при выполненных критериях.

## Diff и безопасность

Собственный diff относительно нового baseline: docs/rbac-global-files.json и docs/rbac-global.patch. Он отделяет эти изменения от более раннего пользовательского dirty tree. Не выполнялись reset/clean/restore, commit/push/PR/deploy, production migrations, обращения к внешним сервисам или чтение сохранённых секретов/.env/private keys. Новых активных назначений нет. Миграционные проверки затронули только созданные тестовые D1.

`git diff --check` по всему ранее грязному дереву обнаружил pre-existing blank EOF в app/download/page.tsx, app/profile/page.tsx и vite.config.ts; эти файлы не правились. Это не глобально чистый diff-check. Проверка собственного baseline diff отмечается отдельно.

## Продолжение: route semantics/payment/entitlement

Это та же задача Global Increment. Snapshot до правок: D:/nexus-baselines/rbac-global-continuation-20261010T212656Z (263 разрешённых source files). Branch/HEAD повторно подтверждены без изменений. Пользовательское dirty tree и нормативная v1.6.2 сохранены. Финансовая проблема из исторического пункта 2 выше исправлена; следующие ограничения заменяют ранний список в отношении затронутых путей.

### Реальные найденные и исправленные дефекты

| Причина | Фактическое исправление | Проверка |
|---|---|---|
| PAID записывался раньше grants/credits/audit; RECEIVED ошибочно считался завершённым duplicate | db/storePayment.ts + app/api/payments/webhook/route.ts: pending-to-final CAS, случайный settlement token, единый batch для effects/audit/event acknowledgment; RECEIVED повторно обрабатывается | tests/store-payment-integrity.test.mjs, реальные HTTP modules и новая Miniflare D1 |
| Подпись не обеспечивала достаточную привязку к намерению | Ограниченные exact bytes и HMAC verification; exact fields; stored provider/reference/amount/currency; identity берётся только из сохранённого order | Invalid signature/ref/order/amount/currency отвергнуты, grants остаются нулевыми |
| Checkout доверял недостаточно зафиксированному каталогу и сессии | app/api/store/checkout/route.ts: server-only price/product snapshot, exact live cookie/account/catalogue membership in first SQL; order + audit atomic; upstream redirect:error and 15s timeout | Forged userId/price/unauth rejected; no extra rows; provider is explicit local fixture |
| Legacy helper мог выдавать права без verified settlement | db/store.ts activateOrder/grantProduct/revokeOrderEntitlements закрыты; действующий signed webhook использует atomic settlement | Direct helper attempts reject; store HTTP gate regression remains closed |
| Rate limiter read/write race | Один conditional UPSERT RETURNING; достигнутый лимит не увеличивается/не разрешает лишние попытки | 20 параллельных запросов: ровно 3 разрешены, persisted count=3 |
| Creator revision создавалась даже если project upsert отказал чужому владельцу | app/api/v1/submissions/route.ts: own project, exact active launcher session + live CREATOR, project/revision/audit/receipt one batch | Foreign project 409/no revision; concurrent same key one revision; audit failure full rollback |
| finalize/withdraw и upload writes использовали старые snapshots | db/controlPlane.ts + соответствующие submission/uploads handlers: current state/version, owner or existing EDIT/MANAGE, exact session/active account/live CREATOR at commit; VIEW collaborator denied | Stale and racing transitions, revocation at R2-to-D1 boundary; actual upload/part/complete HTTP with R2 adapter and real D1 |
| Frame/background/name-color/tag selection писались после отдельной проверки прав | db/profileCosmeticWrite.ts; frame/background/name-color/profile cosmetics PATCH: rights and exact session in SQL, activity/audit where applicable in same batch | Foreign/expired/revoked grants, deleted session, between-check revoke and rollback verified |
| Skin/Figura overwrote active shared object before D1 commit | app/api/profile/skin/route.ts, worker/index.ts: unique object keys, current token/session/account at D1 mutation; skin old-value CAS; Figura local pointer removal before object cleanup | Old object/reference preserved when upload hook revokes access; R2 is a Map fixture, not remote R2 |
| session restore overwrote remaining_entries from stale snapshot | app/api/auth/session/route.ts conditional atomic decrement plus active account/live expiry | Three requests consume only two entries; block between lookup/write consumes none |
| is_admin/is_technical_admin still enabled closed build bypass | app/api/launcher/build-access/route.ts technical bypass always denied until actual approved staff policy | Actual route with forged legacy flags: CLOSED false; ordinary OPEN remains true |
| Arbitrary provider/storage messages entered logs; cross-origin auth mutation accepted | Nickname/register logs retain stable event only; db/authRateLimit.ts rejects foreign Origin before DB writes | Cross-Origin 403/counter unchanged; failed handlers redact private error sentinels |

### Audited boundaries and evidence limits

rbac-global-endpoints.csv contains **103 entry rows**: 70 route files / 92 HTTP exports + 11 Worker entries. Every entry is classified: **92 identity/private/service/global-write**, **11 public read/derived display**. Public Minecraft cosmetics is counted as sensitive because GET can run fallback writes. This classification is not 103 end-to-end PASS results. **49 rows** retain source-only or mixed source evidence; **54** have narrower local transaction/containment/auth-regression evidence. Individual remaining gaps are explicit per row. Complete normative RBAC migration/attack coverage remains PARTIAL, not IMPLEMENTED.

Reviewed subjects: cookie/bearer/OTP/session/game credentials; own order/entitlements/profile; legacy closed admin/store; creator project/collaborator/upload/submission; provider HMAC settlement; support owner operations; bridge server key and fixed destination; staff events/reconcile denied; Telegram ingress as data, not staff authority; Figura service mint and avatar tokens; public release/catalogue/profile/asset endpoints. Installed vinext image parser requires normalized local path/same origin, width/content-type restrictions; dependency read is source evidence, no real image service run.

Important remaining local/provider engineering: nickname external rename still precedes local unfenced mutation; Launcher login/setup whitelist synchronization and post-commit activity are separate effects; game tickets only require any live launcher session rather than their exact issuer; cosmetics GET fallback CAS is not linearizable effective-access enforcement; mirror legacy grants/revocation require reconciliation; creator replay receipts do not bind a payload hash, and multipart part ordering/transport reconciliation is not guaranteed. Do not enable dormant review/publish/admin business paths before their own atomic audit/authorization implementation.

### Actual payment/entitlement lifecycle

Existing orders.metadata_json stores the server catalogue snapshot; no second intent/payment model was introduced. Intent creation verifies exact session and catalogue at commit. Provider initiation occurs after local order/audit persistence; only a valid HTTPS checkout response binds reference while order remains PENDING. No real provider was contacted.

Signed event verification precedes persistence. payment_events unique(provider,event_id) plus exact body hash binds repeat identity. RECEIVED is a durable recovery state, not an acknowledgment of completed effects. One D1 batch conditionally transitions the exact pending order and issues subscription, entitlements/user_entitlements mirrors, user_tags, applicable design/server credits and ordinary audit; only the winning random settlement token can write effects. Event acknowledgment is in that batch. Audit failure rolls all effects back; response lost after successful batch is recovered by duplicate receipt without another grant. Different final events cannot downgrade PAID; late PAID after canceled/failed is denied. Account blocked before commit remains pending with no effects.

Existing monthly subscription behavior (30 days, ACTIVE and expiry mirrors) is retained; source_order_id UNIQUE prevents another subscription from the same order. Product characteristics/price are server snapshots; caller cannot set price/quantity/user. Checkout does not spend a monetary wallet: no money-balance purchase path exists in inspected routes. Existing cosmetic-credit debits remain atomic with settings/activity and last-credit tests.

Refund is recorded BLOCKED with REFUND_POLICY_UNAPPROVED; chargeback is outside accepted event types. No rights are automatically deleted. Historical PAID without settlement evidence, pending without validated snapshot, or missing provider reference are denied with reconciliation-required/reference-not-bound errors. No silent historical repair or replayed external initiation occurs.

**Payment PARTIAL / entitlement PARTIAL:** provider format/authoritative verification and reconciliation are unverified; client checkout idempotency key/intent TTL are absent; uncertain initiation may leave unbound pending intent that needs authoritative reconciliation. A bound signed webhook arriving early cannot be acknowledged until binding exists. Existing delivery_claims can persist QUEUED, but no RCON/game dispatch occurs inline; idempotent dispatcher, fencing and uncertain-outcome reconciliation are required before enabling that external delivery. R2 orphan/cleanup and cross-system atomicity are not proven by fixtures.

### Migration evidence

0027_store_payment_integrity.sql is additive: orders.settlement_token nullable; subscriptions.source_order_id nullable FK to orders and partial unique index. It changes no old statuses/grants/balances. Applied **only to newly created fixture D1 databases**, never a working database. Actual SQL preservation, FK rejection, duplicate-source rejection and atomic failure of repeated raw SQL were tested. Raw ALTER is not idempotent; no claim that migration ledger/staging full-history replay/rollback was verified. Existing Drizzle journal stops before these manually managed migrations; intended D1 migration ledger must be reconciled in isolated staging before rollout. Do not replay the full historical directory blindly.

### Checks after the final source changes

Working directory: D:/nexus-work/website_NexusMC; node executable C:/Program Files/nodejs/node.exe. No npm test/build/start/dev, remote Wrangler, application process, deploy, push or commit.

```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded} | Sort-Object Name | ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
```

Final run: **97 tests / 96 PASS / 0 FAIL / 1 SKIP, 179813.4583ms**. Earlier continuation run before later session/creator/worker changes: 95 / 94 PASS / 0 FAIL / 1 SKIP, 161682.8784ms; it is superseded by the final run. Targeted final payment/creator/profile suite: 7 PASS / 0 FAIL, 15718.6957ms. Auth/session/legacy/profile focused suite: 11 PASS / 0 FAIL, 28806.5943ms. New creator artifact route test: 1 PASS, 3805.7143ms. Tests compare persisted rows, balances, states, reference preservation and rollback, not just response status. Some existing release/UI/staging-artifact tests are source assertions and are not integration evidence.

New fixture business modules use real isolated D1 and actual route/helper code. Auth identities are stubbed only in narrow write-race fixtures; full auth is separately exercised by account-flow, auth-release-security, password-session-fence and ticket-read tests. R2/payment transport adapters are explicitly test-only; no real assurance/witness was substituted. New Miniflare outbound handlers reject egress; fixtures use .invalid destinations and explicit local-only keys. This is no assertion of exhaustive OS/network monitoring.

TypeScript exit 0. ESLint below exit 0 with no warnings:
```powershell
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/store.ts db/storePayment.ts db/profileCosmeticWrite.ts db/controlPlane.ts db/cosmetics.ts db/authRateLimit.ts app/api/store/checkout/route.ts app/api/payments/webhook/route.ts app/api/v1/submissions/route.ts 'app/api/v1/submissions/[id]/finalize/route.ts' 'app/api/v1/submissions/[id]/withdraw/route.ts' 'app/api/v1/submissions/[id]/uploads/route.ts' 'app/api/v1/uploads/[uploadId]/complete/route.ts' 'app/api/v1/uploads/[uploadId]/parts/[partNumber]/route.ts' app/api/me/cosmetics/frame/route.ts app/api/me/cosmetics/background/route.ts app/api/profile/skin/route.ts app/api/profile/name-color/route.ts app/api/profile/cosmetics/route.ts app/api/profile/nickname/route.ts app/api/auth/session/route.ts app/api/auth/register/route.ts app/api/launcher/build-access/route.ts worker/index.ts tests/store-payment-integrity.test.mjs tests/creator-write-integrity.test.mjs tests/creator-artifact-integrity.test.mjs tests/profile-cosmetic-integrity.test.mjs tests/session-restoration-integrity.test.mjs tests/auth-release-security.test.mjs tests/rbac-legacy-containment.test.mjs
```

SKIP: live localized SSR without NEXUS_WEB_TEST_URL. Six excluded suites require separate runtime/GUI/process/migrator isolation review. Ordinary build configuration contains working bindings, so no production-config build was run. Real Telegram/Discord/email/payment/game/R2, GUI, deployed TLS/isolation, external credential rotation/revoke and process restart were not tested here. Changed tracked source diff-check exit 0; existing unrelated whole-tree EOF warnings remain historical.

### Readiness, Owner decisions and next checkpoint

Permissions unchanged: **0 IMPLEMENTED / 5 PARTIAL / 63 NOT_IMPLEMENTED / 1 BLOCKED_BY_POLICY** (69). Store proposals are still unapproved; catalogue staff management, manual grants/revoke, staff events/reconcile/admin/review/publish stay closed. Existing CREATOR fences preserve restricted legacy owner functionality, not normative role assignment. No roles were assigned.

Owner decisions: approve exact proposed store permission IDs/scopes; define refund/chargeback/revocation for already used credits/subscriptions and legacy orders; define payment-provider signed schema/authoritative reconciliation/idempotency/expiry; approve role issuer/assurance/recovery and independent witness trust model. Actual adapters and isolated staging proof are required in addition to approval; a flag or fixture is insufficient.

Next exact checkpoint: harden nickname/whitelist with durable authorized intent and reconciliation (no external action until separately authorized); bind game credential to issuer; finish mirror revocation/effective-access and request replay contracts; test R2 multipart serialization/orphan handling and creator payload replay mismatch; then isolated migration-ledger/provider/service/consumer staging after isolation and owner authorization. Audit witness and assurance remain unavailable. Complete attack matrix and cross-system consumers remain unverified. **NOT_READY** is retained; no claim of completed Global Increment or production readiness.

Cumulative diff: docs/rbac-global.patch. File hashes/line counts include continuation delta against the preserved snapshot: docs/rbac-global-files.json. No normative, secret or production file was overwritten.

## Continuation 3 — nickname, game issuer and external-effect replay

**NOT_READY. Same Global Increment, not a new increment.** Staff/store gates remain closed; no normative permissions/assignments changed. Snapshot before edits: D:/nexus-baselines/rbac-global-continuation3-20261010T220532Z, 285 permitted source/document files. Branch/HEAD unchanged; previous cumulative source hashes matched this snapshot. Own delta uses that snapshot; cumulative patch uses the preserved original Global baseline. No credentials, external services, production/staging DB, remote Wrangler, build/start, deployment, commit, push or destructive Git operations.

### Fixes and actual evidence

| Boundary | Confirmed fix / evidence | Limit |
|---|---|---|
| Nickname | PATCH no longer calls rename. nicknameIntent reserves user/key/hash/exact cookie/current nick/paid entitlement; active user/target uniqueness, activity atomic. Finalization rechecks issuer/account/nick/entitlement/intent version. | HTTP default has no adapter and persists BLOCKED/PROVIDER_CONTRACT_UNVERIFIED. Website currently lacks new Idempotency-Key protocol; no successful UI claim. Legacy entitlement mirror provenance and expected UUID/account-version need further review |
| Nickname recovery | Real D1 + explicit local adapter: stale issuer, concurrent rename, rejection, timeout before/after effect → UNKNOWN, replay/mismatch, blocked finalization, audit rollback, stale result and confirmed-only recovery without another rename. | SENDING/UNKNOWN/BLOCKED retained indefinitely; no automatic retry, compensation or release. Session-expiry/reauthorization recovery not approved |
| Whitelist | Existing rename is whole-file read/write + separate reload, no CAS/idempotency/authoritative operation query. Removed from nickname route. | Real adapter BLOCKED; setup/login whitelist side effects remain source-reviewed risks. No real server called |
| Game | Additive issuer context; exact session hash/account/nick/expiry + fixed audience/operation/version; atomic one-time consume. Real route/D1 tests: another account/session, revocation between lookup/commit, block/expiry, bad audience/operation/version, missing legacy context, replay and parallel one winner. | Narrow auth fixture; not real game-client integration. Legacy ticket without context denied |
| Launcher/game consumer | Read-only D:/nexus2/launcher-next/nexus_account.py:213 and launcher_core.py:257, equivalent D:/nexus-work/launcher: only ticket forwarded to game. | New verifier requires exact authenticated issuer context. Integration/reconnect BLOCKED; no Launcher bearer automatically passed to Java/mods; secure exchange contract needed |
| Creator receipts | SHA-256 exact body bytes, scoped actor/operation/resource/key; post-CAS receipt check also validates hash. NULL legacy/different payload → 409. Actual create/upload init/complete D1 tests; transition helper tests. | JSON formatting/order changes count as different payload. Explicit client expectedVersion/parent-revision contract and complete finalize/withdraw HTTP coverage not closed |
| Multipart init | Durable hash/exact issuer/parent version/upload/object intent before createMultipartUpload. UNKNOWN never recreated; known multipart ID reused after local audit rollback. Actual route/D1 + call-count R2 fixture proof. | No authoritative multipart query/abort/GC; real R2 and SDK timeout behavior unverified |
| Multipart part | Durable upload/part/hash/size execution before R2; confirmed duplicate reads saved result, mismatch rejects; SENDING/UNKNOWN cannot resend. Part row + confirmed claim + ordinary audit atomic; audit/revoke rollback and no-repeat tested. | No remote part reconciliation; pending claims retained, no unsafe lease takeover. Body buffering/limits need further hardening |
| Completion | Frozen server D1 manifest, contiguous parts from 1, total size and confirmed effect evidence; client part lists rejected. Unknown complete never resent; head/get/full expected digest can recover known object and finalize local attachment. | Actual HTTP/D1 + R2 fixture before/after-effect timeout, gap, mismatch, rollback proof; not real R2 consistency. Orphan cleanup not implemented |

Ordinary activity/control_plane_audit records are mutable; no independent witness/immutable guarantee. New helpers do not establish normative staff assignment or trustworthy legacy entitlement provenance.

### Replay/reconciliation inventory

| Workflow | Identity, binding, boundary | Recovery/retention |
|---|---|---|
| Nickname | user/key + normalized nick/derived UUID hash + exact cookie; expected old nick/intent version; reservation and finalization batches | CONFIRMED-only local finalize; UNKNOWN/SENDING never resends/compensates, no automatic expiry. Real provider/expired issuer recovery BLOCKED |
| Game | random token stored as hash, exact issuer/user/nick + audience/operation/version; one-time UPDATE | Existing maximum 12h retained; new issuance replaces prior user ticket; logout/reset/offboard invalidation preserved. Game exchange migration BLOCKED |
| Creator create/finalize/withdraw | actor/operation/resource/key + exact bytes; snapshot CAS + receipt/audit batch | Receipts retained, legacy NULL denied. Client parent-version contract outstanding |
| Upload init | actor/submission/key/hash/session/parent version, durable intent before R2 | Existing 24h upload expiry; known ID can retry local commit, UNKNOWN cannot recreate. No automatic deletion of uncertain evidence |
| Part | upload/part + digest/size + execution; durable reservation then atomic record/claim/audit | Confirmed duplicate no send; mismatch and uncertain blocked. Remote query/GC absent |
| Complete | upload/server manifest hash/execution; object verification then local artifact/audit/receipt batch | Unknown without object blocked; exact ready object permits read-only-query recovery. No automatic cleanup |
| Payment/grants | existing provider/event ID/raw hash/order/ref/amount/currency + winning settlement token, atomic local effects | Tests rerun; client initiation idempotency/TTL/provider reconciliation/refund/legacy repair still BLOCKED/incomplete; no provider called |
| Cosmetic credits | current session/style/last credit in one setting/activity/debit batch | No full request-id receipt; fresh retried request may spend another available credit. Outstanding engineering |
| Session restore | exact cookie + current expiry/account, atomic bounded entry decrement | Accepted restore consumes entry per request, not replay-idempotent; concurrency verified |
| Support writes/outbox | existing event/hash/owner/version/fence; message/outbox atomic before delivery; leases/fencing/uncertain state | Existing local tests rerun; staff actions closed, actual Telegram/process/GUI not tested here |
| Offboard/external revoke | existing request hash/version/execution/issuer fence, atomic local block | External dependencies stay BLOCKED; no automatic successful revoke/recovery/transfer |
| Skin/Figura/R2 pointers | existing unique keys + fenced local pointer commit | Orphan/cleanup races remain source-reviewed; no unsafe compensation or delete added |
| Setup/login whitelist, delivery claims, entitlement mirrors | separate external effects/queues/mirrors | Source-reviewed, no authoritative dispatcher/query/legacy mirror repair. Remain unresolved |

### Migrations, inventory and next checkpoint

New additive migrations: 0028 game issuer context (old tickets unbound); 0029 nickname intents/active-user and case-insensitive target uniqueness; 0030 nullable request hash (old receipts not falsely trusted); 0031 multipart initialization/part/completion intents. Only newly created Miniflare D1 fixtures with known minimal schemas; FK, uniqueness/concurrency, audit rollback and repeated raw SQL failure exercised. Historical migrations unchanged; no runtime bootstrap for these new tables, no working DB application or historical directory replay. Actual migration ledger/staging rollback remains unverified; prior 0027 limitation retained.

103 rows: **49 source-only/mixed, 54 narrower local evidence, 0 claimed globally complete normative/end-to-end rows**. Updated endpoint evidence remains distinct from full-client/remote scenarios. 69 permissions unchanged: 0 IMPLEMENTED / 5 PARTIAL / 63 NOT_IMPLEMENTED / 1 BLOCKED_BY_POLICY; no helper-based promotion.

Owner/provider decisions: serialized authoritative whitelist CAS/idempotency/query; game issuer-proof/reconnect exchange without handing launcher bearer to mods; expired-issuer intent recovery; effective entitlement provenance/refund/legacy mirrors; store IDs/scopes; role issuer/assurance and independent witness. Engineering remaining: explicit client parent/version contracts, cosmetic request replay, safe authorized R2 GC/recovery, remaining 49 source/mixed rows and non-HTTP consumers.

Next checkpoint: issuer-proof and whitelist adapter contracts; creator client-version and cosmetic replay; authorized version-fenced reconciliation/GC; then remaining sensitive routes. Remote staging requires separate isolation/authorization. **NOT_READY — Global Increment continues.**

### Final verification — Continuation 3

Final source run: **99 tests / 98 PASS / 0 FAIL / 1 SKIP, 193955.8991ms**. Earlier runs (164648.8586ms and 203149.395ms, same counts) preceded later changes and are not final evidence. Final TypeScript and changed-source ESLint exit 0. Focused runs: initial issuer/auth/containment 5 PASS; later local creator/nickname/game 4 PASS; artifact reconciliation expanded during final suite. No new source edits after final suite started.

Working directory: D:/nexus-work/website_NexusMC. Exact final commands:

```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded} | Sort-Object Name | ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/controlPlane.ts db/nicknameIntent.ts app/api/profile/nickname/route.ts app/api/launcher/game-ticket/route.ts app/api/minecraft/game-ticket/verify/route.ts app/api/v1/submissions/route.ts 'app/api/v1/submissions/[id]/uploads/route.ts' 'app/api/v1/submissions/[id]/finalize/route.ts' 'app/api/v1/submissions/[id]/withdraw/route.ts' 'app/api/v1/uploads/[uploadId]/complete/route.ts' 'app/api/v1/uploads/[uploadId]/parts/[partNumber]/route.ts' tests/nickname-intent.test.mjs tests/game-ticket-issuer.test.mjs tests/rbac-legacy-containment.test.mjs tests/creator-write-integrity.test.mjs tests/creator-artifact-integrity.test.mjs
```

SKIP: live localized SSR without NEXUS_WEB_TEST_URL. Six excluded suites retain their prior runtime/GUI/process/migrator isolation limits. No build, app/server/browser launch or real provider/R2/game/Telegram/Discord/email call. New fixture outbound handlers reject egress; adapters are explicit local objects. No claim of exhaustive OS network monitoring. Ordinary source assertions remain source assertions, not D1/browser evidence.

Own source/test/SQL/document delta: **22 files + 2 generated artifacts**; exact paths/hashes/baselines in docs/rbac-global-files.json. Cumulative Global delta: 65 files + generated patch/manifest. Generated artifacts excluded self-hash recursion. Patch parsed by `git apply --numstat` without applying it; own patch added trailing whitespace 0; unexpected pre-edit snapshot drift 0. Historical whole-tree EOF warnings are unchanged. No normative file edits or permission status promotion.

Changed paths in this continuation:

```text
app/api/launcher/game-ticket/route.ts
app/api/minecraft/game-ticket/verify/route.ts
app/api/profile/nickname/route.ts
app/api/v1/submissions/route.ts
app/api/v1/submissions/[id]/finalize/route.ts
app/api/v1/submissions/[id]/withdraw/route.ts
app/api/v1/submissions/[id]/uploads/route.ts
app/api/v1/uploads/[uploadId]/parts/[partNumber]/route.ts
app/api/v1/uploads/[uploadId]/complete/route.ts
db/controlPlane.ts
db/nicknameIntent.ts
drizzle/0028_game_ticket_issuer.sql
drizzle/0029_nickname_intents.sql
drizzle/0030_creator_receipt_binding.sql
drizzle/0031_multipart_effect_intents.sql
tests/creator-artifact-integrity.test.mjs
tests/creator-write-integrity.test.mjs
tests/game-ticket-issuer.test.mjs
tests/nickname-intent.test.mjs
tests/rbac-legacy-containment.test.mjs
docs/rbac-global-endpoints.csv
docs/rbac-global-completion-validation.md
docs/rbac-global.patch (generated)
docs/rbac-global-files.json (generated)
```


## Global Increment — Continuation 4 (local checkpoint, NOT_READY)

Pre-edit branch `codex/nexus-rbac-implementation`, HEAD `6bdc5897441f87590c63040164bf89076b2b0716`; 65 cumulative file hashes matched and patch parsed without application. Safe source/document snapshot: `D:/nexus-baselines/rbac-global-continuation4-20261010T234527Z` (292 files). Existing dirty tree preserved, no normative edits, no staff/store access enabled.

### Implemented invariants and local evidence

Game ticket expiry reduced from 12 hours to 2 minutes. Actual route/isolated D1 tests exercise concurrent issuance and consumption, exact issuer, revoked/expired session, old protocol refusal, audience/purpose, lost reply followed by replay, and sanitized database failures. Secure game integration remains BLOCKED: `D:/nexus2/launcher-next/nexus_account.py:217` requests a ticket, while the game cannot prove issuer context without the launcher bearer. No bearer passed into game and no unsafe fallback.

Whitelist contract is explicit but not a working provider: `db/whitelistContract.ts` requires atomic per-identity CAS, unrelated-entry preservation, payload-bound operation ID, authoritative query, confirmed reload and CONFIRMED/REJECTED/UNKNOWN/CONFLICT outcomes. `db/nicknameIntent.ts` now passes only a frozen minimal transition; raw cookie issuer session ID and internal operation key are excluded. CONFLICT uses existing UNKNOWN state plus PROVIDER_CONFLICT code, retaining reservation and refusing blind retry. Real provider CAS/query/reload, upstream expected-version semantics and expired-issuer recovery remain BLOCKED. A durable CONFIRMED result can use the existing local finalize; repeated finalization itself is still version-conflicting, not a newly implemented idempotent manager API.

Creator create requires expectedRevision; finalize/withdraw/init/complete require expectedVersion; parts require canonical positive `x-expected-submission-version`. Missing versions fail closed with 428 (malformed part header: 428); stale versions 409. Checks precede new provider effects; same-key exact-body receipts remain replayable. Completion increments parent version in the same D1 batch as artifact, ordinary audit and receipt, preventing a second upload with the same parent version from overwriting the pointer. Actual HTTP/D1 tests verify foreign owner, concurrent finalize, changed payload replay, audit rollback, issuer revocation and stale initialization before fixture R2 call. Auth is narrowly stubbed in creator route fixtures; they do not prove live Launcher or normative role lifecycle.

Client compatibility is explicitly BLOCKED. `D:/nexus2/launcher-next/remote_publishing.py:76,98,110,114,119,123` omits required revision/version in create/init/parts/complete/finalize/withdraw. Backend must not silently obtain a fresh version on behalf of a stale UI. Next client work must preserve the observed version and original operation payload/key across retries, display 409 with refetch/review, and use the returned next version. No Launcher files changed in this checkpoint. Website Creator consumer wiring was not browser-tested.

### Reconciliation and GC (closed, no external executor)

Existing nickname finalization uses current issuer/account/entitlement, intent version/state and atomic activity; UNKNOWN/CONFLICT cannot rename again. Existing multipart reconciliation uses durable manifest and head/get/checksum query and never repeats unknown complete; actual provider semantics are not established by Map fixtures. No unrestricted manager action, grant, dispatcher or compensating operation added. Authorization of privileged reconciliation remains closed pending approved permission/scope/assurance/audit.

External-effect inventory retains: payment initialization/webhook/settlement/refund and entitlement mirrors; nickname/setup/login whitelist; artifact multipart/skin/Figura R2 pointers; support Telegram outbox/bridge; email challenge/reset delivery; offboarding external revoke. This checkpoint changes only the listed game, nickname and creator paths; other source/mixed rows are not promoted.

GC dry-run specification only, execution BLOCKED: collect metadata from an authorized isolated snapshot; classify object key/intent/upload state, current version, pointer/reference set and receipt/audit references; output KEEP by default with reason. UNKNOWN/SENDING/active lease, active or expired-but-unreconciled upload, any referenced artifact, idempotency/tombstone receipt and audit evidence must remain KEEP. Potential orphan eligibility requires authoritative absence of every pointer, resolved terminal outcome, approved retention and current-version authorization; absence in a partial listing is not proof. With no approved retention or real provider reference proof there are zero approved delete candidates. No enumeration, file/object/row deletion, abort, retention interval or runnable delete script introduced. This is a proposed plan, not a tested collector or safe GC guarantee.

### Migrations, coverage and remaining decisions

No new migration in Continuation 4. Existing 0028–0031 are exercised only where local tests provision fresh isolated D1 fixtures; no working database or historical directory replay. Provider CONFLICT fits the existing UNKNOWN state without weakening the schema.

Endpoint CSV: 103 rows, evidence refreshed for 8 entry points; 49 source-only/mixed rows remain, 54 narrower local evidence, zero globally complete normative/end-to-end rows. New finalize/withdraw HTTP evidence replaces helper-only evidence without claiming full client/auth coverage. 69 normative permissions remain 0 IMPLEMENTED / 5 PARTIAL / 63 NOT_IMPLEMENTED / 1 BLOCKED_BY_POLICY.

Owner/provider decisions still required: game issuer-proof/reconnect protocol; authoritative whitelist per-entry CAS/idempotency/query/reload and recovery authority; reconciliation permission/scope/assurance; retention and GC authority; store permission IDs/scopes; entitlement provenance/refund; independent audit witness. No live provider, R2, game, TLS, staging or user interface test performed here. Ordinary audit is mutable and not claimed immutable.

Focused commands (repo cwd; executable `C:/Program Files/nodejs/node.exe`):
- `--test --test-concurrency=1 tests/game-ticket-issuer.test.mjs tests/rbac-legacy-containment.test.mjs`: 4 PASS / 0 FAIL, 7708.5467ms.
- `--test tests/nickname-intent.test.mjs`: 1 PASS / 0 FAIL, 2654.4119ms.
- `--test --test-concurrency=1 tests/creator-write-integrity.test.mjs tests/creator-artifact-integrity.test.mjs`: 2 PASS / 0 FAIL, 7061.6152ms.
- `--test tests/creator-version-http.test.mjs`: 1 PASS / 0 FAIL, 1981.7026ms.

Next checkpoint: client version/recovery contract with local fake transport; expand simultaneous distinct-upload completion tests; then authorized operation-specific reconciliation and retention decision. Keep staff/store closed. NOT_READY — Global Increment continues.

### Final checks — Continuation 4

Broad run (same explicit exclusion list and sorted files command as Continuation 3, `--test --test-concurrency=1`): **100 tests / 98 PASS / 1 FAIL / 1 SKIP; 205108.8012ms, exit 1**. Failure: `tests/auth-release-security.test.mjs:70` concurrent device claims, internal Miniflare `SynchronousFetcher.fetch` assertion `message?.id === id` at dependency index.js:77798, called at test:81. This is an observed fixture/runtime failure, not proof of a business-logic failure or definitive diagnosis of its cause. No dependency/auth code changed to suppress it.

Separate reproduction command: `& 'C:/Program Files/nodejs/node.exe' --test tests/auth-release-security.test.mjs`: **6 PASS / 0 FAIL; 35929.1658ms, exit 0**. This does not retroactively turn the broad run green. All newly changed creator/game/nickname tests passed in the broad run. SKIP: live SSR without preview URL; six excluded suites retain prior runtime/GUI/process/migrator isolation limits. No ordinary build, app start, external provider/API calls or deployment. Fixtures are not real integration proof; no exhaustive OS egress monitoring claimed.

Own delta: 17 source/test/document files plus generated patch/manifest; cumulative 67 source/test/SQL/document files plus artifacts. Exact paths and SHA-256 are in the manifest. No new SQL migration, no permission promotion. Full broad-run stability remains an open verification issue.

TypeScript: `& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false`: exit 0.

ESLint: `& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/controlPlane.ts db/nicknameIntent.ts db/whitelistContract.ts app/api/launcher/game-ticket/route.ts app/api/v1/submissions/route.ts 'app/api/v1/submissions/[id]/uploads/route.ts' 'app/api/v1/submissions/[id]/finalize/route.ts' 'app/api/v1/submissions/[id]/withdraw/route.ts' 'app/api/v1/uploads/[uploadId]/parts/[partNumber]/route.ts' 'app/api/v1/uploads/[uploadId]/complete/route.ts' tests/game-ticket-issuer.test.mjs tests/nickname-intent.test.mjs tests/creator-write-integrity.test.mjs tests/creator-artifact-integrity.test.mjs tests/creator-version-http.test.mjs`: exit 0. Checks executed sequentially, no later source changes.

Continuation 4 changed paths:
```text
app/api/launcher/game-ticket/route.ts
tests/game-ticket-issuer.test.mjs
db/whitelistContract.ts
db/nicknameIntent.ts
tests/nickname-intent.test.mjs
db/controlPlane.ts
app/api/v1/submissions/[id]/finalize/route.ts
app/api/v1/submissions/[id]/withdraw/route.ts
app/api/v1/submissions/[id]/uploads/route.ts
app/api/v1/uploads/[uploadId]/parts/[partNumber]/route.ts
app/api/v1/uploads/[uploadId]/complete/route.ts
app/api/v1/submissions/route.ts
tests/creator-write-integrity.test.mjs
tests/creator-artifact-integrity.test.mjs
tests/creator-version-http.test.mjs
docs/rbac-global-endpoints.csv
docs/rbac-global-completion-validation.md
docs/rbac-global.patch (generated)
docs/rbac-global-files.json (generated)
```

Pre-edit snapshot verification: unexpected drift 0 across the 292 recorded safe paths; added files explicitly listed. Patch is a cumulative baseline diff for review, not a command to restore the dirty tree.

## Global Increment — Continuation 5 (local checkpoint, NOT_READY)

### A — verified baseline

Branch `codex/nexus-rbac-implementation`, HEAD `6bdc5897441f87590c63040164bf89076b2b0716`. All 67 manifest SHA-256 values matched before edits; cumulative patch parsed, not applied. Tracked status/diff inspected; dirty tree not restored. New safe snapshot `D:/nexus-baselines/rbac-global-continuation5-20261011T002844Z`: 294 source/test/document paths. Secret/config files were excluded. Continuation 4 broad FAIL and successful separate rerun remain unchanged in historical report sections.

### B — client contract audit: INCOMPATIBLE / BLOCKED_RECOVERY

Both consumers exist and were source-read: `D:/nexus2/launcher-next/remote_publishing.py` and `D:/nexus-work/launcher/remote_publishing.py`. No client file changed; do not claim integration implemented. `app/creator/page.tsx` explicitly describes a preview; no mutation consumer was found under app/creator. Launcher class wiring to a real Creator UI was not established by the source search, and no Launcher launched.

| Operation | Required backend precondition | Current client/version source | Retry/recovery defect |
|---|---|---|---|
| create (line 76) | expectedRevision | caller metadata forwarded, no repository enforcement/observed revision | missing caller key generates UUID each invocation; lost response has no durable pending record |
| init (line 98) | expectedVersion | kind/size/hash only | recovery saved only after successful reply; operation key not saved before request |
| part (line 110) | canonical positive x-expected-submission-version | part hash only | recovery lists server parts but loses parent version and uncertain effect evidence |
| complete (line 114) | expectedVersion | empty object | new key each invocation; unknown result has no exact-body pending record |
| finalize (line 119) | expectedVersion | empty object | new UUID on every invocation; no conflict-review or uncertain-result workflow |
| withdraw (line 123) | expectedVersion | empty object | same defect as finalize |

Recovery fingerprint is submission/kind/size/hash and is not bound to actor or issuer. `_recovery()` reads JSON and treats corrupt/missing data as empty; no runtime recovery file or credentials were read here. Safe integration requires an account/session-bound pending-operation journal persisted BEFORE sending, exact body/key/observed version, explicit 428/409/410 display, current-state fetch for review without automatic rebase, and a safe status lookup for initialization with unknown upload ID. `GET /api/v1/uploads/[uploadId]` requires a known ID and returns upload/parts but no complete parent-version or operation-key status. Merely inserting version fields into this client would retain the lost-response/new-key hazard. Client compatibility therefore stays blocked; no automatic fresh-version substitution or unsafe fallback introduced. This is a missing engineering/protocol contract, not a claim that the files are unavailable.

### C — two distinct uploads: actual HTTP/D1 + explicit fixture barrier

`tests/creator-completion-race.test.mjs` seeds two different CLIENT uploads, object keys, bytes/checksums and confirmed server-owned part manifests at parent version 1. The R2 fixture get barrier requires BOTH requests to reach object verification before either can proceed. Outcomes are exactly one 200 and one 409; one pointer, ordinary success audit and receipt; parent version 2. The losing upload stays UPLOADING with durable CONFIRMED external-object evidence, both objects retained. Same key/payload winner replay returns original result; changed payload denied; loser stale retry, fresh version under old key, and fresh-key attempt cannot silently rebind its existing completion intent. No delete/abort or second remote completion is allowed by the adapter. Existing artifact suite separately checks audit rollback, revoked authorization after provider call, gaps/manifest, unknown before/after effects, checksums and durable initialization/part claims.

Found and fixed an intent-identity gap: `app/api/v1/uploads/[uploadId]/complete/route.ts` previously bound durable manifest only to parts. It now fingerprints server manifest + original parent version + operation key + exact body hash. Receipt replay still occurs before trying another external effect. Existing legacy-format local intents will not match the new fingerprint and fail closed; no migration/backfill/rebinding is attempted. A reviewed compatibility/reconciliation procedure is required before rollout. This does not provide exactly-once R2 delivery or prove real R2 consistency. Narrow creator auth stub remains explicit; normative role lifecycle not enabled.

### D — cosmetic replay: unsafe credit-only write path CLOSED

`db/cosmeticWrite.ts` no longer permits a credit balance alone to authorize tag/name-style UPDATE. Until a real actor/operation/scope/session/payload-bound atomic receipt exists, these requests receive 403 via the existing write-failure response. Credits are neither consumed nor removed, and entitlement/subscription-based non-debit selection remains subject to current account/session/glyph/ownership fence. This is temporary containment, not implementation of cosmetic idempotency and not a change to credit accrual policy. UI still advertises credit eligibility in some places; that presentation must be aligned when the receipt flow is implemented. No staff/store access enabled.

Actual HTTP/D1 tests repeat credit-only requests and prove no mutation/activity/debit, then verify entitlement-backed success, audit/activity failure rollback and denial after entitlement removal. Lower-level tests retain inactive/foreign/revoked session fences and preserved balance. No assertion was removed merely because of the Miniflare failure; cosmetic tests were updated to test the explicitly changed containment behavior.

| Cosmetic route | Identity/payload | Key/reservation/receipt | Effect and limitation |
|---|---|---|---|
| tag PATCH | server cookie actor/session, validated style | no operation key/hash/receipt | credit-only CLOSED; entitlement write has no exactly-once receipt |
| name-style PATCH | server cookie actor/session, normalized mode/color/gradient/glyph | no operation key/hash/receipt | credit-only CLOSED; entitlement write has no exactly-once receipt |
| name-color PATCH | current cookie/entitlement, normalized HEX | absent | selection + activity, no debit; full replay NOT_IMPLEMENTED |
| profile cosmetics PATCH | current cookie, validated/lowercased activeTag, capability + commit ownership | absent | selection + activity, no debit; full replay NOT_IMPLEMENTED |
| frame/background PATCH | current cookie, validated productId, live entitlement | absent | selection + activity + ordinary store audit, no debit; repeated audit is not exactly-once |

No successful replay is newly returned on a stale session/revoked entitlement. No full receipt guarantee claimed for selection operations. Future receipt work must bind canonical payload and exact actor/session/resource, preserve current authorization on replay and commit response/setting/activity/debit atomically, with conflict on changed payload. No schema added merely to hold an unused receipt flag.

### E — Miniflare failure investigation: UNRESOLVED cause

Read the prior full failing trace, `tests/auth-release-security.test.mjs:70–97`, and actual `db/auth.ts:131` atomic INSERT ON CONFLICT WHERE owner RETURNING. Test creates one isolated instance/table, calls 200 application functions concurrently, awaits Promise.all, then checks one owner and KDF CAS; dispose/global cleanup in finally. Dependency `node_modules/miniflare/dist/src/index.js:77770–77802` resets shared notify handle, increments request ID, posts through MessagePort, Atomics.wait, receives message then asserts the ID. Prior failure originates at this assertion during ProxyStubHandler.get, before business assertion. This locates the failure boundary but does not prove why the mismatch occurred, or establish runner versus lifecycle/reentrancy cause. No dependency patch, warmup workaround, assertion suppression or auth weakening.

Command: `1..3 | ForEach-Object { Write-Output "Sequential auth diagnostic run $_"; & 'C:/Program Files/nodejs/node.exe' --test tests/auth-release-security.test.mjs; if($LASTEXITCODE -ne 0){throw "Auth diagnostic failed at run $_"} }`.

Three separate sequential instances: each 6 PASS / 0 FAIL, durations 12620.2251ms, 12809.1832ms, 12468.2109ms, overall exit 0. Original 200-way concurrency retained. No successful root-cause reproduction and no controlled lower-concurrency diagnostic added; leave root cause unresolved. Historical broad 100/98/1/1 and separate 6-pass result are retained, not erased.

### F — recovery/retention diagnostic only

| Operation | Confirmed / replay | UNKNOWN/conflict | Expired/missing issuer |
|---|---|---|---|
| game consume | current exact issuer + one-time UPDATE; consumed replay rejected | lost consume response cannot blindly create success | expired/revoked issuer denied; reconnect consumer BLOCKED |
| nickname | durable confirmed + current local finalize fences | UNKNOWN/CONFLICT never resends rename; different payload/key binding conflict | original issuer/entitlement required; manager recovery closed |
| upload init | confirmed multipart ID can finalize local row with same payload/session/version | UNKNOWN does not create again | current issuer/version required; closed manual authority |
| upload part | confirmed durable hash/size/part evidence | UNKNOWN no blind re-upload; hash mismatch denied | parent/session/lease fences, no automatic repair |
| upload complete | original key/body/version/manifest; authoritative head/get/checksum fixture query | loser evidence retained; changed identity conflicts; unknown absent object not completed again | current issuer/parent/lease required; no privileged recovery opened |
| payments/support | existing receipts, signed event or service/owner/version/lease contracts | prior uncertain-delivery conditions retained | privileged reconciliation remains fail-closed |
| cosmetics | no debit replay executor; credit-only blocked | no receipt to trust | current entitlement/session required for allowed selection |

These are source/previous local-test observations, not a new manager reconciliation API or fresh external evidence. No generic retry worker, GC collector or external query added. Retention intervals absent and not invented. KEEP UNKNOWN/SENDING/active leases, all unresolved uploads, current/referenced objects, receipts/tombstones and audit. Partial listing or expiry alone cannot authorize deletion. Actual GC and privileged reconciliation remain BLOCKED pending Owner-approved retention/permission/assurance and authoritative provider contract.

### G — evidence scope

103 entries; 12 entry-point annotations refreshed (6 creator + 6 cosmetics); new/expanded executed evidence specifically for completion and the two credit-gated handlers. Source-only/mixed rows not promoted; 49 remain, 54 narrower evidence and 0 globally complete normative/end-to-end entries. Permissions unchanged: 0 IMPLEMENTED / 5 PARTIAL / 63 NOT_IMPLEMENTED / 1 BLOCKED_BY_POLICY.

No new migrations. Existing 0017/0030/0031 are provisioned only in fresh isolated completion fixtures. No production/staging database, external adapter or normal app build/start used; no network API calls, credentials, runtime recovery files, or private keys read. Explicit fixture adapters/egress rejection are not exhaustive OS traffic monitoring. Real Launcher UI, game/provider/R2/Telegram/Discord/email and staging remain unverified.

Next checkpoint: account/issuer-scoped client pending-operation/status protocol; durable cosmetic receipts before reopening credit writes; legacy completion-intent compatibility; then operation-specific approved recovery and retained evidence. NOT_READY — Global Increment continues.

### H/I — final sequential validation and artifacts

New barrier test before intent-identity fix: 1 PASS, 5101.8382ms. After fix, artifact + race: 2 PASS, 5968.4176ms. Cosmetic focused preliminary invocation put `--test-concurrency=1` after file arguments; timing did not establish sequential execution, so it is not used as final sequential evidence (4 PASS, 1980.6539ms). Corrected flag placement: 4 PASS, 3416.5897ms. Final focused command (after all source changes):

```powershell
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 tests/creator-completion-race.test.mjs tests/creator-artifact-integrity.test.mjs tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs
```

**6 PASS / 0 FAIL, 9420.679ms, exit 0**. Final broad command:

```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded} | Sort-Object Name | ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js db/cosmeticWrite.ts 'app/api/v1/uploads/[uploadId]/complete/route.ts' tests/rbac-cosmetic-write.test.mjs tests/creator-completion-race.test.mjs
```

Broad: **101 tests / 100 PASS / 0 FAIL / 1 SKIP, 80152.8846ms, exit 0**. Then TypeScript exit 0 and changed-source ESLint exit 0, sequential, no later source edits. SKIP: live localized SSR without preview URL. Six excluded suites retain runtime/GUI/process/migrator isolation limitations; no npm test, app/build/start or remote Wrangler. This successful run does not diagnose or erase the prior Miniflare FAIL.

Own `git diff --no-index --check` compares each of the six listed paths with the new snapshot (new file compared with empty baseline), with command-local `core.autocrlf=false` and `core.whitespace=trailing-space,space-before-tab,cr-at-eol`. Exit 1 means differences exist, diagnostic bytes 0 for all six. The first check without cr-at-eol produced exit 3 on CRLF lines; repeated with explicit Windows CR handling, no whitespace diagnostics. No global Git config or source line-ending rewrite made to hide it.

Own delta **6 files + 2 generated artifacts**, cumulative **68 files + 2 generated artifacts**:
```text
app/api/v1/uploads/[uploadId]/complete/route.ts
db/cosmeticWrite.ts
tests/creator-completion-race.test.mjs
tests/rbac-cosmetic-write.test.mjs
docs/rbac-global-endpoints.csv
docs/rbac-global-completion-validation.md
docs/rbac-global.patch (generated)
docs/rbac-global-files.json (generated)
```

No new migration. Normative files, staff/store gates and permission statuses unchanged. Owner/provider blockers retained: normative role issuance/assurance, independent audit trust, store scopes, whitelist authoritative CAS/reload/query, game issuer-proof/reconnect, recovery authority and approved retention. Engineering blockers: client account-scoped journal/version/status flow, cosmetic receipts and alignment of UI credit eligibility, safe compatibility of old completion intents. Exact hashes and source diff are in the manifest/patch; patch is review-only, not a restore instruction. NOT_READY — Global Increment continues.

Final preservation check: unexpected drift 0 across 294 pre-edit snapshot paths; one new test explicitly tracked. Cumulative patch parsed without application; final manifest hashes verified. No commit/push/deploy or external actions.


## Continuation 6 — account journal, authoritative status, cosmetic receipts (2026-10-11)

Status: NOT_READY. Branch codex/nexus-rbac-implementation, HEAD 6bdc5897441f87590c63040164bf89076b2b0716. Pre-edit cumulative manifest: all 68 hashes matched. Snapshot D:/nexus-baselines/rbac-global-continuation6-20261011T004209Z retained 295 repository paths plus the two external remote_publishing.py originals. No baseline was restored, no secrets read, no network/service/build/GUI/production actions performed.

Implemented boundary:
- control-plane/creator_operation_journal.py and identical companions in D:/nexus2/launcher-next and D:/nexus-work/launcher: account/session-bound canonical payload, hash, explicit stable key and original observed version persisted before dispatch. Timeout is UNKNOWN; 409/428/410 remain distinct. Existing operation keys cannot issue another mutation or silently rebase. Corruption, changed account/session/payload and absent verified binding provider fail closed. Secret-like field names are rejected; this does not detect secrets placed in arbitrary free text.
- Both actual remote_publishing.py consumers use the journal for create/finalize/withdraw and explicit status recovery. Captured session digest is checked immediately before bearer dispatch; internal binding header is stripped and auth-header overrides rejected. Existing runtime atomic_json/update_lock are reused. Legacy recovery and multipart upload are explicitly BLOCKED rather than reusing unscoped state. Tests extract real consumer classes through AST with fake transport and temporary storage; full imports, native cross-process locks/ACLs and GUI integration were NOT executed. Verified account provider and UI wiring are not delivered; default constructor cannot mutate.
- GET /api/v1/operations/status reads corresponding actor/operation/resource/key/payload receipt under current creator/session/ownership fences. Committed receipt alone yields CONFIRMED with whitelisted response fields. Missing receipt yields UNKNOWN; no R2-existence inference or external effect. Intent mismatch/expiry/issuer revocation deny. Historical creator receipts lack an independently persisted original issuer binding; current session authorization plus local journal binding is not a claim of historical receipt issuer proof. Init intents do persist issuer binding. Privileged recovery remains closed.
- drizzle/0032_cosmetic_operation_receipts.sql is additive, applied only to freshly initialized isolated Miniflare D1 fixtures. Shared db/cosmeticReplay.ts atomically reserves exact actor/op/key/session/resource/hash, writes setting/activity/existing audit/debit statements, and commits the receipt. Same-key concurrent requests replay one stored response. Receipt/settings/activity failures roll back. Durable RESERVED is never success. Credit-only gate remains CLOSED; no successful credit-debit replay guarantee is claimed. No working database or production migration was run; migration ledger/rollout integration remains unverified. Raw SQL repeat fails safely; it is not an idempotent migrator claim.
- Six cosmetic write entry points retain current grant/session/input/origin constraints. UI does not yet supply stable Idempotency-Key; existing keyless calls return 428. UI protocol compatibility is BLOCKED and must be completed before enabling this flow. Frame/background evidence exercises their actual shared handler, with thin wrappers source-reviewed; no full browser/session service claim.

Evidence scope: tests/creator-operation-status.test.mjs uses actual HTTP route and isolated D1 with narrow identity fixture; tests/rbac-cosmetic-write.test.mjs and tests/profile-cosmetic-integrity.test.mjs exercise actual handlers/shared handler with real isolated D1. Journal tests use fake transport only. Permission matrix unchanged: 69 total, IMPLEMENTED 0 / PARTIAL 5 / NOT_IMPLEMENTED 63 / BLOCKED_BY_POLICY 1. CSV has 104 entry points; 11 existing write rows updated and one status row added (12 entries). Status labels retain prior evidence scope; a helper/source review is not promoted to full end-to-end verification.

Validation history retained:
- Focused 6 PASS / 0 FAIL, 6488.1171ms, exit 0; direct Python journal unittest 8 PASS, 0.173s (wrapper subsequently reran all eight).
- Earlier focused fixtures failed twice on missing mandatory operation key (428 vs intended downstream 403); supplied keys, retained original denial assertions. Earlier TypeScript failed on nullable fence bindings; fixed type to include null. Authorization was not relaxed.
- Broad rerun: 103 tests, 100 PASS / 2 FAIL / 1 SKIP, exit 1, reported duration 7450216.4395ms. Source assertions searched COSMETIC_NOT_OWNED and batch in route after delegation moved to helper. Updated tests/rendered-html.test.mjs and tests/tag-style.test.mjs to require both route delegation and helper denial/batch. Behavior tests retained. The unusually large reported duration includes existing mocked-clock test timing; not a wall-clock benchmark.
- Corrected focused command: node --test --test-concurrency=1 tests/creator-journal.test.mjs tests/creator-operation-status.test.mjs tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs tests/rendered-html.test.mjs tests/tag-style.test.mjs — 16 PASS / 0 FAIL / 0 SKIP, exit 0, 6899.3698ms.
- Historical C4 Miniflare SynchronousFetcher message?.id failure remains UNRESOLVED. No auth implementation/assertion change. Latest auth regression result is recorded below; successful rerun does not resolve historical cause.

Full sequential command (local only):
```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded} | Sort-Object Name | ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
```
Excluded suites require app/GUI/workerd/migrator/process orchestration beyond this checkpoint; locale SSR additionally skips without a live URL. No live-browser/server assertion. Full source build not run. Local adapters reject external delivery.

Remaining blockers: verified Launcher account binding and actual UI stable-key/status integration; multipart journal lifecycle; historical issuer receipt context; UI credit eligibility alignment and any credit-only debit authority; migration ledger adoption; normative role issuance/assurance, independent audit trust, store permissions, providers, whitelist reload/CAS, game recovery/reconnect and approved retention. Staff/store gates remain closed; no normative file edited.

Next minimal checkpoint: wire verified account/session provider and stable cosmetic UI operation keys, with account-switch/timeout/reload tests and explicit status recovery; keep multipart and credit-only disabled until their complete contracts are proved. This is not a READY declaration.

Final sequential validation (after the source-test corrections):
- Full command above: 103 tests / 102 PASS / 0 FAIL / 1 SKIP, exit 0, 79088.4951ms. Auth routes and auth-release regression PASS in this run; historical Miniflare cause remains UNRESOLVED.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`: exit 0.
- `node node_modules/eslint/bin/eslint.js db/cosmeticReplay.ts db/profileCosmeticWrite.ts app/api/profile/tag/route.ts app/api/profile/name-style/route.ts app/api/profile/name-color/route.ts app/api/profile/cosmetics/route.ts app/api/v1/operations/status/route.ts tests/creator-journal.test.mjs tests/creator-operation-status.test.mjs tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs tests/rendered-html.test.mjs tests/tag-style.test.mjs`: exit 0.
- `node --test --test-concurrency=1 tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs`: 4 PASS / 0 FAIL / 0 SKIP, exit 0, 4773.5765ms. Includes isolated additive 0032 schema, PK/FK and repeated raw SQL constraints, concurrency and rollback. No working migration applied.

Continuation 6 changes: 18 repository source/test/document files, 4 explicitly scoped external client/companion files, plus 2 generated artifacts = 24 files. One new migration. Cumulative patch comprises repository changes against the original Global baseline and external client changes against the Continuation 6 snapshot, with review-only `external/...` aliases mapped to absolute paths in the manifest. Do not apply it as a restoration patch. Artifact verification and snapshot preservation results follow below.

Preservation: unexpected drift 0 across all 295 pre-edit repository snapshot paths; 7 new repo files explicitly tracked. Added-line whitespace check PASS (does not claim legacy-tree cleanliness). Snapshot and original files retained. Final generated hashes and patch parse verified below; no patch application. NOT_READY — Global Increment continues.

Final artifact result: 77 cumulative repository files plus 4 external client files; 81 patch blocks parsed by `git apply --numstat docs/rbac-global.patch`, exit 0 (no application). All 81 content hashes verified. Cumulative review diff: 2789 additions / 523 deletions before this final evidence line. Continuation 6 scope remains 24 files including generated artifacts, one new migration and 12 updated/new entry points.


## Continuation 7 — verified cookie identity and cosmetic UI intents (2026-10-11)

NOT_READY. Branch codex/nexus-rbac-implementation / HEAD 6bdc5897441f87590c63040164bf89076b2b0716 checked before editing. All 81 prior repository/external content hashes matched. Snapshot: D:/nexus-baselines/rbac-global-continuation7-20261011T095045Z (303 permitted repository files and four external client originals). Secrets, runtime journals, stored sessions and credentials were not read/copied. Previous dirty changes retained; no patch applied, commit, network request, app/GUI/browser/start/build, migration to a working database or external service action.

### Actual identity authority and consumer scope

Website identity remains db/auth.ts authenticatedUser/readSessionId: the HttpOnly nexus_session cookie selects an active user and an unexpired session with remaining_entries > 0. app/api/profile/operations/route.ts is a read-only facade over that same authority, not a second account database or UI claim. It emits accountId, main:user:<id> and SHA-256 session binding without cookie/bearer values; does not consume restoration entries. A digest by itself never authenticates anyone. Every keyed cosmetic mutation now requires X-Cosmetic-Context matching the actual cookie-derived account/session. Thus an account/session change between context read and PATCH is rejected server-side before the batch. Forged local IDs/headers cannot select another authenticated actor. Existing live write/session/entitlement fences remain at commit. Status additionally checks current cookie ownership, resource, exact issuer, operation, stable key and payload hash; missing/RESERVED receipt is UNKNOWN. No R2 lookup, recovery mutation or external effect.

The shared app/profile/use-cosmetic-operations.ts hook captures verified identity at editor mount and revalidates immediately before mutation/status and before exposing a response. It wraps app/profile/cosmetic-journal.ts using localStorage and same-origin Web Locks. All transport is relative same-origin, credentials same-origin, redirect:error, bounded eight-second timeout. No auth/internal headers are accepted from user fields. Unsupported Web Locks, inaccessible storage, corrupt/incompatible schema, mismatched payload hash or stale binding block saving. This local evidence does not prove native browser/ACL/multi-tab lock behavior. There is no storage cleanup/reconciliation/retention authorization in this increment; same-account old-session entries remain blocked and are not silently adopted by a new session.

Confirmed real Website consumers:
- app/profile/tag-editor.tsx: TagEditor save -> shared hook -> journal -> tag PATCH -> exact receipt lookup -> onSaved only when confirmed.
- app/profile/page.tsx: saveAppearance -> name-style and active-tag intents via the same hook. Each operation has its own transaction/receipt; the two-save action is NOT one cross-operation atomic batch and may report failure after the first operation committed.
- app/profile/customize/page.tsx: frame/background save -> shared hook and receipt confirmation; duplicate activation disabled while busy; existing preview updates only after confirmation.
- name-color: actual HTTP handler supports context/receipt contract and is tested, but no standalone mutation UI consumer was found. Do not claim a sixth UI consumer merely from handler coverage.

Journal records contain only canonical request payload/hash, actor/resource/session digest, operation/key, state and version:null (cosmetic APIs have no version/CAS contract). Entries are persisted synchronously before HTTP, validated and serialized by Web Locks; they never store bearer/session credentials or response JSON. Secret-like payload field names are rejected, not claimed as a general secret-in-free-text detector. Raw validated request hashes are used when X-Cosmetic-Payload-Hash is supplied, preserving exact client canonical intent despite route normalization. Context-bearing legacy keyed clients without that hash retain the previous normalized-payload hashing. Keyless/context-less calls return 428; there is no UI bypass. A repeated intent uses the existing record and read-only status, not another PATCH. Changed payload is blocked while outcome is unresolved; a changed payload after confirmed completion is a new explicit save intention. UNKNOWN, CONFLICT (409), PRECONDITION (428), EXPIRED (410) and DENIED are distinct. No automatic rebase, replay queue or assumed success from absent receipt.

Launcher source investigation: both remote_publishing.py/creator_operation_journal.py copies were read and remain byte-for-byte unchanged. NexusAccountClient in nexus_account.py derives user_id from authenticated login/profile restore; _profile_from_result records _support_identity and support_session compares its account/token tuple against the current keyring token. Logout attempts server revocation and keyring deletion; the cached tuple is not itself fresh server authority and is not explicitly cleared there. No keyring access or runtime import was performed. nexus_platform/window.py creates ControlPlaneClient with account_client._token for RemoteReviewRepository/RemoteTechRepository only. Existing studio_ui.py uses LocalSubmissionRepository/PublishingService, not RemoteSubmissionRepository. No actual Creator mutation consumer was found to safely wire; no synthetic UI/provider was introduced. Default verified-binding gate, multipart upload/recovery and legacy journal dispatch remain BLOCKED.

### Local evidence and exact scope

New tests:
- tests/cosmetic-ui-journal.test.mjs: 5 behavior cases against real browser journal with fake HTTP/storage/lock: persist-before-send, response loss/UNKNOWN/receipt recovery, stable replay, changed payload, account/session/logout and dispatch race, corrupt/schema/hash/secret-field/quota refusal, distinct 409/428/410.
- tests/cosmetic-ui-http.test.mjs: actual six HTTP PATCH wrappers and new GET facade against fresh Miniflare D1. authenticatedUser/readSessionId are extracted from current db/auth.ts and executed (real cookie SELECT), while ensureAuthTables is a no-op fixture and schema is explicitly provisioned. Test transport dispatches directly to route modules, not a live server. Lost reply after actual commit, concurrent exact replay, single activity/audit, wrong actor/session/resource/hash, absent receipt, 428 legacy, response-field filtering, grant denial and setting/activity/audit/receipt rollback tested. Outbound is forbidden. Credit-only stays 403, balance unchanged. Positive debit/write-failure branch remains BLOCKED because credit-only debit is closed; it is not fabricated by reopening credits.
- tests/cosmetic-ui-consumer.test.mjs: actual TagEditor button handler and actual shared hook/journal executed with fake React renderer, localStorage, Web Locks and HTTP. Confirmed receipt invokes onSaved; UNKNOWN/session switch does not. It is not a DOM/browser E2E test. Other two screen event/render matrices remain untested at runtime; their hook wiring is source-reviewed and corresponding actual handlers/journal are tested.

No new migration. Existing 0032 applied only to new isolated fixture D1; repeated raw SQL constraints are preserved, not falsely labeled repeatable migration ledger. Production/staging ledger remains unverified. Credit-only, multipart, privileged reconciliation, GC, staff/store and new roles remain closed. Permission matrix unchanged: 69 total, IMPLEMENTED 0 / PARTIAL 5 / NOT_IMPLEMENTED 63 / BLOCKED_BY_POLICY 1. CSV: six touched cosmetic write entries plus one new read-only facade; 105 entries total. Evidence labels do not imply normative RBAC readiness or full UI integration.

Validation history (previous checkpoints, including historical SynchronousFetcher FAIL, retained above):
- Initial TypeScript: exit 1 (unknown JSON result and Web Locks generic type); JSON shape checks and adapter type fixed. Later TypeScript: exit 1 for LockGrantedCallback generic; corrected Promise<T> type, runtime protocol unchanged. No assertion removed.
- Initial focused command: 12 tests / 11 PASS / 1 FAIL, exit 1, 8261.4811ms; syntax error in new test SQL string. Corrected quoting. Intermediate new-only tests: 7 PASS, exit 0, 4822.2234ms.
- Expanded focused: 13 tests / 12 PASS / 1 FAIL, exit 1, 7279.2227ms; a second new test SQL quoting error; corrected without modifying checks.
- Focused (before final adapter type): 13 PASS, exit 0, 11196.7531ms. Final focused command: `node --test --test-concurrency=1 tests/cosmetic-ui-consumer.test.mjs tests/cosmetic-ui-http.test.mjs tests/cosmetic-ui-journal.test.mjs tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs tests/creator-journal.test.mjs tests/creator-operation-status.test.mjs`: 13 PASS / 0 FAIL / 0 SKIP, exit 0, 23045.5427ms.
- Auth/session command: `node --test --test-concurrency=1 tests/auth-release-security.test.mjs tests/account-flow.test.mjs tests/session-restoration-integrity.test.mjs`: 8 PASS / 0 FAIL / 0 SKIP, exit 0, 23508.2409ms. Historical SynchronousFetcher cause remains UNRESOLVED; auth implementation/assertions unchanged.
- First broad sequential after behavior edits: 110 tests / 109 PASS / 0 FAIL / 1 SKIP, exit 0, 87602.5954ms. Repeated after adapter type fix; final result recorded below.

Broad command (same exclusions retained):
```powershell
$env:NEXUS_WEB_TEST_URL=''
$taskTestExcluded=@('web-shell.test.mjs','support-local-migrator.test.mjs','support-roundtrip.test.mjs','support-workerd-e2e.test.mjs','support-launcher-ui.test.mjs','support-process-crash.test.mjs')
$taskTestFiles=@(Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Where-Object {$_.Name -notin $taskTestExcluded} | Sort-Object Name | ForEach-Object {$_.FullName})
& 'C:/Program Files/nodejs/node.exe' --test --test-concurrency=1 @taskTestFiles
```
Excluded suites need app/GUI/workerd/migrator/process orchestration outside this permission. Locale SSR skips without live test URL. No visual, real-browser, full Launcher or external integration claim.

Frontend skill static audit: `python -I -B <frontend-design-premium>/scripts/audit_project.py . --mode strict --no-write` (captured and parsed stdout only): exit 2, 16 findings (12 violations, 4 unresolved), none in the five touched UI/journal/hook files. Global audit is NOT clean; unrelated findings not changed. Build/real-browser checks from skill were not run because the user explicitly prohibits app/browser/GUI/production-config build. Existing DESIGN.md and UX-CONTRACT.md owners/appearance preserved; shared protocol owner is the hook/journal and cookie facade described here, with existing localized inline feedback/native buttons retained. No visual changes or unrelated formatting.

Remaining blockers: real browser and native storage/Web Locks session/locale/keyboard matrices; name-color UI consumer absent; Creator remote mutation consumer absent; multipart recovery; old-session journal recovery/retention authority; migration ledger; credit debit and eligibility alignment; Owner/provider policy decisions and remaining normative roles/assurance/audit trust/store/game/whitelist/provider issues from prior increments. Same-origin script compromise is not solved by a local journal; authoritative cookie/server fences remain mandatory. Snapshot/manifest evidence follows below.

Final checks:
- Final broad command above: 110 tests / 109 PASS / 0 FAIL / 1 SKIP, exit 0, 88297.5898ms. No auth change; historical SynchronousFetcher remains UNRESOLVED.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`: exit 0 (final application source).
- `node node_modules/eslint/bin/eslint.js app/profile/page.tsx app/profile/tag-editor.tsx app/profile/customize/page.tsx app/profile/cosmetic-journal.ts app/profile/use-cosmetic-operations.ts app/api/profile/operations/route.ts app/api/profile/tag/route.ts app/api/profile/name-style/route.ts app/api/profile/name-color/route.ts app/api/profile/cosmetics/route.ts db/cosmeticReplay.ts db/profileCosmeticWrite.ts tests/cosmetic-ui-consumer.test.mjs tests/cosmetic-ui-http.test.mjs tests/cosmetic-ui-journal.test.mjs tests/rbac-cosmetic-write.test.mjs tests/profile-cosmetic-integrity.test.mjs`: initial exit 0 with one unused test-constant warning; removed only that binding. Target test rerun `node --test --test-concurrency=1 tests/cosmetic-ui-journal.test.mjs`: 5 PASS / 0 FAIL, exit 0, 180.9001ms. Final full changed-file ESLint command: exit 0, no warnings. Broad was not repeated a third time for an unused binding removal; runtime source and assertions are unchanged.

Next minimal checkpoint: separately authorize real local browser verification (no production config), exercise account switch/logout/reload/timeout and native Web Locks across tabs for these Website consumers; decide safe stale-session journal recovery/retention before unblocking abandoned intents. Separately establish an actual remote Creator consumer before wiring its verified account provider. No new UI or permission policy inferred. NOT_READY — Global Increment continues.

Continuation 7 changed files (19 source/test/document files + 2 generated artifacts = 21 files; 0 new migrations; 7 updated/new API entries):
```text
app/profile/page.tsx
app/profile/tag-editor.tsx
app/profile/customize/page.tsx
app/api/profile/tag/route.ts
app/api/profile/name-style/route.ts
app/api/profile/name-color/route.ts
app/api/profile/cosmetics/route.ts
db/cosmeticReplay.ts
db/profileCosmeticWrite.ts
tests/rbac-cosmetic-write.test.mjs
tests/profile-cosmetic-integrity.test.mjs
docs/rbac-global-completion-validation.md
docs/rbac-global-endpoints.csv
app/api/profile/operations/route.ts
app/profile/cosmetic-journal.ts
app/profile/use-cosmetic-operations.ts
tests/cosmetic-ui-consumer.test.mjs
tests/cosmetic-ui-http.test.mjs
tests/cosmetic-ui-journal.test.mjs
docs/rbac-global.patch (generated)
docs/rbac-global-files.json (generated)
```

Final preservation: unexpected drift 0 across all 303 pre-edit snapshot paths; four external clients/companions unchanged against their snapshot; 6 new repository files explicitly tracked. Added-line whitespace check PASS, not a legacy-tree cleanliness claim. Normative permission matrix and staff/store gates unchanged. Final patch parsing and manifest content hashes verified without patch application. No external actions. NOT_READY.
