# NEXUS Support — Phase 3: локальный изолированный staging

Дата: 2026-10-10. Deployment не выполнялся. Код приложения и production-конфигурация не изменялись. Добавлены только два Node-теста, Python fixture и этот отчёт.

## Изоляция и конфигурации

`package.json` содержит vinext dev/build/start, lint и db:generate; штатного npm migration script нет. `drizzle.config.ts` описывает SQLite schema/output для генерации. `vite.config.ts` импортирует hosting config; обычный dev/build не использован, чтобы не загружать окружение проекта. `wrangler.staging.jsonc` содержит реальные удалённые bindings DB/ARTIFACTS и не использовался. Production config, .env, .dev.vars, токены и персональные данные не читались.

Установленные Miniflare/workerd, esbuild и Wrangler позволяют выполнить локальные сценарии без deployment и установки зависимостей. Worker bundling производится в памяти, с настоящими импортами db/auth.ts, db/support/http.ts, service.ts и launcher/profile route. Node builtins external, nodejs_compat включён. Локальный workerd поддерживает compatibility date максимум 2026-05-22; тест использует её. Это не проверка будущей production compatibility date.

Worker слушает только 127.0.0.1 на случайном порту. Python использует синтетический origin https://support-phase3.invalid, который никогда не резолвится: urllib transport заменён stdin/stdout RPC к Miniflare.dispatchFetch. Проверяются origin и принадлежность authorization/cookie значениям fixture. Исходящий Worker fetch запрещён outboundService, счётчик исходящих запросов равен 0. Python-процесс получает явный минимальный env без production credentials. Реальное OS keyring заменено fixture, оно не читается и не изменяется.

Базы создаются через mkdtemp в системном TEMP: nexus-support-phase3-* и nexus-support-migrator-*. Они не используют .wrangler проекта и удаляются в finally. Miniflare DB id: phase3-new-local-database. CLI DB name: nexus-support-local-only; локальный фиктивный id 00000000-0000-4000-8000-000000000021. Все CLI-команды явно содержат --local, отдельный --config и --persist-to; --remote запрещён. Временный USERPROFILE/APPDATA, фиктивный API credential, metrics/logs отключены. Тестовые пользователи alice/bob/staff и адреса example.invalid созданы с нуля.

## Миграции

Worker/D1 стенд: настоящий ensureAuthTables, затем 0018_account_foundation.sql, 0019_deferred_game_profile.sql и 0021_nexus_support.sql через локальный D1 batch. Старые миграции 0000–0017 не проигрывались. Проверены четыре support-индекса, декларации FK, отклонение orphan ticket и пустой PRAGMA foreign_key_check. Повторное выполнение сырого 0021 завершается ошибкой существующих объектов.

Отдельная НОВАЯ локальная CLI-база: минимальная fixture users таблица, только копия 0021 в отдельном migrations_dir. Штатные команды Wrangler:

```text
d1 execute DB --local --command <fixture users DDL> --config <TEMP/config> --persist-to <TEMP/storage>
d1 migrations apply DB --local --config <TEMP/config> --persist-to <TEMP/storage>
d1 migrations apply DB --local --config <TEMP/config> --persist-to <TEMP/storage>
d1 execute DB --local --json --command <verification SELECT> --config <TEMP/config> --persist-to <TEMP/storage>
```

Первое применение успешно, второе: No migrations to apply. В d1_migrations одна запись 0021, fixture user сохранён. Это подтверждает штатный migrator на свежей локальной базе, но не совместимость миграций с фактической production-схемой/журналом.

## Сценарии и фактические границы

| № | Сценарий | Проверка |
|---|---|---|
| 1 | Создание тикета Launcher | Настоящий NexusAccountClient._request → workerd → настоящий auth/service/D1; GUI не участвует в этом сквозном сценарии |
| 2 | Website под тем же аккаунтом | Настоящий cookie auth и support HTTP; browser fetch заменён RPC, DOM не проверялся |
| 3 | Сохранение до доставки | История содержит сообщение со статусом pending до claim/send |
| 4–5 | Claim и доставка | Настоящие SupportClient/Adapter, task lease/begin/result; Telegram send_message fixture |
| 6 | Ответ сотрудника | Настоящий capture/spool/flush_events → Worker/D1, одинаковая история native transport и cookie API |
| 7 | Восстановление и дедуп | Adapter пересоздан и SQLite повторно открыт после capture; повтор update не создаёт сообщение. Отдельные тесты проверяют receipt recovery. OS process kill в опасном окне не выполнялся |
| 8 | Отзыв grant | Реальный Worker возвращает 403 для staff close/reconcile |
| 9 | Чужой тикет | Реальный Bearer аккаунта bob получает TICKET_NOT_FOUND |
| 10 | Смена аккаунта | Детерминированные Qt offscreen Launcher tests: до старта и при задержанном потоке; запрос не отправляется |
| 11 | Uncertain | Реальный Worker не выдаёт повторную задачу; Python unit проверяет только ACK retry после timeout |
| 12 | Failed | Реальный Worker: отказ без manage, конкурентное идемпотентное recovery; service test дополнительно проверяет разблокировку successor |
| 13 | Длинная история | Реальный Worker пагинирует 121 fixture message; actual mergeHistory/syncSentHistory проверяются отдельно на 172 сообщениях и конкурентном обновлении |
| 14 | Пустой update | В сквозной пачке пробельный update и валидный reply; сохранён только валидный. Unit дополнительно проверяет пустой, пробельный и tab/newline |

История большого тикета заполнена прямым fixture INSERT: это не обход реальных пользовательских rate limits в приложении. В UI regression извлекаются настоящие функции страницы через TS AST, а не переписанная бизнес-логика. Полный React render/session/navigation не тестировался.

## Команды и результаты

PowerShell, рабочая директория Website: D:/nexus-work/website_NexusMC.

```powershell
$env:SUPPORT_TEST_PYTHON='C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
& 'C:/Program Files/nodejs/node.exe' --test tests/support-workerd-e2e.test.mjs tests/support-local-migrator.test.mjs tests/support-integration.test.mjs tests/support-http.test.mjs tests/support-roundtrip.test.mjs tests/support-migrations.test.mjs tests/support-history.test.mjs tests/account-flow.test.mjs tests/account-foundation.test.mjs tests/auth-release-security.test.mjs tests/community-inbox.test.mjs
& 'C:/Program Files/nodejs/node.exe' node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
& 'C:/Program Files/nodejs/node.exe' node_modules/eslint/bin/eslint.js tests/support-workerd-e2e.test.mjs tests/support-local-migrator.test.mjs
```

34 tests passed; TypeScript exit 0, ESLint exit 0. После усиления guard/checks в новом стенде его адресный повтор: 1 passed; ESLint повтор: exit 0.

Рабочая директория Bot: D:/nexus-work.

```powershell
$env:PYTHONPATH='D:/nexus-work'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m unittest tests.test_support_bridge_local -v
```

9 passed. Бот/main/polling не запускался.

Рабочая директория Launcher: D:/nexus2/launcher-next.

```powershell
$env:PYTHONPATH='D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'
$env:QT_QPA_PLATFORM='offscreen'
& 'C:/Users/Икрам/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe' -B -m pytest -p no:cacheprovider test_nexus_account.py test_registration.py test_support_local.py test_auth_state.py -q
```

19 passed. Проверены registration/account session, неполный профиль, реальные launch guards без запуска игры и SupportPage offscreen. Device/runtime/network/process dependencies тестов заменены fixtures.

Статическое сравнение с baseline: 7 прежних Bot/Discord файлов байт-в-байт одинаковы, 32 старых определения бота сохранены, start_polling один и прежний. Скрипт local-compatibility.py выполнен в памяти без записи compatibility.json. /ticket exclusion подтверждён unit-тестом. Runtime старых Telegram/Discord обработчиков не проверен: фактический бот, внешние API и рабочие данные не запускались.

Первичные провалы стенда не скрывались: unresolved node:crypto в bundler, неподдерживаемая дата runtime, неполный fixture staff event, затем ошибка quoting в новом migrator test. Исправлены только тестовые harness/fixtures. Последующие запуски успешны. Дополнительного дефекта приложения эти проверки не подтвердили.

## Что осталось проверить

- Отдельный тестовый Telegram bot/forum и установленный aiogram: реальные middleware/dispatcher, staff replies, /ticket, старые admin-команды, реальный restart/kill в каждом dispatch/ACK окне.
- Discord ticket runtime с отдельной тестовой guild и fixture identities.
- Browser UI Website + настоящий GUI Launcher, login/logout смена аккаунта, адаптивность, RU/EN, обе темы и сохранение истории в одном UI-сеансе.
- TLS, redirect/origin policy и реальная сеть не проверены RPC-транспортом.
- Свежая production-like build с изолированными параметрами: текущий suite bundle-check читает существующий dist/client. Обычный build не запускался из-за загрузки hosting/env.
- Установленный workerd ограничен 2026-05-22. Parity deployed runtime/version/settings не заявляется.
- Raw 0021 не idempotent; metadata migrator нужна. Полная текущая схема и migration journal рабочей базы должны проверяться на обезличенной staging-копии до rollout.

## Ручной staging с отдельным Telegram bot

1. Владелец вручную создаёт отдельный bot и forum-группу; никаких production IDs/участников. Создание и сообщения здесь не выполнялись.
2. Разместить отдельный staging Worker/D1 и отдельную Python-копию с собственным каталогом spool. Проверить реальные URL, DB IDs, bot/chat/topic IDs и отсутствие production credentials. Секреты хранить в secret bindings/защищённом окружении, не в исходниках или чатах.
3. Только новый bot использует один polling consumer; существующий polling/webhook не менять. Проверить bot identity и отсутствие второго consumer до старта.
4. Создать отдельные staging аккаунты user/staff/manager; grant через защищённый admin API. Пройти 14 сценариев, включая revoke и forbidden actions.
5. Проверить /ticket и старые команды, затем рестарт/kill до begin, после begin, после Telegram send, до/после ACK. Неопределённую отправку сначала вручную искать по NXS marker, затем manager reconcile; никогда не слепо повторять.
6. Остановить тестовый consumer, отключить staging feature flags, сохранить обезличенные результаты и очистить только подтверждённые тестовые ресурсы по разрешению владельца.

## Будущий production rollout — только после отдельного разрешения

1. Зафиксировать проверенные версии Website/Launcher/Bot, пройти перечисленные staging gaps. Подтвердить фактическую схему и журнал миграций; снять проверяемую резервную копию данных и spool.
2. Оставить поддержку disabled. Подготовить отдельные server secrets, destination IDs, staff grants и persistent spool; проверить права/ротацию. Не вводить второй polling consumer.
3. Выполнить только недостающую 0021 штатным migrator по явно подтверждённому production DB ID. Не проигрывать весь исторический каталог без аудита. Проверить FK, индексы, сохранность старых данных и запись migrator.
4. Развернуть совместимый Worker disabled, затем обновить существующий bot с support bridge disabled и Launcher. Проверить auth/профиль/game guard.
5. По разрешению включить серверный support flag и bridge на одном существующем consumer; контролировать pending/failed/uncertain, leases, задержки, ошибки auth и дубликаты. Canary обращение согласовать отдельно.

Откат: сначала остановить support dispatch/новые обращения согласованными flags, дождаться или классифицировать in-flight tasks. Сохранить spool и D1; истёкшие dispatching считать uncertain. Откатить код к совместимой версии с support disabled, сохранив регистрацию/account session. Не удалять таблицы/историю, не очищать pending/receipts и не делать обратный destructive SQL. Перед возобновлением сверить неопределённые отправки и NXS markers, затем manager reconciliation. Ни один шаг rollout/отката здесь не выполнялся.

Система не объявляется production-ready. Работа Phase 3 остановлена до разрешения владельца.
