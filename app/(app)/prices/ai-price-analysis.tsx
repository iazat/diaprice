"use client"

import { useCallback, useMemo, useState } from "react"
import { toast } from "sonner"
import { Bot, Download, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Switch } from "@/components/ui/switch"
import type { AiComplexPriceRow, AiPriceImportPreviewResponse } from "@/lib/ai-price-import-contract"
import {
  DEFAULT_AI_IMPORT_POLICY,
  AI_IMPORT_UI_STATUS_LABELS,
  deriveAiImportRowStatus,
  type AiImportUiRowStatus,
} from "@/lib/ai-import-row-status"
import { resolveMappedPriceBase, type AiImportCommitResult } from "@/lib/ai-import-mapping"
import { formatPrice } from "@/lib/price-data"
import { columnLettersUpTo } from "@/lib/sheet-column-letters"
import {
  isMappingPayloadActive,
  type SheetCategoryMode,
  type SheetStructureMappingPayload,
} from "@/lib/sheet-structure-mapping"
import { cn } from "@/lib/utils"

type Props = {
  /** Обновить каталог после успешного импорта */
  onCatalogReload: () => Promise<void>
}

type SheetSource = "link" | "official" | "alternative" | "both"

const SOURCE_BADGE: Record<NonNullable<AiComplexPriceRow["previewSourceLayer"]>, string> = {
  official: "Офиц.",
  alternative: "Альт.",
  merged: "Оба",
}

/** Режим сопоставления двух вкладок (после независимого разбора каждого листа). */
const DUAL_MERGE_LABELS: Record<NonNullable<AiComplexPriceRow["dualTabMergeStatus"]>, string> = {
  matched: "Совпало",
  official_only: "Только офиц.",
  alternative_only: "Только альт.",
  conflict: "Конфликт",
  needs_review: "Проверка",
}

const CATEGORY_MODE_LABELS: Record<SheetCategoryMode, string> = {
  column: "Только столбец категории",
  section_rows: "Заголовки секций (строки без цены)",
  inherit_previous: "Наследовать от последней секции",
}

type RawPreviewSheet = {
  role: string
  gid: string
  label: string
  grid: string[][]
  rowCount: number
  colCount: number
  suggestedMapping: SheetStructureMappingPayload
}

/** Таблица сырого листа: номера строк Excel + буквы колонок. */
function RawSheetGridTable({ label, grid }: { label: string; grid: string[][] }) {
  const maxCol = grid.length ? Math.max(...grid.map((r) => r.length)) : 0
  const letters = columnLettersUpTo(maxCol)
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-foreground">{label}</p>
      <div className="max-h-[280px] overflow-auto rounded-md border bg-background">
        <table className="w-full min-w-[480px] border-collapse text-[11px]">
          <thead className="sticky top-0 z-[1] bg-muted/90">
            <tr>
              <th className="border border-border px-1 py-0.5 text-left font-normal text-muted-foreground">#</th>
              {letters.map((L) => (
                <th key={L} className="border border-border px-1 py-0.5 text-center font-mono font-semibold">
                  {L}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, ri) => (
              <tr key={ri} className="hover:bg-muted/40">
                <td className="border border-border px-1 py-0.5 tabular-nums text-muted-foreground">{ri + 1}</td>
                {letters.map((L, ci) => (
                  <td key={L} className="max-w-[140px] border border-border px-1 py-0.5 align-top">
                    <div className="line-clamp-3 break-words" title={(row[ci] ?? "").slice(0, 500)}>
                      {(row[ci] ?? "").trim() || "—"}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Выбор колонки A… или авто. */
function ColumnMappingSelect({
  id,
  label,
  value,
  letters,
  onChange,
}: {
  id: string
  label: string
  value: string | undefined
  letters: string[]
  onChange: (v: string | undefined) => void
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <select
        id={id}
        className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-xs font-mono shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? e.target.value : undefined)}
      >
        <option value="">— авто</option>
        {letters.map((L) => (
          <option key={L} value={L}>
            {L}
          </option>
        ))}
      </select>
    </div>
  )
}

function statusBadgeVariant(s: AiImportUiRowStatus): "default" | "secondary" | "destructive" {
  if (s === "ok") return "default"
  if (s === "needs_review") return "secondary"
  return "destructive"
}

/** Экранирование ячейки для CSV. */
function csvEscapeCell(s: string): string {
  const t = s.replace(/"/g, '""')
  if (/[",\n\r]/.test(t)) return `"${t}"`
  return t
}

/** Скачивание CSV со строками, требующими внимания или с ошибкой разбора. */
function downloadProblemRowsCsv(
  preview: AiPriceImportPreviewResponse,
  statuses: AiImportUiRowStatus[],
  policy: typeof DEFAULT_AI_IMPORT_POLICY
) {
  const lines: string[] = [
    [
      "index",
      "category",
      "serviceName",
      "unit",
      "officialRub",
      "altRub",
      "mappedCatalogRub",
      "status",
      "confidencePct",
      "warnings",
    ].join(","),
  ]
  for (let i = 0; i < preview.rows.length; i++) {
    const st = statuses[i]!
    if (st === "ok") continue
    const row = preview.rows[i]!
    const mapped = resolveMappedPriceBase(row, policy)
    const priceStr = mapped != null && Number.isFinite(mapped) ? String(Math.round(mapped)) : ""
    const off = row.marketPrice != null && Number.isFinite(row.marketPrice) ? String(Math.round(row.marketPrice)) : ""
    const alt = row.altPrice != null && Number.isFinite(row.altPrice) ? String(Math.round(row.altPrice)) : ""
    lines.push(
      [
        String(i + 1),
        row.category,
        row.serviceName,
        row.unit,
        off,
        alt,
        priceStr,
        AI_IMPORT_UI_STATUS_LABELS[st],
        String(Math.round(row.confidence * 100)),
        row.warnings.join(" | "),
      ]
        .map((c) => csvEscapeCell(String(c)))
        .join(",")
    )
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `price-import-issues-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/** Обёртка текста: переносы и ограничение по высоте без вылезания за ячейку. */
function CellText({
  children,
  className,
  lineClamp = 4,
}: {
  children: string
  className?: string
  lineClamp?: number
}) {
  return (
    <div
      className={cn(
        "min-w-0 break-words text-left text-[13px] leading-snug",
        lineClamp === 2 && "line-clamp-2",
        lineClamp === 3 && "line-clamp-3",
        lineClamp === 4 && "line-clamp-4",
        lineClamp === 5 && "line-clamp-5",
        className
      )}
      title={children.length > 80 ? children : undefined}
    >
      {children || "—"}
    </div>
  )
}

/**
 * Упрощённый поток: ссылка на таблицу → анализ → таблица статусов → импорт только «OK».
 */
export function AiPriceAnalysisCard({ onCatalogReload }: Props) {
  const [sheetUrl, setSheetUrl] = useState("")
  const [sheetSource, setSheetSource] = useState<SheetSource>("link")
  const [gidOfficial, setGidOfficial] = useState("")
  const [gidAlternative, setGidAlternative] = useState("")
  const [tabsLoading, setTabsLoading] = useState(false)
  const [tabsHint, setTabsHint] = useState<string | null>(null)

  const [previewLoading, setPreviewLoading] = useState(false)
  const [rawPreview, setRawPreview] = useState<{ summary: string[]; sheets: RawPreviewSheet[] } | null>(null)
  const [structureMapping, setStructureMapping] = useState<SheetStructureMappingPayload>({})

  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<AiPriceImportPreviewResponse | null>(null)
  const [showProblemsOnly, setShowProblemsOnly] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitSummary, setCommitSummary] = useState<AiImportCommitResult | null>(null)

  const policy = DEFAULT_AI_IMPORT_POLICY

  const statuses = useMemo(() => {
    if (!preview?.rows.length) return [] as AiImportUiRowStatus[]
    return preview.rows.map((r) => deriveAiImportRowStatus(r, policy))
  }, [preview, policy])

  const counts = useMemo(() => {
    let ok = 0
    let review = 0
    let bad = 0
    for (const s of statuses) {
      if (s === "ok") ok += 1
      else if (s === "needs_review") review += 1
      else bad += 1
    }
    return { ok, review, bad, total: statuses.length }
  }, [statuses])

  const visibleIndices = useMemo(() => {
    if (!preview?.rows.length) return []
    const out: number[] = []
    for (let i = 0; i < preview.rows.length; i++) {
      const st = statuses[i]!
      if (showProblemsOnly && st === "ok") continue
      out.push(i)
    }
    return out
  }, [preview, statuses, showProblemsOnly])

  const maxPreviewCols = useMemo(() => {
    if (!rawPreview?.sheets.length) return 26
    return Math.max(1, ...rawPreview.sheets.map((s) => s.colCount))
  }, [rawPreview])

  const columnLetterOptions = useMemo(() => columnLettersUpTo(Math.min(maxPreviewCols + 5, 78)), [maxPreviewCols])

  const loadRawPreview = useCallback(async () => {
    const url = sheetUrl.trim()
    if (!url) {
      toast.error("Сначала вставьте ссылку на таблицу")
      return
    }
    setPreviewLoading(true)
    try {
      const res = await fetch("/api/services/import/sheet-raw-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetUrl: url,
          sheetSource,
          ...(gidOfficial.trim() ? { gidOfficial: gidOfficial.trim() } : {}),
          ...(gidAlternative.trim() ? { gidAlternative: gidAlternative.trim() } : {}),
        }),
      })
      const data = (await res.json()) as {
        summary?: string[]
        sheets?: RawPreviewSheet[]
        error?: string
      }
      if (!res.ok) {
        toast.error(data.error ?? "Не удалось загрузить предпросмотр")
        return
      }
      if (!data.sheets?.length) {
        toast.error("Пустой предпросмотр")
        return
      }
      setRawPreview({ summary: data.summary ?? [], sheets: data.sheets })
      const sugg = data.sheets[0]?.suggestedMapping ?? {}
      setStructureMapping({ ...sugg })
      toast.success("Предпросмотр загружен — проверьте сопоставление колонок")
    } finally {
      setPreviewLoading(false)
    }
  }, [sheetUrl, sheetSource, gidOfficial, gidAlternative])

  const applySuggestedMapping = useCallback(() => {
    const sugg = rawPreview?.sheets[0]?.suggestedMapping
    if (sugg) setStructureMapping({ ...sugg })
  }, [rawPreview])

  const loadTabs = useCallback(async () => {
    const url = sheetUrl.trim()
    if (!url) {
      toast.error("Сначала вставьте ссылку на таблицу")
      return
    }
    setTabsLoading(true)
    setTabsHint(null)
    try {
      const res = await fetch(`/api/services/import/sheet-tabs?sheetUrl=${encodeURIComponent(url)}`)
      const data = (await res.json()) as { tabs?: { gid: string; name: string }[]; error?: string }
      if (!res.ok) {
        setTabsHint(data.error ?? "Не удалось загрузить вкладки")
        return
      }
      const n = data.tabs?.length ?? 0
      setTabsHint(n ? `Найдено вкладок: ${n}` : "Вкладки не найдены — укажите gid вручную")
    } finally {
      setTabsLoading(false)
    }
  }, [sheetUrl])

  const runAnalyze = useCallback(async () => {
    const url = sheetUrl.trim()
    if (!url) {
      toast.error("Вставьте ссылку на Google Таблицы")
      return
    }
    if (!rawPreview) {
      toast.info("Совет: сначала загрузите предпросмотр и настройте колонки — так точнее разбор.")
    }
    setLoading(true)
    setPreview(null)
    setCommitSummary(null)
    setShowProblemsOnly(false)
    try {
      const body: Record<string, unknown> = {
        sheetUrl: url,
        sheetSource,
        ...(gidOfficial.trim() ? { gidOfficial: gidOfficial.trim() } : {}),
        ...(gidAlternative.trim() ? { gidAlternative: gidAlternative.trim() } : {}),
        fileName: "sheet.csv",
      }
      if (isMappingPayloadActive(structureMapping)) {
        body.mapping = structureMapping
      }

      const res = await fetch("/api/services/import/ai-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = (await res.json()) as AiPriceImportPreviewResponse & { error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "Ошибка анализа")
        return
      }
      setPreview(data)
      toast.success(`Разобрано строк: ${data.rows.length} (в каталог ещё не записано)`)
    } finally {
      setLoading(false)
    }
  }, [sheetUrl, sheetSource, gidOfficial, gidAlternative, rawPreview, structureMapping])

  const runImportSafeRows = useCallback(async () => {
    if (!preview?.rows.length || statuses.length !== preview.rows.length) {
      toast.error("Сначала выполните анализ")
      return
    }
    const okCount = statuses.filter((s) => s === "ok").length
    if (okCount === 0) {
      toast.error("Нет строк со статусом OK — исправьте источник или разберите проблемные позиции вручную")
      return
    }
    setCommitting(true)
    try {
      const stagedRows = preview.rows.map((row, i) => ({
        selected: statuses[i] === "ok",
        category: row.category,
        serviceName: row.serviceName,
        unit: row.unit,
        priceOverride: null as number | null,
      }))
      const sourceLabel = sheetUrl.trim()
      const res = await fetch("/api/services/import/ai-commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceName: sourceLabel.slice(0, 300),
          requestedProvider: preview.requestedProvider,
          adapterId: preview.adapterId,
          usedFallbackToMock: preview.usedFallbackToMock,
          fallbackReason: preview.fallbackReason,
          globalWarnings: preview.globalWarnings,
          originalRows: preview.rows,
          stagedRows,
          mappingPolicy: policy,
          allowLowConfidence: false,
        }),
      })
      const data = (await res.json()) as AiImportCommitResult & { error?: string; validationWarnings?: string[] }
      if (!res.ok) {
        toast.error(data.error ?? "Ошибка импорта")
        return
      }
      setCommitSummary(data)
      if (data.snapshotOnly) {
        toast.success(`Снимок сохранён в истории (${data.snapshotId.slice(0, 8)}…)`)
      } else {
        toast.success(`Импортировано в каталог: ${data.imported} услуг (остальные строки — в отчёте)`)
      }
      await onCatalogReload()
    } finally {
      setCommitting(false)
    }
  }, [onCatalogReload, policy, preview, sheetUrl, statuses])

  const anyAlt = preview?.rows.some((r) => r.altPrice != null)
  const anyDualMerge = preview?.rows.some((r) => r.dualTabMergeStatus != null)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bot className="h-4 w-4" />
          Анализ прайса из Google Таблиц
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Прайс DIA хранится в Google Таблицах: вставьте ссылку → анализ → предпросмотр. В каталог по умолчанию
          попадают только строки OK; снимок и аудит сохраняются автоматически.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="ai-sheet-url">Ссылка на Google Sheets</Label>
          <Input
            id="ai-sheet-url"
            placeholder="https://docs.google.com/spreadsheets/d/..."
            value={sheetUrl}
            onChange={(e) => {
              setSheetUrl(e.target.value)
              setRawPreview(null)
            }}
          />
          <p className="text-xs text-muted-foreground">
            Таблица должна быть открыта для просмотра по ссылке. Режим «Обе вкладки»: каждый лист разбирается
            отдельно, затем строки сопоставляются по категории и названию (альтернативная цена не выводится из
            официальной).
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ai-sheet-mode">Источник данных</Label>
            <select
              id="ai-sheet-mode"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              value={sheetSource}
              onChange={(e) => {
                setSheetSource(e.target.value as SheetSource)
                setRawPreview(null)
              }}
            >
              <option value="link">Вкладка из ссылки (gid в URL или первая)</option>
              <option value="official">Официальный прайс (авто по имени вкладки)</option>
              <option value="alternative">Альтернативный прайс (авто по имени)</option>
              <option value="both">Обе вкладки (офиц. + альт. в предпросмотре)</option>
            </select>
          </div>
          <div className="flex flex-col justify-end gap-2 sm:flex-row sm:items-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={tabsLoading || !sheetUrl.trim()}
              onClick={() => void loadTabs()}
            >
              <RefreshCw className={cn("mr-2 h-3.5 w-3.5", tabsLoading && "animate-spin")} />
              Проверить вкладки
            </Button>
          </div>
        </div>

        {(sheetSource === "both" || sheetSource === "official" || sheetSource === "alternative") && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="gid-off" className="text-xs">
                Gid официального листа (необязательно)
              </Label>
              <Input
                id="gid-off"
                className="font-mono text-xs"
                placeholder="например 1234567890"
                value={gidOfficial}
                onChange={(e) => {
                  setGidOfficial(e.target.value)
                  setRawPreview(null)
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="gid-alt" className="text-xs">
                Gid альтернативного листа (необязательно)
              </Label>
              <Input
                id="gid-alt"
                className="font-mono text-xs"
                placeholder="например 9876543210"
                value={gidAlternative}
                onChange={(e) => {
                  setGidAlternative(e.target.value)
                  setRawPreview(null)
                }}
              />
            </div>
          </div>
        )}
        {tabsHint ? <p className="text-xs text-muted-foreground">{tabsHint}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={previewLoading || !sheetUrl.trim()}
            onClick={() => void loadRawPreview()}
          >
            {previewLoading ? "Загрузка…" : "Загрузить предпросмотр листа"}
          </Button>
          {rawPreview ? (
            <Button type="button" variant="ghost" size="sm" onClick={applySuggestedMapping}>
              Сбросить к авто-подсказке
            </Button>
          ) : null}
        </div>

        {rawPreview ? (
          <div className="space-y-3 rounded-md border border-border/80 bg-muted/20 p-3">
            <p className="text-xs font-medium text-foreground">Шаг 2–3: сырой лист и сопоставление колонок</p>
            {rawPreview.summary.length > 0 ? (
              <ul className="list-inside list-disc text-[11px] text-muted-foreground">
                {rawPreview.summary.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : null}
            <div className="space-y-4">
              {rawPreview.sheets.map((s) => (
                <RawSheetGridTable key={`${s.role}-${s.gid}`} label={s.label} grid={s.grid} />
              ))}
            </div>

            <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-3">
              <ColumnMappingSelect
                id="map-cat"
                label="Категория"
                letters={columnLetterOptions}
                value={structureMapping.categoryColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, categoryColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-name"
                label="Название услуги"
                letters={columnLetterOptions}
                value={structureMapping.serviceNameColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, serviceNameColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-desc"
                label="Описание"
                letters={columnLetterOptions}
                onChange={(v) => setStructureMapping((m) => ({ ...m, descriptionColumn: v }))}
                value={structureMapping.descriptionColumn ?? undefined}
              />
              <ColumnMappingSelect
                id="map-unit"
                label="Ед. изм."
                letters={columnLetterOptions}
                value={structureMapping.unitColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, unitColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-qty"
                label="Кол-во единиц (D)"
                letters={columnLetterOptions}
                value={structureMapping.qtyColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, qtyColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-unit-price"
                label="Цена за единицу (E)"
                letters={columnLetterOptions}
                value={structureMapping.unitPriceColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, unitPriceColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-off"
                label="Официальная цена (F)"
                letters={columnLetterOptions}
                value={structureMapping.officialPriceColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, officialPriceColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-alt"
                label="Альтернативная цена (G)"
                letters={columnLetterOptions}
                value={structureMapping.alternativePriceColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, alternativePriceColumn: v }))}
              />
              <ColumnMappingSelect
                id="map-hrs"
                label="Часы (старый формат)"
                letters={columnLetterOptions}
                value={structureMapping.hoursColumn ?? undefined}
                onChange={(v) => setStructureMapping((m) => ({ ...m, hoursColumn: v }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="data-start" className="text-xs">
                  Первая строка данных (Excel, 1 = первая строка листа)
                </Label>
                <Input
                  id="data-start"
                  className="h-8 font-mono text-xs tabular-nums"
                  type="number"
                  min={1}
                  placeholder="например 2"
                  value={structureMapping.dataStartRow ?? ""}
                  onChange={(e) => {
                    const t = e.target.value
                    setStructureMapping((m) => ({
                      ...m,
                      dataStartRow: t === "" ? undefined : Math.max(1, Number.parseInt(t, 10) || 1),
                    }))
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-mode" className="text-xs">
                  Как читать категории
                </Label>
                <select
                  id="cat-mode"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  value={structureMapping.categoryMode ?? "inherit_previous"}
                  onChange={(e) =>
                    setStructureMapping((m) => ({
                      ...m,
                      categoryMode: e.target.value as SheetCategoryMode,
                    }))
                  }
                >
                  {(Object.keys(CATEGORY_MODE_LABELS) as SheetCategoryMode[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_MODE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Основной формат DIA: A–G (категория в каждой строке). Официальная и альтернативная цены — только из F и
              G; колонки D и E не умножать для получения цены. «— авто» — эвристика по заголовку.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            После выбора источника нажмите «Загрузить предпросмотр листа», затем укажите колонки и запустите анализ.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={loading} onClick={() => void runAnalyze()}>
            {loading ? "Анализ…" : "Проанализировать прайс"}
          </Button>
        </div>

        {preview ? (
          <div className="space-y-3">
            {preview.sheetAnalysisSummary && preview.sheetAnalysisSummary.length > 0 ? (
              <div className="rounded-md border border-border/80 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Источник анализа</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {preview.sheetAnalysisSummary.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {preview.structuralPreparseUsed ? (
                  <p className="mt-2 text-[11px]">Структурный преданализ таблицы использован для строк (категории и
                    колонки цен).</p>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">Всего: {counts.total}</span>
                <Badge variant="outline" className="tabular-nums">
                  OK: {counts.ok}
                </Badge>
                <Badge variant="secondary" className="tabular-nums">
                  Проверка: {counts.review}
                </Badge>
                <Badge variant="outline" className="tabular-nums">
                  Ошибка разбора: {counts.bad}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="ai-problems-only"
                  checked={showProblemsOnly}
                  onCheckedChange={(v) => setShowProblemsOnly(v === true)}
                />
                <Label htmlFor="ai-problems-only" className="text-sm font-normal">
                  Показать проблемные строки
                </Label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border">
              <Table className="w-full min-w-[1040px] table-fixed border-collapse text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[13%] min-w-0 bg-muted/40 font-semibold">Категория</TableHead>
                    <TableHead className="w-[26%] min-w-0 bg-muted/40 font-semibold">Услуга</TableHead>
                    <TableHead className="w-[7%] min-w-0 bg-muted/40">Ед.</TableHead>
                    <TableHead className="w-[10%] min-w-0 bg-muted/40 text-right tabular-nums">Офиц.</TableHead>
                    <TableHead className="w-[10%] min-w-0 bg-muted/40 text-right tabular-nums">Альт.</TableHead>
                    <TableHead className="w-[10%] min-w-0 bg-muted/40 text-right tabular-nums">В каталог</TableHead>
                    {anyDualMerge ? (
                      <TableHead className="w-[10%] min-w-0 bg-muted/40">Два листа</TableHead>
                    ) : null}
                    <TableHead className="w-[11%] min-w-0 bg-muted/40">Статус</TableHead>
                    <TableHead className="w-[8%] min-w-0 bg-muted/40">Слой</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleIndices.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={anyDualMerge ? 9 : 8} className="py-8 text-center text-sm text-muted-foreground">
                        Нет строк для отображения
                      </TableCell>
                    </TableRow>
                  ) : (
                    visibleIndices.map((idx) => {
                      const row = preview.rows[idx]!
                      const st = statuses[idx]!
                      const mapped = resolveMappedPriceBase(row, policy)
                      const layer = row.previewSourceLayer
                      return (
                        <TableRow key={idx} className={cn(st !== "ok" && "bg-muted/30")}>
                          <TableCell className="min-w-0 max-w-[1px] align-top text-muted-foreground">
                            <CellText lineClamp={3}>{row.category || "—"}</CellText>
                          </TableCell>
                          <TableCell className="min-w-0 max-w-[1px] align-top font-medium">
                            <CellText lineClamp={4}>{row.serviceName || "—"}</CellText>
                          </TableCell>
                          <TableCell className="min-w-0 align-top text-muted-foreground">
                            <CellText lineClamp={2}>{row.unit || "—"}</CellText>
                          </TableCell>
                          <TableCell className="min-w-0 align-top text-right tabular-nums text-[13px]">
                            {row.marketPrice != null && Number.isFinite(row.marketPrice)
                              ? formatPrice(row.marketPrice)
                              : "—"}
                          </TableCell>
                          <TableCell className="min-w-0 align-top text-right tabular-nums text-[13px]">
                            {row.altPrice != null && Number.isFinite(row.altPrice) ? formatPrice(row.altPrice) : "—"}
                          </TableCell>
                          <TableCell className="min-w-0 align-top text-right tabular-nums text-[13px] font-medium">
                            {mapped != null && Number.isFinite(mapped) ? formatPrice(mapped) : "—"}
                          </TableCell>
                          {anyDualMerge ? (
                            <TableCell className="min-w-0 align-top">
                              {row.dualTabMergeStatus ? (
                                <Badge variant="outline" className="whitespace-normal text-left text-[10px] leading-tight">
                                  {DUAL_MERGE_LABELS[row.dualTabMergeStatus]}
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          ) : null}
                          <TableCell className="min-w-0 align-top">
                            <Badge variant={statusBadgeVariant(st)} className="whitespace-normal text-left text-[11px] leading-tight">
                              {AI_IMPORT_UI_STATUS_LABELS[st]}
                            </Badge>
                          </TableCell>
                          <TableCell className="min-w-0 align-top">
                            {layer ? (
                              <Badge variant="outline" className="text-[10px]">
                                {SOURCE_BADGE[layer]}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
            {anyAlt ? (
              <p className="text-[11px] text-muted-foreground">
                «В каталог» — цена по политике импорта (часто из официальной колонки); «Альт.» — отдельный источник
                с альтернативного листа, не пересчёт от официальной.
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={committing || counts.ok === 0} onClick={() => void runImportSafeRows()}>
                {committing ? "Импорт…" : "Импортировать корректные строки"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!preview.rows.some((_, i) => statuses[i] !== "ok")}
                onClick={() => downloadProblemRowsCsv(preview, statuses, policy)}
              >
                <Download className="mr-2 h-4 w-4" />
                Скачать проблемные строки (CSV)
              </Button>
            </div>

            <Accordion type="single" collapsible className="rounded-md border bg-muted/20">
              <AccordionItem value="debug" className="border-0">
                <AccordionTrigger className="px-3 py-2 text-xs font-medium">
                  Технические детали (отладка)
                </AccordionTrigger>
                <AccordionContent className="px-3 pb-3">
                  <div className="space-y-2 text-xs text-muted-foreground">
                    <p>
                      Провайдер: {preview.requestedProvider} · адаптер:{" "}
                      <span className="font-mono">{preview.adapterId}</span>
                      {preview.usedFallbackToMock ? (
                        <Badge variant="outline" className="ml-2">
                          откат на эвристику
                        </Badge>
                      ) : null}
                    </p>
                    {preview.fallbackReason ? <p className="font-mono text-[11px]">{preview.fallbackReason}</p> : null}
                    <p className="text-[11px]">
                      Импорт в каталог: официальная → priceBase, альтернативная из разбора → altPrice; строки без OK не
                      импортируются по умолчанию.
                    </p>
                    {preview.globalWarnings.length > 0 ? (
                      <ul className="list-inside list-disc">
                        {preview.globalWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>Глобальных предупреждений нет.</p>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            {commitSummary ? (
              <div className="rounded-md border border-green-600/30 bg-green-600/10 px-3 py-2 text-sm">
                <p className="font-medium text-green-950 dark:text-green-100">Последний импорт</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Снимок: <span className="font-mono">{commitSummary.snapshotId}</span>
                  {commitSummary.snapshotOnly ? " · только снимок" : null}
                </p>
                {commitSummary.summary ? (
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Записано услуг: {commitSummary.summary.imported} · пропусков среди выбранных:{" "}
                    {commitSummary.skipped}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
