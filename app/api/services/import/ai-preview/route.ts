import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import type { AiPriceImportPreviewResponse } from "@/lib/ai-price-import-contract"
import { MockHeuristicAiPriceNormalizer, resolveAiPriceNormalizer } from "@/lib/ai-price-normalizer"
import type { DiaSheetExtractionType } from "@/lib/build-price-extraction-prompt"
import { PriceExtractionParseError } from "@/lib/price-extraction-parse-error"
import { mergeDualTabNormalizedRows } from "@/lib/dual-tab-merge"
import { resolveAiPreviewSheetInput, type SheetSourceMode } from "@/lib/resolve-ai-preview-sheet"
import { parseSheetStructureMappingPayload } from "@/lib/sheet-structure-mapping"
import { shouldPreferStructuralOnly, structuralPreparseCsv } from "@/lib/sheet-structural-preparse"

const MAX_RAW_CHARS = 350_000

function isSheetSourceMode(s: string): s is SheetSourceMode {
  return s === "link" || s === "official" || s === "alternative" || s === "both"
}

/**
 * POST — предпросмотр ИИ-импорта сложного прайса (без записи в БД).
 * Только owner. Тело: rawText?, sheetUrl?, sheetSource?, gidOfficial?, gidAlternative?, fileName?
 */
export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: {
    rawText?: string
    sheetUrl?: string
    fileName?: string
    sheetSource?: string
    gidOfficial?: string
    gidAlternative?: string
    mapping?: unknown
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const sheetUrl = typeof body.sheetUrl === "string" ? body.sheetUrl.trim() : ""
  let rawText = typeof body.rawText === "string" ? body.rawText : ""
  const fileName = typeof body.fileName === "string" ? body.fileName : undefined

  const sheetSourceRaw = typeof body.sheetSource === "string" ? body.sheetSource.trim() : ""
  const sheetSource: SheetSourceMode | undefined =
    sheetSourceRaw && isSheetSourceMode(sheetSourceRaw) ? sheetSourceRaw : undefined
  const gidOfficial = typeof body.gidOfficial === "string" ? body.gidOfficial : undefined
  const gidAlternative = typeof body.gidAlternative === "string" ? body.gidAlternative : undefined

  const mapping = parseSheetStructureMappingPayload(body.mapping)
  const structuralOpts = mapping ? { mapping } : undefined

  let sheetAnalysisSummary: string[] = []
  let preAnalysisHints: string | undefined
  /** Тип листа для DIA extraction-промпта (только один CSV, не режим «оба»). */
  let extractionSheetType: DiaSheetExtractionType | undefined = undefined

  if (sheetUrl) {
    const resolved = await resolveAiPreviewSheetInput({
      sheetUrl,
      sheetSource,
      gidOfficial,
      gidAlternative,
    })
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    }

    if (resolved.data.kind === "merged_sheets") {
      extractionSheetType = undefined
      sheetAnalysisSummary = resolved.data.summary
      const officialCsv = resolved.data.officialCsv
      const altCsv = resolved.data.altCsv
      if (officialCsv.length + altCsv.length > MAX_RAW_CHARS) {
        return NextResponse.json(
          {
            error: `Слишком большой ввод (макс. ${MAX_RAW_CHARS} символов суммарно по двум листам)`,
          },
          { status: 400 }
        )
      }

      const offStruct = structuralPreparseCsv(officialCsv, "official", structuralOpts)
      const altStruct = structuralPreparseCsv(altCsv, "alternative", structuralOpts)
      const offStructOnly = shouldPreferStructuralOnly(offStruct)
      const altStructOnly = shouldPreferStructuralOnly(altStruct)

      if (offStructOnly && altStructOnly) {
        const merged = mergeDualTabNormalizedRows(offStruct.rows, altStruct.rows)
        return finishPreviewResponse({
          rows: merged,
          globalWarnings: [
            ...offStruct.summaryLines.map((s) => `Преданализ (офиц.): ${s}`),
            ...altStruct.summaryLines.map((s) => `Преданализ (альт.): ${s}`),
          ],
          sheetAnalysisSummary,
          structuralPreparseUsed: true,
        })
      }

      const resolution = resolveAiPriceNormalizer()
      const globalPrefix: string[] = []
      if (resolution.openAiSkippedReason) globalPrefix.push(resolution.openAiSkippedReason)

      let adapterId = resolution.normalizer.id
      let usedFallbackToMock = Boolean(resolution.openAiSkippedReason)
      let fallbackReason: string | undefined = resolution.openAiSkippedReason
      const gw: string[] = [...globalPrefix]
      let partialMock = false

      const normalizeSide = async (
        label: string,
        preferStructural: boolean,
        struct: typeof offStruct,
        csv: string,
        sheetType: "Official" | "Alternative"
      ) => {
        if (preferStructural) return struct.rows
        const input = {
          rawText: csv,
          fileName,
          preAnalysisHints: struct.hintsForModel,
          sheetExtraction: { sheetType, rawRows: csv } as const,
        }
        try {
          const out = await resolution.normalizer.normalize(input)
          gw.push(...out.globalWarnings.map((w) => `[${label}] ${w}`))
          return out.rows
        } catch (err) {
          if (err instanceof PriceExtractionParseError) {
            throw err
          }
          const msg = err instanceof Error ? err.message : String(err)
          if (resolution.requestedProvider === "openai" && !resolution.openAiSkippedReason) {
            const mock = new MockHeuristicAiPriceNormalizer()
            const out = await mock.normalize({
              rawText: csv,
              fileName,
              preAnalysisHints: struct.hintsForModel,
            })
            partialMock = true
            fallbackReason = fallbackReason ?? msg
            gw.push(`Ошибка OpenAI (${label}), лист обработан эвристикой: ${msg}`, ...out.globalWarnings.map((w) => `[${label}] ${w}`))
            return out.rows
          }
          throw err
        }
      }

      try {
        const offRows = await normalizeSide("офиц.", offStructOnly, offStruct, officialCsv, "Official")
        const altRows = await normalizeSide("альт.", altStructOnly, altStruct, altCsv, "Alternative")
        if (partialMock) {
          usedFallbackToMock = true
          adapterId = `${resolution.normalizer.id}|partial-mock`
        }
        const rows = mergeDualTabNormalizedRows(offRows, altRows)
        const payload: AiPriceImportPreviewResponse = {
          prototype: true,
          previewOnly: true,
          adapterId,
          requestedProvider: resolution.requestedProvider,
          usedFallbackToMock,
          fallbackReason,
          rows,
          globalWarnings: [
            ...gw,
            ...offStruct.summaryLines.map((s) => `Структура (офиц.): ${s}`),
            ...altStruct.summaryLines.map((s) => `Структура (альт.): ${s}`),
          ],
          sheetAnalysisSummary,
          structuralPreparseUsed: false,
        }
        return NextResponse.json(payload)
      } catch (err) {
        if (err instanceof PriceExtractionParseError) {
          return NextResponse.json({ error: err.message }, { status: 502 })
        }
        const msg = err instanceof Error ? err.message : String(err)
        return NextResponse.json({ error: `Сбой нормализации: ${msg}` }, { status: 502 })
      }
    } else {
      extractionSheetType =
        sheetSource === "alternative" || resolved.data.layerHint === "alternative"
          ? "Alternative"
          : "Official"
      rawText = resolved.data.rawText
      sheetAnalysisSummary = resolved.data.summary
      const layer = resolved.data.layerHint
      const structural = structuralPreparseCsv(rawText, layer, structuralOpts)
      if (shouldPreferStructuralOnly(structural)) {
        return finishPreviewResponse({
          rows: structural.rows,
          globalWarnings: structural.summaryLines.map((s) => `Преданализ: ${s}`),
          sheetAnalysisSummary: [...sheetAnalysisSummary, ...structural.summaryLines],
          structuralPreparseUsed: true,
        })
      }
      preAnalysisHints = structural.hintsForModel
    }
  } else {
    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Укажите ссылку на Google Sheets или вставьте текст источника" },
        { status: 400 }
      )
    }
    const structural = structuralPreparseCsv(rawText, undefined, structuralOpts)
    if (shouldPreferStructuralOnly(structural)) {
      return finishPreviewResponse({
        rows: structural.rows,
        globalWarnings: structural.summaryLines.map((s) => `Преданализ: ${s}`),
        sheetAnalysisSummary: structural.summaryLines,
        structuralPreparseUsed: true,
      })
    }
    preAnalysisHints = structural.hintsForModel
  }

  if (!rawText.trim()) {
    return NextResponse.json(
      { error: "Укажите ссылку на Google Sheets или вставьте текст источника" },
      { status: 400 }
    )
  }
  if (rawText.length > MAX_RAW_CHARS) {
    return NextResponse.json(
      { error: `Слишком большой ввод (макс. ${MAX_RAW_CHARS} символов)` },
      { status: 400 }
    )
  }

  const sheetExtraction =
    extractionSheetType != null && sheetSource !== "both"
      ? { sheetType: extractionSheetType, rawRows: rawText }
      : undefined

  const resolution = resolveAiPriceNormalizer()
  const input = { rawText, fileName, preAnalysisHints, sheetExtraction }

  const globalPrefix: string[] = []
  let usedFallbackToMock = false
  let fallbackReason: string | undefined

  if (resolution.openAiSkippedReason) {
    usedFallbackToMock = true
    fallbackReason = resolution.openAiSkippedReason
    globalPrefix.push(resolution.openAiSkippedReason)
  }

  let adapterId = resolution.normalizer.id
  let rows: AiPriceImportPreviewResponse["rows"]
  let globalWarnings: string[]

  try {
    const out = await resolution.normalizer.normalize(input)
    rows = out.rows
    globalWarnings = [...globalPrefix, ...out.globalWarnings]
  } catch (err) {
    if (err instanceof PriceExtractionParseError) {
      return NextResponse.json({ error: err.message }, { status: 502 })
    }
    const msg = err instanceof Error ? err.message : String(err)
    if (resolution.requestedProvider === "openai" && !usedFallbackToMock) {
      const mock = new MockHeuristicAiPriceNormalizer()
      const out = await mock.normalize(input)
      rows = out.rows
      usedFallbackToMock = true
      fallbackReason = msg
      globalWarnings = [
        ...globalPrefix,
        `Ошибка OpenAI, выполнен откат на mock (${resolution.normalizer.id} → ${mock.id}): ${msg}`,
        ...out.globalWarnings,
      ]
      adapterId = mock.id
    } else {
      return NextResponse.json({ error: `Сбой нормализации: ${msg}` }, { status: 502 })
    }
  }

  return NextResponse.json({
    prototype: true,
    previewOnly: true,
    adapterId,
    requestedProvider: resolution.requestedProvider,
    usedFallbackToMock,
    fallbackReason,
    rows,
    globalWarnings,
    sheetAnalysisSummary: sheetAnalysisSummary.length ? sheetAnalysisSummary : undefined,
    structuralPreparseUsed: false,
  })
}

function finishPreviewResponse(p: {
  rows: AiPriceImportPreviewResponse["rows"]
  globalWarnings: string[]
  sheetAnalysisSummary?: string[]
  structuralPreparseUsed: boolean
}): NextResponse {
  const resolution = resolveAiPriceNormalizer()
  const globalPrefix: string[] = []
  if (resolution.openAiSkippedReason) {
    globalPrefix.push(resolution.openAiSkippedReason)
  }
  const payload: AiPriceImportPreviewResponse = {
    prototype: true,
    previewOnly: true,
    adapterId: "structural-preparse-v1",
    requestedProvider: resolution.requestedProvider,
    usedFallbackToMock: Boolean(resolution.openAiSkippedReason),
    fallbackReason: resolution.openAiSkippedReason,
    rows: p.rows,
    globalWarnings: [...globalPrefix, ...p.globalWarnings],
    sheetAnalysisSummary: p.sheetAnalysisSummary,
    structuralPreparseUsed: p.structuralPreparseUsed,
  }
  return NextResponse.json(payload)
}
