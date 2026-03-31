# dia-estimates — API Reference

Все эндпоинты требуют авторизации (JWT-сессия NextAuth) кроме отмеченных.
Базовый URL: `/api`

---

## GET /api/me
Текущий пользователь. **Доступ:** любой авторизованный

**Ответ 200:**
```json
{ "id": "clx...", "login": "manager1", "name": "Иван", "role": "manager" }
```

---

## Сметы

### GET /api/estimates
Список смет. Owner — все, manager — только свои.

**Query:** `status=draft|sent|accepted|rejected`, `search=строка`

**Ответ 200:**
```json
[{
  "id": "clx...", "publicId": "abc123", "title": "КП для Acme",
  "clientName": "Иван", "clientCompany": "Acme LLC",
  "status": "draft", "total": 150000, "discount": 10,
  "vatEnabled": false, "priceMode": "official",
  "createdAt": "2026-03-01T10:00:00.000Z",
  "author": { "id": "clx...", "name": "Иван Иванов" }
}]
```

### POST /api/estimates
Создание сметы. `total` не передавать — пересчитывается на сервере. `publicId` генерируется через nanoid.

**Тело:**
```json
{
  "title": "КП для Acme", "clientName": "Иван", "clientCompany": "Acme LLC",
  "note": "", "discount": 10, "vatEnabled": false, "priceMode": "official",
  "items": [{ "serviceId": "s1", "name": "Фотосъёмка", "unit": "час", "price": 8000, "qty": 2 }]
}
```
**Ответ 201:** созданная смета

### GET /api/estimates/[id]
Owner — любая, manager — только своя. Возвращает смету с `items` и `author`.

### PUT /api/estimates/[id]
Обновление. `total` не передавать. При обновлении `items`: старые удаляются, новые создаются.

**Тело** (все поля опциональны):
```json
{
  "title": "...", "clientName": "...", "clientCompany": "...", "note": "...",
  "discount": 15, "vatEnabled": true, "priceMode": "alt", "status": "sent",
  "items": [...]
}
```

### DELETE /api/estimates/[id]
Owner — любая. Manager — только свою со статусом draft. Каскадно удаляет EstimateItem.

### GET /api/estimates/[id]/public
**Доступ: публичный (без авторизации).** Данные КП для страницы /public/[publicId].

---

## Категории прайса

### GET /api/categories
Категории с вложенными активными услугами. **Доступ:** любой авторизованный.

**Ответ 200:**
```json
[{
  "id": 1, "name": "Фотосъёмка", "order": 0, "isActive": true,
  "services": [{ "id": 1, "name": "Фотосъёмка (1 час)", "unit": "час", "priceBase": 8000, "order": 0, "isActive": true }]
}]
```

### POST /api/categories
**Доступ:** owner only. Тело: `{ "name": "Видеосъёмка", "order": 1 }`

### PUT /api/categories/[id]
**Доступ:** owner only. Тело (опционально): `{ "name": "...", "order": 2, "isActive": false }`

### DELETE /api/categories/[id]
**Доступ:** owner only. Каскадно удаляет Service.

---

## Услуги прайса

### GET /api/categories/[id]/services
**Доступ:** owner only. Список услуг категории.

### POST /api/categories/[id]/services
**Доступ:** owner only.
Тело: `{ "name": "Фотосъёмка (день)", "unit": "день", "priceBase": 35000, "order": 1 }`

### PUT /api/services/[id]
**Доступ:** owner only.
Тело (опционально): `{ "name": "...", "unit": "...", "priceBase": 40000, "order": 1, "isActive": true }`

### DELETE /api/services/[id]
**Доступ:** owner only.

### POST /api/services/import
**Доступ:** owner only. Импорт из публичного Google Sheets.

**Тело:** `{ "sheetUrl": "https://docs.google.com/spreadsheets/d/SHEET_ID/edit" }`

**Логика:** URL → CSV export → парсинг → upsert категорий и услуг.
Колонки: A=Категория, B=Название, C=Единица, D=Цена. Первая строка — заголовки.

**Ответ 200:** `{ "imported": 24, "categories": 5, "errors": [] }`

---

## Пользователи

### GET /api/users
**Доступ:** owner only. Список с `_count.estimates`.

### POST /api/users
**Доступ:** owner only. Пароль хешируется bcryptjs.
Тело: `{ "login": "manager2", "name": "Мария", "password": "...", "role": "manager" }`
Ответ 409 если логин занят.

### DELETE /api/users/[id]
**Доступ:** owner only. Нельзя удалить самого себя (400).

---

## Коды ошибок

| Код | Причина |
|-----|---------|
| 400 | Неверные данные |
| 401 | Нет сессии |
| 403 | Нет прав (чужая смета, не owner) |
| 404 | Не найдено |
| 409 | Конфликт (логин занят) |
| 500 | Ошибка сервера |
