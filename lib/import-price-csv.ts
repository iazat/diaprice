/**
 * CSV из экспорта Google Sheets: RFC 4180 (кавычки, "" как литерал ", переносы строк в полях).
 * Разделитель поля — запятая или точка с запятой (один файл = один тип, как отдаёт Sheets).
 */

export type PriceNormalizationResult = { ok: true; value: number } | { ok: false; reason: string }

/**
 * Убирает пробелы, неразрывные пробелы, типичные символы валюты; парсит число.
 * Запятая как десятичный разделитель — только если нет второй неоднозначности.
 */
export function normalizeImportPrice(raw: string): PriceNormalizationResult {
  let s = raw.trim().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
  if (!s) return { ok: false, reason: "пустая цена" }

  s = s
    .replace(/^(₽|руб\.?|RUB)\s*/i, "")
    .replace(/\s*(₽|руб\.?|RUB)$/i, "")
    .replace(/^\$\s*/, "")
    .replace(/\s*\$$/, "")
    .replace(/^\s*€\s*/, "")
    .replace(/\s*€\s*$/, "")
    .replace(/\s/g, "")

  const comma = s.indexOf(",")
  const dot = s.indexOf(".")
  if (comma >= 0 && dot >= 0) {
    if (comma > dot) {
      s = s.replace(/\./g, "").replace(",", ".")
    } else {
      s = s.replace(/,/g, "")
    }
  } else if (comma >= 0) {
    s = s.replace(",", ".")
  }

  if ((s.match(/\./g) ?? []).length > 1) {
    return { ok: false, reason: `неоднозначное число «${raw.trim()}»` }
  }
  if (!/^\d+(\.\d+)?$/.test(s)) {
    return { ok: false, reason: `недопустимый формат числа «${raw.trim()}»` }
  }

  const n = Number.parseFloat(s)
  if (Number.isNaN(n) || !Number.isFinite(n)) {
    return { ok: false, reason: `не число: «${raw.trim()}»` }
  }
  if (n < 0) {
    return { ok: false, reason: `отрицательная цена не допускается: «${raw.trim()}»` }
  }
  return { ok: true, value: n }
}

export type ParsedPriceCsv = {
  rows: string[][]
  /** Ошибка структуры всего файла */
  structuralError?: string
}

/**
 * Парсит весь CSV в матрицу строк; пустые строки (все ячейки пустые) отбрасываются.
 */
export function parsePriceImportCsv(text: string): ParsedPriceCsv {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let i = 0
  let inQuotes = false

  const flushField = () => {
    row.push(field.trim())
    field = ""
  }

  while (i < t.length) {
    const c = t[i]!

    if (inQuotes) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          field += '"'
          i += 2
        } else {
          inQuotes = false
          i += 1
        }
      } else {
        field += c
        i += 1
      }
      continue
    }

    if (c === '"') {
      inQuotes = true
      i += 1
      continue
    }

    if (c === "," || c === ";") {
      flushField()
      i += 1
      continue
    }

    if (c === "\r") {
      flushField()
      i += 1
      if (t[i] === "\n") i += 1
      if (row.length > 0 && row.some((cell) => cell.length > 0)) {
        rows.push(row)
      }
      row = []
      continue
    }

    if (c === "\n") {
      flushField()
      i += 1
      if (row.length > 0 && row.some((cell) => cell.length > 0)) {
        rows.push(row)
      }
      row = []
      continue
    }

    field += c
    i += 1
  }

  flushField()
  if (row.length > 0 && row.some((cell) => cell.length > 0)) {
    rows.push(row)
  }

  if (inQuotes) {
    return { rows, structuralError: "В CSV есть незакрытые кавычки — проверьте ячейки с переносами или кавычками в тексте." }
  }

  const filtered = rows.filter((r) => r.some((cell) => cell.trim().length > 0))
  return { rows: filtered }
}

/**
 * Убирает пустые хвостовые колонки (лишняя запятая в конце строки).
 */
export function trimTrailingEmptyColumns(row: string[]): string[] {
  const out = [...row]
  while (out.length > 4 && out[out.length - 1]!.trim() === "") {
    out.pop()
  }
  return out
}
