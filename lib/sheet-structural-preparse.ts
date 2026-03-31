/**
 * Структурный разбор CSV до ИИ: категории, колонки цен, строки-заголовки секций.
 */

import type { AiComplexPriceRow } from "./ai-price-import-contract"
import { sanitizeAiComplexRow } from "./ai-price-import-contract"
import { normalizeImportPrice, parsePriceImportCsv, trimTrailingEmptyColumns } from "./import-price-csv"
import { mergeDualTabNormalizedRows } from "./dual-tab-merge"
import { normalizeSheetRowKey } from "./google-sheet-tabs"
import {
  extractSourceRowCodeFromSourceText,
  isInvalidCategoryNameForCatalog,
  isRowCodeLikeText,
  normalizeSectionHeaderTitle,
} from "./catalog-category-guards"
import {
  inferDiaSevenColumnSheetImport,
  isMappingPayloadActive,
  mappingColumnToIndex,
  type SheetStructureMappingPayload,
} from "./sheet-structure-mapping"

export type StructuralPreparseResult = {
  rows: AiComplexPriceRow[]
  /** 0..1 — насколько можно доверять результату без LLM */
  trustScore: number
  /** Текст-подсказка для модели */
  hintsForModel: string
  /** Кратко для UI */
  summaryLines: string[]
}

function isSimpleHeaderRow(cells: string[]): boolean {
  const a = cells[0]?.toLowerCase() ?? ""
  const b = cells[1]?.toLowerCase() ?? ""
  return a.includes("категор") || a.includes("category") || b.includes("назван")
}

function inferPricingModel(unit: string): AiComplexPriceRow["pricingModel"] {
  const u = unit.toLowerCase()
  if (u.includes("час") || u === "h" || u === "hr") return "hourly"
  if (u.includes("пакет") || u.includes("bundle")) return "bundle"
  return "fixed"
}

/** Строгий 4-колоночный прайс (как простой импорт). */
function trySimpleFourColumnGrid(grid: string[][]): AiComplexPriceRow[] | null {
  if (grid.length === 0) return null
  let start = 0
  const first = trimTrailingEmptyColumns(grid[0]!.map((c) => c.trim()))
  if (isSimpleHeaderRow(first)) {
    if (first.length !== 4) return null
    start = 1
  }

  const out: AiComplexPriceRow[] = []
  for (let i = start; i < grid.length; i++) {
    const raw = trimTrailingEmptyColumns(grid[i]!.map((c) => c.trim()))
    if (raw.length === 0 || raw.every((c) => c === "")) continue
    if (raw.length !== 4) return null

    let cat = raw[0]!
    const name = raw[1]!
    const unit = raw[2]! || "шт"
    const priceRaw = raw[3]!
    if (!name.trim()) continue
    if (isRowCodeLikeText(cat.trim())) {
      cat = "Без категории"
    }
    if (!cat.trim()) cat = "Без категории"

    const priceNorm = normalizeImportPrice(priceRaw)
    const sourceText = raw.join("\t")
    if (!priceNorm.ok) {
      out.push(
        sanitizeAiComplexRow({
          category: cat,
          serviceName: name,
          description: null,
          unit,
          marketPrice: null,
          altPrice: null,
          pricingModel: inferPricingModel(unit),
          hours: null,
          costPerHour: null,
          costTotal: null,
          marginPercent: null,
          vatIncluded: null,
          vatPercent: null,
          sourceText,
          confidence: 0.55,
          warnings: [`Цена не разобрана: ${priceNorm.reason}`],
          previewSourceLayer: undefined,
        })
      )
      continue
    }

    out.push(
      sanitizeAiComplexRow({
        category: cat,
        serviceName: name,
        description: null,
        unit,
        marketPrice: priceNorm.value,
        altPrice: null,
        pricingModel: inferPricingModel(unit),
        hours: null,
        costPerHour: null,
        costTotal: null,
        marginPercent: null,
        vatIncluded: null,
        vatPercent: null,
        sourceText,
        confidence: 0.92,
        warnings: [],
        previewSourceLayer: undefined,
      })
    )
  }
  return out.length > 0 ? out : null
}

/**
 * Формат DIA A–G: Категория | Услуга | Ед. | Кол-во ед. | Цена за ед. | Офиц. цена | Альт. цена.
 * Офиц./альт. только из колонок F и G; D/E в описание.
 */
function tryDiaFixedSevenColumnGrid(
  grid: string[][],
  layer?: AiComplexPriceRow["previewSourceLayer"]
): ParsedServiceRow[] | null {
  const inferred = inferDiaSevenColumnSheetImport(grid)
  if (!inferred.useDiaFormat) return null

  const padded = grid.map((r) => padRow(r.map((c) => c.trim()), 7))
  const dataStart = inferred.dataStart
  const out: ParsedServiceRow[] = []

  for (let i = dataStart; i < padded.length; i++) {
    const row = padded[i]!
    if (row.every((c) => !c.trim())) continue
    const cells = row.slice(0, 7)
    if (cells.length < 7) continue

    let cat = (cells[0] ?? "").trim()
    const name = (cells[1] ?? "").trim()
    const unit = (cells[2] ?? "").trim() || "шт"
    const qtyRaw = cells[3] ?? ""
    const unitPriceRaw = cells[4] ?? ""
    const officialRaw = cells[5] ?? ""
    const altRaw = cells[6] ?? ""

    if (!name.trim() || isRowCodeLikeText(name)) continue
    if (isRowCodeLikeText(cat)) cat = "Без категории"
    if (!cat.trim()) cat = "Без категории"

    const po = normalizeImportPrice(officialRaw)
    const ao = normalizeImportPrice(altRaw)
    const qty = parseHoursCell(qtyRaw)
    const up = normalizeImportPrice(unitPriceRaw)
    const descBits: string[] = []
    if (qty != null) descBits.push(`Кол-во: ${qty}`)
    if (up.ok) descBits.push(`Цена/ед.: ${up.value}`)
    const description = descBits.length ? descBits.join(" · ") : null

    const sourceText = cells.join("\t").slice(0, 2000)
    out.push({
      category: cat,
      serviceName: name.slice(0, 500),
      description,
      unit: unit.slice(0, 120),
      marketPrice: po.ok ? po.value : null,
      altPrice: ao.ok ? ao.value : null,
      hours: null,
      sourceText,
      previewSourceLayer: layer,
    })
  }

  return out.length > 0 ? out : null
}

function padRow(row: string[], len: number): string[] {
  const out = [...row]
  while (out.length < len) out.push("")
  return out.slice(0, len)
}

function scoreHeaderRow(cells: string[]): number {
  const joined = cells.join(" ").toLowerCase()
  let s = 0
  if (/категор|category|раздел|групп/i.test(joined)) s += 2
  if (/назван|услуг|наимен|позиц|работ/i.test(joined)) s += 2
  if (/един|ед\.|unit/i.test(joined)) s += 1
  if (/цена|руб|₽|офиц|базов|альт|рын|market|итог/i.test(joined)) s += 2
  return s
}

/** -1 — заголовок не найден, первая строка считается данными. */
function detectHeaderRowIndex(grid: string[][], maxScan: number): number {
  let best = 0
  let bestScore = -1
  const limit = Math.min(grid.length, maxScan)
  for (let i = 0; i < limit; i++) {
    const row = grid[i]!
    if (row.every((c) => !c.trim())) continue
    const sc = scoreHeaderRow(row)
    if (sc > bestScore) {
      bestScore = sc
      best = i
    }
  }
  return bestScore >= 2 ? best : -1
}

function classifyPriceColumns(
  header: string[],
  sampleRows: string[][]
): { officialIdx: number; altIdx: number | null; scores: number[] } {
  const n = Math.max(header.length, ...sampleRows.map((r) => r.length))
  const scores = new Array(n).fill(0)
  for (const row of sampleRows) {
    for (let j = 0; j < n; j++) {
      const cell = row[j]?.trim() ?? ""
      if (!cell) continue
      if (normalizeImportPrice(cell).ok) scores[j]++
    }
  }

  const ranked = scores
    .map((s, j) => ({ j, s }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)

  let officialIdx = ranked[0]?.j ?? Math.max(0, n - 1)
  let altIdx: number | null = ranked[1]?.j ?? null

  const hj = (j: number) => (header[j] ?? "").toLowerCase()
  for (let j = 0; j < header.length; j++) {
    const h = hj(j)
    if (/альт|рын|market|спец|дисконт|неофиц/i.test(h)) {
      altIdx = j
    }
    if (/офиц|базов|основ|клиент|стандарт|итог|цена(?!\s*альт)/i.test(h) && /цена|руб|₽/i.test(h)) {
      officialIdx = j
    }
  }

  if (altIdx === officialIdx) altIdx = ranked.find((x) => x.j !== officialIdx)?.j ?? null

  return { officialIdx, altIdx, scores }
}

function findNameAndCategoryCols(header: string[], colCount: number): { catIdx: number; nameIdx: number; unitIdx: number } {
  let catIdx = 0
  let nameIdx = 1
  let unitIdx = 2
  for (let j = 0; j < header.length; j++) {
    const h = header[j]!.toLowerCase()
    if (/категор|раздел|групп/i.test(h)) catIdx = j
    if (/назван|услуг|наимен|позиц|работ/i.test(h)) nameIdx = j
    if (/един|ед\.|unit|изм/i.test(h)) unitIdx = j
  }
  if (nameIdx >= colCount) nameIdx = Math.min(1, colCount - 1)
  if (catIdx >= colCount) catIdx = 0
  if (unitIdx >= colCount) unitIdx = Math.min(2, colCount - 1)
  return { catIdx, nameIdx, unitIdx }
}

function rowHasNumericPrice(
  cells: string[],
  officialIdx: number,
  altIdx: number | null
): boolean {
  if (normalizeImportPrice(cells[officialIdx] ?? "").ok) return true
  if (altIdx != null && normalizeImportPrice(cells[altIdx] ?? "").ok) return true
  return false
}

function isLikelySectionOrCategoryRow(cells: string[], officialIdx: number, altIdx: number | null): boolean {
  if (rowHasNumericPrice(cells, officialIdx, altIdx)) return false
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean)
  if (nonEmpty.length === 0) return true
  if (nonEmpty.length === 1 && nonEmpty[0]!.length >= 2 && nonEmpty[0]!.length < 120) return true
  const joined = nonEmpty.join(" ")
  if (joined.length < 80 && !/\d{3,}/.test(joined)) return true
  return false
}

/**
 * Обновляет текущую категорию из строки-заголовка секции; коды строк (1.1) не становятся категорией.
 */
function updateCurrentCategoryFromSectionRow(
  row: string[],
  catIdx: number,
  nameIdx: number,
  officialIdx: number,
  altIdx: number | null
): string | null {
  const catCell = (row[catIdx] ?? "").trim()
  const nameCell = (row[nameIdx] ?? "").trim()

  if (nameCell && isRowCodeLikeText(nameCell) && !catCell) {
    return null
  }
  if (catCell && isRowCodeLikeText(catCell) && !nameCell) {
    return null
  }

  if (catCell && !nameCell) {
    return normalizeSectionHeaderTitle(catCell)
  }
  if (!catCell && nameCell && !rowHasNumericPrice(row, officialIdx, altIdx)) {
    return normalizeSectionHeaderTitle(nameCell)
  }
  if (catCell && nameCell) {
    if (isRowCodeLikeText(catCell) && isRowCodeLikeText(nameCell)) return null
    const a = normalizeSectionHeaderTitle(catCell)
    const b = normalizeSectionHeaderTitle(nameCell)
    if (a && b) return `${a} — ${b}`.slice(0, 200)
    if (a) return a
    if (b) return b
  }
  return null
}

type ParsedServiceRow = {
  category: string
  serviceName: string
  description: string | null
  unit: string
  marketPrice: number | null
  altPrice: number | null
  hours: number | null
  sourceText: string
  previewSourceLayer?: AiComplexPriceRow["previewSourceLayer"]
}

function parseHoursCell(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "").replace(",", ".")
  if (!s) return null
  const n = Number.parseFloat(s)
  return Number.isFinite(n) ? n : null
}

function clampColIdx(idx: number, maxCol: number): number {
  if (maxCol <= 0) return 0
  if (idx < 0) return 0
  return Math.min(idx, maxCol - 1)
}

function resolveMappedColIdx(
  letter: string | null | undefined,
  fallback: number,
  maxCol: number
): number {
  if (!letter) return clampColIdx(fallback, maxCol)
  const idx = mappingColumnToIndex(letter)
  if (idx < 0) return clampColIdx(fallback, maxCol)
  return clampColIdx(idx, maxCol)
}

/**
 * Гибкий разбор с явным mapping колонок/строк (приоритет над эвристиками).
 */
function parseFlexibleGridWithMapping(
  grid: string[][],
  layer: AiComplexPriceRow["previewSourceLayer"] | undefined,
  mapping: SheetStructureMappingPayload
): ParsedServiceRow[] {
  if (grid.length === 0) return []
  const maxCol = Math.max(...grid.map((r) => r.length), 1)
  const padded = grid.map((r) => padRow(r.map((c) => c.trim()), maxCol))

  let dataStart: number
  let headerIdx: number
  if (mapping.dataStartRow != null && mapping.dataStartRow >= 1) {
    dataStart = Math.max(0, mapping.dataStartRow - 1)
    headerIdx = dataStart > 0 ? dataStart - 1 : -1
  } else {
    headerIdx = detectHeaderRowIndex(padded, 12)
    dataStart = headerIdx >= 0 ? headerIdx + 1 : 0
  }

  const header = headerIdx >= 0 ? padded[headerIdx]! : []
  const sample = padded.slice(dataStart, dataStart + 25)
  const sampleRows = sample.length ? sample : [padded[0] ?? []]

  const autoPrice = classifyPriceColumns(header, sampleRows)
  const autoNames = findNameAndCategoryCols(header, maxCol)

  const officialIdx = resolveMappedColIdx(mapping.officialPriceColumn, autoPrice.officialIdx, maxCol)
  let altIdx: number | null = mapping.alternativePriceColumn
    ? resolveMappedColIdx(mapping.alternativePriceColumn, autoPrice.altIdx ?? autoPrice.officialIdx, maxCol)
    : autoPrice.altIdx
  if (altIdx === officialIdx) altIdx = autoPrice.altIdx !== officialIdx ? autoPrice.altIdx : null

  const catIdx = resolveMappedColIdx(mapping.categoryColumn, autoNames.catIdx, maxCol)
  const nameIdx = resolveMappedColIdx(mapping.serviceNameColumn, autoNames.nameIdx, maxCol)
  const unitIdx = resolveMappedColIdx(mapping.unitColumn, autoNames.unitIdx, maxCol)
  const descIdx = mapping.descriptionColumn ? resolveMappedColIdx(mapping.descriptionColumn, 0, maxCol) : -1
  const qtyIdx = mapping.qtyColumn ? resolveMappedColIdx(mapping.qtyColumn, 3, maxCol) : -1
  const unitPriceIdx = mapping.unitPriceColumn ? resolveMappedColIdx(mapping.unitPriceColumn, 4, maxCol) : -1
  const hoursIdx = mapping.hoursColumn ? resolveMappedColIdx(mapping.hoursColumn, 0, maxCol) : -1

  const mergeDescFromRow = (row: string[]): string | null => {
    const bits: string[] = []
    if (descIdx >= 0) {
      const d = (row[descIdx] ?? "").trim()
      if (d) bits.push(d)
    }
    if (qtyIdx >= 0) {
      const q = parseHoursCell(row[qtyIdx] ?? "")
      if (q != null) bits.push(`Кол-во: ${q}`)
    }
    if (unitPriceIdx >= 0) {
      const u = normalizeImportPrice(row[unitPriceIdx] ?? "")
      if (u.ok) bits.push(`Цена/ед.: ${u.value}`)
    }
    return bits.length ? bits.join(" · ") : null
  }

  const categoryMode = mapping.categoryMode ?? "inherit_previous"

  const out: ParsedServiceRow[] = []
  let currentCategory = ""

  for (let i = dataStart; i < padded.length; i++) {
    const row = padded[i]!
    if (row.every((c) => !c.trim())) continue

    const nameProbe = (row[nameIdx] ?? "").trim()

    if (categoryMode === "column") {
      if (!rowHasNumericPrice(row, officialIdx, altIdx)) continue
      let cat = (row[catIdx] ?? "").trim() || "Без категории"
      if (cat !== "Без категории" && isRowCodeLikeText(cat)) {
        cat = "Без категории"
      }
      const name = nameProbe
      if (!name || isRowCodeLikeText(name)) continue
      const unit = (row[unitIdx] ?? "").trim() || "шт"
      const po = normalizeImportPrice(row[officialIdx] ?? "")
      const ao = altIdx != null ? normalizeImportPrice(row[altIdx] ?? "") : { ok: false as const, reason: "" }
      const desc = mergeDescFromRow(row)
      const hrs = hoursIdx >= 0 ? parseHoursCell(row[hoursIdx] ?? "") : null
      const sourceText = row.filter((c) => c.trim()).join(" | ").slice(0, 2000)
      out.push({
        category: cat,
        serviceName: name.slice(0, 500),
        description: desc,
        unit: unit.slice(0, 120),
        marketPrice: po.ok ? po.value : null,
        altPrice: ao.ok ? ao.value : null,
        hours: hrs,
        sourceText,
        previewSourceLayer: layer,
      })
      continue
    }

    if (isLikelySectionOrCategoryRow(row, officialIdx, altIdx)) {
      const next = updateCurrentCategoryFromSectionRow(row, catIdx, nameIdx, officialIdx, altIdx)
      if (next) currentCategory = next
      continue
    }

    if (categoryMode === "section_rows") {
      const name = (row[nameIdx] ?? "").trim()
      if (!name || isRowCodeLikeText(name)) continue
      const cat = currentCategory.trim() || "Без категории"
      const unit = (row[unitIdx] ?? "").trim() || "шт"
      const po = normalizeImportPrice(row[officialIdx] ?? "")
      const ao = altIdx != null ? normalizeImportPrice(row[altIdx] ?? "") : { ok: false as const, reason: "" }
      const desc = mergeDescFromRow(row)
      const hrs = hoursIdx >= 0 ? parseHoursCell(row[hoursIdx] ?? "") : null
      const marketPrice: number | null = po.ok ? po.value : null
      const altPrice: number | null = ao.ok ? ao.value : null
      const sourceText = row.filter((c) => c.trim()).join(" | ").slice(0, 2000)
      out.push({
        category: cat,
        serviceName: name.slice(0, 500),
        description: desc,
        unit: unit.slice(0, 120),
        marketPrice,
        altPrice,
        hours: hrs,
        sourceText,
        previewSourceLayer: layer,
      })
      continue
    }

    let cat = (row[catIdx] ?? "").trim()
    if (cat && isRowCodeLikeText(cat)) {
      cat = currentCategory
    } else if (cat) {
      currentCategory = cat
    } else {
      cat = currentCategory
    }

    const name = (row[nameIdx] ?? "").trim()
    if (!name || isRowCodeLikeText(name)) continue

    const unit = (row[unitIdx] ?? "").trim() || "шт"
    const po = normalizeImportPrice(row[officialIdx] ?? "")
    const ao = altIdx != null ? normalizeImportPrice(row[altIdx] ?? "") : { ok: false as const, reason: "" }
    const desc = mergeDescFromRow(row)
    const hrs = hoursIdx >= 0 ? parseHoursCell(row[hoursIdx] ?? "") : null

    const marketPrice: number | null = po.ok ? po.value : null
    const altPrice: number | null = ao.ok ? ao.value : null

    const sourceText = row.filter((c) => c.trim()).join(" | ").slice(0, 2000)

    out.push({
      category: cat || currentCategory || "Без категории",
      serviceName: name.slice(0, 500),
      description: desc,
      unit: unit.slice(0, 120),
      marketPrice,
      altPrice,
      hours: hrs,
      sourceText,
      previewSourceLayer: layer,
    })
  }

  return out
}

function parseFlexibleGrid(grid: string[][], layer?: AiComplexPriceRow["previewSourceLayer"]): ParsedServiceRow[] {
  if (grid.length === 0) return []
  const maxCol = Math.max(...grid.map((r) => r.length), 1)
  const padded = grid.map((r) => padRow(r.map((c) => c.trim()), maxCol))

  const headerIdx = detectHeaderRowIndex(padded, 12)
  const header = headerIdx >= 0 ? padded[headerIdx]! : []
  const dataStart = headerIdx >= 0 ? headerIdx + 1 : 0
  const sample = padded.slice(dataStart, dataStart + 25)

  const { officialIdx, altIdx } = classifyPriceColumns(header, sample.length ? sample : [padded[0]!])
  const { catIdx, nameIdx, unitIdx } = findNameAndCategoryCols(header, maxCol)

  const out: ParsedServiceRow[] = []
  let currentCategory = ""

  for (let i = dataStart; i < padded.length; i++) {
    const row = padded[i]!
    if (row.every((c) => !c.trim())) continue

    if (isLikelySectionOrCategoryRow(row, officialIdx, altIdx)) {
      const next = updateCurrentCategoryFromSectionRow(row, catIdx, nameIdx, officialIdx, altIdx)
      if (next) currentCategory = next
      continue
    }

    let cat = (row[catIdx] ?? "").trim()
    if (cat && isRowCodeLikeText(cat)) {
      cat = currentCategory
    } else if (cat) {
      currentCategory = cat
    } else {
      cat = currentCategory
    }

    const name = (row[nameIdx] ?? "").trim()
    if (!name || isRowCodeLikeText(name)) continue

    const unit = (row[unitIdx] ?? "").trim() || "шт"
    const po = normalizeImportPrice(row[officialIdx] ?? "")
    const ao = altIdx != null ? normalizeImportPrice(row[altIdx] ?? "") : { ok: false as const, reason: "" }

    const marketPrice: number | null = po.ok ? po.value : null
    const altPrice: number | null = ao.ok ? ao.value : null

    const sourceText = row.filter((c) => c.trim()).join(" | ").slice(0, 2000)

    out.push({
      category: cat || currentCategory || "Без категории",
      serviceName: name.slice(0, 500),
      description: null,
      unit: unit.slice(0, 120),
      marketPrice,
      altPrice,
      hours: null,
      sourceText,
      previewSourceLayer: layer,
    })
  }

  return out
}

function parsedToAiRows(parsed: ParsedServiceRow[]): AiComplexPriceRow[] {
  return parsed.map((p) => {
    const warnings: string[] = []
    if (!p.marketPrice || !Number.isFinite(p.marketPrice)) {
      warnings.push("Нет основной цены в выбранной колонке — проверьте вкладку или колонку")
    }
    const srcCode = extractSourceRowCodeFromSourceText(p.sourceText)
    if (isInvalidCategoryNameForCatalog(p.category, srcCode)) {
      warnings.push(
        "Категория недопустима для каталога (код строки, пусто или совпадает с кодом строки) — исправьте вручную"
      )
    } else if (!p.category.trim() || p.category === "Без категории") {
      if (p.marketPrice != null) {
        warnings.push("Нет надёжной категории — проверьте заголовок секции над блоком услуг")
      }
    }
    let conf =
      p.marketPrice != null && p.category && p.category !== "Без категории" ? 0.78 : p.marketPrice != null ? 0.62 : 0.35
    if (isInvalidCategoryNameForCatalog(p.category, srcCode)) {
      conf = Math.min(conf, 0.45)
    }
    return sanitizeAiComplexRow({
      category: p.category || "Без категории",
      serviceName: p.serviceName,
      description: p.description,
      unit: p.unit,
      marketPrice: p.marketPrice,
      altPrice: p.altPrice,
      pricingModel: inferPricingModel(p.unit),
      hours: p.hours,
      costPerHour: null,
      costTotal: null,
      marginPercent: null,
      vatIncluded: null,
      vatPercent: null,
      sourceText: p.sourceText,
      confidence: conf,
      warnings,
      previewSourceLayer: p.previewSourceLayer,
    })
  })
}

function formatMappingHintForModel(m: SheetStructureMappingPayload): string {
  const parts: string[] = [
    "Оператор задал явное сопоставление колонок — не меняй категории/цены/названия без сильной причины.",
  ]
  if (m.dataStartRow != null) parts.push(`Первая строка данных (Excel): ${m.dataStartRow}.`)
  if (m.categoryColumn) parts.push(`Категория: столбец ${m.categoryColumn}.`)
  if (m.serviceNameColumn) parts.push(`Название услуги: столбец ${m.serviceNameColumn}.`)
  if (m.descriptionColumn) parts.push(`Описание: столбец ${m.descriptionColumn}.`)
  if (m.unitColumn) parts.push(`Единица: столбец ${m.unitColumn}.`)
  if (m.qtyColumn) parts.push(`Кол-во единиц: столбец ${m.qtyColumn}.`)
  if (m.unitPriceColumn) parts.push(`Цена за единицу: столбец ${m.unitPriceColumn}.`)
  if (m.hoursColumn) parts.push(`Часы: столбец ${m.hoursColumn}.`)
  if (m.officialPriceColumn) parts.push(`Официальная цена: столбец ${m.officialPriceColumn}.`)
  if (m.alternativePriceColumn) parts.push(`Альтернативная цена: столбец ${m.alternativePriceColumn}.`)
  if (m.categoryMode) parts.push(`Режим категорий: ${m.categoryMode}.`)
  return parts.join("\n")
}

export type StructuralPreparseOptions = {
  /** Явное сопоставление колонок/строк; при активном mapping классический 4-колоночный формат не применяется. */
  mapping?: SheetStructureMappingPayload
}

/**
 * Разбор одного CSV: приоритет — DIA A–G (7 колонок); иначе A–D или гибкая сетка с mapping.
 */
export function structuralPreparseCsv(
  csvText: string,
  layer?: AiComplexPriceRow["previewSourceLayer"],
  options?: StructuralPreparseOptions
): StructuralPreparseResult {
  const { rows: rawGrid, structuralError } = parsePriceImportCsv(csvText)
  const summaryLines: string[] = []
  if (structuralError) {
    return {
      rows: [],
      trustScore: 0,
      hintsForModel: `CSV структурная ошибка: ${structuralError}`,
      summaryLines: [structuralError],
    }
  }
  if (rawGrid.length === 0) {
    return { rows: [], trustScore: 0, hintsForModel: "", summaryLines: ["Пустой CSV"] }
  }

  const grid = rawGrid.map((r) => trimTrailingEmptyColumns(r.map((c) => c.trim())))

  const mapping = options?.mapping
  const useMapping = isMappingPayloadActive(mapping)

  if (!useMapping) {
    const diaParsed = tryDiaFixedSevenColumnGrid(grid, layer)
    if (diaParsed && diaParsed.length > 0) {
      const aiRows = parsedToAiRows(diaParsed)
      const avgConf = aiRows.reduce((a, r) => a + r.confidence, 0) / Math.max(1, aiRows.length)
      summaryLines.push(
        `Формат DIA A–G (7 колонок): ${aiRows.length} строк; офиц. и альт. из колонок F и G.`
      )
      return {
        rows: aiRows,
        trustScore: Math.min(1, avgConf + 0.14),
        hintsForModel:
          `Структурный преданализ: фиксированный прайс DIA — A=Категория, B=Услуга, C=Единица, D=Кол-во единиц, E=Цена за единицу, F=Официальная цена, G=Альтернативная цена. Категория в каждой строке. marketPrice только из F, altPrice только из G; D и E не умножать для получения цены каталога.\n`,
        summaryLines,
      }
    }
  }

  const simple = !useMapping && trySimpleFourColumnGrid(grid)
  if (simple && simple.length > 0) {
    const withLayer = simple.map((r) =>
      layer ? sanitizeAiComplexRow({ ...r, previewSourceLayer: layer }) : r
    )
    const avgConf = withLayer.reduce((a, r) => a + r.confidence, 0) / withLayer.length
    summaryLines.push(`Распознан классический 4-колоночный прайс: ${withLayer.length} строк.`)
    return {
      rows: withLayer,
      trustScore: Math.min(1, avgConf + 0.05),
      hintsForModel: `Структурный преданализ: классический формат A–D (категория, услуга, ед., цена). ${withLayer.length} строк.`,
      summaryLines,
    }
  }

  const flex = useMapping && mapping ? parseFlexibleGridWithMapping(grid, layer, mapping) : parseFlexibleGrid(grid, layer)
  const aiRows = parsedToAiRows(flex)
  const withPrice = aiRows.filter((r) => r.marketPrice != null).length
  let trust =
    aiRows.length === 0
      ? 0
      : withPrice / aiRows.length * (flex.some((f) => f.category && f.category !== "Без категории") ? 0.95 : 0.7)

  if (useMapping && mapping?.officialPriceColumn && mapping?.serviceNameColumn) {
    trust = Math.min(1, trust + 0.18)
  } else if (useMapping && mapping?.officialPriceColumn) {
    trust = Math.min(1, trust + 0.1)
  }

  if (useMapping) {
    summaryLines.push(
      `Гибкий разбор с явным mapping: ${aiRows.length} строк, с ценой в основной колонке: ${withPrice}.`
    )
  } else {
    summaryLines.push(
      `Гибкий разбор: ${aiRows.length} строк, с ценой: ${withPrice}. Категории переносятся по столбцу и секциям.`
    )
  }

  const mappingBlock = useMapping && mapping ? `${formatMappingHintForModel(mapping)}\n\n` : ""

  const hintsForModel =
    mappingBlock +
    `Структурный преданализ таблицы:\n` +
    `- Найдены строки услуг: ${aiRows.length}, из них с числовой ценой в основной колонке: ${withPrice}.\n` +
    `- Категории выведены из столбца категории и блоков без цены (заголовки секций).\n` +
    `- Если в исходнике две цены в одной строке: основная → marketPrice, вторая → altPrice.\n` +
    `Уточни только спорные строки; не меняй категории, уже согласованные с сеткой, без причины.\n`

  return {
    rows: aiRows,
    trustScore: trust,
    hintsForModel,
    summaryLines,
  }
}

function csvToGrid(csv: string): string[][] {
  const { rows, structuralError } = parsePriceImportCsv(csv)
  if (structuralError) return []
  return rows.map((r) => trimTrailingEmptyColumns(r.map((c) => c.trim())))
}

/**
 * Независимый разбор каждого CSV, затем mergeDualTabNormalizedRows (без смешивания сырого текста до извлечения).
 */
export function mergeOfficialAndAlternativeSheets(
  officialCsv: string,
  altCsv: string,
  options?: StructuralPreparseOptions
): StructuralPreparseResult {
  const offHint = structuralPreparseCsv(officialCsv, "official", options)
  const altHint = structuralPreparseCsv(altCsv, "alternative", options)

  if (offHint.rows.length === 0 && altHint.rows.length === 0) {
    return {
      rows: [],
      trustScore: 0,
      hintsForModel: offHint.hintsForModel + "\n" + altHint.hintsForModel,
      summaryLines: ["Не удалось извлечь строки ни с одного листа."],
    }
  }

  const merged = mergeDualTabNormalizedRows(offHint.rows, altHint.rows)

  const summaryLines = [
    `Два независимых разбора: офиц. строк ${offHint.rows.length}, альт. строк ${altHint.rows.length}, после сопоставления: ${merged.length}.`,
  ]

  const trust =
    merged.length === 0
      ? 0
      : (merged.filter((r) => r.marketPrice != null || r.altPrice != null).length / merged.length) * 0.82

  return {
    rows: merged,
    trustScore: trust,
    hintsForModel:
      `Сначала разобраны два листа отдельно, затем объединение по ключу категория+название (dualTabMergeStatus).\n` +
      offHint.hintsForModel +
      "\n" +
      altHint.hintsForModel,
    summaryLines,
  }
}

/** Достаточно ли качества, чтобы пропустить вызов LLM и вернуть только структурные строки. */
export function shouldPreferStructuralOnly(result: StructuralPreparseResult): boolean {
  if (result.rows.length === 0) return false
  if (result.trustScore >= 0.65 && result.rows.length >= 2) return true
  if (result.trustScore >= 0.52 && result.rows.length >= 8) return true
  return false
}
