# dia-estimates — Настройка окружения

---

## Локальная разработка

### Требования
- Node.js 20+
- npm 10+
- PostgreSQL (локально или Supabase)

### Шаги

1. Клонировать репозиторий
```bash
git clone <repo-url> dia-estimates
cd dia-estimates
```

2. Установить зависимости
```bash
npm install
# postinstall автоматически запускает prisma generate
```

3. Настроить переменные окружения
```bash
cp .env.example .env
```

Заполнить `.env`:
```
DATABASE_URL="postgresql://user:password@localhost:5432/dia_estimates"
AUTH_SECRET="любая-строка-32-символа"
NEXTAUTH_URL="http://localhost:3456"
```

Сгенерировать AUTH_SECRET:
```bash
openssl rand -base64 32
```

4. Создать БД и применить миграции
```bash
npx prisma migrate dev
```

5. Заполнить начальные данные
```bash
npm run seed          # пользователи
npm run seed:prices   # прайс-лист
```

6. Запустить
```bash
npm run dev
# http://localhost:3456
```

---

## Продакшен (Ubuntu + Docker + Caddy)

### Требования на сервере
- Docker 24+
- Docker Compose v2
- Уже запущен Caddy 2.7
- Уже запущен Postgres 15 (контейнер rovno-postgres-prod)

### Шаги

1. Создать БД в существующем Postgres
```bash
docker exec -it rovno-postgres-prod psql -U postgres -c "
CREATE USER dia_user WITH PASSWORD 'STRONG_PASSWORD';
CREATE DATABASE dia_estimates OWNER dia_user;
GRANT ALL PRIVILEGES ON DATABASE dia_estimates TO dia_user;
"
```

2. Узнать имя docker-сети
```bash
docker network ls | grep rovno
# например: rovno-prod_default
```

3. Клонировать и настроить
```bash
git clone <repo-url> /opt/dia-estimates
cd /opt/dia-estimates
cp .env.example .env
nano .env
```

Заполнить `.env`:
```
DATABASE_URL="postgresql://dia_user:STRONG_PASSWORD@rovno-postgres-prod:5432/dia_estimates"
AUTH_SECRET="openssl rand -base64 32"
NEXTAUTH_URL="https://dia.yourdomain.com"
POSTGRES_DB="dia_estimates"
POSTGRES_USER="dia_user"
POSTGRES_PASSWORD="STRONG_PASSWORD"
DOCKER_NETWORK="rovno-prod_default"
```

4. Дать права на скрипты
```bash
chmod +x scripts/*.sh
```

5. Первый деплой
```bash
./scripts/deploy.sh
```

6. Добавить домен в Caddy
```bash
cat scripts/Caddyfile.snippet
# скопировать блок в /etc/caddy/Caddyfile на сервере

docker exec rovno-caddy-prod caddy reload \
  --config /etc/caddy/Caddyfile
```

7. Настроить автобэкап
```bash
crontab -e
# добавить:
0 3 * * * cd /opt/dia-estimates && ./scripts/backup.sh >> ./backups/cron.log 2>&1
```

---

## Обновление на сервере

```bash
cd /opt/dia-estimates
git pull
./scripts/deploy.sh
```

---

## Переменные окружения — справочник

| Переменная | Обязательна | Описание |
|------------|-------------|----------|
| DATABASE_URL | ✅ | PostgreSQL connection string |
| AUTH_SECRET | ✅ | Секрет для JWT (min 32 символа) |
| NEXTAUTH_URL | ✅ | Публичный URL приложения |
| POSTGRES_DB | docker | Имя БД для docker-compose |
| POSTGRES_USER | docker | Пользователь БД для docker-compose |
| POSTGRES_PASSWORD | docker | Пароль БД для docker-compose |
| DOCKER_NETWORK | docker | Имя внешней docker-сети |

---

## Supabase вместо self-hosted Postgres

1. Создать проект на supabase.com
2. Перейти: Settings → Database → Connection string → URI (mode: session)
3. Скопировать строку подключения в DATABASE_URL
4. Убрать из docker-compose.yml сервис `db` и `depends_on`
5. Применить миграции:
```bash
docker compose run --rm app npx prisma migrate deploy
```
