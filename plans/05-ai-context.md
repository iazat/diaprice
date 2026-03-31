# Контекст для AI-ассистента

Документ для Claude. Обновлять после крупных изменений в проекте.
Последнее обновление: март 2026.

---

## Продукт

**Студия ДИА — Сметы** (`dia-estimates`).
Внутренняя система для менеджеров и владельца студии:
составление КП, расчёт скидки и НДС 5%, публичная ссылка клиенту,
учёт статусов сделки.

---

## Стек (точные версии)

| Слой | Технология |
|------|------------|
| Фреймворк | Next.js 16, App Router, React 19 |
| UI | shadcn/ui (radix-nova), Tailwind CSS 4, Radix UI, Lucide |
| Уведомления | Sonner |
| БД | Prisma 5, PostgreSQL (prod) / SQLite (dev-наследие) |
| Авторизация | NextAuth v5 beta, JWT, Credentials + bcryptjs |
| Прочее | nanoid, TypeScript 5 |

---

## Роли

- `owner` — все сметы, управление пользователями, прайс-лист
- `manager` — только свои сметы

---

## Сервер (продакшен)

- Ubuntu, Docker + Docker Compose
- Caddy 2.7 — reverse proxy, порты 80/443
- Postgres 15 — контейнер `rovno-postgres-prod`, БД `dia_estimates`
- Приложение внутри Docker на порту 3456, наружу не открыто
- Деплой: `./scripts/deploy.sh`
- Бэкапы: `./scripts/backup.sh`, cron в 3:00

---

## Ключевые файлы

| Файл | Назначение |
|------|------------|
| `lib/prisma.ts` | Единственный экземпляр Prisma-клиента |
| `lib/calc-estimate.ts` | Расчёт итогов сметы (скидка, НДС, итог) |
| `lib/price-data.ts` | Прайс (мигрирует в БД, файл — fallback) |
| `components/estimates/estimate-calculator.tsx` | Редактор сметы — не трогать |
| `components/estimates/estimate-preview.tsx` | Превью КП и печать — не трогать |
| `components/layout/page-header.tsx` | Переиспользуемая шапка страниц |
| `prisma/schema.prisma` | Схема БД |
| `prisma/seed.ts` | Сид пользователей |
| `prisma/seed-prices.ts` | Сид прайса из price-data в БД |
| `docs/AGENTS.md` | Правила агента для Next.js (см. также `docs/CLAUDE.md`) |
| `docs/CLAUDE.md` | Ссылка на AGENTS для инструментов |
| `scripts/Caddyfile.snippet` | Фрагмент конфига Caddy для продакшена |
| `scripts/docker-compose.local.yml` | Локальный Postgres для разработки |
| `.cursor/rules/project.mdc` | Правила для Cursor |

---

## Модель данных (кратко)

- **User**: login, name, password (hash), role, → Estimates
- **Estimate**: title, client, discount, vatEnabled, priceMode,
  status, total, publicId, authorId, → EstimateItems
- **EstimateItem**: serviceId, name, unit, price, qty
- **ServiceCategory**: name, order, isActive, → Services
- **Service**: name, unit, priceBase, order, isActive, categoryId

---

## Статусы сметы

`draft` → `sent` → `accepted` | `rejected`

---

## Режимы цен

- `official` — базовая цена `priceBase`
- `alt` — `priceBase × 1.15` (не хранится в БД, вычисляется)

---

## Что сделано

Подробно — в `plans/02-implemented-summary.md`

Кратко:
- Авторизация, роли, JWT-сессии
- CRUD смет с позициями
- Калькулятор сметы (прайс, скидка, НДС)
- Публичная страница КП по `publicId`
- Дашборд с KPI
- Управление пользователями (owner)
- Управление прайс-листом: CRUD категорий и услуг, страница /prices (owner)
- Импорт прайса из Google Sheets (CSV export)
- getPriceDataFromDB() с fallback на статику
- Docker + Caddy + deploy/backup скрипты

---

## Что в работе / планах

Подробно — в `plans/03-roadmap.md` и `plans/04-implementation-plan.md`

Приоритеты сейчас:
- B: стабильность сохранения `total`
- C: UX редактора (индикатор изменений, guard при уходе)
- D: отчёты для owner (фильтр по периоду, CSV)

---

## Правила для промптов в Cursor

1. Всегда давать промпт — не писать код самому
2. Указывать что НЕ трогать в каждом промпте
3. В конце промпта: критерии готовности + `npm run build`
4. После выполнения — просить список изменённых файлов
5. Проверять что `PageHeader`, `sonner`, `lucide-react` использованы
   (не появились чужеродные библиотеки)
```

---

## Как разложить файлы
```
.cursor/
  rules/
    project.mdc     ← правила для Cursor

plans/
  01-project-overview.md
  02-implemented-summary.md
  03-roadmap.md
  04-implementation-plan.md
  05-ai-context.md  ← новый документ для Claude