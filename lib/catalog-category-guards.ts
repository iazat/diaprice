/**
 * Защита каталога от ложных «категорий»: коды строк (1.1), нумерация, совпадение с sourceRowCode.
 */

/** Строгое совпадение с кодом строки прайса DIA: 1, 1.1, 2.3.10 */
export const ROW_CODE_LIKE_PATTERN = /^\d+(?:\.\d+)*$/

export function isRowCodeLikeText(s: string): boolean {
  const t = s.trim()
  if (!t) return false
  return ROW_CODE_LIKE_PATTERN.test(t)
}

/**
 * Извлекает код строки из sourceText, сформированного в parse-price-extraction-json (`код:…`).
 */
export function extractSourceRowCodeFromSourceText(sourceText: string): string | null {
  const m = /^код:([^\s·]+)/i.exec(sourceText.trim())
  return m?.[1]?.trim() ?? null
}

/**
 * Имя категории нельзя записывать в ServiceCategory / принимать при импорте.
 */
export function isInvalidCategoryNameForCatalog(
  name: string,
  sourceRowCode?: string | null
): boolean {
  const t = name.trim().replace(/\s+/g, " ")
  if (!t) return true
  if (isRowCodeLikeText(t)) return true
  if (sourceRowCode != null && sourceRowCode !== "") {
    if (t === sourceRowCode.trim()) return true
  }
  return false
}

/**
 * Кандидат в заголовки секции (одна ячейка) — не код строки, не пусто.
 */
export function normalizeSectionHeaderTitle(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, " ")
  if (t.length < 2) return null
  if (isRowCodeLikeText(t)) return null
  return t.slice(0, 200)
}
