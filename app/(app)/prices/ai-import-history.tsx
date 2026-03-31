"use client"

import { useEffect, useState } from "react"
import { History } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { AI_IMPORT_MAPPING_POLICIES } from "@/lib/ai-import-mapping"
import { formatPrice } from "@/lib/price-data"

/** Элемент списка снимков (GET /api/services/import/ai-snapshots). */
export type AiSnapshotListItem = {
  id: string
  createdAt: string
  sourceName: string
  requestedAdapter: string
  effectiveAdapter: string
  usedFallbackToMock: boolean
  mappingPolicy: string
  importedCount: number
  skippedCount: number
  createdByUserId: string
  createdBy: { id: string; name: string; login: string }
}

type AiSnapshotDetail = {
  id: string
  createdAt: string
  sourceName: string
  requestedAdapter: string
  effectiveAdapter: string
  usedFallbackToMock: boolean
  fallbackReason: string | null
  mappingPolicy: string
  allowLowConfidence: boolean
  importedCount: number
  skippedCount: number
  createdBy: { id: string; name: string; login: string }
  globalWarnings: string[]
  skipReasons: unknown[]
  rowsJson: unknown
  committedStagedJson: unknown
}

function isRecordArray(x: unknown): x is Record<string, unknown>[] {
  return Array.isArray(x) && x.length > 0 && x.every((i) => i != null && typeof i === "object" && !Array.isArray(i))
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    })
  } catch {
    return iso
  }
}

/**
 * История ИИ-импорта: список снимков и просмотр деталей (только для страницы прайса / owner).
 */
export function AiImportHistoryPanel() {
  const [snapshots, setSnapshots] = useState<AiSnapshotListItem[]>([])
  const [listLoading, setListLoading] = useState(true)
  const [filRequested, setFilRequested] = useState<"" | "mock" | "openai">("")
  const [filFallback, setFilFallback] = useState<"" | "true" | "false">("")
  const [filPolicy, setFilPolicy] = useState("")
  const [filEffective, setFilEffective] = useState("")

  const [detailOpen, setDetailOpen] = useState(false)
  const [detail, setDetail] = useState<AiSnapshotDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  async function fetchSnapshotList() {
    setListLoading(true)
    try {
      const q = new URLSearchParams()
      q.set("limit", "150")
      if (filRequested) q.set("requestedProvider", filRequested)
      if (filFallback === "true") q.set("fallback", "true")
      if (filFallback === "false") q.set("fallback", "false")
      if (filPolicy) q.set("mappingPolicy", filPolicy)
      if (filEffective.trim()) q.set("effectiveContains", filEffective.trim())

      const res = await fetch(`/api/services/import/ai-snapshots?${q.toString()}`)
      const data = (await res.json()) as { snapshots?: AiSnapshotListItem[]; error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "Не удалось загрузить историю")
        return
      }
      setSnapshots(data.snapshots ?? [])
    } finally {
      setListLoading(false)
    }
  }

  useEffect(() => {
    void fetchSnapshotList()
    // Только первичная загрузка; фильтры — по кнопке «Обновить».
    // eslint-disable-next-line react-hooks/exhaustive-deps -- намеренно
  }, [])

  async function openDetail(id: string) {
    setDetailOpen(true)
    setDetail(null)
    setDetailLoading(true)
    try {
      const res = await fetch(`/api/services/import/ai-snapshots/${id}`)
      const data = (await res.json()) as { snapshot?: AiSnapshotDetail; error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "Ошибка загрузки")
        setDetailOpen(false)
        return
      }
      setDetail(data.snapshot ?? null)
    } finally {
      setDetailLoading(false)
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" />
            История ИИ-импорта
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Снимки commit: метаданные, предупреждения и исходные строки (только просмотр).
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/20 p-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="space-y-1">
              <Label className="text-xs">Запрошенный адаптер</Label>
              <select
                className="flex h-9 w-full min-w-[140px] rounded-md border border-input bg-background px-2 text-sm"
                value={filRequested}
                onChange={(e) => setFilRequested(e.target.value as "" | "mock" | "openai")}
              >
                <option value="">Все</option>
                <option value="openai">openai</option>
                <option value="mock">mock</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Откат на mock</Label>
              <select
                className="flex h-9 w-full min-w-[120px] rounded-md border border-input bg-background px-2 text-sm"
                value={filFallback}
                onChange={(e) => setFilFallback(e.target.value as "" | "true" | "false")}
              >
                <option value="">Все</option>
                <option value="true">Да</option>
                <option value="false">Нет</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Политика маппинга</Label>
              <select
                className="flex h-9 min-w-[200px] rounded-md border border-input bg-background px-2 text-sm"
                value={filPolicy}
                onChange={(e) => setFilPolicy(e.target.value)}
              >
                <option value="">Все</option>
                {AI_IMPORT_MAPPING_POLICIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[160px] flex-1 space-y-1">
              <Label className="text-xs">Фактический адаптер (подстрока)</Label>
              <Input
                className="h-9 text-sm"
                placeholder="openai:…"
                value={filEffective}
                onChange={(e) => setFilEffective(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void fetchSnapshotList()}
              disabled={listLoading}
            >
              {listLoading ? "Загрузка…" : "Обновить"}
            </Button>
          </div>

          {listLoading && snapshots.length === 0 ? (
            <p className="text-sm text-muted-foreground">Загрузка…</p>
          ) : snapshots.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет снимков по фильтру</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Дата</TableHead>
                    <TableHead>Источник</TableHead>
                    <TableHead>Запрошено</TableHead>
                    <TableHead>Фактически</TableHead>
                    <TableHead>Откат</TableHead>
                    <TableHead>Политика</TableHead>
                    <TableHead className="text-right">Имп.</TableHead>
                    <TableHead className="text-right">Проп.</TableHead>
                    <TableHead>Кто</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshots.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="whitespace-nowrap text-xs">{fmtDate(s.createdAt)}</TableCell>
                      <TableCell className="max-w-[140px] truncate text-xs" title={s.sourceName || "—"}>
                        {s.sourceName || "—"}
                      </TableCell>
                      <TableCell className="text-xs">{s.requestedAdapter}</TableCell>
                      <TableCell className="max-w-[160px] truncate text-xs font-mono" title={s.effectiveAdapter}>
                        {s.effectiveAdapter}
                      </TableCell>
                      <TableCell>
                        {s.usedFallbackToMock ? (
                          <Badge variant="outline" className="text-[10px]">
                            mock
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{s.mappingPolicy}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{s.importedCount}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{s.skippedCount}</TableCell>
                      <TableCell className="max-w-[120px] truncate text-xs" title={s.createdBy.login}>
                        {s.createdBy.name}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => void openDetail(s.id)}>
                          Подробнее
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={detailOpen} onOpenChange={(o) => !o && setDetailOpen(false)}>
        <DialogContent className="flex max-h-[min(90vh,900px)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle className="pr-8">Снимок ИИ-импорта</DialogTitle>
            {detail ? (
              <p className="text-xs text-muted-foreground">
                {fmtDate(detail.createdAt)} · {detail.id}
              </p>
            ) : null}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {detailLoading ? (
              <p className="text-sm text-muted-foreground">Загрузка…</p>
            ) : !detail ? (
              <p className="text-sm text-muted-foreground">Нет данных</p>
            ) : (
              <div className="space-y-6">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p>
                    <span className="text-muted-foreground">Источник:</span> {detail.sourceName || "—"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Автор:</span> {detail.createdBy.name} ({detail.createdBy.login})
                  </p>
                  <p>
                    <span className="text-muted-foreground">Запрошено / фактически:</span> {detail.requestedAdapter} /{" "}
                    <span className="font-mono text-xs">{detail.effectiveAdapter}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Откат mock:</span> {detail.usedFallbackToMock ? "да" : "нет"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Политика:</span> {detail.mappingPolicy}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Импорт / пропуски:</span> {detail.importedCount} /{" "}
                    {detail.skippedCount}
                  </p>
                  {detail.fallbackReason ? (
                    <p className="sm:col-span-2 text-xs text-amber-800 dark:text-amber-200">{detail.fallbackReason}</p>
                  ) : null}
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium">Глобальные предупреждения</h4>
                  {detail.globalWarnings.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Нет</p>
                  ) : (
                    <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
                      {detail.globalWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium">Причины пропуска строк</h4>
                  {detail.skipReasons.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Нет</p>
                  ) : (
                    <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                      {detail.skipReasons.map((r, i) => (
                        <li key={i} className="rounded border border-border/60 bg-muted/30 px-2 py-1 font-mono">
                          {typeof r === "object" && r != null && "index" in r
                            ? `№${String((r as { index: unknown }).index)} «${String((r as { serviceName?: unknown }).serviceName ?? "")}»: ${String((r as { reason?: unknown }).reason ?? JSON.stringify(r))}`
                            : JSON.stringify(r)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium">Исходные строки ИИ (read-only)</h4>
                  <SnapshotRowsTable rowsJson={detail.rowsJson} />
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-medium">Аудит staged (read-only)</h4>
                  {detail.committedStagedJson == null ? (
                    <p className="text-xs text-muted-foreground">Нет (старый снимок)</p>
                  ) : (
                    <SnapshotAuditTable data={detail.committedStagedJson} />
                  )}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Таблица исходных AiComplexPriceRow или сырой JSON. */
function SnapshotRowsTable({ rowsJson }: { rowsJson: unknown }) {
  if (!isRecordArray(rowsJson)) {
    return (
      <pre className="max-h-64 overflow-auto rounded border bg-muted/40 p-2 text-[10px] leading-tight">
        {JSON.stringify(rowsJson, null, 2)}
      </pre>
    )
  }
  return (
    <div className="max-h-72 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">#</TableHead>
            <TableHead>Категория</TableHead>
            <TableHead>Услуга</TableHead>
            <TableHead>Ед.</TableHead>
            <TableHead className="text-right">Рынок</TableHead>
            <TableHead className="text-right">Увер.</TableHead>
            <TableHead>Предупр.</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rowsJson.map((row, i) => {
            const w = row.warnings
            const wn = Array.isArray(w) ? w.length : 0
            const mp = row.marketPrice
            const conf = row.confidence
            return (
              <TableRow key={i}>
                <TableCell className="text-xs text-muted-foreground">{i + 1}</TableCell>
                <TableCell className="max-w-[120px] truncate text-xs">{String(row.category ?? "")}</TableCell>
                <TableCell className="max-w-[160px] truncate text-xs">{String(row.serviceName ?? "")}</TableCell>
                <TableCell className="text-xs">{String(row.unit ?? "")}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {typeof mp === "number" && Number.isFinite(mp) ? formatPrice(mp) : "—"}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {typeof conf === "number" ? `${(conf * 100).toFixed(0)}%` : "—"}
                </TableCell>
                <TableCell className="text-xs">{wn > 0 ? `⚠ ${wn}` : "—"}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

/** Таблица committedStagedJson или сырой JSON. */
function SnapshotAuditTable({ data }: { data: unknown }) {
  if (!isRecordArray(data)) {
    return (
      <pre className="max-h-64 overflow-auto rounded border bg-muted/40 p-2 text-[10px] leading-tight">
        {JSON.stringify(data, null, 2)}
      </pre>
    )
  }
  return (
    <div className="max-h-72 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">#</TableHead>
            <TableHead>Вкл.</TableHead>
            <TableHead>Услуга</TableHead>
            <TableHead className="text-right">Авто</TableHead>
            <TableHead className="text-right">Итог</TableHead>
            <TableHead>В каталог</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((row, i) => {
            const idx = row.index
            const auto = row.autoMappedPrice
            const applied = row.appliedPrice
            const cat = row.appliedToCatalog
            return (
              <TableRow key={i}>
                <TableCell className="text-xs text-muted-foreground">{typeof idx === "number" ? idx : i + 1}</TableCell>
                <TableCell className="text-xs">{row.selected === true ? "да" : "нет"}</TableCell>
                <TableCell className="max-w-[180px] truncate text-xs">{String(row.serviceName ?? "")}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {typeof auto === "number" && Number.isFinite(auto) ? formatPrice(auto) : "—"}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {typeof applied === "number" && Number.isFinite(applied) ? formatPrice(applied) : "—"}
                </TableCell>
                <TableCell className="text-xs">{cat === true ? "да" : "нет"}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
