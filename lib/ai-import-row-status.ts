/**
 * Статусы строк для упрощённого UI анализа прайса (без жаргона политик в основном потоке).
 */

import type { AiComplexPriceRow } from "./ai-price-import-contract"
import {
  extractSourceRowCodeFromSourceText,
  isInvalidCategoryNameForCatalog,
} from "./catalog-category-guards"
import {
  AI_IMPORT_LOW_CONFIDENCE_THRESHOLD,
  resolveMappedPriceBase,
  type AiImportMappingPolicy,
} from "./ai-import-mapping"

/** Политика по умолчанию для анализа и безопасного импорта (внутренне, не показывать как термин). */
export const DEFAULT_AI_IMPORT_POLICY: AiImportMappingPolicy = "market_to_priceBase"

export type AiImportUiRowStatus = "ok" | "needs_review" | "cannot_parse"

export const AI_IMPORT_UI_STATUS_LABELS: Record<AiImportUiRowStatus, string> = {
  ok: "OK",
  needs_review: "Нужна проверка",
  cannot_parse: "Не удалось разобрать",
}

/**
 * OK — есть валидная авто-цена по политике, уверенность ≥ порога и нет предупреждений модели.
 * Нужна проверка — цена есть, но низкая уверенность и/или предупреждения.
 * Не удалось разобрать — нет названия или нет пригодной цены для priceBase.
 */
export function deriveAiImportRowStatus(
  row: AiComplexPriceRow,
  policy: AiImportMappingPolicy = DEFAULT_AI_IMPORT_POLICY
): AiImportUiRowStatus {
  const dtm = row.dualTabMergeStatus
  if (dtm === "conflict" || dtm === "needs_review") return "needs_review"

  const name = (row.serviceName ?? "").trim()
  if (!name) return "cannot_parse"

  const mapped = resolveMappedPriceBase(row, policy)
  if (mapped === null || !Number.isFinite(mapped) || mapped < 0) return "cannot_parse"

  const srcCode = extractSourceRowCodeFromSourceText(row.sourceText)
  if (isInvalidCategoryNameForCatalog(row.category, srcCode)) {
    return "needs_review"
  }

  const confidentEnough = row.confidence >= AI_IMPORT_LOW_CONFIDENCE_THRESHOLD
  const noWarnings = row.warnings.length === 0
  if (confidentEnough && noWarnings) return "ok"
  return "needs_review"
}
