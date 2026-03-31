/**
 * Транзакционный commit ИИ-импорта: снимок originalRows + audit staged, затем upsert каталога.
 */

import type { PrismaClient } from "@prisma/client"
import type { AiComplexPriceRow } from "./ai-price-import-contract"
import { extractSourceRowCodeFromSourceText, isInvalidCategoryNameForCatalog } from "./catalog-category-guards"
import {
  AI_IMPORT_LOW_CONFIDENCE_THRESHOLD,
  type AiCommitStagedRow,
  type AiImportCommitResult,
  type AiImportCommitSummary,
  type AiImportMappingPolicy,
  type AiImportSkipReason,
  resolveImportedAltPrice,
  resolveMappedPriceBase,
} from "./ai-import-mapping"

export type { AiCommitStagedRow, AiImportCommitResult, AiImportCommitSummary } from "./ai-import-mapping"
export {
  AI_IMPORT_LOW_CONFIDENCE_THRESHOLD,
  AI_IMPORT_MAPPING_POLICIES,
  AI_IMPORT_MAPPING_POLICY_LABELS,
  AI_IMPORT_MAX_ROWS,
  isAiImportMappingPolicy,
  resolveMappedPriceBase,
} from "./ai-import-mapping"

/** Запись аудита по строке (в committedStagedJson). */
export type AiCommitRowAudit = {
  index: number
  selected: boolean
  category: string
  serviceName: string
  unit: string
  priceOverride: number | null
  autoMappedPrice: number | null
  appliedToCatalog: boolean
  appliedPrice: number | null
  confidence: number
  warningCount: number
}

export type AiCommitParams = {
  userId: string
  sourceName: string
  requestedProvider: string
  adapterId: string
  usedFallbackToMock: boolean
  fallbackReason?: string
  globalWarnings: string[]
  originalRows: AiComplexPriceRow[]
  /**
   * Длина = originalRows. Если null/undefined — режим совместимости: все строки выбраны,
   * цена только из политики, действует allowLowConfidence.
   */
  stagedRows?: AiCommitStagedRow[] | null
  mappingPolicy: AiImportMappingPolicy
  allowLowConfidence: boolean
  validationWarnings?: string[]
}

function emptySummary(originalRowCount: number): AiImportCommitSummary {
  return {
    originalRowCount,
    userDeselectedCount: 0,
    selectedCount: 0,
    imported: 0,
    skippedMissingMappedPrice: 0,
    skippedValidation: 0,
    skippedLowConfidence: 0,
    skippedOther: 0,
  }
}

/**
 * Создаёт снимок (original + audit), затем upsert категорий/услуг для выбранных строк.
 */
export async function executeAiPriceImportCommit(
  prisma: PrismaClient,
  p: AiCommitParams
): Promise<AiImportCommitResult> {
  const validationWarnings = [...(p.validationWarnings ?? [])]
  const skipReasons: AiImportSkipReason[] = []
  const audit: AiCommitRowAudit[] = []

  const n = p.originalRows.length
  const summary = emptySummary(n)

  const stagingMode =
    Array.isArray(p.stagedRows) && p.stagedRows.length === n && n > 0

  const staged: AiCommitStagedRow[] = stagingMode
    ? p.stagedRows!
    : p.originalRows.map((r) => ({
        selected: true,
        category: r.category,
        serviceName: r.serviceName,
        unit: r.unit,
        priceOverride: null,
      }))

  const snapshotOnly = p.mappingPolicy === "preview_only"
  let imported = 0

  const pushSkip = (r: AiImportSkipReason) => {
    skipReasons.push(r)
    switch (r.kind) {
      case "missing_price":
        summary.skippedMissingMappedPrice += 1
        break
      case "validation":
        summary.skippedValidation += 1
        break
      case "low_confidence":
        summary.skippedLowConfidence += 1
        break
      default:
        summary.skippedOther += 1
    }
  }

  const snap = await prisma.$transaction(async (tx) => {
    for (let i = 0; i < n; i++) {
      const orig = p.originalRows[i]!
      const s = staged[i]!
      const index = i + 1
      const autoMappedPrice = resolveMappedPriceBase(orig, p.mappingPolicy)

      if (!s.selected) {
        summary.userDeselectedCount += 1
        audit.push({
          index,
          selected: false,
          category: s.category,
          serviceName: s.serviceName,
          unit: s.unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      summary.selectedCount += 1

      if (!stagingMode && !p.allowLowConfidence && orig.confidence < AI_IMPORT_LOW_CONFIDENCE_THRESHOLD) {
        pushSkip({
          index,
          serviceName: orig.serviceName,
          kind: "low_confidence",
          reason: `низкая уверенность (${(orig.confidence * 100).toFixed(0)}% < ${AI_IMPORT_LOW_CONFIDENCE_THRESHOLD * 100}%), включите «Разрешить низкую уверенность» или используйте новый UI с выбором строк`,
        })
        audit.push({
          index,
          selected: true,
          category: s.category,
          serviceName: s.serviceName,
          unit: s.unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      const catName = (s.category ?? "").trim() || "Без категории"
      const svcName = (s.serviceName ?? "").trim()
      const unit = (s.unit ?? "").trim() || "шт"
      const srcCode = extractSourceRowCodeFromSourceText(orig.sourceText)

      let resolved: number | null = null
      if (s.priceOverride != null && Number.isFinite(s.priceOverride)) {
        resolved = s.priceOverride
      } else {
        resolved = resolveMappedPriceBase(orig, p.mappingPolicy)
      }

      if (!svcName) {
        pushSkip({
          index,
          serviceName: "(пусто)",
          kind: "validation",
          reason: "пустое название услуги",
        })
        audit.push({
          index,
          selected: true,
          category: s.category,
          serviceName: s.serviceName,
          unit: s.unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      if (isInvalidCategoryNameForCatalog(catName, srcCode)) {
        pushSkip({
          index,
          serviceName: svcName,
          kind: "validation",
          reason:
            "категория недопустима для каталога (код строки, пусто или совпадает с кодом строки) — исправьте вручную",
        })
        audit.push({
          index,
          selected: true,
          category: s.category,
          serviceName: svcName,
          unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      if (resolved === null || !Number.isFinite(resolved)) {
        pushSkip({
          index,
          serviceName: svcName,
          kind: "missing_price",
          reason:
            p.mappingPolicy === "alt_to_priceBase"
              ? "нет цены: задайте вручную или заполните alt/market в исходной строке"
              : "нет цены для priceBase по политике (market/alt) — укажите сумму вручную",
        })
        audit.push({
          index,
          selected: true,
          category: s.category,
          serviceName: svcName,
          unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      if (resolved < 0) {
        pushSkip({
          index,
          serviceName: svcName,
          kind: "validation",
          reason: "отрицательная цена не допускается",
        })
        audit.push({
          index,
          selected: true,
          category: s.category,
          serviceName: svcName,
          unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: null,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      if (snapshotOnly) {
        audit.push({
          index,
          selected: true,
          category: catName,
          serviceName: svcName,
          unit,
          priceOverride: s.priceOverride,
          autoMappedPrice,
          appliedToCatalog: false,
          appliedPrice: resolved,
          confidence: orig.confidence,
          warningCount: orig.warnings.length,
        })
        continue
      }

      const cat = await tx.serviceCategory.upsert({
        where: { name: catName },
        create: { name: catName, order: 0, isActive: true },
        update: {},
      })

      const altStored = resolveImportedAltPrice(orig)

      await tx.service.upsert({
        where: {
          categoryId_name: {
            categoryId: cat.id,
            name: svcName,
          },
        },
        create: {
          categoryId: cat.id,
          name: svcName,
          unit,
          priceBase: resolved,
          altPrice: altStored,
          order: imported,
          isActive: true,
        },
        update: {
          unit,
          priceBase: resolved,
          altPrice: altStored,
        },
      })
      imported += 1

      audit.push({
        index,
        selected: true,
        category: catName,
        serviceName: svcName,
        unit,
        priceOverride: s.priceOverride,
        autoMappedPrice,
        appliedToCatalog: true,
        appliedPrice: resolved,
        confidence: orig.confidence,
        warningCount: orig.warnings.length,
      })
    }

    const created = await tx.aiPriceImportSnapshot.create({
      data: {
        sourceName: p.sourceName.slice(0, 300),
        requestedAdapter: p.requestedProvider.slice(0, 64),
        effectiveAdapter: p.adapterId.slice(0, 128),
        usedFallbackToMock: p.usedFallbackToMock,
        fallbackReason: p.fallbackReason ? p.fallbackReason.slice(0, 4000) : null,
        mappingPolicy: p.mappingPolicy,
        allowLowConfidence: p.allowLowConfidence,
        rowsJson: JSON.parse(JSON.stringify(p.originalRows)) as object[],
        committedStagedJson: JSON.parse(JSON.stringify(audit)) as object[],
        globalWarningsJson: p.globalWarnings.slice(0, 200).map((w) => w.slice(0, 2000)),
        importedCount: imported,
        skippedCount: skipReasons.length,
        skipReasonsJson: skipReasons as object[],
        createdByUserId: p.userId,
      },
    })

    return created
  })

  summary.imported = imported

  return {
    snapshotId: snap.id,
    mappingPolicy: p.mappingPolicy,
    imported,
    skipped: skipReasons.length,
    skipReasons,
    validationWarnings,
    snapshotOnly,
    summary,
  }
}
