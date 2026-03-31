#!/bin/bash
set -euo pipefail

echo "========================================"
echo "  Студия ДИА — Deploy"
echo "========================================"

# Проверка запуска из корня репозитория
if [ ! -f "docker-compose.yml" ] || [ ! -f "Dockerfile" ]; then
  echo "ОШИБКА: скрипт нужно запускать из корня репозитория (где docker-compose.yml и Dockerfile)"
  exit 1
fi

# Проверка .env
if [ ! -f .env ]; then
  echo "ОШИБКА: .env не найден"
  echo "Выполни: cp .env.example .env && nano .env"
  exit 1
fi

# Подгружаем переменные
set -a
source .env
set +a

# Обязательные переменные для прод-деплоя
required_vars=("DATABASE_URL" "AUTH_SECRET" "NEXTAUTH_URL" "DOCKER_NETWORK")
for var_name in "${required_vars[@]}"; do
  if [ -z "${!var_name:-}" ]; then
    echo "ОШИБКА: переменная $var_name не задана в .env"
    exit 1
  fi
done

COMPOSE_FILE="docker-compose.yml"
COMPOSE_ENV=(--env-file .env -f "$COMPOSE_FILE")

echo "[0/5] Проверка docker compose конфигурации..."
docker compose "${COMPOSE_ENV[@]}" config >/dev/null

echo "[1/5] Сборка Docker-образа..."
docker compose "${COMPOSE_ENV[@]}" build --no-cache

echo "[2/5] Применение миграций Prisma..."
docker compose "${COMPOSE_ENV[@]}" run --rm \
  -e DATABASE_URL="$DATABASE_URL" \
  app sh -c "node node_modules/prisma/build/index.js migrate deploy"

echo "[3/5] Seed (только при первом деплое)..."
docker compose "${COMPOSE_ENV[@]}" run --rm \
  -e DATABASE_URL="$DATABASE_URL" \
  app sh -c "npx prisma db seed" \
  || echo "Seed пропущен (уже выполнен)"

echo "[4/5] Запуск приложения..."
docker compose "${COMPOSE_ENV[@]}" up -d

echo "[5/5] Проверка..."
sleep 3
docker compose "${COMPOSE_ENV[@]}" ps

echo "========================================"
echo "  Готово! Добавь блок из scripts/Caddyfile.snippet"
echo "  в /etc/caddy/Caddyfile на сервере"
echo "  и выполни: docker exec rovno-caddy-prod caddy reload"
echo "========================================"
