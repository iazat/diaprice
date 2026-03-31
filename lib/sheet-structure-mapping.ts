/**
 * Явное сопоставление колонок/строк Google Sheet перед ИИ-анализом прайса.
 */

import { columnLetterToIndex, indexToColumnLetter } from "./sheet-column-letters"
import { normalizeImportPrice, trimTrailingEmptyColumns } from "./import-price-csv"

export const SHEET_CATEGORY_MODES = ["column", "section_rows", "inherit_previous"] as const
export type SheetCategoryMode = (typeof SHEET_CATEGORY_MODES)[number]

/** Тело запроса ai-preview / sheet-raw-preview (опционально). */
export type SheetStructureMappingPayload = {
  categoryColumn?: string | null
  serviceNameColumn?: string | null
  descriptionColumn?: string | null
  unitColumn?: string | null
  /** Кол-во единиц (колонка D в фиксированном формате DIA A–G) */
  qtyColumn?: string | null
  /** Цена за единицу (колонка E) */
  unitPriceColumn?: string | null
  hoursColumn?: string | null
  officialPriceColumn?: string | null
  alternativePriceColumn?: string | null
  /** 1-based номер строки Excel, с которой начинаются данные (включая возможную строку заголовков над данными — см. dataStartRow). */
  dataStartRow?: number | null
  categoryMode?: SheetCategoryMode | null
}

function optLetter(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v !== "string") return null
  const t = v.trim().toUpperCase()
  if (!t) return null
  if (!/^[A-Z]{1,3}$/.test(t.replace(/[^A-Z]/gi, ""))) return null
  const cleaned = t.replace(/[^A-Z]/gi, "")
  return cleaned || null
}

function optPositiveInt(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === "number" && Number.isFinite(v) && v >= 1) return Math.floor(v)
  if (typeof v === "string" && /^\d+$/.test(v.trim())) {
    const n = Number.parseInt(v.trim(), 10)
    return n >= 1 ? n : null
  }
  return null
}

function optCategoryMode(v: unknown): SheetCategoryMode | null {
  if (v === null || v === undefined) return null
  if (typeof v !== "string") return null
  const s = v.trim() as SheetCategoryMode
  return SHEET_CATEGORY_MODES.includes(s as SheetCategoryMode) ? (s as SheetCategoryMode) : null
}

/** Разбор и нормализация mapping из JSON тела запроса. */
export function parseSheetStructureMappingPayload(
  raw: unknown
): SheetStructureMappingPayload | undefined {
  if (raw === null || raw === undefined) return undefined
  if (typeof raw !== "object") return undefined
  const o = raw as Record<string, unknown>
  const out: SheetStructureMappingPayload = {}
  const cat = optLetter(o.categoryColumn)
  const svc = optLetter(o.serviceNameColumn)
  const desc = optLetter(o.descriptionColumn)
  const unit = optLetter(o.unitColumn)
  const qty = optLetter(o.qtyColumn)
  const unitPrice = optLetter(o.unitPriceColumn)
  const hrs = optLetter(o.hoursColumn)
  const off = optLetter(o.officialPriceColumn)
  const alt = optLetter(o.alternativePriceColumn)
  if (cat) out.categoryColumn = cat
  if (svc) out.serviceNameColumn = svc
  if (desc) out.descriptionColumn = desc
  if (unit) out.unitColumn = unit
  if (qty) out.qtyColumn = qty
  if (unitPrice) out.unitPriceColumn = unitPrice
  if (hrs) out.hoursColumn = hrs
  if (off) out.officialPriceColumn = off
  if (alt) out.alternativePriceColumn = alt
  const dsr = optPositiveInt(o.dataStartRow)
  if (dsr != null) out.dataStartRow = dsr
  const cm = optCategoryMode(o.categoryMode)
  if (cm) out.categoryMode = cm
  return Object.keys(out).length ? out : undefined
}

/** Есть ли хотя бы одно явное поле (включая dataStartRow / categoryMode). */
export function isMappingPayloadActive(m: SheetStructureMappingPayload | undefined): boolean {
  if (!m) return false
  return Boolean(
    m.categoryColumn ||
      m.serviceNameColumn ||
      m.descriptionColumn ||
      m.unitColumn ||
      m.qtyColumn ||
      m.unitPriceColumn ||
      m.hoursColumn ||
      m.officialPriceColumn ||
      m.alternativePriceColumn ||
      (m.dataStartRow != null && m.dataStartRow >= 1) ||
      m.categoryMode
  )
}

function scoreHeaderCell(h: string): {
  cat: number
  name: number
  unit: number
  qty: number
  unitPrice: number
  off: number
  alt: number
  desc: number
  hrs: number
} {
  const s = h.toLowerCase()
  const cat = /категор|раздел|групп|тип|section/i.test(s) ? 3 : 0
  const name = /назван|услуг|наимен|позиц|работ|сервис/i.test(s) ? 3 : 0
  const unit = /един|ед\.|изм|unit/i.test(s) ? 2 : 0
  const qty = /кол-?\s*во|колич|число\s+един|qty|units?/i.test(s) ? 3 : 0
  const unitPrice =
    /цена\s+за\s+един|за\s+един|\/\s*ед|стоим\s+за\s+един|price\s+per/i.test(s) ? 3 : 0
  const off =
    /офиц|базов|основ|клиент|стандарт|итог|база/i.test(s) && /цена|руб|₽/i.test(s)
      ? 3
      : /цена|руб|₽|стоим/i.test(s) && !/альт|рын|за\s+един/i.test(s)
        ? 2
        : 0
  const alt = /альт|рын|market|спец|дисконт|неофиц|постоян/i.test(s) ? 3 : 0
  const desc = /описан|коммент|примеч/i.test(s) ? 2 : 0
  const hrs = /час|hour|нормочас/i.test(s) ? 2 : 0
  return { cat, name, unit, qty, unitPrice, off, alt, desc, hrs }
}

function bestCol(
  scores: {
    cat: number
    name: number
    unit: number
    qty: number
    unitPrice: number
    off: number
    alt: number
    desc: number
    hrs: number
  }[],
  key: keyof (typeof scores)[number]
): number {
  let best = 0
  let bestJ = 0
  for (let j = 0; j < scores.length; j++) {
    const v = scores[j]![key]
    if (v > best) {
      best = v
      bestJ = j
    }
  }
  return best > 0 ? bestJ : -1
}

/**
 * Эвристика: по первым строкам сетки предложить mapping (можно перезаписать вручную).
 */
export function suggestSheetStructureMapping(grid: string[][], scanRows = 8): SheetStructureMappingPayload {
  if (grid.length === 0) return {}
  const maxCol = Math.max(...grid.map((r) => r.length), 1)
  const limit = Math.min(grid.length, scanRows)
  let headerRowIdx = 0
  let bestSum = -1
  for (let i = 0; i < limit; i++) {
    const row = grid[i] ?? []
    let sum = 0
    for (let j = 0; j < Math.min(row.length, maxCol); j++) {
      const sc = scoreHeaderCell(row[j] ?? "")
      sum += sc.cat + sc.name + sc.unit + sc.qty + sc.unitPrice + sc.off + sc.alt
    }
    if (sum > bestSum) {
      bestSum = sum
      headerRowIdx = i
    }
  }

  const header = (grid[headerRowIdx] ?? []).map((c) => c.trim())
  while (header.length < maxCol) header.push("")
  const scores = header.map((h) => scoreHeaderCell(h))

  const catJ = bestCol(scores, "cat")
  const nameJ = bestCol(scores, "name")
  const unitJ = bestCol(scores, "unit")
  const qtyJ = bestCol(scores, "qty")
  const unitPriceJ = bestCol(scores, "unitPrice")
  const offJ = bestCol(scores, "off")
  const altJ = bestCol(scores, "alt")
  const descJ = bestCol(scores, "desc")
  const hrsJ = bestCol(scores, "hrs")

  const sample = grid.slice(headerRowIdx + 1, headerRowIdx + 20)
  const priceScores = new Array(maxCol).fill(0)
  for (const row of sample) {
    for (let j = 0; j < maxCol; j++) {
      const cell = row[j]?.trim() ?? ""
      if (cell && normalizeImportPrice(cell).ok) priceScores[j]++
    }
  }
  let priceBest = 0
  let priceBestJ = 0
  for (let j = 0; j < maxCol; j++) {
    if (priceScores[j]! > priceScores[priceBest]!) {
      priceBest = priceScores[j]!
      priceBestJ = j
    }
  }
  let priceSecondJ = -1
  let secondBest = 0
  for (let j = 0; j < maxCol; j++) {
    if (j === priceBestJ) continue
    if (priceScores[j]! > secondBest) {
      secondBest = priceScores[j]!
      priceSecondJ = j
    }
  }

  const L = (j: number) => (j >= 0 ? indexToColumnLetter(j) : null)

  /** Формат DIA A–G: категория и офиц./альт. цены в колонках; категория в каждой строке. */
  const diaSeven = maxCol >= 7
  const out: SheetStructureMappingPayload = {
    dataStartRow: headerRowIdx + 2,
    categoryMode: diaSeven ? "column" : "section_rows",
  }
  if (catJ >= 0) out.categoryColumn = L(catJ) ?? undefined
  else if (diaSeven) out.categoryColumn = "A"
  if (nameJ >= 0) out.serviceNameColumn = L(nameJ) ?? undefined
  else if (maxCol >= 2) out.serviceNameColumn = "B"
  if (unitJ >= 0) out.unitColumn = L(unitJ) ?? undefined
  else if (diaSeven) out.unitColumn = "C"
  if (diaSeven) {
    if (qtyJ >= 0) out.qtyColumn = L(qtyJ) ?? undefined
    else out.qtyColumn = "D"
    if (unitPriceJ >= 0) out.unitPriceColumn = L(unitPriceJ) ?? undefined
    else out.unitPriceColumn = "E"
  } else {
    if (qtyJ >= 0) out.qtyColumn = L(qtyJ) ?? undefined
    if (unitPriceJ >= 0) out.unitPriceColumn = L(unitPriceJ) ?? undefined
  }
  if (descJ >= 0) out.descriptionColumn = L(descJ) ?? undefined
  if (hrsJ >= 0) out.hoursColumn = L(hrsJ) ?? undefined

  const offPick = offJ >= 0 ? offJ : priceBest > 0 ? priceBestJ : -1
  const altPick = altJ >= 0 ? altJ : priceSecondJ >= 0 && secondBest > 0 ? priceSecondJ : -1
  if (diaSeven) {
    out.officialPriceColumn = "F"
    out.alternativePriceColumn = "G"
  } else {
    if (offPick >= 0) out.officialPriceColumn = L(offPick) ?? undefined
    if (altPick >= 0 && altPick !== offPick) out.alternativePriceColumn = L(altPick) ?? undefined
  }

  return out
}

function isLikelyCategoryHeaderRow(cells: string[]): boolean {
  const a = cells[0]?.toLowerCase() ?? ""
  const b = cells[1]?.toLowerCase() ?? ""
  return a.includes("категор") || a.includes("category") || b.includes("назван")
}

/**
 * Определяет, что CSV в формате DIA A–G, и индекс первой строки данных.
 */
export function inferDiaSevenColumnSheetImport(parsedRows: string[][]): {
  dataStart: number
  useDiaFormat: boolean
} {
  if (parsedRows.length === 0) return { dataStart: 0, useDiaFormat: false }
  const rows = parsedRows.map((r) => trimTrailingEmptyColumns(r.map((c) => c.trim())))
  const first = rows[0]!
  if (first.length >= 7 && isDiaFixedSevenColumnHeaderRow(first)) {
    return { dataStart: 1, useDiaFormat: true }
  }
  if (first.length < 7) {
    return {
      dataStart: isLikelyCategoryHeaderRow(first) && first.length >= 4 ? 1 : 0,
      useDiaFormat: false,
    }
  }
  const nonempty = rows.filter((r) => r.some((c) => c.trim()))
  if (nonempty.length === 0) return { dataStart: 0, useDiaFormat: false }
  const seven = nonempty.filter((r) => r.length >= 7).length
  const useDia = seven / nonempty.length >= 0.5
  if (!useDia) {
    return {
      dataStart: isLikelyCategoryHeaderRow(first) && first.length >= 4 ? 1 : 0,
      useDiaFormat: false,
    }
  }
  return { dataStart: 0, useDiaFormat: true }
}

/** Заголовок фиксированного прайса DIA (7 колонок A–G). */
export function isDiaFixedSevenColumnHeaderRow(cells: string[]): boolean {
  if (cells.length < 7) return false
  const j = cells
    .slice(0, 7)
    .map((c) => c.trim())
    .join(" ")
    .toLowerCase()
  const hasCat = /категор|раздел|групп/i.test(j)
  const hasSvc = /услуг|назван|наимен|позиц|сервис/i.test(j)
  const hasOff = /офиц|официальн|основн.*цена/i.test(j)
  const hasAlt = /альтерн|альт\.|постоян/i.test(j)
  return hasCat && hasSvc && hasOff && hasAlt
}

/** Безопасный индекс колонки или -1 */
export function mappingColumnToIndex(letter: string | null | undefined): number {
  if (!letter) return -1
  return columnLetterToIndex(letter)
}
