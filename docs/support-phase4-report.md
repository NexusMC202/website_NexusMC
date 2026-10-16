# NEXUS Support — Phase 4: итог локальной проверки

Дата: 2026-10-10. Production не затрагивался. Deployment, внешний Telegram/Discord, реальные credentials и миграции рабочих баз не использовались. Внешние этапы BLOCKED до отдельного разрешения владельца. Система не объявляется production-ready.

## Изоляция и доказательства

Браузер: новая временная вкладка Codex In-app Browser, только http://127.0.0.1:6144. Сервер tests/support-phase4-preview.mjs создаёт новую Miniflare D1 в системном TEMP, импортирует настоящие auth login/support service и рендерит настоящий app/support/page.tsx. Использованы синтетические phase4@example.invalid и 112 сообщений fixture. Обычные dev/build проекта не запускались, .env/.dev.vars/hosting/production credentials не читались. Shell, next/link и locale заменены fixtures, экран login — минимальная fixture-кнопка к настоящему auth route. Secure cookie снимается исключительно локальным HTTP proxy fixture; production cookie-код не изменён. Это НЕ проверка TLS и НЕ проверка полного login экрана сайта.

Browser UI проверен через cua_repl: click/fill, DOM/AX snapshots, read-only DOM count и screenshot. Не устанавливался браузерный инструмент. Итоговый снимок: support-phase4-ui.png. Временная вкладка закрыта; сервер остановлен, listener 6144 отсутствует.

Процессные/Qt тесты: настоящие workerd/D1 и support/auth код, свежие локальные базы, явный fixture origin .invalid, проверка fixture credentials перед RPC, минимальный env Python без production токенов. Исходящие Worker fetch запрещены; outbound counter 0. Использованы aiogram-independent настоящие SupportAdapter/Client/Spool, subprocess и локальный Telegram send_message fixture. Polling/webhook/main не запускались. Миграции: ensureAuthTables + 0018/0019/0021 только в новых тестовых базах. Новая миграция не создана.

## Статусы по сценариям

| Сценарий | Статус | Фактическое доказательство / компоненты | Остаточный риск и следующий шаг |
|---|---|---|---|
| Browser вход и восстановление cookie session | PASS (ограниченный экран) | Fixture-кнопка → настоящий auth login → настоящий cookie auth, reload сохранил список тикетов | Полный login UI/публичный shell BLOCKED; пройти вручную на подтверждённом staging frontend |
| Browser открытие и пагинация | PASS | Настоящий SupportPage, Worker/D1; 112 fixture сообщений догружены через API | Не проверены все темы/языки/viewport; ручная визуальная регрессия |
| Немедленная отправка | PASS | Сразу после click Send DOM содержит 113 строк, последняя Phase4 immediate message | Polling не заменяет проверку: отображение наблюдалось в том же вызове после send |
| Закрытие/reopen | PASS | AX: Closed + disabled textarea, затем Awaiting support + enabled textarea | Реальные production данные не использовались |
| Ошибка сети/retry | PASS (HTTP failure) | Proxy дал один 503; alert Retry, draft сохранён; повтор Send → 114 строк и ровно один Phase4 retry once | Обрыв TCP/потеря ACK не эмулировались в browser; отдельный idempotency backend test уже Phase 3 |
| Browser чужой тикет | BLOCKED для прямой навигации | Переход на API чужого тикета заблокирован браузерным инструментом ERR_BLOCKED_BY_CLIENT | Это НЕ доказательство авторизации. Backend чужой Bearer/cookie проверен PASS в Phase 3; вручную fetch/read response в staging DevTools |
| Launcher фактический UI/backend | PASS (offscreen) | Настоящий Qt SupportPage + NexusAccountClient → workerd; create, persistence, history отображение | Визуальный desktop GUI/полный launcher shell BLOCKED; ручной GUI smoke |
| Launcher смена аккаунта в отправке | PASS | Отложен настоящий request worker; смена A→B; 0 новых transport вызовов, draft/pending очищены | Смена аккаунта реализована fixture-controller, реальный login shell нужен вручную |
| Process kill до send / действующая lease | PASS | Отдельный Python процесс SIGKILL; claim не выдаётся до expiry | Это bridge adapter fixture process, не полный aiogram daemon |
| Истечение lease / fencing | PASS | В тестовой D1 lease_until установлен 0; тот же task выдан с новым token | Deadline ускорен через fixture SQL, реальное ожидание 60s не выполнялось |
| Kill после commit spool / повтор update | PASS | SIGKILL после save; новый процесс flush; повторный тот же event остаётся одним staff message | Full polling update offset интеграция ещё требует Telegram staging |
| Kill после fixture send / unknown result | PASS | Fixture send записан в файл; SIGKILL до результата; expired dispatching → uncertain; новый claim не повторяет | Exactly-once не заявляется. Отправленное fixture сообщение существует, Worker не знает результата |
| Kill после receipt перед ACK | PASS | SQLite receipt сохранён; новый процесс flush_receipts → delivered; send counter не увеличился | Проверено до expiry; потеря/повреждение диска требует operational backup |
| Реальный Telegram bot/forum/polling | BLOCKED | Ни bot, ни группы, ни токены не создавались/не запрашивались, сообщения не отправлялись | Выполнить ручную процедуру ниже после разрешения |
| Discord handler локально | PASS с fixtures | Реальное тело ticket_command из AST: guild requirement, private overwrites, limits, commit, channel send/followup | Discord API и SQLAlchemy ORM заменены fixtures; интеграция моделей runtime BLOCKED |
| Discord статическая совместимость | PASS | 7 baseline файлов прежние, 32 старых определения сохранены, polling вызов один | Статическое сравнение не доказывает runtime-команды |
| Реальный Discord server/token | BLOCKED | Внешнее подключение не выполнялось | Отдельная test guild/manual procedure ниже |
| HTTPS URL policy / staging host | PASS после исправления | Четыре новых transport tests, включая production/evil/http URL rejection | Требуется явное NEXUS_ENVIRONMENT=staging; unset означает не staging. Custom staging hostname требует отдельного согласованного pin |
| Bearer redirects | PASS после исправления | Native same-origin/cross-origin redirects запрещены; bridge NoRedirect остаётся | Реальный TLS redirect server не использован |
| TLS certificate/hostname handshake | BLOCKED | Стандартный HTTPS transport, без отключения verify; локальный RPC/HTTP не проверяет сертификат | На отдельном staging с валидным TLS проверить cert chain/hostname и rejected invalid certificate; не обходить browser warning |
| Origin/CSRF | PASS из Phase 3, без повторного запуска | db/support/http.ts не менялся: exact Origin + x-nexus-csrf для cookie mutations; предыдущий real HTTP test passed | Подтвердить reverse proxy origin на реальном staging; не использовать permissive CORS |
| Credentials/logs/client bundle | PASS локально, ограниченный bundle | Свежий SupportPage bundle не содержит SUPPORT_BRIDGE_KEY/SUPPORT_BOT_ID/NEXUS_SUPPORT_API_URL/fixture pepper/production host; source review: bridge исключения без payload логов | Полный свежий deploy bundle/log sink BLOCKED до изолированной сборки; тестовый bundle не равен полному приложению |
| Timeout/network errors | PASS policy/local fixtures | Native timeout 15s; bridge opener timeout 15s; urllib errors→BridgeFailure; browser timeout 15s, observed 503 recovery | Реальные DNS/TCP timeout tests с внешним endpoint BLOCKED |

## Два подтверждённых исправления

1. launcher-next/secure_http.py: любой redirect при Authorization теперь отклоняется, включая same-origin. До исправления same-origin Bearer redirect разрешался.
2. app/support_bridge.py: configured_adapter проверяет URL при NEXUS_ENVIRONMENT=staging; допустим только уже предусмотренный dedicated origin nexusmc-control-plane-staging.robloxksergg.workers.dev. Production или похожие evil origins отклоняются до создания adapter. Production env/config не изменялся.

До изменений сохранены исходники: D:/nexus-baselines/support-phase4-security-20261010/secure_http.py и support_bridge.py. Исходный support baseline не перезаписывался. Остальная бизнес-логика/SQL/старые команды не менялись.

## Команды и результаты

PowerShell из D:/nexus-work/website_NexusMC:

```powershell
& 'C:/Program Files/nodejs/node.exe' tests/support-phase4-preview.mjs
$env:SUPPORT_TEST_PYTHON='C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
& 'C:/Program Files/nodejs/node.exe' --test tests/support-process-crash.test.mjs tests/support-launcher-ui.test.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js tests/support-process-crash.test.mjs tests/support-launcher-ui.test.mjs tests/support-phase4-preview.mjs
```

2 new integration tests passed, ESLint exit 0 без warnings после удаления unused test variables. Preview остановлен через Ctrl+C (ожидаемый exit 1 инструмента); listener отсутствует. Browser действия описаны выше и сохранён screenshot. Полный прежний suite/production build не повторялся.

Из D:/nexus-work:

```powershell
$env:PYTHONPATH='D:/nexus-work;D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m unittest tests.test_support_transport_phase4 tests.test_support_bridge_local -v
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m unittest tests.test_discord_ticket_phase4 -v
```

13 passed (4 новых transport + 9 bridge повторены из-за изменения bridge code); 2 Discord passed.

Из D:/nexus2/launcher-next:

```powershell
$env:PYTHONPATH='D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'
$env:QT_QPA_PLATFORM='offscreen'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m pytest -p no:cacheprovider test_nexus_account.py test_support_local.py -q
```

11 passed, адресная регрессия после изменения secure_http. Всего 28 passed в выбранных группах Phase 4. TS приложение не менялось, TypeScript из Phase 3 не повторялся.

Static compatibility script выполнен в памяти без записи compatibility.json. Fresh fixture JS получен только с 127.0.0.1:6144/preview.js и просканирован по перечисленным server-only markers без вывода содержимого.

Первичный crash test FAIL: Telegram fixture ошибочно использовал один и тот же message_id=801 для разных отправок, что корректно нарушило уникальную binding. Fixture исправлен на разные IDs; итоговый тест PASS. Первичный ESLint: 3 unused-variable warnings, исправлены только tests. Провалы не скрывались и не объяснялись как exactly-once.

## Telegram manual staging — STOP перед внешним действием

1. Владелец отдельно подтверждает использование существующего/вручную созданного test bot, отдельного forum group/topic, test Worker/D1 и тестовых аккаунтов. Не передавать секреты в чат.
2. Проверить NEXUS_ENVIRONMENT=staging, точный pinned support API origin, bot/chat/topic IDs, один consumer, отдельный persistent spool, aiogram==3.31.0. Сверить bot identity; проверка identity через реальную сеть тоже требует разрешения.
3. Credentials установить владельцу через защищённое окружение/secret bindings; текущий production polling/webhook не менять. Запускать только isolated test bot consumer.
4. Создать test user/staff/manager. Grant через admin API с can_reply/can_manage, реальные Telegram IDs персональных staff accounts; не anonymous admin identity.
5. Создать тикет из Website и Launcher, проверить commit-before-send, NXS marker и разрешённый topic. Ответить именно на привязанное bot message; проверить возврат в обе UI.
6. Ответ из другого chat/topic, от bot, и от пользователя без grant должен не создать staff message. Отозвать grant и проверить запрет reply/assign/close/reopen/reconcile.
7. Пройти старый /ticket и admin commands. Перезапустить только test consumer, повторить update, проверить spool и отсутствие дубликата.
8. Провести контролируемые stop windows до send/после send/до ACK. Unknown результат вручную сверять по NXS marker; только manager reconcile после проверки. Не повторять слепо.
9. Сохранить обезличенные event/task/state/HTTP status доказательства. Остановить test consumer; очистка внешних ресурсов требует отдельного разрешения.

Эти действия не выполнены, статус BLOCKED.

## Discord manual staging — STOP перед внешним действием

1. Получить отдельное разрешение на отдельную test guild и test bot credentials. Production guild/token запрещены.
2. Владельцу установить credentials и test category/owner IDs в отдельной копии окружения. Support bridge не подключать к Discord.
3. Пройти /ticket в DM (отказ), guild member (private channel), owner доступ, чужой member отсутствие доступа, subject/details limits.
4. Проверить реально сохранённый SupportTicket source/requester/channel/status, права и отправку после commit; перезапуск не должен менять старые записи.
5. Проверить существующие admin/voice handlers по текущим сценариям, лог ошибки API/DB без токенов. Остановить только test bot, сохранить обезличенные результаты.

## Конкретный rollout checklist — не выполнялся

- [ ] Закрыть BLOCKED внешние тесты и full UI. Зафиксировать версии Worker/Launcher/Bot и actual compatibility date.
- [ ] Снять D1 backup и persistent spool backup; проверить восстановление на новой изолированной базе. Сохранить migration ledger и hashes.
- [ ] Сверить фактическую users schema и все support FK/indices. Проверить, что 0021 не применена; применять только недостающую миграцию штатным migrator к явно подтверждённому DB ID, без blind replay каталога.
- [ ] Держать support disabled. Владельцу установить strong current/previous bridge keys только server-side; Bot token только на bot host. Не класть secrets в Launcher/Website client.
- [ ] Проверить SUPPORT_BOT_ID/SUPPORT_CHAT_ID/SUPPORT_TOPIC_ID с test evidence; назначить минимальные grants активным аккаунтам и проверенным Telegram IDs. Разделить reply/manage.
- [ ] Зафиксировать один существующий polling consumer, aiogram==3.31.0 и durable writable spool/backup. Не запускать второй consumer или менять webhook автоматически.
- [ ] Развернуть совместимые версии disabled только после отдельного разрешения. Dedicated health endpoint отсутствует: использовать authenticated tickets GET для auth/storage; dispatch smoke проверять только согласованным обращением.
- [ ] Включать Worker/bridge согласованно, проверить одну разрешённую canary цепочку Website→Telegram→Launcher и обратно. Запись истории должна предшествовать доставке.
- [ ] STOP rollout при чужом доступе, duplicate updates/messages, wrong chat/topic, missing history, 401/403 bridge, росте failed/uncertain, миграционных/FK ошибках, поломке auth/game guards или старых команд.

## Rollback и восстановление очереди

- [ ] Прекратить новые обращения и dispatch согласованным support disable. Зафиксировать активные leases и in-flight sends; не стирать receipt/spool.
- [ ] Сохранить backup новых данных/queue, откатить код только к совместимой disabled версии. Не удалять таблицы, не применять destructive reverse SQL и не откатывать users/profile schema вслепую.
- [ ] После expiry dispatching остаётся uncertain; leased можно вернуть по fencing. Проверить Telegram NXS markers прежде чем manager reconcile unknown.
- [ ] Delivered receipts повторно подтвердить без resend; failed восстанавливать manager retry, не пользователем. Очередь тикета разблокируется после завершения предыдущей доставки.
- [ ] Перед restart сверить bot identity/destination/grants/schema/key rotation; гарантировать один consumer. Наблюдать pending age/lease expiration/error states после возобновления.
- [ ] Если backup восстанавливается, учесть Telegram side effects после снимка: восстановление БД не отменяет отправленные сообщения; повторный drain без сверки недопустим.

Phase 4 локальная часть завершена. Внешний staging/rollout не выполнены. Работа остановлена до разрешения владельца.
