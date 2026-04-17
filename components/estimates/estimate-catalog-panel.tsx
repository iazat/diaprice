"use client"

import { memo, useEffect, useMemo, useState } from "react"
import { Search, X, PanelRightClose, PanelRightOpen, Trash2 } from "lucide-react"
import { formatPrice, resolveItemPriceForMode, type PriceCategory, type PriceItem } from "@/lib/price-data"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/** Строка сметы в каталоге (совпадает с LineItem в estimate-calculator). */
export type CatalogLineItem = {
  localId: string
  serviceId: string | null
  name: string
  unit: string
  price: number
  qty: number
}

const SEARCH_DEBOUNCE_MS = 200

export type EstimateCatalogPanelProps = {
  catalog: PriceCategory[]
  items: CatalogLineItem[]
  selectedByServiceId: ReadonlyMap<string, CatalogLineItem>
  priceMode: "official" | "alt"
  itemCount: number
  showQtyColumn: boolean
  rightPanelVisible: boolean
  /** Сброс строки поиска (например при «Сбросить всё»). */
  searchResetSignal: number
  onShowQtyColumnChange: (value: boolean) => void
  onToggleRightPanel: () => void
  onSwitchPriceMode: (checked: boolean) => void
  toggleItem: (item: PriceItem, checked: boolean) => void
  changeQty: (localId: string, qty: number) => void
  addManualLine: () => void
  removeManualLine: (localId: string) => void
  patchLine: (localId: string, patch: Partial<Pick<CatalogLineItem, "name" | "unit" | "price" | "qty">>) => void
}

/**
 * Прайс-аккордеон и ручные строки: вынесено и memo, чтобы правки правой колонки не перерисовывали каталог.
 */
export const EstimateCatalogPanel = memo(function EstimateCatalogPanel({
  catalog,
  items,
  selectedByServiceId,
  priceMode,
  itemCount,
  showQtyColumn,
  rightPanelVisible,
  searchResetSignal,
  onShowQtyColumnChange,
  onToggleRightPanel,
  onSwitchPriceMode,
  toggleItem,
  changeQty,
  addManualLine,
  removeManualLine,
  patchLine,
}: EstimateCatalogPanelProps) {
  const [searchInput, setSearchInput] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchInput.toLowerCase()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [searchInput])

  useEffect(() => {
    setSearchInput("")
    setDebouncedSearch("")
  }, [searchResetSignal])

  const openCategories = useMemo(() => catalog.map((c) => c.category), [catalog])
  const manualLines = useMemo(() => items.filter((row) => row.serviceId == null), [items])

  return (
    <Card className="shadow-sm">
      <CardHeader className="gap-4 space-y-0">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Прайс и услуги</CardTitle>
            <CardDescription>Выберите позиции и укажите количество</CardDescription>
          </div>
          <div className="flex flex-shrink-0 flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Switch id="qty-in-table" checked={showQtyColumn} onCheckedChange={onShowQtyColumnChange} />
              <Label htmlFor="qty-in-table" className="text-sm font-normal leading-snug">
                Кол-во в строке
              </Label>
            </div>
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onToggleRightPanel}>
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
          <Switch id="price-mode" checked={priceMode === "alt"} onCheckedChange={onSwitchPriceMode} />
          <Label htmlFor="price-mode">Альтернативный (постоянные клиенты)</Label>
          <Badge variant="secondary">{itemCount} выбрано</Badge>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 pr-9"
            placeholder="Поиск услуг…"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          {searchInput ? (
            <button
              type="button"
              className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted"
              onClick={() => setSearchInput("")}
            >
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
                      .filter(
                        (item) =>
                          item.name.toLowerCase().includes(debouncedSearch) || item.desc.toLowerCase().includes(debouncedSearch)
                      )
                      .map((item) => {
                        const selected = selectedByServiceId.get(item.id)
                        const checked = Boolean(selected)
                        const price = resolveItemPriceForMode(item, priceMode)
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
  )
})
