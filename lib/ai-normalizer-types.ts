import type { DiaSheetExtractionType } from "./build-price-extraction-prompt"
import type { AiComplexPriceRow } from "./ai-price-import-contract"

export type AiNormalizerInput = {
  rawText: string
  fileName?: string
  /** Подсказки структурного преданализа (категории, колонки цен) — дополняют сырой текст для LLM/mock */
  preAnalysisHints?: string
  /**
   * Режим DIA Google Sheets: промпт извлечения по колонкам B/D/E/I и т.д.
   * Если задан — OpenAI использует lib/build-price-extraction-prompt.ts вместо общего SYSTEM_PROMPT.
   */
  sheetExtraction?: {
    sheetType: DiaSheetExtractionType
    /** CSV/текст строк выбранного листа */
    rawRows: string
  }
}

export type AiNormalizerResult = {
  rows: AiComplexPriceRow[]
  globalWarnings: string[]
}

export interface AiPriceNormalizer {
  readonly id: string
  normalize(input: AiNormalizerInput): Promise<AiNormalizerResult>
}
