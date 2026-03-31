export type PriceItem = {
  id: string
  name: string
  desc: string
  unit: string
  /** Официальная / основная цена */
  price: number
  /** Альтернативная цена из каталога (отдельное поле БД); если нет — при режиме «альт» используется официальная */
  altPrice?: number | null
}

export type PriceCategory = {
  category: string
  emoji: string
  items: PriceItem[]
}

/** Ответ GET /api/categories (вложенные услуги) */
export type ApiServiceCategory = {
  id: number
  name: string
  order: number
  isActive: boolean
  services: {
    id: number
    name: string
    unit: string
    priceBase: number
    altPrice: number | null
    order: number
    isActive: boolean
  }[]
}

/**
 * Преобразует каталог из API в формат прайса для EstimateCalculator (только активные).
 */
export function apiCategoriesToPriceList(rows: ApiServiceCategory[]): PriceCategory[] {
  return rows
    .filter((c) => c.isActive)
    .sort((a, b) => a.order - b.order)
    .map((cat) => ({
      category: cat.name,
      emoji: "📋",
      items: cat.services
        .filter((s) => s.isActive)
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          id: String(s.id),
          name: s.name,
          desc: s.name,
          unit: s.unit,
          price: s.priceBase,
          altPrice: s.altPrice ?? null,
        })),
    }))
}

/**
 * Static price list used by estimate editor.
 */
export const PRICE_LIST: PriceCategory[] = [
  {
    category: "Почасовые ставки",
    emoji: "⏱️",
    items: [
      { id: "1.1a", name: "Студия", desc: "Час работы студии", unit: "час", price: 3200 },
      {
        id: "1.1b",
        name: "Азат (основатель / арт-директор)",
        desc: "Работа основателя в качестве арт-директора или дизайнера",
        unit: "час",
        price: 13260,
      },
      { id: "1.2", name: "Проджект", desc: "Час работы проджект-менеджера", unit: "час", price: 1600 },
      { id: "1.3", name: "Арт-директор", desc: "Ведение проекта арт-директором", unit: "сделка", price: 4500 },
      { id: "1.4", name: "Дизайнер (мидл / джун)", desc: "Час работы штатного дизайнера", unit: "час", price: 1633 },
    ],
  },
  {
    category: "Пакеты",
    emoji: "📦",
    items: [
      { id: "2.1", name: "ДНК-бренда — Минимальный", desc: "Логобук: основной логотип + адаптации", unit: "услуга", price: 169999 },
      { id: "2.2", name: "ДНК-бренда — Видимость", desc: "Логобук + Гайд по использованию", unit: "услуга", price: 189999 },
      { id: "2.3", name: "ДНК-бренда — Максимальный", desc: "Логобук + Гайд + Макеты", unit: "услуга", price: 239999 },
      { id: "2.4", name: "Диджитал-старт — Минимальный", desc: "Лендинг на Tilda (5 страниц)", unit: "услуга", price: 139999 },
      { id: "2.5", name: "Диджитал-старт — Бренд в цифре", desc: "Аналитика и стратегия + лендинг", unit: "услуга", price: 229999 },
      { id: "2.6", name: "Диджитал-старт — Максимальный", desc: "Аналитика + лендинг + копирайтинг", unit: "услуга", price: 269999 },
      { id: "2.7", name: "LEGO-презентация — Минимальный", desc: "30 адаптированных слайдов", unit: "услуга", price: 99999 },
      { id: "2.8", name: "LEGO-презентация — Собрано", desc: "30 слайдов + автоматизация", unit: "услуга", price: 139999 },
      { id: "2.9", name: "Дизайн-подписка — Старт", desc: "До 25 макетов в месяц", unit: "мес", price: 99999 },
      { id: "2.10", name: "Дизайн-подписка — График", desc: "До 25 макетов + мини-редизайн", unit: "мес", price: 129999 },
    ],
  },
  {
    category: "Дизайн-услуги",
    emoji: "🎨",
    items: [
      { id: "3.0", name: "Дизайн-аудит", desc: "Анализ текущих материалов", unit: "услуга", price: 32000 },
      { id: "3.1", name: "Логотип", desc: "Концепция логотипа + исходники", unit: "услуга", price: 76800 },
      { id: "3.2", name: "Баннер для соцсетей", desc: "Разработка макета", unit: "шт", price: 4800 },
      { id: "3.3", name: "Листовка для печати", desc: "Дизайн-макет с оборотом", unit: "шт", price: 12800 },
      { id: "3.4", name: "Большой баннер", desc: "Масштабный макет", unit: "шт", price: 25600 },
      { id: "3.5", name: "Информационный стенд", desc: "Макет для стенда", unit: "шт", price: 32000 },
      { id: "3.6", name: "Векторная иллюстрация", desc: "Уникальное векторное изображение", unit: "шт", price: 19200 },
      { id: "3.7", name: "Слайд презентации — простой", desc: "Оформление простого слайда", unit: "шт", price: 1600 },
      { id: "3.8", name: "Слайд — графики и таблицы", desc: "Визуализация данных", unit: "шт", price: 3200 },
      { id: "3.9", name: "Слайд — сложный", desc: "Сложная компоновка", unit: "шт", price: 4800 },
    ],
  },
  {
    category: "Недизайн-услуги",
    emoji: "✍️",
    items: [
      { id: "4.1", name: "Копирайтинг 1 слайда", desc: "Рерайтинг текста", unit: "шт", price: 803 },
      { id: "4.2", name: "Копирайтинг сайта (1 блок)", desc: "Текст для блока страницы", unit: "шт", price: 1605 },
      { id: "4.3", name: "Нейминг", desc: "Разработка названия", unit: "услуга", price: 50000 },
      { id: "4.4", name: "Архитектура сайта (простая)", desc: "Структура страниц", unit: "услуга", price: 8025 },
    ],
  },
  {
    category: "Прочие",
    emoji: "🗂️",
    items: [
      { id: "5.1", name: "Доставка", desc: "Транспортные расходы", unit: "услуга", price: 0 },
      { id: "5.2", name: "Печать", desc: "Организация печати", unit: "услуга", price: 0 },
    ],
  },
]

/**
 * Цена строки в зависимости от режима сметы: альтернативная берётся из каталога, если задана; иначе официальная.
 * Статичный прайс без altPrice ведёт себя как «только официальная» в обоих режимах.
 */
export function resolveItemPriceForMode(item: PriceItem, mode: "official" | "alt"): number {
  if (mode === "official") return item.price
  const a = item.altPrice
  if (a != null && Number.isFinite(a) && a >= 0) return a
  return item.price
}

/**
 * Formats numeric price to russian currency.
 */
export const formatPrice = (value: number) =>
  value === 0
    ? "по запросу"
    : new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "RUB",
        maximumFractionDigits: 0,
      }).format(value)

/**
 * Активные категории и услуги из БД в формате статичного прайса.
 * Пустой массив — вызывающий может сделать fallback на PRICE_LIST.
 */
export async function getPriceDataFromDB(): Promise<PriceCategory[]> {
  const { prisma } = await import("@/lib/prisma")
  const rows = await prisma.serviceCategory.findMany({
    where: { isActive: true },
    orderBy: { order: "asc" },
    include: {
      services: {
        where: { isActive: true },
        orderBy: { order: "asc" },
      },
    },
  })
  if (rows.length === 0) return []
  return rows.map((cat) => ({
    category: cat.name,
    emoji: "📋",
    items: cat.services.map((s) => ({
      id: String(s.id),
      name: s.name,
      desc: s.name,
      unit: s.unit,
      price: s.priceBase,
      altPrice: s.altPrice ?? null,
    })),
  }))
}
