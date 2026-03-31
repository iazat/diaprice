# CHANGELOG

Все значимые изменения проекта dia-estimates.
Формат: [версия] — дата — описание.

---

## [0.4.0] — март 2026

### Добавлено
- Управление прайс-листом: страница /prices (owner only)
- Модели ServiceCategory и Service в Prisma
- API: CRUD категорий и услуг
- Импорт прайса из публичного Google Sheets
- getPriceDataFromDB() с fallback на статичный прайс
- seed-prices.ts — сид прайса из статичных данных
- Пункт «Прайс-лист» в навигации (только owner)

### Изменено
- EstimateCalculator: источник данных — БД вместо статичного файла
- lib/price-data.ts: добавлена функция getPriceDataFromDB()

---

## [0.3.0] — март 2026

### Добавлено
- UX редактора: isDirty — индикатор несохранённых изменений
- UX редактора: beforeunload — подтверждение при уходе со страницы
- UX редактора: черновик без позиций сохраняется (total = 0)
- Кнопка сохранения: disabled + «Сохранение…» во время запроса

### Исправлено
- total теперь всегда пересчитывается на сервере, клиентское значение игнорируется
- Обработка ошибок сети: toast.error + форма не сбрасывается
- Статус сметы больше не сбрасывается в draft при PUT

---

## [0.2.0] — март 2026

### Добавлено
- Реструктуризация components/ по доменам (layout/, estimates/, prices/, users/, shared/)
- Перемещение AGENTS.md, CLAUDE.md → docs/
- Перемещение Caddyfile.snippet, docker-compose.local.yml → scripts/
- Правила для Cursor: .cursor/rules/project.mdc

### Изменено
- Обновлены все импорты компонентов после реструктуризации

---

## [0.1.0] — январь–февраль 2026

### Добавлено
- Авторизация: NextAuth v5, JWT, Credentials + bcryptjs
- Роли: owner, manager
- CRUD смет с позициями (EstimateItem)
- Калькулятор сметы: прайс, скидка, НДС 5%, два режима цен
- Публичная страница КП по publicId (без авторизации)
- Дашборд с KPI
- Управление пользователями (owner)
- Docker + Caddy + скрипты деплоя и бэкапа
- PostgreSQL, Prisma миграции
- shadcn/ui (radix-nova), Tailwind CSS 4
