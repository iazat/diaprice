/**
 * Политики и расчёт priceBase для ИИ-импорта (без Prisma — можно импортировать в клиенте).
 */

import type { AiComplexPriceRow } from "./ai-price-import-contract"

export const AI_IMPORT_LOW_CONFIDENCE_THRESHOLD = 0.5

export const AI_IMPORT_MAPPING_POLICIES = [
  "market_to_priceBase",
  "alt_to_priceBase",
  "skip_rows_without_market_price",
  "preview_only",
] as const

export type AiImportMappingPolicy = (typeof AI_IMPORT_MAPPING_POLICIES)[number]

export function isAiImportMappingPolicy(s: string): s is AiImportMappingPolicy {
  return (AI_IMPORT_MAPPING_POLICIES as readonly string[]).includes(s)
}

export const AI_IMPORT_MAPPING_POLICY_LABELS: Record<AiImportMappingPolicy, string> = {
  market_to_priceBase: "Официальная цена (priceBase) ← рыночная (marketPrice)",
  alt_to_priceBase: "priceBase ← альтернативная, если есть, иначе рыночная",
  skip_rows_without_market_price:
    "Как рыночная цена: только marketPrice; строки без неё пропускаются (эквивалент строгого рыночного режима)",
  preview_only: "Только сохранить снимок в БД, каталог не менять",
}

export const AI_IMPORT_MAX_ROWS = 2000

/** Строка, отредактированная оператором перед commit */
export type AiCommitStagedRow = {
  selected: boolean
  category: string
  serviceName: string
  unit: string
  /** null = взять авто из политики по originalRows[i] */
  priceOverride: number | null
}

export type AiImportSkipKind = "validation" | "missing_price" | "low_confidence" | "other"

export type AiImportSkipReason = {
  index: number
  serviceName: string
  reason: string
  kind: AiImportSkipKind
}

export type AiImportCommitSummary = {
  originalRowCount: number
  /** Снята галочка «включить» */
  userDeselectedCount: number
  /** Выбрано галочкой (может быть > imported) */
  selectedCount: number
  imported: number
  skippedMissingMappedPrice: number
  skippedValidation: number
  skippedLowConfidence: number
  skippedOther: number
}

export type AiImportCommitResult = {
  snapshotId: string
  mappingPolicy: AiImportMappingPolicy
  imported: number
  /** Только выбранные строки, которые не попали в каталог (ошибки) */
  skipped: number
  skipReasons: AiImportSkipReason[]
  validationWarnings: string[]
  snapshotOnly: boolean
  summary: AiImportCommitSummary
}

/**
 * Явная альтернативная цена из строки импорта → поле Service.altPrice (без коэффициента от официальной).
 */
export function resolveImportedAltPrice(row: AiComplexPriceRow): number | null {
  const a = row.altPrice
  if (a != null && Number.isFinite(a) && a >= 0) return a
  return null
}

/**
 * Авто-цена по политике (без учёта ручного override).
 */
export function resolveMappedPriceBase(
  row: AiComplexPriceRow,
  policy: AiImportMappingPolicy
): number | null {
  switch (policy) {
    case "preview_only":
      return null
    case "market_to_priceBase":
    case "skip_rows_without_market_price":
      return row.marketPrice
    case "alt_to_priceBase": {
      if (row.altPrice != null && Number.isFinite(row.altPrice)) return row.altPrice
      return row.marketPrice
    }
    default:
      return null
  }
}
