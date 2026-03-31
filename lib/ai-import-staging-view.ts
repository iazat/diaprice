/**
 * Фильтрация и поиск по staged-строкам ИИ-импорта (только клиент / чистые функции).
 */

import type { AiComplexPriceRow } from "./ai-price-import-contract"
import {
  AI_IMPORT_LOW_CONFIDENCE_THRESHOLD,
  resolveMappedPriceBase,
  type AiImportMappingPolicy,
} from "./ai-import-mapping"

export type AiStagingRowFilter =
  | "all"
  | "selected"
  | "unselected"
  | "warnings"
  | "lowConfidence"
  | "missingMappedPrice"

export type AiStagingRowLike = {
  selected: boolean
  category: string
  serviceName: string
  unit: string
  priceInput: string
}

/** Парсинг ручной цены (как на сервере commit). */
export function parseRubPriceInput(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, "").replace(/\u00a0/g, "").replace(",", ".")
  if (!t) return null
  const n = Number.parseFloat(t)
  return Number.isFinite(n) ? n : null
}

/** Нет авто-цены по политике и нет ручного override. */
export function stagingRowMissingMappedPrice(
  row: AiComplexPriceRow,
  staged: Pick<AiStagingRowLike, "priceInput">,
  policy: AiImportMappingPolicy
): boolean {
  if (policy === "preview_only") return false
  const auto = resolveMappedPriceBase(row, policy)
  if (auto != null && Number.isFinite(auto)) return false
  return parseRubPriceInput(staged.priceInput) === null
}

export function stagingRowMatchesSearch(staged: AiStagingRowLike, searchRaw: string): boolean {
  const q = searchRaw.trim().toLowerCase()
  if (!q) return true
  const hay = `${staged.category}\n${staged.serviceName}`.toLowerCase()
  return hay.includes(q)
}

export function stagingRowMatchesFilter(
  row: AiComplexPriceRow,
  staged: AiStagingRowLike,
  policy: AiImportMappingPolicy,
  filter: AiStagingRowFilter
): boolean {
  switch (filter) {
    case "all":
      return true
    case "selected":
      return staged.selected
    case "unselected":
      return !staged.selected
    case "warnings":
      return row.warnings.length > 0
    case "lowConfidence":
      return row.confidence < AI_IMPORT_LOW_CONFIDENCE_THRESHOLD
    case "missingMappedPrice":
      return stagingRowMissingMappedPrice(row, staged, policy)
    default:
      return true
  }
}

/** Индексы строк, прошедших фильтр и поиск (порядок сохранён). */
export function getFilteredStagingIndices(
  rows: AiComplexPriceRow[],
  stagedRows: AiStagingRowLike[],
  policy: AiImportMappingPolicy,
  filter: AiStagingRowFilter,
  searchRaw: string
): number[] {
  const out: number[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    const st = stagedRows[i]
    if (!st) continue
    if (!stagingRowMatchesSearch(st, searchRaw)) continue
    if (!stagingRowMatchesFilter(row, st, policy, filter)) continue
    out.push(i)
  }
  return out
}

export function countStagingStats(
  rows: AiComplexPriceRow[],
  stagedRows: AiStagingRowLike[],
  policy: AiImportMappingPolicy
): {
  total: number
  selected: number
  withWarnings: number
  lowConfidence: number
  missingMappedPrice: number
} {
  let selected = 0
  let withWarnings = 0
  let lowConfidence = 0
  let missingMappedPrice = 0
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    const st = stagedRows[i]
    if (!st) continue
    if (st.selected) selected += 1
    if (row.warnings.length > 0) withWarnings += 1
    if (row.confidence < AI_IMPORT_LOW_CONFIDENCE_THRESHOLD) lowConfidence += 1
    if (stagingRowMissingMappedPrice(row, st, policy)) missingMappedPrice += 1
  }
  return {
    total: rows.length,
    selected,
    withWarnings,
    lowConfidence,
    missingMappedPrice,
  }
}
