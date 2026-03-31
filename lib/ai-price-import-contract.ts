/**
 * Прототип: контракт нормализованной строки сложного прайса (ИИ → структура).
 * В каталоге: marketPrice → Service.priceBase, явная altPrice → Service.altPrice (без коэффициента).
 *
 * Пример целевой строки (для будущего LLM-адаптера):
 * {
 *   "category": "Branding",
 *   "serviceName": "Logo design",
 *   "description": null,
 *   "unit": "project",
 *   "marketPrice": 120000,
 *   "altPrice": 90000,
 *   "pricingModel": "fixed",
 *   "hours": null,
 *   "costPerHour": null,
 *   "costTotal": null,
 *   "marginPercent": null,
 *   "vatIncluded": null,
 *   "vatPercent": null,
 *   "sourceText": "…фрагмент источника…",
 *   "confidence": 0.94,
 *   "warnings": []
 * }
 */

export const PRICING_MODELS = [
  "fixed",
  "hourly",
  "cost_plus",
  "market_anchor",
  "bundle",
  "unknown",
] as const

export type PricingModel = (typeof PRICING_MODELS)[number]

/** Режим сопоставления двух вкладок (Official + Alternative) после независимого разбора. */
export const DUAL_TAB_MERGE_STATUSES = [
  "matched",
  "official_only",
  "alternative_only",
  "conflict",
  "needs_review",
] as const
export type DualTabMergeStatus = (typeof DUAL_TAB_MERGE_STATUSES)[number]

export function isDualTabMergeStatus(s: string): s is DualTabMergeStatus {
  return (DUAL_TAB_MERGE_STATUSES as readonly string[]).includes(s)
}

/** Одна позиция после разбора сложного источника */
export type AiComplexPriceRow = {
  category: string
  serviceName: string
  description: string | null
  unit: string
  marketPrice: number | null
  altPrice: number | null
  pricingModel: PricingModel
  hours: number | null
  costPerHour: number | null
  costTotal: number | null
  marginPercent: number | null
  vatIncluded: boolean | null
  vatPercent: number | null
  sourceText: string
  /** 0..1, от адаптера */
  confidence: number
  warnings: string[]
  /** Только предпросмотр: какой слой прайса (офиц./альт./слияние) — в снимок попадает как JSON */
  previewSourceLayer?: "official" | "alternative" | "merged"
  /** Только режим двух вкладок: результат сопоставления офиц.+альт. */
  dualTabMergeStatus?: DualTabMergeStatus
}

/** Ответ эндпоинта предпросмотра (без записи в БД) */
export type AiPriceImportPreviewResponse = {
  prototype: true
  previewOnly: true
  /** Фактически отработавший адаптер (после возможного отката на mock) */
  adapterId: string
  /** Значение AI_PRICE_NORMALIZER_PROVIDER (mock | openai) */
  requestedProvider: "mock" | "openai"
  /** true, если запрашивали OpenAI, а сработал mock (нет ключа или ошибка API) */
  usedFallbackToMock: boolean
  fallbackReason?: string
  rows: AiComplexPriceRow[]
  globalWarnings: string[]
  /** Кратко: какие вкладки/режим использованы (без технических деталей в UI можно скрыть часть) */
  sheetAnalysisSummary?: string[]
  /** Структурный преданализ сработал как основной источник строк */
  structuralPreparseUsed?: boolean
}

export function isPricingModel(s: string): s is PricingModel {
  return (PRICING_MODELS as readonly string[]).includes(s)
}

/** Сжимает confidence в [0,1], обрезает строки для ответа API */
export function sanitizeAiComplexRow(row: AiComplexPriceRow): AiComplexPriceRow {
  const c = Math.min(1, Math.max(0, row.confidence))
  const layer =
    row.previewSourceLayer === "official" ||
    row.previewSourceLayer === "alternative" ||
    row.previewSourceLayer === "merged"
      ? row.previewSourceLayer
      : undefined

  const merge =
    row.dualTabMergeStatus && isDualTabMergeStatus(row.dualTabMergeStatus)
      ? row.dualTabMergeStatus
      : undefined

  return {
    ...row,
    category: row.category.trim().slice(0, 500),
    serviceName: row.serviceName.trim().slice(0, 500),
    description: row.description ? row.description.trim().slice(0, 4000) : null,
    unit: row.unit.trim().slice(0, 120) || "шт",
    sourceText: row.sourceText.trim().slice(0, 8000),
    confidence: Number.isFinite(c) ? c : 0,
    warnings: row.warnings.map((w) => w.slice(0, 500)).slice(0, 20),
    previewSourceLayer: layer,
    dualTabMergeStatus: merge,
  }
}

function optFiniteNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number.parseFloat(v.replace(/\s/g, "").replace(",", "."))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function optBool(v: unknown): boolean | null {
  if (v === null || v === undefined) return null
  if (typeof v === "boolean") return v
  return null
}

function optStr(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === "string") return v
  return null
}

function coerceStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === "string").map((s) => s.slice(0, 500))
}

/**
 * Разбор строгого JSON от модели: объект с полем rows — массив позиций по контракту.
 * Невалидные элементы пропускаются с предупреждениями.
 */
export function parseModelJsonToRows(
  rawContent: string
): { rows: AiComplexPriceRow[]; parseWarnings: string[] } {
  const parseWarnings: string[] = []
  let s = rawContent.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(s)
  if (fence) s = fence[1]!.trim()

  let root: unknown
  try {
    root = JSON.parse(s) as unknown
  } catch {
    return { rows: [], parseWarnings: ["Ответ модели не является валидным JSON."] }
  }

  if (!root || typeof root !== "object") {
    return { rows: [], parseWarnings: ["Корень ответа должен быть JSON-объектом."] }
  }

  const rowsRaw = (root as Record<string, unknown>).rows
  if (!Array.isArray(rowsRaw)) {
    return { rows: [], parseWarnings: ['В JSON отсутствует массив "rows".'] }
  }

  const { rows, warnings: rowWarnings } = coerceAiRowsFromUnknownArray(rowsRaw)
  parseWarnings.push(...rowWarnings)

  return { rows, parseWarnings }
}

/**
 * Валидация массива строк с клиента или из JSON модели (сервер — единственный источник правды).
 */
export function coerceAiRowsFromUnknownArray(rowsRaw: unknown): {
  rows: AiComplexPriceRow[]
  warnings: string[]
} {
  if (!Array.isArray(rowsRaw)) {
    return { rows: [], warnings: ["Ожидался массив строк позиций."] }
  }

  const warnings: string[] = []
  const rows: AiComplexPriceRow[] = []

  for (let i = 0; i < rowsRaw.length; i++) {
    const item = rowsRaw[i]
    const idx = i + 1
    if (!item || typeof item !== "object") {
      warnings.push(`Строка ${idx}: элемент не объект — пропущена.`)
      continue
    }
    const o = item as Record<string, unknown>
    const serviceName = typeof o.serviceName === "string" ? o.serviceName.trim() : ""
    if (!serviceName) {
      warnings.push(`Строка ${idx}: нет serviceName — пропущена.`)
      continue
    }
    const categoryRaw = typeof o.category === "string" ? o.category.trim() : ""
    const category = categoryRaw || "Без категории"
    if (!categoryRaw) {
      warnings.push(`Строка ${idx}: пустая category — подставлено «Без категории».`)
    }

    const pmRaw = typeof o.pricingModel === "string" ? o.pricingModel.trim() : ""
    const pricingModel: PricingModel = pmRaw && isPricingModel(pmRaw) ? pmRaw : "unknown"
    if (pmRaw && !isPricingModel(pmRaw)) {
      warnings.push(`Строка ${idx}: неизвестный pricingModel «${pmRaw}» — заменено на unknown.`)
    }

    const pl = o.previewSourceLayer
    const previewSourceLayer =
      pl === "official" || pl === "alternative" || pl === "merged" ? pl : undefined

    const dtm = o.dualTabMergeStatus
    const dualTabMergeStatus =
      typeof dtm === "string" && isDualTabMergeStatus(dtm) ? dtm : undefined

    const row: AiComplexPriceRow = {
      category,
      serviceName,
      description: optStr(o.description),
      unit: (typeof o.unit === "string" && o.unit.trim() ? o.unit : "шт").trim().slice(0, 120),
      marketPrice: optFiniteNumber(o.marketPrice),
      altPrice: optFiniteNumber(o.altPrice),
      pricingModel,
      hours: optFiniteNumber(o.hours),
      costPerHour: optFiniteNumber(o.costPerHour),
      costTotal: optFiniteNumber(o.costTotal),
      marginPercent: optFiniteNumber(o.marginPercent),
      vatIncluded: optBool(o.vatIncluded),
      vatPercent: optFiniteNumber(o.vatPercent),
      sourceText:
        typeof o.sourceText === "string" && o.sourceText.trim()
          ? o.sourceText.trim().slice(0, 8000)
          : `(${serviceName.slice(0, 200)})`,
      confidence: (() => {
        const c = optFiniteNumber(o.confidence)
        if (c === null) return 0.5
        return Math.min(1, Math.max(0, c))
      })(),
      warnings: coerceStringArray(o.warnings).slice(0, 20),
      previewSourceLayer,
      dualTabMergeStatus,
    }
    rows.push(sanitizeAiComplexRow(row))
  }

  if (rows.length === 0 && rowsRaw.length > 0) {
    warnings.push("Ни одна строка не прошла валидацию.")
  }

  return { rows, warnings }
}
