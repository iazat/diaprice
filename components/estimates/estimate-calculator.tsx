"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react"
import { nanoid } from "nanoid"
import { Search, X, Loader2, PanelRightClose, PanelRightOpen, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PRICE_LIST, formatPrice, resolveItemPriceForMode, type PriceCategory, type PriceItem } from "@/lib/price-data"
import { calcEstimate } from "@/lib/calc-estimate"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Checkbox } from "@/components/ui/checkbox"
import { Slider } from "@/components/ui/slider"
import { Separator } from "@/components/ui/separator"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { EstimatePreview } from "@/components/estimates/estimate-preview"
import { cn } from "@/lib/utils"

/** Строка сметы: из прайса (serviceId) или вручную (serviceId null, стабильный localId). */
type LineItem = {
  localId: string
  serviceId: string | null
  name: string
  unit: string
  price: number
  qty: number
}

type Props = {
  /** Если передан — источник прайса (БД); иначе статичный PRICE_LIST */
  priceList?: PriceCategory[]
  initialData?: {
    id?: string
    title: string
    clientName: string
    clientCompany: string
    intro?: string
    note: string
    discount: number
    vatEnabled: boolean
    priceMode: "official" | "alt"
    /** Статус сметы при редактировании — уходит в PUT, чтобы не сбрасывать в draft */
    status?: string
    items: { id?: string; serviceId: string | null; name: string; unit: string; price: number; qty: number }[]
  }
  mode?: "new" | "edit"
  /** Уведомление родителя о несохранённых изменениях (beforeunload) */
  onDirtyChange?: (dirty: boolean) => void
}

type EstimateFormData = {
  id?: string
  title: string
  clientName: string
  clientCompany: string
  note: string
  discount: number
  vatEnabled: boolean
  priceMode: "official" | "alt"
  status?: string
  items: LineItem[]
}

/**
 * Приводит строки из API к виду с localId для React и обновлений.
 */
function normalizeLineItems(
  raw: { id?: string; serviceId: string | null; name: string; unit: string; price: number; qty: number }[]
): LineItem[] {
  return raw.map((it) => ({
    localId: it.id ?? it.serviceId ?? nanoid(),
    serviceId: it.serviceId,
    name: it.name,
    unit: it.unit,
    price: it.price,
    qty: it.qty,
  }))
}

/**
 * Main estimate editor with price list and sticky totals sidebar.
 */
export function EstimateCalculator({ priceList, initialData, mode = "new", onDirtyChange }: Props) {
  const catalog = priceList ?? PRICE_LIST
  const router = useRouter()
  const [isSaving, setIsSaving] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  /** Выкл. — кол-во только под строкой у выбранных или в панели справа; без горизонтального скролла */
  const [showQtyColumn, setShowQtyColumn] = useState(false)
  /** Правая колонка (данные / скидка / итого); выкл. — только прайс на всю ширину + Sheet */
  const [rightPanelVisible, setRightPanelVisible] = useState(true)
  const [formSheetOpen, setFormSheetOpen] = useState(false)
  const [search, setSearch] = useState("")
  /** Введение в КП: отдельно от form, чтобы не дергать весь редактор на каждый символ */
  const introTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  /** Перерисовка предпросмотра при открытии Sheet — читаем актуальный intro из ref */
  const [previewSheetTick, setPreviewSheetTick] = useState(0)
  const [form, setForm] = useState<EstimateFormData>(
    initialData
      ? {
          id: initialData.id,
          title: initialData.title,
          clientName: initialData.clientName,
          clientCompany: initialData.clientCompany,
          note: initialData.note,
          discount: initialData.discount,
          vatEnabled: initialData.vatEnabled,
          priceMode: initialData.priceMode,
          status: initialData.status,
          items: normalizeLineItems(initialData.items),
        }
      : {
          title: "",
          clientName: "",
          clientCompany: "",
          note: "",
          discount: 0,
          vatEnabled: false,
          priceMode: "official" as const,
          items: [],
        }
  )

  useEffect(() => {
    const el = introTextareaRef.current
    if (!el) return
    el.value = initialData?.intro ?? ""
  }, [initialData?.id])

  /** Любое изменение формы помечает черновик как изменённый */
  const updateForm = useCallback((updater: SetStateAction<EstimateFormData>) => {
    setIsDirty(true)
    setForm(updater)
  }, [])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const totals = useMemo(() => calcEstimate(form.items, form.discount, form.vatEnabled), [form.items, form.discount, form.vatEnabled])
  const manualLines = useMemo(() => form.items.filter((row) => row.serviceId == null), [form.items])
  const openCategories = catalog.map((item) => item.category)
  const lowerSearch = search.toLowerCase()

  /**
   * Returns current item price according to selected price mode (catalog alt vs official).
   */
  function priceForCatalogItem(item: PriceItem) {
    return resolveItemPriceForMode(item, form.priceMode)
  }

  /**
   * Adds or removes selected service from estimate.
   */
  function toggleItem(item: PriceItem, checked: boolean) {
    updateForm((prev) => {
      const existing = prev.items.find((current) => current.serviceId === item.id)
      if (checked && !existing) {
        return {
          ...prev,
          items: [
            ...prev.items,
            {
              localId: item.id,
              serviceId: item.id,
              name: item.name,
              unit: item.unit,
              price: resolveItemPriceForMode(item, prev.priceMode),
              qty: 1,
            },
          ],
        }
      }
      return { ...prev, items: prev.items.filter((current) => current.serviceId !== item.id) }
    })
  }

  /**
   * Updates quantity for selected service.
   */
  function changeQty(localId: string, qty: number) {
    const nextQty = Number.isNaN(qty) ? 1 : Math.max(1, qty)
    updateForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.localId === localId ? { ...item, qty: nextQty } : item)),
    }))
  }

  /**
   * Добавляет строку вне прайса (ручной ввод полей).
   */
  function addManualLine() {
    updateForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          localId: nanoid(),
          serviceId: null,
          name: "",
          unit: "шт",
          price: 0,
          qty: 1,
        },
      ],
    }))
  }

  /**
   * Удаляет только ручную строку (не позицию из прайса).
   */
  function removeManualLine(localId: string) {
    updateForm((prev) => ({
      ...prev,
      items: prev.items.filter((row) => !(row.localId === localId && row.serviceId == null)),
    }))
  }

  /**
   * Обновляет поля ручной строки (или количество/цену, если разрешено).
   */
  function patchLine(localId: string, patch: Partial<Pick<LineItem, "name" | "unit" | "price" | "qty">>) {
    updateForm((prev) => ({
      ...prev,
      items: prev.items.map((row) => {
        if (row.localId !== localId) return row
        const next = { ...row, ...patch }
        if (patch.qty !== undefined) {
          const q = Number(patch.qty)
          next.qty = Number.isNaN(q) ? 1 : Math.max(1, Math.floor(q))
        }
        if (patch.price !== undefined) {
          const p = Number(patch.price)
          next.price = Number.isNaN(p) ? 0 : p
        }
        return next
      }),
    }))
  }

  /**
   * Switches between official and alternative pricing instantly.
   */
  function switchPriceMode(checked: boolean) {
    updateForm((prev) => {
      const nextPriceMode = checked ? "alt" : "official"
      const nextItems = prev.items.map((selected) => {
        if (selected.serviceId == null) return selected
        const source = catalog.flatMap((category) => category.items).find((item) => item.id === selected.serviceId)
        if (!source) return selected
        return {
          ...selected,
          price: resolveItemPriceForMode(source as PriceItem, nextPriceMode),
        }
      })
      return { ...prev, priceMode: nextPriceMode, items: nextItems }
    })
  }

  /**
   * Validates and persists estimate via API.
   */
  async function onSave() {
    if (!form.title.trim()) {
      toast.error("Название сметы обязательно")
      return
    }

    try {
      setIsSaving(true)
      const isEdit = mode === "edit" && initialData?.id
      const saveBody = {
        title: form.title,
        clientName: form.clientName,
        clientCompany: form.clientCompany,
        intro: introTextareaRef.current?.value ?? "",
        note: form.note,
        discount: form.discount,
        vatEnabled: form.vatEnabled,
        priceMode: form.priceMode,
        ...(form.status != null ? { status: form.status } : {}),
        items: form.items.map(({ serviceId, name, unit, price, qty }) => ({
          serviceId,
          name,
          unit,
          price,
          qty,
        })),
      }
      const response = await fetch(isEdit ? `/api/estimates/${initialData.id}` : "/api/estimates", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saveBody),
      })
      let responseJson: Record<string, unknown> = {}
      try {
        responseJson = (await response.json()) as Record<string, unknown>
      } catch {
        /* не JSON */
      }
      if (!response.ok) {
        const msg =
          typeof responseJson.error === "string"
            ? responseJson.error
            : response.statusText || `Ошибка ${response.status}`
        toast.error(msg)
        return
      }
      toast.success(isEdit ? "Смета обновлена" : "Смета сохранена")
      setIsDirty(false)
      if (isEdit) {
        router.refresh()
      } else {
        router.push(`/estimates/${responseJson.id as string}`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Сетевая ошибка: не удалось сохранить смету")
    } finally {
      setIsSaving(false)
    }
  }

  function resetAll() {
    setIsDirty(true)
    if (introTextareaRef.current) introTextareaRef.current.value = ""
    setForm((prev) => ({
      title: "",
      clientName: "",
      clientCompany: "",
      note: "",
      discount: 0,
      vatEnabled: false,
      priceMode: "official",
      status: mode === "edit" ? prev.status : undefined,
      items: [],
    }))
    setSearch("")
  }

  /**
   * Правая колонка: реквизиты, скидка, итого (дублируется в Sheet при скрытой панели).
   * Рендер-функция (не вложенный компонент), чтобы избежать remount и потери фокуса инпутов.
   */
  const renderFormColumn = (sticky: boolean) => {
    return (
      <div className={cn("space-y-4", sticky && "lg:sticky lg:top-4 lg:self-start")}>
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Данные КП</CardTitle>
            <CardDescription>Название и реквизиты для документа</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Пояснение в начале КП</Label>
              <Textarea
                ref={introTextareaRef}
                className="min-h-[72px] resize-y"
                placeholder="Введение или комментарий к документу — отображается в КП перед таблицей"
                defaultValue={initialData?.intro ?? ""}
                onChange={() => setIsDirty(true)}
              />
            </div>
            <div className="space-y-2">
              <Label>Название сметы *</Label>
              <Input value={form.title} onChange={(event) => updateForm((prev) => ({ ...prev, title: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Контактное лицо</Label>
              <Input value={form.clientName} onChange={(event) => updateForm((prev) => ({ ...prev, clientName: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Компания</Label>
              <Input value={form.clientCompany} onChange={(event) => updateForm((prev) => ({ ...prev, clientCompany: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Примечание</Label>
              <Textarea className="h-20 resize-none" value={form.note} onChange={(event) => updateForm((prev) => ({ ...prev, note: event.target.value }))} />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Скидка и НДС</span>
              <Badge>{form.discount}%</Badge>
            </CardTitle>
            <CardDescription>Скидка от суммы и опциональный НДС 5%</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Slider
              value={[form.discount]}
              min={0}
              max={50}
              step={1}
              onValueChange={(value) =>
                updateForm((prev) => ({
                  ...prev,
                  discount: Array.isArray(value) ? (value[0] ?? 0) : value,
                }))
              }
            />
            <div className="flex flex-wrap gap-2">
              {[0, 5, 10, 15, 20].map((percent) => (
                <Button key={percent} size="sm" variant={form.discount === percent ? "default" : "outline"} onClick={() => updateForm((prev) => ({ ...prev, discount: percent }))}>
                  {percent}%
                </Button>
              ))}
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">НДС 5%</p>
                <p className="text-xs text-muted-foreground">Добавить к итогу</p>
              </div>
              <Switch checked={form.vatEnabled} onCheckedChange={(checked) => updateForm((prev) => ({ ...prev, vatEnabled: checked }))} />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Итого</CardTitle>
            <CardDescription>Позиции и расчёт перед сохранением</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {form.items.map((item) => (
                <div key={item.localId} className="flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    {item.serviceId == null ? (
                      <Badge variant="outline" className="mr-1.5 align-middle text-[10px]">
                        вне прайса
                      </Badge>
                    ) : null}
                    <span>{item.name || "—"}</span>
                    {item.qty > 1 && <span className="text-muted-foreground"> x{item.qty}</span>}
                  </div>
                  <span className="shrink-0 tabular-nums">{formatPrice(item.price * item.qty)}</span>
                </div>
              ))}
              {form.items.length === 0 && <div className="text-sm text-muted-foreground">Позиции не выбраны</div>}
            </div>
            <Separator />
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Итого</span>
                <span>{formatPrice(totals.subtotal)}</span>
              </div>
              {form.discount > 0 && (
                <div className="flex justify-between text-destructive">
                  <span>Скидка {form.discount}%</span>
                  <span>-{formatPrice(totals.discountAmt)}</span>
                </div>
              )}
              {form.vatEnabled && (
                <div className="flex justify-between">
                  <span>НДС 5%</span>
                  <span>+{formatPrice(totals.vatAmt)}</span>
                </div>
              )}
            </div>
            <Separator />
            <div className="flex justify-between text-base font-bold">
              <span>ИТОГО</span>
              <span>{formatPrice(totals.total)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isDirty ? (
                <Badge variant="destructive" className="shrink-0">
                  Есть изменения
                </Badge>
              ) : null}
              <Button className="min-w-0 flex-1" onClick={onSave} disabled={isSaving}>
                {isSaving ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : null}
                {isSaving ? "Сохранение…" : mode === "edit" ? "Сохранить изменения" : "Сохранить смету"}
              </Button>
            </div>
            <Sheet
              onOpenChange={(open) => {
                if (open) setPreviewSheetTick((t) => t + 1)
              }}
            >
              <SheetTrigger asChild>
                <Button className="w-full" variant="outline">
                  Предпросмотр КП
                </Button>
              </SheetTrigger>
              <SheetContent className="w-full overflow-auto data-[side=right]:sm:w-[50vw] data-[side=right]:sm:max-w-[50vw]">
                <SheetHeader>
                  <SheetTitle>Предпросмотр КП</SheetTitle>
                </SheetHeader>
                <div className="mt-4">
                  <EstimatePreview
                    key={previewSheetTick}
                    onSave={onSave}
                    isSaving={isSaving}
                    documentClassName="max-w-none w-full"
                    estimate={{
                      title: form.title,
                      clientName: form.clientName,
                      clientCompany: form.clientCompany,
                      intro: introTextareaRef.current?.value ?? "",
                      note: form.note,
                      discount: form.discount,
                      vatEnabled: form.vatEnabled,
                      items: form.items.map((item) => ({
                        id: item.localId,
                        name: item.name,
                        unit: item.unit,
                        price: item.price,
                        qty: item.qty,
                      })),
                      subtotal: totals.subtotal,
                      discountAmt: totals.discountAmt,
                      vatAmt: totals.vatAmt,
                      total: totals.total,
                    }}
                  />
                </div>
              </SheetContent>
            </Sheet>
            <Button className="w-full text-muted-foreground" variant="ghost" size="sm" onClick={resetAll}>
              Сбросить всё
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <>
      <div className={cn("grid gap-6", rightPanelVisible && "lg:grid-cols-[1fr_minmax(0,22rem)]")}>
      <Card className="shadow-sm">
        <CardHeader className="gap-4 space-y-0">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Прайс и услуги</CardTitle>
              <CardDescription>Выберите позиции и укажите количество</CardDescription>
            </div>
            <div className="flex flex-shrink-0 flex-col gap-3 sm:items-end">
              <div className="flex flex-wrap items-center gap-2">
                <Switch id="qty-in-table" checked={showQtyColumn} onCheckedChange={setShowQtyColumn} />
                <Label htmlFor="qty-in-table" className="text-sm font-normal leading-snug">
                  Кол-во в строке
                </Label>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => {
                  setRightPanelVisible((previous) => {
                    const next = !previous
                    if (next) setFormSheetOpen(false)
                    return next
                  })
                }}
              >
                {rightPanelVisible ? (
                  <>
                    <PanelRightClose className="mr-2 h-4 w-4" />
                    Скрыть панель
                  </>
                ) : (
                  <>
                    <PanelRightOpen className="mr-2 h-4 w-4" />
                    Показать панель
                  </>
                )}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-3">
            <Label htmlFor="price-mode">Официальный</Label>
            <Switch id="price-mode" checked={form.priceMode === "alt"} onCheckedChange={switchPriceMode} />
            <Label htmlFor="price-mode">Альтернативный (постоянные клиенты)</Label>
            <Badge variant="secondary">{form.items.length} выбрано</Badge>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9 pr-9" placeholder="Поиск услуг…" value={search} onChange={(event) => setSearch(event.target.value)} />
            {search ? (
              <button type="button" className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => setSearch("")}>
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <TooltipProvider>
            <Accordion type="multiple" defaultValue={openCategories} className="w-full rounded-lg border border-border">
              {catalog.map((category) => (
                <AccordionItem key={category.category} value={category.category} className="border-b border-border px-3 last:border-b-0">
                  <AccordionTrigger className="py-3 hover:no-underline">
                    <div className="flex items-center gap-2 text-left">
                      <span aria-hidden>{category.emoji}</span>
                      <span className="font-medium">{category.category}</span>
                      <Badge variant="outline">{category.items.length}</Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-2 pb-4 pt-1 sm:px-3">
                    <div className="space-y-2">
                      {category.items
                        .filter((item) => item.name.toLowerCase().includes(lowerSearch) || item.desc.toLowerCase().includes(lowerSearch))
                        .map((item) => {
                          const selected = form.items.find((current) => current.serviceId === item.id)
                          const checked = Boolean(selected)
                          const price = priceForCatalogItem(item)
                          return (
                            <div
                              key={item.id}
                              className={cn(
                                "flex flex-col gap-2 rounded-md border border-transparent p-2 text-sm transition-colors",
                                checked && "border-border bg-accent/50"
                              )}
                            >
                              <div
                                className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-2"
                                onClick={() => toggleItem(item, !checked)}
                              >
                                <div className="flex shrink-0 items-center justify-center" onClick={(event) => event.stopPropagation()}>
                                  <Checkbox checked={checked} onCheckedChange={(value) => toggleItem(item, value === true)} />
                                </div>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Label className="min-w-0 flex-1 cursor-pointer leading-snug">{item.name}</Label>
                                  </TooltipTrigger>
                                  <TooltipContent side="right" className="max-w-xs">
                                    {item.desc}
                                  </TooltipContent>
                                </Tooltip>
                                <div className="shrink-0 text-xs text-muted-foreground">{item.unit}</div>
                                <div className="ml-auto shrink-0 text-right text-xs tabular-nums sm:text-sm">
                                  {price === 0 ? "по запросу" : formatPrice(price)}
                                </div>
                                {showQtyColumn ? (
                                  <div className="flex shrink-0 justify-end" onClick={(event) => event.stopPropagation()}>
                                    {checked ? (
                                      <Input
                                        className="h-8 w-[4.5rem] text-center"
                                        type="number"
                                        min={1}
                                        value={selected?.qty ?? 1}
                                        onChange={(event) => changeQty(selected?.localId ?? item.id, Number(event.target.value))}
                                      />
                                    ) : (
                                      <span className="inline-flex h-8 w-[4.5rem] shrink-0" aria-hidden />
                                    )}
                                  </div>
                                ) : null}
                              </div>
                              {!showQtyColumn && checked ? (
                                <div
                                  className="flex items-center justify-end gap-2 border-t border-border/60 pt-2 pl-8 sm:pl-10"
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  <span className="text-xs text-muted-foreground">Кол-во</span>
                                  <Input
                                    className="h-8 w-20 text-center"
                                    type="number"
                                    min={1}
                                    value={selected?.qty ?? 1}
                                    onChange={(event) => changeQty(selected?.localId ?? item.id, Number(event.target.value))}
                                  />
                                </div>
                              ) : null}
                            </div>
                          )
                        })}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            <Separator className="my-4" />
            <div className="space-y-3 px-1 pb-1">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">Позиции вне прайса</p>
                  <p className="text-xs text-muted-foreground">
                    Название, единица, количество и цена — учитываются в итогах так же, как строки из прайса
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addManualLine}>
                  Добавить строку
                </Button>
              </div>
              {manualLines.length === 0 ? (
                <p className="text-sm text-muted-foreground">Нет ручных строк</p>
              ) : (
                <div className="space-y-3">
                  {manualLines.map((row) => (
                    <div key={row.localId} className="space-y-2 rounded-md border border-dashed border-primary/35 bg-muted/25 p-3">
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-destructive hover:text-destructive"
                          onClick={() => removeManualLine(row.localId)}
                          aria-label="Удалить строку"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs">Наименование</Label>
                          <Input
                            value={row.name}
                            onChange={(event) => patchLine(row.localId, { name: event.target.value })}
                            placeholder="Услуга / позиция"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Ед.</Label>
                          <Input value={row.unit} onChange={(event) => patchLine(row.localId, { unit: event.target.value })} />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Кол-во</Label>
                          <Input
                            type="number"
                            min={1}
                            step={1}
                            value={row.qty}
                            onChange={(event) => patchLine(row.localId, { qty: Number(event.target.value) })}
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs">Цена за ед.</Label>
                          <Input
                            type="number"
                            min={0}
                            step={0.01}
                            value={row.price}
                            onChange={(event) => patchLine(row.localId, { price: Number(event.target.value) })}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TooltipProvider>
        </CardContent>
      </Card>

        {rightPanelVisible ? renderFormColumn(true) : null}
      </div>

      {!rightPanelVisible ? (
        <>
          <Sheet open={formSheetOpen} onOpenChange={setFormSheetOpen}>
            <SheetContent side="right" className="flex h-full max-h-[100dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
              <SheetHeader className="shrink-0 border-b px-4 py-4 text-left">
                <SheetTitle>Данные и итого</SheetTitle>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                {renderFormColumn(false)}
              </div>
            </SheetContent>
          </Sheet>
          {!formSheetOpen ? (
            <Button
              type="button"
              className="fixed bottom-6 right-6 z-40 shadow-lg lg:bottom-8 lg:right-10"
              onClick={() => setFormSheetOpen(true)}
            >
              <PanelRightOpen className="mr-2 h-4 w-4" />
              Данные и итого
            </Button>
          ) : null}
        </>
      ) : null}
    </>
  )
}
