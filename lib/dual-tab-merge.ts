/**
 * Слияние нормализованных строк офиц. и альт. вкладок после независимого разбора (без смешивания сырого CSV до извлечения).
 */

import type { AiComplexPriceRow, DualTabMergeStatus } from "./ai-price-import-contract"
import { sanitizeAiComplexRow } from "./ai-price-import-contract"
import { normalizeSheetRowKey } from "./google-sheet-tabs"

function normUnit(u: string): string {
  return u.trim().toLowerCase().replace(/\s+/g, " ")
}

/** Цена с альтернативного листа: колонка I попадает в altPrice или в marketPrice при разборе. */
function alternativeSheetPrice(a: AiComplexPriceRow): number | null {
  if (a.altPrice != null && Number.isFinite(a.altPrice)) return a.altPrice
  if (a.marketPrice != null && Number.isFinite(a.marketPrice)) return a.marketPrice
  return null
}

/** Цена с официального листа. */
function officialSheetPrice(o: AiComplexPriceRow): number | null {
  if (o.marketPrice != null && Number.isFinite(o.marketPrice)) return o.marketPrice
  return null
}

/**
 * Объединяет два независимых набора строк (офиц. и альт.) по ключу категория+название.
 * Не смешивает источники до вызова: каждый массив уже разобран отдельно.
 */
export function mergeDualTabNormalizedRows(
  officialRows: AiComplexPriceRow[],
  alternativeRows: AiComplexPriceRow[]
): AiComplexPriceRow[] {
  const offMap = new Map<string, AiComplexPriceRow>()
  for (const r of officialRows) {
    const name = (r.serviceName ?? "").trim()
    if (!name) continue
    const k = normalizeSheetRowKey(r.category, name)
    offMap.set(k, r)
  }

  const altMap = new Map<string, AiComplexPriceRow>()
  for (const r of alternativeRows) {
    const name = (r.serviceName ?? "").trim()
    if (!name) continue
    const k = normalizeSheetRowKey(r.category, name)
    altMap.set(k, r)
  }

  const keys = [...new Set([...offMap.keys(), ...altMap.keys()])].sort((a, b) => a.localeCompare(b, "ru"))

  const out: AiComplexPriceRow[] = []

  for (const k of keys) {
    const o = offMap.get(k)
    const a = altMap.get(k)
    const op = o != null ? officialSheetPrice(o) : null
    const ap = a != null ? alternativeSheetPrice(a) : null

    if (o && a) {
      const warnings = [...o.warnings, ...a.warnings]
      let status: DualTabMergeStatus = "matched"
      if (normUnit(o.unit) !== normUnit(a.unit) && o.unit.trim() && a.unit.trim()) {
        status = "conflict"
        warnings.push("Разные единицы на официальном и альтернативном листе — проверьте соответствие строки")
      }
      if (op == null && ap == null) {
        status = "needs_review"
        warnings.push("На обоих листах нет уверенной цены для сопоставленной строки")
      } else if (op == null || ap == null) {
        status = "needs_review"
        if (op == null) warnings.push("Нет официальной цены в паре")
        if (ap == null) warnings.push("Нет альтернативной цены в паре")
      }

      out.push(
        sanitizeAiComplexRow({
          category: (o.category || a.category || "Без категории").trim(),
          serviceName: o.serviceName.trim(),
          description: o.description ?? a.description,
          unit: (o.unit || a.unit || "шт").trim().slice(0, 120),
          marketPrice: op,
          altPrice: ap,
          pricingModel: o.pricingModel !== "unknown" ? o.pricingModel : a.pricingModel,
          hours: o.hours ?? a.hours,
          costPerHour: null,
          costTotal: null,
          marginPercent: null,
          vatIncluded: null,
          vatPercent: null,
          sourceText: [o.sourceText, a.sourceText].filter(Boolean).join("\n---\n").slice(0, 8000),
          confidence: Math.min(o.confidence, a.confidence),
          warnings: warnings.slice(0, 20),
          previewSourceLayer: "merged",
          dualTabMergeStatus: status,
        })
      )
    } else if (o) {
      const w = [...o.warnings, "На альтернативном листе нет строки с тем же ключом (категория + название)"]
      out.push(
        sanitizeAiComplexRow({
          ...o,
          marketPrice: op,
          altPrice: null,
          previewSourceLayer: "merged",
          dualTabMergeStatus: "official_only",
          warnings: w.slice(0, 20),
        })
      )
    } else if (a) {
      const w = [...a.warnings, "На официальном листе нет строки с тем же ключом (категория + название)"]
      out.push(
        sanitizeAiComplexRow({
          ...a,
          marketPrice: null,
          altPrice: ap,
          previewSourceLayer: "merged",
          dualTabMergeStatus: "alternative_only",
          warnings: w.slice(0, 20),
        })
      )
    }
  }

  return out
}
