"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { ApiServiceCategory } from "@/lib/price-data"
import { formatPrice } from "@/lib/price-data"
import { cn } from "@/lib/utils"
import { AiImportHistoryPanel } from "./ai-import-history"
import { AiPriceAnalysisCard } from "./ai-price-analysis"

/**
 * Страница управления прайс-листом (клиентская часть).
 */
export function PricesClient() {
  const [categories, setCategories] = useState<ApiServiceCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [importOpen, setImportOpen] = useState(false)
  const [sheetUrl, setSheetUrl] = useState("")
  const [importing, setImporting] = useState(false)

  const [catDialog, setCatDialog] = useState<null | { id?: number; name: string; order: number }>(null)
  const [svcDialog, setSvcDialog] = useState<
    | null
    | {
        categoryId: number
        service?: ApiServiceCategory["services"][0]
        name: string
        unit: string
        priceBase: number
        altPrice: number | null
        order: number
      }
  >(null)
  const [deleteCat, setDeleteCat] = useState<ApiServiceCategory | null>(null)
  const [deleteSvc, setDeleteSvc] = useState<{ service: ApiServiceCategory["services"][0]; categoryId: number } | null>(null)
  const [clearCatalogOpen, setClearCatalogOpen] = useState(false)
  const [clearingCatalog, setClearingCatalog] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch("/api/categories?full=1")
    if (!res.ok) {
      toast.error("Не удалось загрузить прайс")
      setLoading(false)
      return
    }
    const data = (await res.json()) as { categories: ApiServiceCategory[] }
    setCategories(data.categories)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function patchCategory(id: number, patch: Partial<{ name: string; order: number; isActive: boolean }>) {
    const res = await fetch(`/api/categories/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      toast.error(err.error ?? "Ошибка сохранения")
      return
    }
    await load()
  }

  async function saveCategory() {
    if (!catDialog?.name.trim()) {
      toast.error("Укажите название")
      return
    }
    if (catDialog.id != null) {
      await patchCategory(catDialog.id, { name: catDialog.name.trim(), order: catDialog.order })
    } else {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catDialog.name.trim(), order: catDialog.order }),
      })
      if (!res.ok) {
        toast.error("Не удалось создать категорию")
        return
      }
      toast.success("Категория создана")
      await load()
    }
    setCatDialog(null)
  }

  async function saveService() {
    if (!svcDialog) return
    if (!svcDialog.name.trim()) {
      toast.error("Укажите название")
      return
    }
    if (svcDialog.service) {
      const res = await fetch(`/api/services/${svcDialog.service.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: svcDialog.name.trim(),
          unit: svcDialog.unit.trim() || "шт",
          priceBase: svcDialog.priceBase,
          altPrice: svcDialog.altPrice,
          order: svcDialog.order,
        }),
      })
      if (!res.ok) {
        toast.error("Не удалось сохранить услугу")
        return
      }
    } else {
      const res = await fetch(`/api/categories/${svcDialog.categoryId}/services`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: svcDialog.name.trim(),
          unit: svcDialog.unit.trim() || "шт",
          priceBase: svcDialog.priceBase,
          altPrice: svcDialog.altPrice,
          order: svcDialog.order,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error ?? "Не удалось создать услугу")
        return
      }
    }
    toast.success("Сохранено")
    setSvcDialog(null)
    await load()
  }

  async function runImport() {
    if (!sheetUrl.trim()) {
      toast.error("Вставьте URL таблицы")
      return
    }
    setImporting(true)
    try {
      const res = await fetch("/api/services/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheetUrl: sheetUrl.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? "Ошибка импорта")
        return
      }
      const extra = data.errors?.length ? ` Предупреждений: ${data.errors.length}.` : ""
      toast.success(`Импорт: ${data.imported} услуг, категорий: ${data.categories}.${extra}`)
      if (data.errors?.length) {
        console.warn(data.errors)
      }
      await load()
      setImportOpen(false)
      setSheetUrl("")
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Прайс-лист" description="Управление категориями и услугами">
        <Button type="button" variant="outline" onClick={() => setImportOpen((v) => !v)}>
          Импорт из Google Sheets
        </Button>
        <Button type="button" onClick={() => setCatDialog({ name: "", order: 0 })}>
          <Plus className="mr-2 h-4 w-4" />
          Добавить категорию
        </Button>
        <Button type="button" variant="destructive" onClick={() => setClearCatalogOpen(true)}>
          Очистить прайс
        </Button>
      </PageHeader>

      <AiPriceAnalysisCard onCatalogReload={load} />

      {importOpen ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Импорт из Google Sheets</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="sheet-url">URL таблицы</Label>
              <Input
                id="sheet-url"
                placeholder="https://docs.google.com/spreadsheets/d/..."
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Таблица должна быть открыта для просмотра по ссылке.                 Основной формат DIA: 7 колонок A–G (Категория, Услуга, Единица, Кол-во ед., Цена за ед., Офиц. цена,
                Альт. цена). Устаревший простой импорт: 4 колонки A–D или 5 с альт. в E.
              </p>
            </div>
            <Button type="button" disabled={importing} onClick={() => void runImport()}>
              {importing ? "Импорт…" : "Импортировать"}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Загрузка…</p>
      ) : (
        <div className="space-y-4">
          {categories.map((cat) => {
            const activeCount = cat.services.filter((s) => s.isActive).length
            return (
              <Card key={cat.id} className={cn(!cat.isActive && "opacity-50")}>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-lg">{cat.name}</CardTitle>
                    <Badge variant="secondary">{activeCount} активн.</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Активна</span>
                      <Switch
                        checked={cat.isActive}
                        onCheckedChange={(checked) => void patchCategory(cat.id, { isActive: checked })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSvcDialog({
                          categoryId: cat.id,
                          name: "",
                          unit: "шт",
                          priceBase: 0,
                          altPrice: null,
                          order: cat.services.length,
                        })
                      }
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Добавить услугу
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCatDialog({ id: cat.id, name: cat.name, order: cat.order })}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" />
                      Редактировать
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setDeleteCat(cat)}>
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Удалить
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {cat.services.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Нет услуг — добавьте первую</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Название</TableHead>
                            <TableHead>Единица</TableHead>
                            <TableHead className="text-right">Цена (офиц.)</TableHead>
                            <TableHead className="text-right">Цена (пост.)</TableHead>
                            <TableHead>Активна</TableHead>
                            <TableHead className="text-right">Действия</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {cat.services.map((svc) => (
                            <TableRow key={svc.id}>
                              <TableCell className="font-medium">{svc.name}</TableCell>
                              <TableCell>{svc.unit}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatPrice(svc.priceBase)}</TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {svc.altPrice != null && Number.isFinite(svc.altPrice)
                                  ? formatPrice(svc.altPrice)
                                  : "—"}
                              </TableCell>
                              <TableCell>
                                <Switch
                                  checked={svc.isActive}
                                  onCheckedChange={async (checked) => {
                                    const res = await fetch(`/api/services/${svc.id}`, {
                                      method: "PUT",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ isActive: checked }),
                                    })
                                    if (res.ok) await load()
                                    else toast.error("Не удалось обновить")
                                  }}
                                />
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    setSvcDialog({
                                      categoryId: cat.id,
                                      service: svc,
                                      name: svc.name,
                                      unit: svc.unit,
                                      priceBase: svc.priceBase,
                                      altPrice: svc.altPrice ?? null,
                                      order: svc.order,
                                    })
                                  }
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setDeleteSvc({ service: svc, categoryId: cat.id })}
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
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
            )
          })}
        </div>
      )}

      <details className="rounded-lg border bg-muted/20 p-4">
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          История импортов и снимки
        </summary>
        <div className="mt-4">
          <AiImportHistoryPanel />
        </div>
      </details>

      <Dialog open={catDialog != null} onOpenChange={(o) => !o && setCatDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{catDialog?.id != null ? "Редактировать категорию" : "Новая категория"}</DialogTitle>
          </DialogHeader>
          {catDialog ? (
            <div className="space-y-3 py-2">
              <div className="space-y-2">
                <Label>Название</Label>
                <Input
                  value={catDialog.name}
                  onChange={(e) => setCatDialog({ ...catDialog, name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Порядок отображения</Label>
                <Input
                  type="number"
                  value={catDialog.order}
                  onChange={(e) => setCatDialog({ ...catDialog, order: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCatDialog(null)}>
              Отмена
            </Button>
            <Button type="button" onClick={() => void saveCategory()}>
              Сохранить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={svcDialog != null} onOpenChange={(o) => !o && setSvcDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{svcDialog?.service ? "Редактировать услугу" : "Новая услуга"}</DialogTitle>
          </DialogHeader>
          {svcDialog ? (
            <div className="space-y-3 py-2">
              <div className="space-y-2">
                <Label>Название</Label>
                <Input value={svcDialog.name} onChange={(e) => setSvcDialog({ ...svcDialog, name: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Единица (шт, час, день, съёмка…)</Label>
                <Input value={svcDialog.unit} onChange={(e) => setSvcDialog({ ...svcDialog, unit: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Цена официальная</Label>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={svcDialog.priceBase}
                  onChange={(e) => setSvcDialog({ ...svcDialog, priceBase: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2">
                <Label>Цена для постоянных клиентов (альт.)</Label>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={svcDialog.altPrice ?? ""}
                  placeholder="не задана"
                  onChange={(e) => {
                    const t = e.target.value
                    setSvcDialog({
                      ...svcDialog,
                      altPrice: t === "" ? null : Number(t),
                    })
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Отдельное поле в каталоге; не пересчитывается от официальной цены.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Порядок</Label>
                <Input
                  type="number"
                  value={svcDialog.order}
                  onChange={(e) => setSvcDialog({ ...svcDialog, order: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSvcDialog(null)}>
              Отмена
            </Button>
            <Button type="button" onClick={() => void saveService()}>
              Сохранить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={clearCatalogOpen} onOpenChange={(o) => !o && setClearCatalogOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Очистить весь прайс-каталог?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2 text-left">
              <span className="block">
                Будут <strong>безвозвратно удалены все услуги и категории</strong> из каталога. История импортов ИИ и
                сметы не затрагиваются; позиции в сметах хранят копии названий и цен.
              </span>
              <span className="block text-destructive">
                Это действие нельзя отменить. Продолжайте только если уверены.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearingCatalog}>Отмена</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={clearingCatalog}
              onClick={async () => {
                setClearingCatalog(true)
                try {
                  const res = await fetch("/api/services/clear", { method: "POST" })
                  const data = (await res.json()) as {
                    error?: string
                    deletedServices?: number
                    deletedCategories?: number
                  }
                  if (!res.ok) {
                    toast.error(data.error ?? "Не удалось очистить каталог")
                    return
                  }
                  toast.success(
                    `Каталог очищен: услуг ${data.deletedServices ?? 0}, категорий ${data.deletedCategories ?? 0}`
                  )
                  setClearCatalogOpen(false)
                  await load()
                } finally {
                  setClearingCatalog(false)
                }
              }}
            >
              {clearingCatalog ? "Удаление…" : "Да, очистить всё"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteCat != null} onOpenChange={(o) => !o && setDeleteCat(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить категорию?</AlertDialogTitle>
            <AlertDialogDescription>
              Категория «{deleteCat?.name}» и все её услуги будут удалены безвозвратно.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteCat) return
                const res = await fetch(`/api/categories/${deleteCat.id}`, { method: "DELETE" })
                if (res.ok) {
                  toast.success("Категория удалена")
                  await load()
                } else toast.error("Ошибка удаления")
                setDeleteCat(null)
              }}
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteSvc != null} onOpenChange={(o) => !o && setDeleteSvc(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить услугу?</AlertDialogTitle>
            <AlertDialogDescription>«{deleteSvc?.service.name}» будет удалена из прайса.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteSvc) return
                const res = await fetch(`/api/services/${deleteSvc.service.id}`, { method: "DELETE" })
                if (res.ok) {
                  toast.success("Услуга удалена")
                  await load()
                } else toast.error("Ошибка удаления")
                setDeleteSvc(null)
              }}
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
