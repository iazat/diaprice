/**
 * Нормализация сложного прайса через OpenAI Chat Completions (JSON-режим).
 * Только для предпросмотра; запись в БД не выполняется.
 */

import { buildPriceExtractionSystemPrompt } from "./build-price-extraction-prompt"
import { parseModelJsonToRows } from "./ai-price-import-contract"
import { parsePriceExtractionResponseToRows } from "./parse-price-extraction-json"
import type { AiNormalizerInput, AiNormalizerResult, AiPriceNormalizer } from "./ai-normalizer-types"

const OPENAI_URL = "https://api.openai.com/v1/chat/completions"
const MAX_USER_CHARS = 120_000
const REQUEST_TIMEOUT_MS = 90_000

const SYSTEM_PROMPT = `You are a pricing data extractor for DIA studio estimates. Your job is to read messy price documents (CSV fragments, tables, prose, mixed Russian/English) and output ONE JSON object only.

Output shape (strict):
{
  "rows": [ /* array of row objects */ ]
}

Each row object MUST use these keys (use JSON null for unknown/absent data — never omit keys, never invent numbers):
- category: string (section heading or inferred category; use "Без категории" only if truly impossible)
- serviceName: string (short name of the line item)
- description: string | null
- unit: string (e.g. час, шт, проект, услуга; default mentally "шт" if unclear)
- marketPrice: number | null (primary client-facing price if clearly stated)
- altPrice: number | null (second price ONLY if explicitly labeled as alternative/discount/internal — else null)
- pricingModel: one of: "fixed", "hourly", "cost_plus", "market_anchor", "bundle", "unknown"
- hours: number | null
- costPerHour: number | null
- costTotal: number | null (internal cost / себестоимость if stated)
- marginPercent: number | null
- vatIncluded: boolean | null
- vatPercent: number | null (e.g. 20 for 20%)
- sourceText: string — short verbatim excerpt from the input proving this row (max ~400 chars)
- confidence: number between 0 and 1 (your certainty for this row)
- warnings: string[] — human-readable notes about ambiguity, missing fields, or assumptions (empty array if none)

Rules:
- Do NOT hallucinate prices. If only one price exists for a line, put it in marketPrice and leave altPrice null unless the source clearly defines two distinct prices.
- Do NOT invent hours, costs, VAT, or margin — null unless explicitly present or unambiguous.
- pricingModel: use "hourly" only when billing is clearly per hour; "fixed" for flat project/fees; "unknown" when unclear.
- Split one source line into multiple rows ONLY when the text clearly lists separate billable items; otherwise one row.
- If the input is empty of services, return "rows": [].
- Respond with valid JSON only, no markdown fences, no commentary outside the JSON object.`

type OpenAiChatResponse = {
  choices?: { message?: { content?: string | null } }[]
  error?: { message?: string }
}

export type OpenAiNormalizerConfig = {
  apiKey: string
  model: string
}

export class OpenAiPriceNormalizer implements AiPriceNormalizer {
  readonly id: string

  constructor(private readonly cfg: OpenAiNormalizerConfig) {
    this.id = `openai:${cfg.model}`
  }

  async normalize(input: AiNormalizerInput): Promise<AiNormalizerResult> {
    const globalWarnings: string[] = []

    if (input.sheetExtraction) {
      return this.normalizeWithDiaExtraction(input, globalWarnings)
    }

    let text = input.rawText
    if (text.length > MAX_USER_CHARS) {
      text = text.slice(0, MAX_USER_CHARS)
      globalWarnings.push(
        `Вход обрезан до ${MAX_USER_CHARS} символов для запроса к модели (было длиннее).`
      )
    }

    const hints = input.preAnalysisHints?.trim()
    const userContent =
      (input.fileName ? `Имя файла: ${input.fileName}\n\n` : "") +
      (hints ? `Структурный преданализ (учти при разборе):\n${hints}\n\n---\n\n` : "") +
      "Исходный текст документа:\n\n" +
      text

    const content = await this.chatCompletion(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      globalWarnings
    )

    const { rows, parseWarnings } = parseModelJsonToRows(content)
    globalWarnings.push(...parseWarnings)

    if (rows.length === 0 && parseWarnings.length === 0) {
      globalWarnings.push("Модель вернула пустой массив rows.")
    }

    return { rows, globalWarnings }
  }

  /** Промпт DIA: колонки B/D/E/I, Official | Alternative. */
  private async normalizeWithDiaExtraction(
    input: AiNormalizerInput,
    globalWarnings: string[]
  ): Promise<AiNormalizerResult> {
    const { sheetType, rawRows } = input.sheetExtraction!
    let rowsText = rawRows
    if (rowsText.length > MAX_USER_CHARS) {
      rowsText = rowsText.slice(0, MAX_USER_CHARS)
      globalWarnings.push(
        `Строки листа обрезаны до ${MAX_USER_CHARS} символов для запроса к модели (было длиннее).`
      )
    }

    const systemPrompt = buildPriceExtractionSystemPrompt(sheetType, rowsText)
    const hints = input.preAnalysisHints?.trim()
    const userContent =
      (hints ? `Дополнительный контекст (преданализ структуры):\n${hints}\n\n` : "") +
      "Выполни извлечение строго по системной инструкции выше."

    const content = await this.chatCompletion(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      globalWarnings
    )

    const { rows, parseWarnings } = parsePriceExtractionResponseToRows(content, sheetType)
    globalWarnings.push(...parseWarnings)

    if (rows.length === 0 && parseWarnings.length === 0) {
      globalWarnings.push("Модель вернула пустой результат извлечения.")
    }

    return { rows, globalWarnings }
  }

  private async chatCompletion(
    messages: { role: "system" | "user"; content: string }[],
    globalWarnings: string[]
  ): Promise<string> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    let res: Response
    try {
      res = await fetch(OPENAI_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.cfg.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.cfg.model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages,
        }),
        signal: controller.signal,
      })
    } catch (e) {
      clearTimeout(timer)
      if (e instanceof Error && e.name === "AbortError") {
        throw new Error(`OpenAI: таймаут ${REQUEST_TIMEOUT_MS / 1000} с`)
      }
      throw e instanceof Error ? e : new Error(String(e))
    } finally {
      clearTimeout(timer)
    }

    const body = (await res.json()) as OpenAiChatResponse
    if (!res.ok) {
      const msg = body.error?.message ?? `HTTP ${res.status}`
      throw new Error(`OpenAI API: ${msg}`)
    }

    const content = body.choices?.[0]?.message?.content
    if (typeof content !== "string" || !content.trim()) {
      globalWarnings.push("Пустой ответ модели.")
      return "{}"
    }

    return content
  }
}
