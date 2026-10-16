# NEXUS Support — Phase 5: isolated staging validation

Дата: 2026-10-10. Основание: `docs/support-phase4-report.md`.

Локальная часть PASS в указанном ниже объёме. Финальная внешняя staging-проверка BLOCKED. Production-ready НЕ подтверждено. Production, внешний Telegram/Discord, deployment и рабочие базы не затрагивались. Секреты, .env, .dev.vars, сохранённые сессии и приватные ключи не читались. Изменён только этот отчёт; реализация и пользовательские изменения сохранены.

## 1. Оставшиеся проверки из Phase 4

1. Полный Website shell/login и восстановление сессии в браузере, включая браузерный запрос чужого тикета. Phase 4 проверяла настоящий SupportPage внутри fixture shell/login, а прямую навигацию к чужому API блокировал инструмент — это не доказательство авторизации.
2. Полный запуск Launcher, визуальный GUI и смена аккаунта во время отправки. Настоящий SupportPage с backend проверен offscreen; полный application controller не проверен.
3. Настоящий TLS handshake с проверкой сертификата и hostname. URL policy и запрет redirects не заменяют handshake.
4. Реальный тестовый Telegram bot/forum, staff replies, маршрутизация и перезапуск настоящего polling.
5. Реальный Discord test guild, библиотека/ORM и старые handlers. Локальные Discord/ORM fixtures не заменяют эту проверку.
6. Полный клиентский bundle и runtime logs, actual deployment compatibility date, внешние ресурсы/credentials и резервное восстановление перед допуском к rollout.

## 2. Изоляция

Подтверждён безопасный локальный контур: тесты создают новые Miniflare D1 и временный SQLite spool, синтетические аккаунты, fixture credentials и localhost transport. Process/UI/e2e Worker запрещает исходящие запросы через outboundService; тесты проверяют outbound counter = 0. Python не запускает main.py, действующий polling или webhook. Qt использует offscreen и временные settings. Fixture URLs .invalid/.test в unit-тестах используются как Request/URL objects, а не как внешние адреса для запросов.

`wrangler.staging.jsonc` содержит отдельные Worker/D1 names `nexusmc-control-plane-staging`, D1 ID `1a804a25-8425-4ab8-a0a1-d747b8d7c21a` и R2 `nexusmc-control-plane-staging-artifacts`. В vars установлены staging/tester flags, но EMAIL_DELIVERY=resend: полный запуск этой конфигурации нельзя считать автоматически офлайн-безопасным. Конфигурация не запускалась.

Это доказательство локального намерения конфигурации, НЕ доказательство реального удалённого ресурса, его данных или credentials. Инвентаризация Cloudflare/Bisquit/Telegram/Discord по сети не выполнялась. Владелец не предоставил подтверждение отдельного test bot/guild, test credentials и разрешение на внешние действия в этой фазе. Не утверждается, что этих ресурсов не существует.

`D:/nexus-work/app/support_bridge.py:233` проверяет pinned staging origin при явном NEXUS_ENVIRONMENT=staging. Если environment не задан, staging pin не применяется: оператор обязан явно проверить environment перед запуском. Проверенный URL — `https://nexusmc-control-plane-staging.robloxksergg.workers.dev`; запросы к нему не выполнялись. Перед каждым внешним действием требуется отдельное разрешение владельца.

## 3. Результаты и границы доказательств

| Сценарий | Статус | Доказательство / реальные компоненты | Риск и следующий шаг |
|---|---|---|---|
| Новый локальный контур без production | PASS | Новые локальные D1/spool, синтетические users; workerd e2e/process/UI: outbound=0 | Это не подтверждение удалённого staging; получить инвентаризацию от владельца |
| Удалённый staging отдельно от production | BLOCKED | Есть только локальная конфигурация, удалённая принадлежность и данные не проверены | Владелец подтверждает Worker/D1/R2 IDs, test-only данные, deployment revision и credentials scope; затем разрешает read-only проверку |
| Регистрация, login, restore, revoke, account без game profile | PASS локально | account-flow: настоящий auth/KDF/D1, isolated mailbox; Launcher 19 tests | Mail delivery fixture, клиентские HTTP ответные fixtures; пройти полный UI на staging |
| Владение тикетом, чужой доступ | PASS локально | support-integration: чужой user получает 404; HTTP и workerd auth/e2e | Backend доказательство; browser foreign-ticket check остаётся BLOCKED |
| Cookie Origin/CSRF, bridge auth, strict validation | PASS локально | support-http: отсутствие CSRF запрещено, strict bodies и bridge auth | Principals в этой группе fixtures; реальные auth routes отдельно account-flow/workerd |
| Staff reply, отзыв grant и manager recovery | PASS локально | integration/workerd: revoked reply/reconcile 403; failed recovery только manager, concurrent recovery идемпотентен | Реальный Telegram actor identity/anonymous admin требуется проверить вручную |
| Сохранение до доставки и сквозной ответ | PASS локально | workerd + реальный support/auth/D1 + native account transport + Python SupportAdapter/Spool | Telegram adapter fixture, не реальный Bot API |
| Смена аккаунта при отправке | PASS локально | настоящий Qt SupportPage → Worker; отложенная отправка A отменяется при смене на B; дополнительные transport calls отсутствуют | Full Launcher shell/визуальная проверка BLOCKED |
| Длинная история и immediate send | PASS локально | history merge/sync test + workerd paginated history | history test исполняет извлечённые функции, не DOM; browser результат Phase 4 ограничен fixture shell |
| Kill до отправки / после spool, restart lease/fencing | PASS локально | support-process-crash: реальные subprocess termination, durable spool, новый процесс, Worker/D1 | Lease expiry ускоряется изменением только fixture DB, не ожиданием real-time; full polling не запущен |
| Receipt recovery и повтор update | PASS локально | process test + Python spool/restart dedup; receipt ACK без resend | Exactly-once внешнего транспорта не заявляется |
| Timeout/uncertain без слепого повтора | PASS локально | Python timeout test, process uncertain dispatch, integration claim не повторяет uncertain | Fixture sender; реальное подтверждение NXS marker перед manager reconcile обязательно |
| Rate limit | PASS локально | support-http limiter возвращает 429; Python test_429_sets_retry_delay | Telegram 429 смоделирован локально, реальный rate limit не провоцировался |
| Empty Telegram update, старый /ticket, polling body | PASS локально | Python tests: пустые entries пропускаются, /ticket не перехвачен, polling body не продвигает offset при spool failure | Выполняется код polling body с fixtures, не настоящий polling initialization к Telegram |
| Discord ticket handler | PASS локально с fixtures | Два теста реального тела ticket_command из AST: private context deny, permissions/limits/commit | Discord API и ORM fixtures; runtime интеграция BLOCKED |
| Старые handlers/models статически | PASS | 7 baseline файлов идентичны, 32 определения сохранены, один прежний polling call | Static compatibility не заменяет реальный Discord/Telegram regression |
| HTTPS/timeout/bearer redirects | PASS локально | 4 transport tests: HTTPS URL validation, staging pin, same/cross-origin bearer redirect rejection, timeout | Не TLS handshake и не сетевой timeout integration |
| TLS handshake | BLOCKED | Внешний handshake не выполнен, подтверждённый разрешённый test endpoint отсутствует | Разрешить handshake именно к test host; проверить trust chain/hostname, без -k/verify=False |
| Полный Website и Launcher запуск | BLOCKED | Не запускались обычные dev/build/full application, способные загрузить рабочую конфигурацию | Подготовить подтверждённые отдельные env и тестовые аккаунты; пройти UI вручную |
| Реальные Telegram и Discord | BLOCKED | Внешних подключений/сообщений нет | Отдельное разрешение на каждую процедуру ниже |
| Full bundle/runtime credential leakage | BLOCKED | Phase 4 проверяла только fresh fixture bundle; в Phase 5 полная сборка не запускалась | Изолированный полный build, server-only marker scan без вывода секретов; redacted log review |
| Production допуск | BLOCKED | Критические внешние/GUI/TLS gates не закрыты | Не выполнять rollout до закрытия и отдельного разрешения |

Новых подтверждённых дефектов в выбранных локальных проверках не найдено. Это не утверждение об отсутствии дефектов вне их покрытия.

## 4. Фактические команды

Перед запуском прочитаны test entry points: локальные Miniflare, fixture auth/mail/Telegram/Discord, HTTP mocks, временные settings; bot startup не импортируется. Команды не используют hosting CLI, remote D1 или рабочие env files.

Website, cwd `D:/nexus-work/website_NexusMC`:

```powershell
$env:SUPPORT_TEST_PYTHON='C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
& 'C:/Program Files/nodejs/node.exe' --test tests/support-workerd-e2e.test.mjs tests/support-process-crash.test.mjs tests/support-launcher-ui.test.mjs tests/support-http.test.mjs tests/support-integration.test.mjs tests/support-history.test.mjs tests/account-flow.test.mjs
```

Exit 0, 7/7 tests, fail/skipped 0, 14.919 s. Это 7 составных сценариев с несколькими реальными assertions, не семь отдельных UI тестов.

Python, cwd `D:/nexus-work`:

```powershell
$env:PYTHONPATH='D:/nexus-work;D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m unittest tests.test_support_transport_phase4 tests.test_support_bridge_local tests.test_discord_ticket_phase4 -v
```

Exit 0, 15/15 tests, 1.116 s: 4 transport, 9 bridge, 2 Discord handler. Aiogram polling body проверяется из локального wheel, не через подключение к Telegram.

Launcher, cwd `D:/nexus2/launcher-next`:

```powershell
$env:PYTHONPATH='D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'
$env:QT_QPA_PLATFORM='offscreen'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m pytest -p no:cacheprovider test_nexus_account.py test_registration.py test_support_local.py test_auth_state.py -q
```

Exit 0, 19/19 tests, 8.04 s. Всего 41 passed в выбранных группах. Не полный репозиторный suite.

Дополнительно исполнен `D:/nexus-baselines/support-20261010T101243Z/local-compatibility.py` в памяти с удалённой строкой записи compatibility.json. Результат: app/discord_bot.py, app/admin.py, app/access_control.py, app/models.py, app/bridge_client.py, app/project_blacklist.py, main.py идентичны baseline; 32 определения, один polling call. Baseline не изменён.

Тесты применяли ensureAuthTables и необходимые 0018/0019/0021 только к вновь создаваемым локальным fixture D1; support-only группы используют минимальную users schema + 0021. Рабочие базы не мигрировались. CLI migrator/repeat проверка Phase 3 не повторялась: миграция/механизм не менялись; старое доказательство не называется новым результатом Phase 5. TypeScript/ESLint/production build и browser fixture Phase 4 не повторялись без изменения исходного кода. Полный build требует безопасной отдельной конфигурации.

## 5. Ручной Telegram цикл — STOP перед внешним действием

Каждый внешний шаг ниже требует явного разрешения владельца на конкретные test ресурсы. Секреты устанавливает владелец в server-side secret bindings/защищённое окружение; не в исходники, клиент, командную строку или историю чата.

1. Зафиксировать test Worker/D1/R2, отдельный bot ID, forum chat/topic IDs, test user A/B, staff/manager identities и deployment revisions. Подтвердить отсутствие production данных, токенов, webhook/polling. Проверка identity через API также внешнее действие.
2. Проверить явный NEXUS_ENVIRONMENT=staging, pinned origin, допустимые destinations, aiogram 3.31.0, один test consumer, отдельный persistent spool и его backup. Не менять рабочий polling. Проверить HTTPS handshake и сертификат до bearer запросов.
3. На разрешённом test backend выдать минимальные can_reply/can_manage grants проверенным личным Telegram IDs; не использовать anonymous administrator identity. Не переносить production grants.
4. Войти A в полный Website и Launcher. Создать тикет из Launcher; открыть Website тем же аккаунтом. Зафиксировать ticket/message/outbox IDs и сохранение истории ДО попытки отправки. Разрешить доставку только в тестовый forum topic.
5. Проверить NXS marker и связь bot message/chat/topic с тикетом. Staff отвечает именно reply на привязанное сообщение. Проверить одну запись и появление текста в обеих UI; повтор update не создаёт вторую запись.
6. Проверить staff без grant, другой topic/chat, bot sender; отозвать grant и проверить отказ reply/manage/reconcile. User B не читает/пишет тикет A. Browser DevTools same-origin fetch проверяет 404; блокировка навигации браузером не считается результатом API.
7. Проверить длинную историю, новые сообщения, close/reopen, HTTP/network retry, reload session; в Launcher сменить A→B во время отправки. Черновик A не должен уйти от B.
8. Перезапустить только test consumer. Проверить spool/receipt/lease и повтор update; в контролируемых окнах до send/после send/до ACK документировать uncertain. При unknown сначала найти NXS marker, затем manager reconcile; слепой resend запрещён. Не заявлять exactly-once.
9. Проверить старый /ticket и разрешённые старые команды. Сохранить обезличенные event/task/state/HTTP codes, реальные UI screenshots; скрыть user identities. Остановка test consumer и внешняя очистка тоже только по разрешению.

Успех: один committed user message, одна подтверждённая доставка, один staff reply в обоих клиентах, отказ чужому/отозванному staff, безопасное восстановление. Любая неопределённость остаётся отдельным результатом, не PASS.

## 6. TLS, полный UI и Discord

TLS: после разрешения к подтверждённому test hostname выполнить настоящий handshake системным доверенным SSL context с hostname verification; записать hostname, negotiated TLS version, expiry/trust result без credentials. Не применять -k, verify=False или self-signed bypass. Затем отдельно проверить authenticated API и запрет redirects. Сейчас handshake не выполнен.

Full UI: владелец подтверждает отдельные frontend/backend env с отключёнными реальными email/analytics и только тестовыми аккаунтами. Запустить обычный Website и Launcher только после проверки их фактических endpoint settings; не использовать текущие сохранённые пользовательские сессии. Пройти вход/restore, ticket send/page/close/reopen/retry и account switch; снять desktop/mobile Website и native Launcher evidence. Backend PASS не заменяет эти действия.

Discord: отдельное разрешение на test bot/guild/category и isolated ORM database. Подключить только прежние Discord handlers, не новый support bridge. Проверить /ticket в DM (отказ), guild member (private channel), owner access, чужой member deny, limits, реальные source/requester/channel/status и commit. Проверить restart/admin/voice сценарии без изменения production. Локальные AST/ORM fixtures не закрывают этот gate.

## 7. Допуск, rollout и rollback — не выполнялись

- Закрыть remote isolation, full UI, TLS, реальные Telegram/Discord и полный bundle/log checks; зафиксировать точные версии и actual Worker compatibility date. Локальный workerd использует 2026-05-22, staging config 2026-08-18; parity не подтверждена.
- Сделать D1 и spool backup; испытать restore на новой изолированной базе. Сверить настоящую users schema, FK/indices и migration ledger: применять только отсутствующую 0021 штатным механизмом после отдельного разрешения, без replay неизвестной рабочей базы.
- Владельцу установить server-only bridge current/previous keys и bot credentials; проверить grants/destinations, один consumer и durable spool. Support держать disabled до согласованного включения. Dedicated health endpoint отсутствует: authenticated tickets GET проверяет auth/storage, не Telegram delivery.
- Rollout возможен лишь с отдельным разрешением: совместимые версии, разрешённая canary chain Website→Telegram→Launcher и обратно. STOP при чужом доступе, duplicate/missing history, wrong topic, 401/403 bridge, росте failed/uncertain, FK/auth/game guard/legacy regression.
- Rollback: прекратить новые обращения/dispatch согласованными flags, записать in-flight leases; сохранить queue/spool/receipts и новый backup. Вернуть совместимую disabled версию кода, не удалять таблицы и не применять reverse destructive SQL.
- Восстановление очереди: expired dispatching считать uncertain, сверить NXS marker; delivered receipts подтверждать без resend; failed retry только manager. Проверить fencing, очередность, grant/key/destination и единственный consumer перед drain. DB restore не отменяет внешние отправки после backup — blind drain запрещён.

## 8. Diff и остановка

Phase 5 добавляет только `D:/nexus-work/website_NexusMC/docs/support-phase5-report.md`. Изменений Worker, Python bridge, Launcher, migrations, settings/secrets нет. Полный patch нового отчёта предоставлен отдельным локальным артефактом; существующий baseline не перезаписывался.

Следующий шаг BLOCKED: нужны подтверждённые отдельные staging ресурсы/аккаунты и явное разрешение владельца на TLS/API read-only проверки, затем отдельно на Telegram/Discord тестовые сообщения и test consumer. Значения секретов не присылать в чат. Работа остановлена перед внешними действиями; deployment не выполнен.

## 9. Final Verification addendum — 2026-10-10

Предыдущие разделы сохраняют результаты первоначального прохода. В продолжении прочитаны отчёты Phase 4/5, docs/support-integration.md, wrangler.staging.jsonc, package.json, vite.config.ts, build/sites-vite-plugin.ts и локальный preview. Старые 41 тест повторно не запускались: реализация не менялась. Добавлен один составной браузерный HTTP-сценарий; отдельные его assertions не объявляются независимыми end-to-end тестами.

### Новые результаты

| Проверка | Статус | Доказательство и границы |
|---|---|---|
| Browser A создаёт тикет, B читает/пишет/меняет статус, A сохраняет доступ | PASS локально | Настоящий browser fetch → localhost HTTP proxy → workerd auth login/supportHTTP/service → новая D1. A login 200, create 201; B login 200, list accountId=other; B GET messages, POST messages, POST close, POST reopen: каждый 404 TICKET_NOT_FOUND; A relogin/history 200, одно исходное сообщение, прежние status/version. Backend не mocked |
| Изоляция нового browser сценария | PASS локально | Только 127.0.0.1:6144, свежие синтетические users/password, новая TEMP D1; /fixture/evidence: outbound=0, localOnly=true. Ownership HTML имеет CSP connect-src self. Рабочие .env/settings не загружались |
| Полный Website shell/login | BLOCKED | Тестовая страница управляет настоящими auth/API calls; это не существующий login UI или публичный shell. Только Secure cookie атрибут снимается локальным HTTP proxy, код auth не меняется; TLS этим не проверяется |
| ESLint нового harness | PASS | node_modules/eslint/bin/eslint.js tests/support-phase5-browser-preview.mjs, exit 0, без сообщений |
| Подготовка полного build | PASS как source review / BLOCKED execution | npm build вызывает vinext build; vite.config.ts импортирует .openai/hosting.json, Sites plugin перезаписывает dist/.openai и копирует metadata/migrations. Запуск в текущем checkout без изоляции не выполнен |
| TLS/remote isolation, native full UI, Telegram/Discord, full bundle/logs, backup restore | BLOCKED | Нового внешнего разрешения/подтверждённых ресурсов нет; network handshake и внешний API не выполнялись; restore не выполнялся |

Browser evidence: [HTTP results](support-phase5-browser-ownership.json), [screenshot](support-phase5-browser-ownership.png). Здесь доказаны реальные HTTP ответы в браузере, а не визуальное скрытие тикета. Отдельный пункт browser foreign API из Phase 4 закрыт в локальном объёме; удалённый staging/full shell gate остаётся BLOCKED.

Команды, cwd D:/nexus-work/website_NexusMC:

```powershell
& 'C:/Program Files/nodejs/node.exe' tests/support-phase5-browser-preview.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js tests/support-phase5-browser-preview.mjs
Invoke-RestMethod -Uri 'http://127.0.0.1:6144/fixture/evidence'
```

CUA: отдельная вкладка → http://127.0.0.1:6144/ownership → click Run local A/B scenario → чтение видимых HTTP results → сохранение JSON/screenshot. Вкладка закрыта, preview остановлен Ctrl+C; ожидаемый exit 1 от прерывания процесса не является провалом сценария. Listener проверен после остановки. Обычный dev server, реальные delivery queues, polling и webhook не запускались.

### Безопасная команда TLS — подготовлена, НЕ выполнена

После отдельного разрешения только на указанный hostname, без API/token и без redirects:

```python
import socket, ssl
host = 'nexusmc-control-plane-staging.robloxksergg.workers.dev'
context = ssl.create_default_context()
with socket.create_connection((host, 443), timeout=15) as raw:
    with context.wrap_socket(raw, server_hostname=host) as tls:
        cert = tls.getpeercert()
        print({'hostname': host, 'tls': tls.version(),
               'notBefore': cert['notBefore'], 'notAfter': cert['notAfter'],
               'verified_chain_and_hostname': True})
```

PASS требует успешного стандартного trust/hostname/date verification; исключение означает FAIL/BLOCKED по причине, без обхода проверки. DNS является частью внешнего действия и до разрешения запрещён. TLS не доказывает изоляцию D1/R2: следующая read-only инвентаризация отдельно требует разрешения, подтверждённых resource IDs и credential scope без раскрытия значений.

### Full build, bundle/logs и backup/restore — ручная процедура

1. Создать отдельный временный исходный checkout из явно согласованного списка файлов, исключая .env*, .dev.vars*, saved sessions, hosting credentials, .wrangler state, dist и production конфигурацию. Не менять рабочий checkout. Зависимости использовать уже установленные; новые не устанавливать автоматически.
2. До запуска проверить каждый build hook и отдельный Vite/Cloudflare config: no production bindings, новые local D1/R2, explicit staging, EMAIL_DELIVERY mock, никаких startup services/analytics/remote fetch. Исключить загрузку исходного .openai/hosting.json и secret env, выделить отдельный output/state/temp HOME. Совместимость full vinext build с этой конфигурацией сначала проверить локально; запуск обычного npm build в текущем checkout не является безопасной процедурой.
3. После безопасной полной сборки сканировать только client output по server-only marker names и уникальным синтетическим credential canaries; печатать только PASS/FAIL, paths/count, без matching values/snippets. Имена сами по себе не всегда secret: выявленные совпадения проверять по назначению. Настоящие секреты для сканирования не читать. Проверить redacted runtime logs на тестовых действиях; не выводить Authorization/Cookie/payload. Отсутствие canary не доказывает отсутствие всех возможных секретов.
4. Backup/restore: остановить только согласованный test consumer, checkpoint отдельно созданного fixture spool, использовать SQLite backup API для consistent snapshot. Local D1 экспортировать штатным --local механизмом с явным отдельным persist/config и импортировать в НОВУЮ базу. Перед каждой командой сверить resolved config/db paths; никакого --remote или рабочей базы.
5. Сравнить schema/FK/index/ledger и количества/hash synthetic tickets/messages/outbox/grants; выполнить integrity_check/foreign_key_check. В restored spool сверить pending update IDs/receipts. Повторно подтвердить receipt без resend, проверить дедуп update и uncertain state; никакого drain внешнего транспорта. Сохранить команды/hash/count и проверенные пути. Сейчас это процедура, не PASS restore.

Full GUI процедура из разделов 5–6 остаётся обязательной: явные isolated endpoints и временные settings/profile, синтетические A/B, full login/restore, история/send/close/reopen/network retry, смена A→B в pending send; реальный Launcher controller должен отменить старый draft. Не подменять GUI offscreen тестом.

### Изменённые файлы и разрешение на следующий шаг

В этом продолжении обновлён только данный report; добавлены tests/support-phase5-browser-preview.mjs, docs/support-phase5-browser-ownership.json и docs/support-phase5-browser-ownership.png. Harness основан на существующем Phase 4 preview, добавляет второй настоящий synthetic login и ownership сценарий; application source/settings/secrets не изменены. Отдельный diff продолжения сохранён вне checkout, предыдущий Phase 5 diff остаётся неизменным.

Требуется подтвердить, что hostname nexusmc-control-plane-staging.robloxksergg.workers.dev является разрешённым test endpoint, и отдельно разрешить DNS/TCP/TLS handshake на 443 без credentials/API. Read-only API/Cloudflare inventory требует следующего разрешения и точного scope; Telegram/Discord test messages/consumer — отдельных bot/forum/guild IDs и разрешения. Секреты устанавливает владелец вне чата.

## 10. TLS Verification Only — 2026-10-10

Владелец разрешил исключительно DNS для nexusmc-control-plane-staging.robloxksergg.workers.dev, TCP к этому hostname:443 и TLS handshake со стандартной проверкой. Результат PASS. Эта запись заменяет прежний BLOCKED только для TLS handshake указанного hostname; удалённая изоляция D1/R2, API, full UI и прочие gates остаются непроверенными/BLOCKED.

| Проверка | Статус | Фактический результат |
|---|---|---|
| DNS | PASS | 104.21.30.219, 172.67.173.245 |
| TCP:443, timeout 15 секунд | PASS | SUCCESS; одно соединение к первому адресу, возвращённому getaddrinfo |
| TLS handshake | PASS | Negotiated TLSv1.3 |
| Сертификат, trust chain, hostname и срок действия | PASS | ssl.create_default_context(), check_hostname=True, verify_mode=CERT_REQUIRED; handshake завершён успешно |
| Certificate notBefore | PASS | Sep 5 14:45:46 2026 GMT |
| Certificate notAfter | PASS | Dec 4 15:44:34 2026 GMT |
| Тип ошибки | — | null; ошибок не было |

Фактическая команда PowerShell (Python isolated mode; проектные settings не загружаются):

```powershell
@'
import socket, ssl, json
host = 'nexusmc-control-plane-staging.robloxksergg.workers.dev'
result = {'dns': None, 'tcp': 'NOT_RUN', 'tls_version': None, 'certificate_and_hostname_verified': False, 'notBefore': None, 'notAfter': None, 'error_type': None}
stage = 'DNS'
try:
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    result['dns'] = sorted({item[4][0] for item in addresses})
    stage = 'TCP'
    family, socktype, proto, _, address = addresses[0]
    with socket.socket(family, socktype, proto) as raw:
        raw.settimeout(15)
        raw.connect(address)
        result['tcp'] = 'SUCCESS'
        stage = 'TLS'
        context = ssl.create_default_context()
        assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
        with context.wrap_socket(raw, server_hostname=host) as tls:
            cert = tls.getpeercert()
            result.update(tls_version=tls.version(), certificate_and_hostname_verified=True, notBefore=cert['notBefore'], notAfter=cert['notAfter'])
except Exception as error:
    result['error_type'] = stage + ':' + type(error).__name__
    if stage == 'TCP': result['tcp'] = 'FAILURE'
    if isinstance(error, ssl.SSLCertVerificationError):
        result['error_type'] += ':' + str(error.verify_code) + ':' + error.verify_message
    elif isinstance(error, OSError):
        result['error_type'] += ':errno=' + str(error.errno)
print(json.dumps(result))
'@ | & 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -I -B -
```

Exit 0. Стандартный ssl context использует доступное системное хранилище доверия без пользовательской подмены CA и без отключения проверки. HTTP application data не отправлялись: HEAD/GET и другие HTTP/API запросы отсутствуют. Cloudflare management API, D1/R2, credentials, рабочие сессии, Telegram/Discord, polling/webhook/queues не использовались. Изменён исключительно этот отчёт. TLS PASS не подтверждает изоляцию удалённого staging или готовность приложения. Дальнейшие внешние действия не выполнялись.

## 11. Staging Isolation Evidence — только локальная проверка, 2026-10-10

Статус: PASS для сравнения локальных метаданных; BLOCKED для фактической удалённой изоляции. TLS результат раздела 10 не повторялся. Сетевые запросы, credentials, Worker/build/Launcher, polling/webhook/queues и deployment не использовались. Прочитаны только исходники, отчёты и несекретная конфигурация. Для JSON-конфигураций выведены allowlisted metadata/названия переменных; значения секретов, env-файлы, saved sessions и private keys не читались.

| Ресурс | Ожидаемая staging-конфигурация | Подтверждение из локальных источников | Что не подтверждено |
|---|---|---|---|
| Worker | nexusmc-control-plane-staging; workers_dev=true; ./dist/server/index.js | wrangler.staging.jsonc; docs/community-integration.md:11 и support reports согласуются; production config называет nexusmc-site и custom domain nexusmc.flux-productions.com | Реальная deployed revision, account ownership, routes и runtime bindings |
| D1 | DB → nexusmc-control-plane-staging, ID 1a804a25-8425-4ab8-a0a1-d747b8d7c21a | staging config и Phase 5 report совпадают; production config DB → nexusmc, ID ebbbe61c-0e71-44ca-9f20-2dd92c120237: IDs различаются локально; community docs описывают отдельные DB | Реальная привязка Worker, содержимое/PII, migration ledger и отсутствие доступа к production |
| R2 | ARTIFACTS → nexusmc-control-plane-staging-artifacts | staging config; db/controlPlane.ts:35 ожидает ARTIFACTS; production config использует SKINS → site-creator-r2 | Реальный bucket/account/access scope; remote objects и отсутствие копий production |
| Общий dev/build binding | Отдельный проверенный local config/state без production identifiers | vite.config.ts:6–8 PLACEHOLDER_DATABASE_ID совпадает с production D1 ID; localBindingConfig использует site-creator-r2; .openai/hosting.json задаёт DB/SKINS | Это риск неоднозначной конфигурации, не доказательство remote доступа. Общий dev/build не равен wrangler.staging.jsonc и не запускался |
| Среда/tester access | NEXUS_ENVIRONMENT=staging, NEXUS_TESTER_ONLY=true | staging vars; db/auth.ts:159 и launcher auth login route проверяют tester account | Реальные runtime overrides, tester flags и credentials scope; tester-only не является сетевой изоляцией |
| Compatibility date | staging 2026-08-18 | staging и production config используют эту дату; локальный workerd тестировался на 2026-05-22 | Runtime parity на deployed staging |
| API origin / Telegram consumer | Явный staging, pinned support hostname, отдельный test consumer и persistent spool | app/support_bridge.py:233–246 и docs/support-integration.md:123–125; destination проверяется адаптером | Реальные test bot/chat/topic IDs, grants, единственность consumer и каталог spool; по умолчанию spool data/support_transport.db, отдельность оператор должен подтвердить |
| Email | Внешняя отправка отсутствует в локальной проверке; реальные тестовые получатели только с разрешением | staging EMAIL_DELIVERY=resend; verificationMailer.ts:7–16 отправляет POST api.resend.com при наличии ключа/from; mock требует injected mockSink и staging/local | Наличие provider credentials, реальные отправители/получатели и remote delivery; env overrides не читались |
| Password reset email | Должен отдельно исключаться из неподготовленного локального полного запуска | app/api/auth/password-reset/request-code/route.ts:29–51 напрямую читает server-side RESEND_API_KEY и делает fetch; не проверяет EMAIL_DELIVERY/NEXUS_ENVIRONMENT; from использует production-домен | Даже EMAIL_DELIVERY=mock не гарантирует офлайн password-reset. Это подтверждённый риск внешней отправки, не выполненная отправка; код не изменён |
| Minecraft/Bisquit | Без рабочего server ID/token; отдельный разрешённый test server при дальнейшей проверке | db/minecraftServer.ts:20–43,60–89 содержит read/write whitelist и server commands; требует token/server ID, default panel mgr.bisquit.host. Production vars содержат имена BISQUIT_PANEL_URL/BISQUIT_SERVER_ID; в staging vars этих имён нет | Отсутствие secret/runtime overrides не доказано; staging flags не гарантируют запрет этих внешних действий |
| Observability/assets | Проверенный отдельный sink, redaction, staging build artifacts | staging observability.enabled=true; assets dist/client и main dist/server общие с production config; vite imports hosting metadata | Реальный log sink/redaction и происхождение текущего dist. Общий путь не доказывает production deploy, но не обеспечивает разделение outputs |

Непосредственно в allowlisted ресурсах wrangler.staging.jsonc совпадения с production D1 ID/R2 bucket/Worker name не найдены. В связанной общей Vite-конфигурации такие совпадения есть, а password-reset использует production email domain. Ни одно локальное совпадение или различие не доказывает фактическую удалённую изоляцию. Повторение идентификаторов в отчётах — подтверждение согласованности документов, не независимая Cloudflare инвентаризация.

Фактические локальные действия: Get-Content report/staging/source files; Python -I -B с json.loads и allowlist полей name/main/compatibility_date/workers_dev/d1_databases/r2_buckets/routes/assets/observability плюс safe staging flags; rg по указанным docs и db/auth, verificationMailer, password-reset, minecraftServer, controlPlane, support_bridge. Первичные rg с Windows wildcard аргументом wrangler*.jsonc/db/*.ts дали path errors; уточнённые явные пути/каталоги прочитаны. Эти path errors не выдаются за результаты аудита.

Следующий шаг BLOCKED: требуется отдельное разрешение владельца на read-only Cloudflare management API инвентаризацию конкретного staging Worker, его D1/R2 bindings, routes/revision, database/bucket metadata и перечень имён server secrets БЕЗ значений. Только минимальные read permissions, credentials устанавливает владелец вне чата. Не включает D1 SQL queries, R2 object reads, migrations, email/Telegram/Discord messages или запуск consumer. Подтверждение test-only данных требует отдельного согласованного способа/объёма проверки, поскольку resource metadata не доказывает отсутствие production данных. Пока такое разрешение не получено, внешние действия остановлены.

В этом проходе изменён только docs/support-phase5-report.md. Application code, конфигурация, базы и секреты не изменены.

PHASE 5 NOT COMPLETE — REMAIN IN PHASE 5
