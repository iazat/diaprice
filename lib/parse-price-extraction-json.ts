/**
 * Разбор JSON ответа модели по контракту DIA extraction (officialPrice / alternativePrice → marketPrice / altPrice).
 */

import type { AiComplexPriceRow, PricingModel } from "./ai-price-import-contract"
import { isPricingModel, sanitizeAiComplexRow } from "./ai-price-import-contract"
import type { DiaSheetExtractionType } from "./build-price-extraction-prompt"
import { isInvalidCategoryNameForCatalog } from "./catalog-category-guards"
import { PriceExtractionParseError } from "./price-extraction-parse-error"

function optFinite(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number.parseFloat(v.replace(/\s/g, "").replace(",", "."))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function optStr(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === "string") return v
  return null
}

function mapExtractionPricingModel(raw: string | undefined): PricingModel {
  const s = (raw ?? "").trim().toLowerCase()
  if (!s) return "unknown"
  if (s === "package") return "bundle"
  if (s === "subscription") return "fixed"
  if (s === "custom_quote") return "unknown"
  if (isPricingModel(s)) return s
  return "unknown"
}

type ExtractionRow = {
  category: string | null
  serviceName: string | null
  description: string | null
  unit: string | null
  hours: number | null
  officialPrice: number | null
  alternativePrice: number | null
  pricingModel: string
  sourceRowCode: string | null
  confidence: number
  warnings: string[]
}

function toAiRow(
  o: ExtractionRow,
  sheetType: DiaSheetExtractionType,
  previewSourceLayer: AiComplexPriceRow["previewSourceLayer"]
): AiComplexPriceRow | null {
  const serviceName = typeof o.serviceName === "string" ? o.serviceName.trim() : ""
  if (!serviceName) return null

  let marketPrice: number | null = null
  let altPrice: number | null = null
  if (sheetType === "Official") {
    marketPrice = o.officialPrice
    altPrice = o.alternativePrice
  } else {
    marketPrice = null
    altPrice = o.alternativePrice
  }

  const code = o.sourceRowCode != null ? String(o.sourceRowCode).trim() : ""
  let categoryRaw = typeof o.category === "string" ? o.category.trim() : ""
  if (isInvalidCategoryNameForCatalog(categoryRaw, code)) {
    categoryRaw = ""
  }
  const category = categoryRaw || "Без категории"

  const sourceText = [code ? `код:${code}` : "", serviceName, o.description ? String(o.description) : ""]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 8000)

  return sanitizeAiComplexRow({
    category,
    serviceName,
    description: o.description,
    unit: (typeof o.unit === "string" && o.unit.trim() ? o.unit : "шт").trim().slice(0, 120),
    marketPrice,
    altPrice,
    pricingModel: mapExtractionPricingModel(o.pricingModel),
    hours: o.hours,
    costPerHour: null,
    costTotal: null,
    marginPercent: null,
    vatIncluded: null,
    vatPercent: null,
    sourceText: sourceText || `(${serviceName.slice(0, 200)})`,
    confidence: Math.min(1, Math.max(0, optFinite(o.confidence) ?? 0.5)),
    warnings: (() => {
      const w = Array.isArray(o.warnings)
        ? o.warnings.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 500)).slice(0, 20)
        : []
      if (typeof o.category === "string" && isInvalidCategoryNameForCatalog(o.category.trim(), code)) {
        w.push("Категория из ответа модели отклонена (код строки или совпадение с кодом строки)")
      }
      return w
    })(),
    previewSourceLayer,
  })
}

function parseRoot(content: string): unknown {
  let s = content.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(s)
  if (fence) s = fence[1]!.trim()
  try {
    return JSON.parse(s) as unknown
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new PriceExtractionParseError(`Ответ модели не является валидным JSON: ${msg}`)
  }
}

/**
 * Разбирает ответ Chat Completions в строки каталога. Бросает PriceExtractionParseError при фатальной ошибке разбора.
 */
export function parsePriceExtractionResponseToRows(
  rawContent: string,
  sheetType: DiaSheetExtractionType
): { rows: AiComplexPriceRow[]; parseWarnings: string[] } {
  const root = parseRoot(rawContent)
  const parseWarnings: string[] = []

  let arr: unknown[]
  if (Array.isArray(root)) {
    arr = root
  } else if (root && typeof root === "object") {
    const rows = (root as Record<string, unknown>).rows
    if (Array.isArray(rows)) {
      arr = rows
    } else {
      throw new PriceExtractionParseError('В JSON ответа ожидался массив или объект с ключом "rows".')
    }
  } else {
    throw new PriceExtractionParseError("Корень ответа модели должен быть JSON-массивом или объектом.")
  }

  const previewSourceLayer: AiComplexPriceRow["previewSourceLayer"] =
    sheetType === "Official" ? "official" : "alternative"

  const rows: AiComplexPriceRow[] = []
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i]
    const idx = i + 1
    if (!item || typeof item !== "object") {
      parseWarnings.push(`Строка ${idx}: не объект — пропущена.`)
      continue
    }
    const r = item as Record<string, unknown>
    const ex: ExtractionRow = {
      category: optStr(r.category),
      serviceName: optStr(r.serviceName),
      description: optStr(r.description),
      unit: optStr(r.unit),
      hours: optFinite(r.hours),
      officialPrice: optFinite(r.officialPrice),
      alternativePrice: optFinite(r.alternativePrice),
      pricingModel: typeof r.pricingModel === "string" ? r.pricingModel : "unknown",
      sourceRowCode: optStr(r.sourceRowCode),
      confidence: optFinite(r.confidence) ?? 0.5,
      warnings: Array.isArray(r.warnings)
        ? r.warnings.filter((w): w is string => typeof w === "string")
        : [],
    }
    const row = toAiRow(ex, sheetType, previewSourceLayer)
    if (row) rows.push(row)
    else parseWarnings.push(`Строка ${idx}: нет serviceName — пропущена.`)
  }

  if (rows.length === 0 && arr.length > 0) {
    parseWarnings.push("Ни одна строка не прошла преобразование в позиции каталога.")
  }

  return { rows, parseWarnings }
}
