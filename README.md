# Студия ДИА — Система смет

Внутренняя система для составления КП, расчёта смет и управления сделками.

## Стек

Next.js 16 · React 19 · Prisma 5 · PostgreSQL · NextAuth v5 · shadcn/ui · Tailwind 4

## Роли

| Роль    | Доступ                                  |
|---------|-----------------------------------------|
| owner   | Все сметы + управление пользователями  |
| manager | Только свои сметы                       |

## Быстрый старт (локально)

Схема Prisma настроена на **PostgreSQL**. Строка `DATABASE_URL=file:./dev.db` (SQLite) с **postgresql** в `schema.prisma` не совместима — страницы с Prisma будут падать с ошибкой сервера.

### Вариант A: Node на машине (только Postgres в Docker)

1. `cp .env.example .env` — укажи `DATABASE_URL`, `DIRECT_URL` (локально обычно совпадает с `DATABASE_URL`), `AUTH_SECRET`, `NEXTAUTH_URL` (для локали: `http://localhost:3456`).
2. Подними только Postgres из того же compose, что и для Docker Desktop:  
   `docker compose -f docker-compose.local.yml up -d postgres`  
   На хосте: `DATABASE_URL=postgresql://dia_user:dia_local_pass@127.0.0.1:5432/dia_estimates` (порт **5432**).
3. `npm install` → `npx prisma migrate deploy` → `npm run seed` → `npm run dev` → [http://localhost:3456](http://localhost:3456)

### Вариант B: Docker Desktop — приложение и Postgres в контейнерах

Один стек: **PostgreSQL 16** + **Next.js** (production `standalone`), приложение на [http://localhost:3456](http://localhost:3456).

**Переменные по умолчанию в `docker-compose.local.yml`:**

| Переменная | Значение |
|------------|----------|
| `DATABASE_URL` (внутри Docker) | `postgresql://dia_user:dia_local_pass@postgres:5432/dia_estimates` |
| `DIRECT_URL` (внутри Docker)   | То же, что `DATABASE_URL` (локальный Postgres без pooler) |
| `AUTH_SECRET` | Фиксированный локальный секрет (тот же, что в `.env.example` и дефолт в compose); переопределение через `.env` / `export` в каталоге запуска compose |
| `NEXTAUTH_URL` | `http://localhost:3456` |
| Postgres на хосте | `localhost:5432` (логин `dia_user` / пароль `dia_local_pass`, БД `dia_estimates`) |

Контейнер `app` **не** использует `env_file: .env`, чтобы внутрь не попал продовый `DATABASE_URL`. Значения `${AUTH_SECRET}` и `${NEXTAUTH_URL}` в YAML подставляет Docker Compose из окружения хоста или из файла `.env` в каталоге запуска (только для шаблона compose, не как `env_file` сервиса).

**NextAuth в контейнере:** в образе `NODE_ENV=production`. В Auth.js v5 без `trustHost` сессия на `http://localhost:3456` не подхватывается (см. `trustHost: true` в `lib/auth.ts`). После первого запуска не забудьте `npx prisma db seed` — без пользователей вход невозможен.

#### Смена `AUTH_SECRET` и ошибка `JWTSessionError: no matching decryption secret`

Старые cookies сессии подписаны **предыдущим** секретом. Если секрет в контейнере/`.env` сменился, в логах бывает **no matching decryption secret** — это **не** ошибка Postgres и **не** чинится сидом.

1. Выровняй секрет: в репозитории зафиксирован один локальный `AUTH_SECRET` в **`docker-compose.local.yml`** (дефолт подстановки) и в **`.env.example`** — для `npm run dev` на хосте скопируй те же значения в свой `.env`.
2. **Очисти в браузере** данные сайта для **`http://localhost:3456`** (cookies / «Удалить данные сайта» / аналог в DevTools → Application), затем открой приложение снова и войди заново.
3. **Пересобери и перезапусти** локальный Docker-стек:  
   `docker compose -f docker-compose.local.yml up --build`  
   (или с `-d` при фоновом режиме).

**Явно:** смена `AUTH_SECRET` и очистка cookies **не устраняют** ошибки Prisma/Postgres при **`prisma db seed`** (права, старый том, неверный `DATABASE_URL`) — это отдельный сценарий, см. раздел про `dia_user` / том ниже.

**Запуск (из корня репозитория):**

```bash
docker compose -f docker-compose.local.yml up --build
```

В фоне: добавьте `-d` к команде `up` (тогда логи смотрите через `npm run docker:local:logs`).

Эквивалент через npm:

```bash
npm run docker:local
```

**Первый запуск после сборки:** при старте `app` выполняется `node node_modules/prisma/build/index.js migrate deploy` (в slim-образе нет `node_modules/.bin`, поэтому не используется `npx prisma`). Дождитесь в логах `app` успешного применения миграций и строки о запуске Next.js.

**Сид пользователей:** до выполнения сида в БД нет учётных записей — войти нельзя. Сид задан в `package.json` как `ts-node prisma/seed.ts`; в контейнере приложения нет `ts-node`, поэтому один раз выполните **с хоста** (нужен `npm install`):

```bash
npm run seed:docker-desktop
```

(эквивалентно `DATABASE_URL=postgresql://dia_user:dia_local_pass@127.0.0.1:5432/dia_estimates npx prisma db seed`)

Опционально прайс в БД:

```bash
DATABASE_URL="postgresql://dia_user:dia_local_pass@127.0.0.1:5432/dia_estimates" npm run seed:prices
```

**Остановка:**

```bash
docker compose -f docker-compose.local.yml down
# или: npm run docker:local:down
```

**Логи приложения:**

```bash
docker compose -f docker-compose.local.yml logs -f app
# или: npm run docker:local:logs
```

**Заметки:**

- Данные Postgres в именованном Docker-томе проекта (префикс `dia-estimates-local_`, см. `docker volume ls`).
- Если порт **5432** на машине уже занят (локальный PostgreSQL), останови его или измени проброс в `docker-compose.local.yml` и строку `DATABASE_URL` для сида с хоста.
- Файл **`docker-compose.yml` в корне** рассчитан на продакшен (внешняя сеть `rovno_network`); для локального Desktop используй **`docker-compose.local.yml`**.

#### Сид с хоста: `dia_user` denied access / несовпадение с `.env`

**Актуальные учётные данные** в `docker-compose.local.yml`: `POSTGRES_USER=dia_user`, `POSTGRES_PASSWORD=dia_local_pass`, порт **5432**, БД `dia_estimates`. Команда сида и **`DATABASE_URL` в твоём `.env`** должны совпадать с этим (не `dia:dia@127.0.0.1:5433` — это устаревший шаблон под другой том/порт).

**Почему бывает ошибка** вроде `User dia_user was denied access on the database dia_estimates.public`: каталог данных Postgres в Docker-томе создаётся **один раз** при первом старте. Если том появился раньше с пользователем **`dia`** (или другими переменными), при смене compose на **`dia_user`** образ **не пересоздаёт** кластер — внутри по-прежнему старый суперпользователь и права, а роль `dia_user` может отсутствовать или не иметь прав на схему `public`.

**Сброс локальных данных Postgres (удалит том):**

```bash
docker compose -f docker-compose.local.yml down -v
docker compose -f docker-compose.local.yml up --build -d
```

Затем сид (фиксированный URL, без зависимости от устаревшего `.env`):

```bash
npm run seed:docker-desktop
```

Или явно:

```bash
DATABASE_URL="postgresql://dia_user:dia_local_pass@127.0.0.1:5432/dia_estimates" npx prisma db seed
```

Обнови **`DATABASE_URL` в `.env`** на строку выше, если используешь `npm run seed` без префикса.

На Windows без sh-совместимого npm-скрипта используй явную команду с `DATABASE_URL` в одной строке (как в блоке выше), либо выставь переменную в системе.

## Деплой на сервер (Ubuntu + Docker + Caddy)

Перенос production на другой сервер (экспорт БД, импорт, Caddy без второго прокси, smoke-тесты): см. **[docs/migration-to-new-server.md](./docs/migration-to-new-server.md)**.

### База данных: Neon (текущий production)

Приложение подключается к **Neon PostgreSQL** по сети из контейнера `dia-estimates-app`. Отдельный контейнер Postgres в `docker-compose.yml` **не** поднимается.

В `.env` на сервере:

- `DATABASE_URL` — **pooled** строка Neon (runtime).
- `DIRECT_URL` — **direct** строка Neon (миграции Prisma, `migrate deploy`). Если не задать, `scripts/deploy.sh` подставит значение `DATABASE_URL` (удобно только для не-pooler окружений).
- `AUTH_SECRET`, `NEXTAUTH_URL` (например `https://smeta.dia-ru.ru`), `DOCKER_NETWORK` — как раньше.

После импорта production-данных в Neon перед деплоем выставьте `SKIP_PRISMA_SEED=1`, чтобы не запускать `prisma db seed` поверх живых данных.

### Предварительно на сервере (старый вариант: Postgres в Docker)

Если когда-либо снова понадобится БД в контейнере на том же хосте, создайте пользователя и БД вручную в своём Postgres; для Neon этот шаг не нужен.

Узнать имя docker-сети для Caddy и приложения:

```bash
docker network ls
docker inspect deploy-caddy-1 --format '{{json .NetworkSettings.Networks}}'
```

### Первый деплой

```bash
git clone https://github.com/iazat/diaprice.git /opt/diaprice
cd /opt/diaprice
cp .env.example .env && nano .env
chmod +x scripts/*.sh
./scripts/deploy.sh
```

Перед запуском `deploy.sh` в `.env` должны быть заданы минимум:

- `DATABASE_URL` — Neon pooled (или другой PostgreSQL для runtime)
- `DIRECT_URL` — Neon direct (рекомендуется; иначе см. подстановку в `scripts/deploy.sh`)
- `AUTH_SECRET` — секрет NextAuth (стабильный, не менять между рестартами без очистки сессий)
- `NEXTAUTH_URL` — внешний URL приложения (https://...)
- `DOCKER_NETWORK` — имя внешней docker-сети, в которой уже живут Caddy и приложение (например `deploy_internal`)

Добавить блок из `scripts/Caddyfile.snippet` в конфигурацию **вашего** Caddy (часто файл внутри контейнера, а не на хосте), затем перезагрузить Caddy. Подставьте домен вместо `REPLACE_PRODUCTION_HOST` и имя контейнера:

```bash
docker exec REPLACE_CADDY_CONTAINER caddy reload --config /etc/caddy/Caddyfile
```

Если Caddy уже развёрнут отдельным стеком (`deploy-caddy-1` и т.д.), не поднимайте второй публичный reverse proxy — расширьте существующий конфиг; шаги в `docs/migration-to-new-server.md`.

### Обновление

```bash
git pull && ./scripts/deploy.sh
```

### Автобэкап (cron)

`scripts/backup.sh` рассчитан на `docker exec` в контейнер **self-hosted** Postgres. Для **Neon** используйте встроенные бэкапы/Point-in-Time Recovery в консоли Neon, а не этот cron.

Если БД всё ещё в Docker-контейнере на сервере:

```bash
crontab -e
```

Добавить (путь к деплою поправьте при необходимости):

```cron
0 3 * * * cd /opt/diaprice && ./scripts/backup.sh >> ./backups/cron.log 2>&1
```

## Импорт прайса

- **Простой каталог (боевой путь):** страница «Прайс-лист» → «Импорт из Google Sheets» → `POST /api/services/import` — **основной формат DIA:** 7 колонок A–G в строгом порядке: Категория, Услуга, Единица, Кол-во единиц, Цена за единицу, Официальная цена, Альтернативная цена (категория в каждой строке; `priceBase` ← F, `altPrice` ← G). Совместимость: старый вариант 4 колонки (A–D) или 5-я колонка E как альт.
- **Очистка каталога (только owner):** кнопка «Очистить прайс» на странице прайса → подтверждение → `POST /api/services/clear` — удаляются все `Service` и `ServiceCategory`. Сметы и `EstimateItem` не затрагиваются (нет FK на `Service`).
- **Анализ сложного прайса (ИИ, только Google Таблицы в UI):** блок «Анализ прайса из Google Таблиц» на странице прайса → сначала `POST /api/services/import/sheet-raw-preview` (сырой предпросмотр CSV + авто-подсказка колонок), затем `POST /api/services/import/ai-preview` с `sheetUrl` и опциональным **`mapping`**: буквы колонок (`categoryColumn` … `qtyColumn`, `unitPriceColumn`, `officialPriceColumn`, `alternativePriceColumn`), `dataStartRow` (1-based), `categoryMode`. Структурный преданализ без mapping сначала пытается **формат DIA A–G** (7 колонок, F/G = офиц./альт.); иначе классический A–D или гибкая сетка. Режимы источника: `sheetSource`: `link` | `official` | `alternative` | `both`; при `both` загружаются **два независимых CSV**, для каждого — свой преданализ и (при необходимости) своё извлечение; **слияние только после** нормализации строк (`mergeDualTabNormalizedRows` в `lib/dual-tab-merge.ts`): официальный лист → `marketPrice`, альтернативный → `altPrice`, ключ сопоставления — категория+название; статусы `dualTabMergeStatus` в ответе (совпало / только один лист / конфликт единиц / нужна проверка). Одно и то же `mapping` применяется к обоим листам. Список вкладок (best-effort): `GET /api/services/import/sheet-tabs?sheetUrl=`. Затем «Импортировать корректные строки» → `POST /api/services/import/ai-commit`: снимок и аудит как раньше; в UI по умолчанию импортируются только строки **OK** под политикой `market_to_priceBase`.
- **Промпт извлечения DIA (OpenAI):** при `AI_PRICE_NORMALIZER_PROVIDER=openai` для каждого листа отдельно (в т.ч. в режиме `both`, если лист не закрыт структурным разбором) вызывается специализированный промпт из `lib/build-price-extraction-prompt.ts` (приоритет: таблица A–G; запасной вариант — старые колонки B/D/E/I на вкладках Official/Alternative); ответ разбирается в `lib/parse-price-extraction-json.ts`. При ошибке разбора JSON — HTTP 502 с текстом ошибки (без отката на mock). Произвольный текст без URL (не Google Sheets) — общий промпт в `lib/openai-price-normalizer.ts`.
- **Черновик Google Docs (не в основном UI):** эндпоинты `POST /api/services/import-doc`, `GET/PUT/POST /api/import-sessions/...` остаются для возможного внутреннего использования; сценарий анализа в интерфейсе прайса строится только вокруг Google Таблиц.
  - Тело commit: **`originalRows`** (или legacy **`rows`**) + **`stagedRows`** той же длины: `{ selected, category, serviceName, unit, priceOverride }` (`priceOverride: null` = авто по политике). Без `stagedRows` — режим совместимости: все строки «выбраны», действует порог уверенности и `allowLowConfidence`.
  - **История:** внизу страницы «Прайс-лист» сворачиваемый блок «История импортов и снимки»; API: `GET /api/services/import/ai-snapshots` и `GET /api/services/import/ai-snapshots/[id]` (только owner).
  - **Политики:** в API по-прежнему доступны `market_to_priceBase` · `alt_to_priceBase` · `skip_rows_without_market_price` · `preview_only`; основной UI использует `market_to_priceBase` без выбора политики. Порог «низкой уверенности» для совместимости: 50%.
  - **Провайдер нормализации:** `AI_PRICE_NORMALIZER_PROVIDER=mock` или `openai`; `OPENAI_API_KEY`, опционально `AI_PRICE_NORMALIZER_MODEL` (`gpt-4.1-mini` по умолчанию). При сбое OpenAI — откат на mock (см. ответ предпросмотра и сворачиваемый блок «Технические детали»).
- **Миграции:** после обновления схемы выполните `npx prisma migrate deploy` (или `migrate dev` локально), чтобы появилась таблица `AiPriceImportSnapshot`.

## Документация

Подробности — в папке [`plans/`](./plans/).
