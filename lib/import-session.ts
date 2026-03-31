import type { PrismaClient } from "@prisma/client"
import { executeAiPriceImportCommit } from "@/lib/ai-import-commit"
import type { AiComplexPriceRow } from "@/lib/ai-price-import-contract"
import { fetchPublicGoogleDocText, parseGoogleDocToDraftRows } from "@/lib/google-doc-import"

type ImportAction = "import_new" | "update_existing" | "skip"

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, "")
}

function isLikelyDuplicate(a: string, b: string): boolean {
  const na = normalizeName(a)
  const nb = normalizeName(b)
  if (!na || !nb) return false
  if (na === nb) return true
  return na.length > 6 && (na.includes(nb) || nb.includes(na))
}

/** Создаёт draft-сессию импорта Google Docs (owner-only проверяется на route уровне). */
export async function createGoogleDocImportSession(prisma: PrismaClient, params: { userId: string; docUrl: string }) {
  const loaded = await fetchPublicGoogleDocText(params.docUrl)
  if (!loaded.ok) {
    return { ok: false as const, error: loaded.error, status: loaded.status }
  }

  const parsed = parseGoogleDocToDraftRows(loaded.text)
  if (parsed.length === 0) {
    return { ok: false as const, error: "Не удалось извлечь строки услуг из документа", status: 400 }
  }

  const existing = await prisma.service.findMany({
    select: { id: true, name: true, category: { select: { name: true } } },
  })

  const created = await prisma.$transaction(async (tx) => {
    const session = await tx.importSession.create({
      data: {
        sourceType: "google_doc",
        sourceUrl: params.docUrl,
        sourceTitle: `Google Doc ${loaded.docId.slice(0, 8)}`,
        rawText: loaded.text.slice(0, 300_000),
        status: "draft",
        parserVersion: "google-doc-v1",
        summaryJson: {
          total: parsed.length,
          needsReview: parsed.filter((r) => r.needsReview).length,
        },
        createdByUserId: params.userId,
      },
    })

    for (let i = 0; i < parsed.length; i++) {
      const row = parsed[i]!
      const dup = existing.find((s) => isLikelyDuplicate(s.name, row.serviceName))
      const needsReview = row.needsReview || Boolean(dup)
      const reviewReason = dup
        ? [row.reviewReason, "possible duplicate existing service"].filter(Boolean).join("; ")
        : row.reviewReason

      await tx.importSessionItem.create({
        data: {
          sessionId: session.id,
          orderIndex: i,
          sourceText: row.sourceText,
          parsedJson: row,
          categoryName: row.categoryName || "Без категории",
          serviceName: row.serviceName,
          description: row.description,
          unit: row.unit || "шт",
          price: row.price,
          serviceType: row.serviceType,
          status: row.status,
          comment: row.comment,
          confidence: row.confidence,
          needsReview,
          reviewReason,
          duplicateServiceId: dup?.id,
          duplicateServiceName: dup?.name,
          approved: !needsReview,
          skipped: false,
          chosenAction: "import_new",
        },
      })
    }

    return session
  })

  return { ok: true as const, sessionId: created.id }
}

/** Детали draft-сессии для review UI. */
export async function getImportSession(prisma: PrismaClient, sessionId: string, userId: string) {
  return prisma.importSession.findFirst({
    where: { id: sessionId, createdByUserId: userId },
    include: {
      items: {
        orderBy: { orderIndex: "asc" },
      },
    },
  })
}

/** Обновляет одну строку сессии. */
export async function updateImportSessionItem(
  prisma: PrismaClient,
  params: {
    sessionId: string
    itemId: string
    userId: string
    patch: Partial<{
      categoryName: string
      serviceName: string
      description: string | null
      unit: string
      price: number | null
      serviceType: string
      status: string
      comment: string | null
      approved: boolean
      skipped: boolean
      chosenAction: ImportAction
      chosenExistingServiceId: number | null
    }>
  }
) {
  const session = await prisma.importSession.findFirst({
    where: { id: params.sessionId, createdByUserId: params.userId },
    select: { id: true, status: true },
  })
  if (!session) return { ok: false as const, error: "Сессия не найдена", status: 404 }
  if (session.status !== "draft") return { ok: false as const, error: "Сессия уже финализирована", status: 400 }

  const existing = await prisma.importSessionItem.findFirst({
    where: { id: params.itemId, sessionId: params.sessionId },
  })
  if (!existing) return { ok: false as const, error: "Строка не найдена", status: 404 }

  const next = {
    categoryName: params.patch.categoryName ?? existing.categoryName,
    serviceName: params.patch.serviceName ?? existing.serviceName,
    unit: params.patch.unit ?? existing.unit,
    price: params.patch.price === undefined ? existing.price : params.patch.price,
    approved: params.patch.approved ?? existing.approved,
    skipped: params.patch.skipped ?? existing.skipped,
  }

  const reviewReasons: string[] = []
  if (!next.serviceName.trim()) reviewReasons.push("serviceName is missing")
  if (!next.categoryName.trim()) reviewReasons.push("category is missing")
  if (!next.unit.trim()) reviewReasons.push("unit is missing")
  if (next.price == null) reviewReasons.push("price is missing")
  if (next.price === 0) reviewReasons.push("price equals 0")
  const needsReview = reviewReasons.length > 0

  const updated = await prisma.importSessionItem.update({
    where: { id: params.itemId },
    data: {
      categoryName: next.categoryName,
      serviceName: next.serviceName,
      description: params.patch.description === undefined ? existing.description : params.patch.description,
      unit: next.unit,
      price: next.price,
      serviceType: params.patch.serviceType ?? existing.serviceType,
      status: params.patch.status ?? existing.status,
      comment: params.patch.comment === undefined ? existing.comment : params.patch.comment,
      approved: next.approved,
      skipped: next.skipped,
      chosenAction: params.patch.chosenAction ?? (existing.chosenAction as ImportAction),
      chosenExistingServiceId:
        params.patch.chosenExistingServiceId === undefined
          ? existing.chosenExistingServiceId
          : params.patch.chosenExistingServiceId,
      needsReview,
      reviewReason: reviewReasons.length ? reviewReasons.join("; ") : null,
    },
  })
  return { ok: true as const, item: updated }
}

/** Финализирует draft-сессию: импортирует только approved+valid, через ai-commit для аудита/истории. */
export async function finalizeImportSession(
  prisma: PrismaClient,
  params: { sessionId: string; userId: string; sourceName?: string }
) {
  const session = await prisma.importSession.findFirst({
    where: { id: params.sessionId, createdByUserId: params.userId },
    include: { items: { orderBy: { orderIndex: "asc" } } },
  })
  if (!session) return { ok: false as const, error: "Сессия не найдена", status: 404 }
  if (session.status !== "draft") return { ok: false as const, error: "Сессия уже финализирована", status: 400 }

  const existingById = await prisma.service.findMany({
    select: { id: true, name: true, unit: true, category: { select: { name: true } } },
  })
  const serviceMap = new Map(existingById.map((s) => [s.id, s]))

  const originalRows: AiComplexPriceRow[] = session.items.map((it) => ({
    category: it.categoryName || "Без категории",
    serviceName: it.serviceName,
    description: it.description,
    unit: it.unit || "шт",
    marketPrice: it.price ?? null,
    altPrice: null,
    pricingModel: "fixed",
    hours: null,
    costPerHour: null,
    costTotal: null,
    marginPercent: null,
    vatIncluded: null,
    vatPercent: null,
    sourceText: it.sourceText,
    confidence: Math.max(0, Math.min(1, it.confidence)),
    warnings: it.reviewReason ? [it.reviewReason] : [],
  }))

  const stagedRows = session.items.map((it) => {
    const valid =
      Boolean(it.approved) &&
      !Boolean(it.skipped) &&
      it.serviceName.trim() !== "" &&
      it.categoryName.trim() !== "" &&
      it.unit.trim() !== "" &&
      it.price != null &&
      Number.isFinite(it.price) &&
      it.price > 0
    const action = (it.chosenAction as ImportAction) || "import_new"
    if (action === "skip") {
      return {
        selected: false,
        category: it.categoryName,
        serviceName: it.serviceName,
        unit: it.unit,
        priceOverride: it.price,
      }
    }
    if (action === "update_existing" && it.chosenExistingServiceId) {
      const target = serviceMap.get(it.chosenExistingServiceId)
      if (target) {
        return {
          selected: valid,
          category: target.category.name,
          serviceName: target.name,
          unit: it.unit || target.unit,
          priceOverride: it.price,
        }
      }
    }
    return {
      selected: valid,
      category: it.categoryName,
      serviceName: it.serviceName,
      unit: it.unit,
      priceOverride: it.price,
    }
  })

  const result = await executeAiPriceImportCommit(prisma, {
    userId: params.userId,
    sourceName: params.sourceName ?? `Google Docs: ${session.sourceUrl}`,
    requestedProvider: "mock",
    adapterId: "google-doc-parser-v1",
    usedFallbackToMock: false,
    fallbackReason: undefined,
    globalWarnings: [`ImportSession ${session.id}`],
    originalRows,
    stagedRows,
    mappingPolicy: "market_to_priceBase",
    allowLowConfidence: false,
    validationWarnings: [],
  })

  const approvedCount = session.items.filter((i) => i.approved && !i.skipped).length
  await prisma.importSession.update({
    where: { id: session.id },
    data: {
      status: "finalized",
      finalizedAt: new Date(),
      summaryJson: {
        total: session.items.length,
        approved: approvedCount,
        imported: result.imported,
        skipped: result.skipped,
        snapshotId: result.snapshotId,
      },
    },
  })

  return { ok: true as const, result }
}
