/**
 * Граница для нормализации сложных прайсов через ИИ.
 * Провайдер: AI_PRICE_NORMALIZER_PROVIDER=mock|openai (см. resolveAiPriceNormalizer).
 */

import type { AiComplexPriceRow } from "./ai-price-import-contract"
import { sanitizeAiComplexRow } from "./ai-price-import-contract"
import type { AiNormalizerInput, AiNormalizerResult, AiPriceNormalizer } from "./ai-normalizer-types"
import { normalizeImportPrice, parsePriceImportCsv, trimTrailingEmptyColumns } from "./import-price-csv"
import { OpenAiPriceNormalizer } from "./openai-price-normalizer"

export type { AiNormalizerInput, AiNormalizerResult, AiPriceNormalizer } from "./ai-normalizer-types"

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

/**
 * Путь 1: уже простой 4-колоночный CSV (как Google Sheets) — высокая уверенность.
 */
function trySimpleFourColumnCsv(text: string): AiComplexPriceRow[] | null {
  const { rows: parsed, structuralError } = parsePriceImportCsv(text)
  if (structuralError || parsed.length === 0) return null

  let start = 0
  const first = trimTrailingEmptyColumns(parsed[0]!.map((c) => c.trim()))
  if (isSimpleHeaderRow(first)) {
    if (first.length !== 4) return null
    start = 1
  }

  const out: AiComplexPriceRow[] = []
  for (let i = start; i < parsed.length; i++) {
    const raw = trimTrailingEmptyColumns(parsed[i]!.map((c) => c.trim()))
    if (raw.length === 0 || raw.every((c) => c === "")) continue
    if (raw.length !== 4) continue

    const cat = raw[0]!
    const name = raw[1]!
    const unit = raw[2]! || "шт"
    const priceRaw = raw[3]!
    if (!cat || !name) continue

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
      })
    )
  }

  return out.length > 0 ? out : null
}

/** Достаёт последнее число в строке (руб / пробелы / запятая) */
function scrapeTrailingPrice(line: string): { value: number; rest: string } | null {
  const normalized = line.replace(/\u00a0/g, " ").trim()
  const m = normalized.match(
    /(.+?)[\s–—-]+([\d\s]{1,12}(?:[.,]\d{1,2})?)\s*(?:₽|руб\.?|RUB)?\s*$/i
  )
  if (!m) return null
  const n = normalizeImportPrice(m[2]!.replace(/\s/g, ""))
  if (!n.ok) return null
  return { value: n.value, rest: m[1]!.trim() }
}

/**
 * Путь 2: свободный текст / многострочник — низкая уверенность (заглушка до LLM).
 */
function heuristicFreeformLines(text: string): AiComplexPriceRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const rows: AiComplexPriceRow[] = []
  let category = "Без категории"

  for (const line of lines) {
    if (/^#{1,3}\s+/.test(line)) {
      category = line.replace(/^#{1,3}\s+/, "").trim().slice(0, 200) || category
      continue
    }
    if (/^[^:]{1,60}:\s*$/.test(line)) {
      category = line.replace(/:\s*$/, "").trim()
      continue
    }

    const stripped = line.replace(/^[-*•]\s+/, "").trim()
    const priceHit = scrapeTrailingPrice(stripped)
    const serviceName = priceHit ? priceHit.rest : stripped.slice(0, 200)
    const marketPrice = priceHit ? priceHit.value : null

    rows.push(
      sanitizeAiComplexRow({
        category,
        serviceName: serviceName || "(пустая строка)",
        description: null,
        unit: "шт",
        marketPrice,
        altPrice: null,
        pricingModel: marketPrice != null ? "fixed" : "unknown",
        hours: null,
        costPerHour: null,
        costTotal: null,
        marginPercent: null,
        vatIncluded: null,
        vatPercent: null,
        sourceText: line.slice(0, 2000),
        confidence: marketPrice != null ? 0.42 : 0.22,
        warnings:
          marketPrice == null
            ? ["Mock: цена не найдена — нужна модель ИИ или табличный формат"]
            : ["Mock: альт. цена, VAT, часы не выведены — проверьте вручную"],
      })
    )
  }

  return rows
}

/** Текущая реализация по умолчанию (без внешнего API). */
export class MockHeuristicAiPriceNormalizer implements AiPriceNormalizer {
  readonly id = "mock-heuristic-v1"

  async normalize(input: AiNormalizerInput): Promise<AiNormalizerResult> {
    const hints = input.preAnalysisHints?.trim()
    const text = hints ? `${hints}\n\n---\n\n${input.rawText}` : input.rawText
    const globalWarnings: string[] = [
      "Прототип: используется mock-адаптер (эвристика). Для сложных DIA-документов позже подключится LLM с тем же JSON-контрактом.",
    ]

    const fromCsv = trySimpleFourColumnCsv(text)
    if (fromCsv) {
      globalWarnings.push(
        "Обнаружен простой 4-колоночный CSV — строки сопоставлены напрямую (как классический импорт). Для записи в БД по-прежнему используйте «Импорт из Google Sheets»."
      )
      return { rows: fromCsv, globalWarnings }
    }

    const rows = heuristicFreeformLines(text)
    if (rows.length === 0) {
      globalWarnings.push("Не удалось выделить ни одной строки — вставьте текст или CSV.")
    }
    return { rows, globalWarnings }
  }
}

export type NormalizerResolution = {
  normalizer: AiPriceNormalizer
  requestedProvider: "mock" | "openai"
  /** OpenAI выбран в env, но ключ отсутствует — сразу mock */
  openAiSkippedReason?: string
}

/**
 * Выбор адаптера по env. Ошибки сети OpenAI обрабатывайте в вызывающем коде (откат на mock).
 */
export function resolveAiPriceNormalizer(): NormalizerResolution {
  const raw = (process.env.AI_PRICE_NORMALIZER_PROVIDER ?? "mock").toLowerCase().trim()
  const requested: "mock" | "openai" = raw === "openai" ? "openai" : "mock"

  if (requested === "mock") {
    return { normalizer: new MockHeuristicAiPriceNormalizer(), requestedProvider: "mock" }
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    return {
      normalizer: new MockHeuristicAiPriceNormalizer(),
      requestedProvider: "openai",
      openAiSkippedReason: "OPENAI_API_KEY не задан — используется mock-адаптер.",
    }
  }

  const model = process.env.AI_PRICE_NORMALIZER_MODEL?.trim() || "gpt-4.1-mini"
  return {
    normalizer: new OpenAiPriceNormalizer({ apiKey, model }),
    requestedProvider: "openai",
  }
}
