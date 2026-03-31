# dia-estimates — Data Flow

Архитектурные решения и движение данных по системе.

---

## Авторизация

```
/login (form) → POST /api/auth/signin (NextAuth)
  → bcrypt.compare(password, hash)
  → JWT { id, role, login } → cookie
  → редирект на /dashboard

Каждый запрос:
  middleware.ts → проверяет cookie → пропускает или редирект на /login
  route.ts → getServerSession() → проверяет роль
```

**Решение:** JWT вместо database sessions — нет лишних запросов к БД на каждый request.

---

## Создание / обновление сметы

```
EstimateCalculator (client)
  → пользователь добавляет позиции, меняет скидку/НДС
  → isDirty = true → Badge «Есть изменения»
  → нажимает «Сохранить»
  → кнопка disabled + «Сохранение…»
  → POST /api/estimates или PUT /api/estimates/[id]
  → route.ts:
      1. getServerSession() — проверка авторизации
      2. Парсинг body (title, items, discount, vatEnabled, priceMode, status)
      3. body.total игнорируется
      4. calcEstimate(items, discount, vatEnabled) → серверный total
      5. prisma.estimate.create / update (+ deleteMany + createMany для items)
      6. Возврат обновлённой сметы
  → isDirty = false
  → toast.success
```

**Решение:** total всегда считается на сервере — нет расхождений между UI и БД.

---

## Загрузка прайса в калькуляторе

```
/estimates/new или /estimates/[id] (server component)
  → fetch /api/categories
  → categories из БД (ServiceCategory + Service, isActive=true)
  → если БД пуста или ошибка → fallback на PRICE_LIST из lib/price-data.ts
  → передаётся в EstimateCalculator как prop
```

**Решение:** fallback гарантирует что калькулятор работает даже до первого seed:prices.

---

## Публичная ссылка

```
nanoid() → publicId (при создании сметы)
Ссылка: /public/[publicId]

/public/[publicId] (server component, без middleware)
  → prisma.estimate.findUnique({ where: { publicId } })
  → EstimatePreview (только чтение, без авторизации)
```

**Решение:** publicId через nanoid — короткий, уникальный, не предсказуемый.

---

## Импорт прайса из Google Sheets

```
/prices → пользователь вставляет URL таблицы
  → POST /api/services/import
  → route.ts:
      1. Проверка роли owner
      2. Извлечение SHEET_ID из URL
      3. fetch `spreadsheets/d/SHEET_ID/export?format=csv` (timeout 10s)
      4. Парсинг CSV построчно
         Колонки: Категория | Название | Единица | Цена
         Первая строка — заголовки, пропускается
      5. Для каждой строки:
         upsert ServiceCategory по name
         upsert Service по (categoryId, name)
      6. Возврат { imported, categories, errors }
  → toast с результатом
  → обновление списка категорий
```

**Решение:** upsert вместо insert — повторный импорт не дублирует данные.

---

## Расчёт сметы (lib/calc-estimate.ts)

```
calcEstimate(items, discount, vatEnabled):
  subtotal = сумма (item.price * item.qty)
  discountAmount = subtotal * (discount / 100)
  afterDiscount = subtotal - discountAmount
  vat = vatEnabled ? afterDiscount * 0.05 : 0
  total = afterDiscount + vat
  return { subtotal, discountAmount, afterDiscount, vat, total }
```

**Решение:** единая функция используется и на клиенте (отображение) и на сервере (сохранение).

---

## Режимы цен

```
priceMode = "official" → price = service.priceBase
priceMode = "alt"      → price = service.priceBase * 1.15
```

**Решение:** priceAlt не хранится в БД — вычисляется при выборе режима.
В EstimateItem.price сохраняется уже финальная цена на момент создания позиции.

---

## Права доступа к сметам

```
GET /api/estimates:
  owner → WHERE {} (все сметы)
  manager → WHERE { authorId: session.user.id }

GET/PUT/DELETE /api/estimates/[id]:
  owner → без ограничений
  manager → проверка estimate.authorId === session.user.id → 403 если чужая
```

---

## Структура сессии (JWT)

```typescript
session.user = {
  id: string      // User.id (cuid)
  login: string   // User.login
  name: string    // User.name
  role: string    // "owner" | "manager"
}
```

Расширение типов — в `types/next-auth.d.ts`.
