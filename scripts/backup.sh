#!/bin/bash
set -e

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="./backups"
mkdir -p "$BACKUP_DIR"

source .env

# Извлекаем параметры из DATABASE_URL
# Формат: postgresql://user:pass@host:port/dbname
DB_USER=$(echo "$DATABASE_URL" | sed -n 's|postgresql://\([^:]*\):.*|\1|p')
DB_NAME=$(echo "$DATABASE_URL" | sed -n 's|.*/\([^?]*\).*|\1|p')

echo "Бэкап БД $DB_NAME..."
docker exec rovno-postgres-prod pg_dump \
  -U "$DB_USER" \
  -d "$DB_NAME" \
  --no-owner \
  --no-acl \
  > "$BACKUP_DIR/backup_$TIMESTAMP.sql"

gzip "$BACKUP_DIR/backup_$TIMESTAMP.sql"
echo "Сохранено: $BACKUP_DIR/backup_$TIMESTAMP.sql.gz"

find "$BACKUP_DIR" -name "*.sql.gz" -mtime +30 -delete
echo "Старые бэкапы удалены."
