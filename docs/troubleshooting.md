# dia-estimates — Troubleshooting

---

## Prisma

### prisma:error — DATABASE_URL не задан
```
Error: Environment variable not found: DATABASE_URL
```
**Решение:** проверь что `.env` существует и содержит `DATABASE_URL`.
При сборке в Docker — переменная передаётся через `env_file: .env` в docker-compose.yml.

---

### Prisma Client not generated
```
Error: @prisma/client did not initialize yet
```
**Решение:**
```bash
npx prisma generate
```
В Docker это происходит автоматически через `postinstall` в package.json.

---

### Миграции не применились
```
Error: The table "Estimate" does not exist
```
**Решение:** применить миграции вручную:
```bash
# локально
npx prisma migrate dev

# на сервере через Docker
docker compose run --rm app npx prisma migrate deploy
```

---

### createMany с пустым массивом
```
Error: Argument data is missing
```
**Решение:** уже исправлено в route.ts — createMany вызывается только если items.length > 0.

---

## NextAuth

### AUTH_SECRET не задан (продакшен)
```
[next-auth] error: NO_SECRET
```
**Решение:** добавить в `.env`:
```
AUTH_SECRET="$(openssl rand -base64 32)"
```

---

### Сессия не сохраняется после деплоя
**Причина:** AUTH_SECRET изменился между деплоями.
**Решение:** зафиксировать AUTH_SECRET в `.env` и не менять.

---

### NEXTAUTH_URL не совпадает с реальным URL
**Симптом:** редирект после логина идёт не туда.
**Решение:** в `.env` указать точный URL без trailing slash:
```
NEXTAUTH_URL="https://dia.yourdomain.com"
```

---

## Docker

### Приложение не видит Postgres
```
Error: connect ECONNREFUSED
```
**Причина:** контейнер app не в той же сети что rovno-postgres-prod.

**Решение:** проверить имя сети:
```bash
docker network ls | grep rovno
docker inspect rovno-postgres-prod | grep -i network
```
Убедиться что в `docker-compose.yml` указана правильная внешняя сеть:
```yaml
networks:
  rovno_network:
    external: true
    name: rovno-prod_default  # ← имя из docker network ls
```

---

### Образ не пересобирается
**Решение:** пересобрать без кэша:
```bash
docker compose build --no-cache
```

---

### standalone режим — server.js не найден
```
Error: Cannot find module '/app/server.js'
```
**Причина:** в `next.config.ts` не указан `output: 'standalone'`.
**Решение:** проверить next.config.ts:
```typescript
const nextConfig: NextConfig = {
  output: 'standalone',
}
```

---

## Caddy

### Caddy не проксирует на приложение
**Проверить:**
```bash
# Caddy видит контейнер app?
docker exec rovno-caddy-prod wget -qO- http://dia-estimates-app:3456
```
Если нет — Caddy не в той же сети что dia-estimates-app.

**Решение:** убедиться что в docker-compose.yml у app есть сеть rovno_network,
а блок в Caddyfile указывает правильное имя контейнера и порт:
```
reverse_proxy dia-estimates-app:3456
```

---

### Caddy не перезагружает конфиг
```bash
docker exec rovno-caddy-prod caddy reload \
  --config /etc/caddy/Caddyfile
```

---

## Импорт из Google Sheets

### fetch timeout / не публичная таблица
**Симптом:** `{ "error": "Не удалось получить таблицу..." }`

**Проверить:**
1. Таблица открыта для всех по ссылке (просмотр)
2. URL содержит реальный SHEET_ID (не редирект на login)
3. Формат URL: `https://docs.google.com/spreadsheets/d/SHEET_ID/...`

---

### Неверный формат колонок
**Симптом:** `{ "errors": ["Строка N: ..."] }`

**Ожидаемый формат:**
```
A: Категория | B: Название услуги | C: Единица | D: Цена (число)
```
Первая строка — заголовки (пропускается).
Цена — только число без пробелов и валюты: `8000`, не `8 000 ₽`.

---

## npm run build

### Type errors
```
Type error: Property 'X' does not exist on type 'Y'
```
**Решение:** не использовать `any`. Добавить явный тип или исправить несоответствие.

---

### Module not found после перемещения компонентов
```
Module not found: Can't resolve '@/components/estimate-calculator'
```
**Решение:** обновить импорт на новый путь:
```typescript
import { EstimateCalculator } from '@/components/estimates/estimate-calculator'
```

---

## Бэкапы

### pg_dump: нет доступа к контейнеру
```
Error: No such container: rovno-postgres-prod
```
**Решение:** проверить что контейнер запущен:
```bash
docker ps | grep postgres
```

### Восстановление из бэкапа
```bash
./scripts/restore.sh backups/backup_20260301_030000.sql.gz
```
