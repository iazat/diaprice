import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { coerceAiRowsFromUnknownArray } from "@/lib/ai-price-import-contract"
import {
  AI_IMPORT_MAX_ROWS,
  executeAiPriceImportCommit,
  isAiImportMappingPolicy,
  type AiCommitStagedRow,
  type AiImportCommitResult,
} from "@/lib/ai-import-commit"
import { prisma } from "@/lib/prisma"

/**
 * Разбор stagedRows с клиента; null = режим совместимости (все строки, только политика).
 */
function parseStagedRowsPayload(
  raw: unknown,
  expectedLen: number
): AiCommitStagedRow[] | null | "invalid" {
  if (raw === undefined || raw === null) return null
  if (!Array.isArray(raw) || raw.length !== expectedLen) return "invalid"

  const out: AiCommitStagedRow[] = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item || typeof item !== "object") return "invalid"
    const o = item as Record<string, unknown>
    const selected = Boolean(o.selected)
    const category = typeof o.category === "string" ? o.category : ""
    const serviceName = typeof o.serviceName === "string" ? o.serviceName : ""
    const unit = typeof o.unit === "string" ? o.unit : "шт"
    let priceOverride: number | null = null
    if (o.priceOverride === null || o.priceOverride === undefined) {
      priceOverride = null
    } else if (typeof o.priceOverride === "number" && Number.isFinite(o.priceOverride)) {
      priceOverride = o.priceOverride
    } else {
      return "invalid"
    }
    out.push({ selected, category, serviceName, unit, priceOverride })
  }
  return out
}

/**
 * POST — подтверждение ИИ-импорта: снимок originalRows + audit, затем upsert каталога по выбранным строкам.
 * Только owner. preview_only — только снимок.
 *
 * Тело: originalRows (или legacy rows) + опционально stagedRows той же длины.
 */
export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user?.id || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const mappingPolicyRaw = typeof body.mappingPolicy === "string" ? body.mappingPolicy : ""
  if (!isAiImportMappingPolicy(mappingPolicyRaw)) {
    return NextResponse.json(
      {
        error:
          "Некорректная mappingPolicy: ожидается market_to_priceBase | alt_to_priceBase | skip_rows_without_market_price | preview_only",
      },
      { status: 400 }
    )
  }
  const mappingPolicy = mappingPolicyRaw

  const requestedProvider =
    body.requestedProvider === "openai" || body.requestedProvider === "mock"
      ? body.requestedProvider
      : null
  if (!requestedProvider) {
    return NextResponse.json({ error: "Нужно поле requestedProvider: mock | openai" }, { status: 400 })
  }

  const adapterId = typeof body.adapterId === "string" ? body.adapterId.trim() : ""
  if (!adapterId) {
    return NextResponse.json({ error: "Нужно поле adapterId (как в предпросмотре)" }, { status: 400 })
  }

  const rowsUnknown = body.originalRows ?? body.rows
  const { rows: originalRows, warnings: validationWarnings } = coerceAiRowsFromUnknownArray(rowsUnknown)
  if (originalRows.length === 0) {
    return NextResponse.json(
      {
        error: "Нет валидных строк для импорта (пустой или некорректный массив originalRows/rows).",
        validationWarnings,
      },
      { status: 400 }
    )
  }
  if (originalRows.length > AI_IMPORT_MAX_ROWS) {
    return NextResponse.json(
      { error: `Слишком много строк (макс. ${AI_IMPORT_MAX_ROWS})` },
      { status: 400 }
    )
  }

  const stagedParsed = parseStagedRowsPayload(body.stagedRows, originalRows.length)
  if (stagedParsed === "invalid") {
    return NextResponse.json(
      { error: "stagedRows должен быть массивом той же длины, что и originalRows, с полями selected, category, serviceName, unit, priceOverride" },
      { status: 400 }
    )
  }

  const globalWarnings = Array.isArray(body.globalWarnings)
    ? body.globalWarnings.filter((x): x is string => typeof x === "string").map((s) => s.slice(0, 4000))
    : []

  const sourceName = typeof body.sourceName === "string" ? body.sourceName : ""
  const usedFallbackToMock = Boolean(body.usedFallbackToMock)
  const fallbackReason = typeof body.fallbackReason === "string" ? body.fallbackReason : undefined
  const allowLowConfidence = Boolean(body.allowLowConfidence)

  let result: AiImportCommitResult
  try {
    result = await executeAiPriceImportCommit(prisma, {
      userId: session.user.id,
      sourceName,
      requestedProvider,
      adapterId,
      usedFallbackToMock,
      fallbackReason,
      globalWarnings,
      originalRows,
      stagedRows: stagedParsed,
      mappingPolicy,
      allowLowConfidence,
      validationWarnings,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: `Ошибка сохранения: ${msg}` }, { status: 500 })
  }

  return NextResponse.json(result)
}
