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

# Neon: pooled DATABASE_URL + direct DIRECT_URL. Без Neon можно оставить DIRECT_URL пустым — подставим DATABASE_URL.
export DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}"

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
if [ "${FORCE_DOCKER_NO_CACHE:-0}" = "1" ]; then
  echo "Docker build: режим без кэша (--no-cache), FORCE_DOCKER_NO_CACHE=1"
  docker compose "${COMPOSE_ENV[@]}" build --no-cache
else
  echo "Docker build: режим с кэшем слоёв (по умолчанию)"
  docker compose "${COMPOSE_ENV[@]}" build
fi

echo "[2/5] Применение миграций Prisma..."
docker compose "${COMPOSE_ENV[@]}" run --rm \
  -e DATABASE_URL="$DATABASE_URL" \
  -e DIRECT_URL="$DIRECT_URL" \
  app sh -c "node node_modules/prisma/build/index.js migrate deploy"

echo "[3/5] Seed (только при первом деплое)..."
if [ "${SKIP_PRISMA_SEED:-0}" = "1" ]; then
  echo "SKIP_PRISMA_SEED=1 — prisma db seed пропущен (восстановление из дампа / миграция БД)."
else
  docker compose "${COMPOSE_ENV[@]}" run --rm \
    -e DATABASE_URL="$DATABASE_URL" \
    -e DIRECT_URL="$DIRECT_URL" \
    app sh -c "npx prisma db seed" \
    || echo "Seed пропущен (уже выполнен)"
fi

echo "[4/5] Запуск приложения..."
docker compose "${COMPOSE_ENV[@]}" up -d

echo "[5/5] Проверка..."
sleep 3
docker compose "${COMPOSE_ENV[@]}" ps

echo "========================================"
echo "  Готово! Reverse proxy: см. scripts/Caddyfile.snippet"
echo "  Если Caddy уже в контейнере — правьте конфиг ВНУТРИ него и reload"
echo "  (путь к Caddyfile см. docs/migration-to-new-server.md, раздел Caddy)."
echo "  Пример reload: docker exec REPLACE_CADDY_CONTAINER caddy reload --config /etc/caddy/Caddyfile"
echo "========================================"
