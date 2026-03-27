"use client"

import { useMemo, useState } from "react"
import { Search, X, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PRICE_LIST, formatPrice, getAltPrice } from "@/lib/price-data"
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { EstimatePreview } from "@/components/estimate-preview"
import { cn } from "@/lib/utils"

type Props = {
  initialData?: {
    id?: string
    title: string
    clientName: string
    clientCompany: string
    note: string
    discount: number
    vatEnabled: boolean
    priceMode: "official" | "alt"
    items: { serviceId: string; name: string; unit: string; price: number; qty: number }[]
  }
  mode?: "new" | "edit"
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
  items: { serviceId: string; name: string; unit: string; price: number; qty: number }[]
}

/**
 * Main estimate editor with price list and sticky totals sidebar.
 */
export function EstimateCalculator({ initialData, mode = "new" }: Props) {
  const router = useRouter()
  const [isSaving, setIsSaving] = useState(false)
  const [search, setSearch] = useState("")
  const [form, setForm] = useState<EstimateFormData>(
    initialData ?? {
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

  const totals = useMemo(() => calcEstimate(form.items, form.discount, form.vatEnabled), [form.items, form.discount, form.vatEnabled])
  const lowerSearch = search.toLowerCase()

  /**
   * Returns current item price according to selected price mode.
   */
  function getPrice(price: number) {
    return form.priceMode === "alt" ? getAltPrice(price) : price
  }

  /**
   * Adds or removes selected service from estimate.
   */
  function toggleItem(item: { id: string; name: string; unit: string; price: number }, checked: boolean) {
    setForm((prev) => {
      const existing = prev.items.find((current) => current.serviceId === item.id)
      if (checked && !existing) {
        return {
          ...prev,
          items: [...prev.items, { serviceId: item.id, name: item.name, unit: item.unit, price: getPrice(item.price), qty: 1 }],
        }
      }
      return { ...prev, items: prev.items.filter((current) => current.serviceId !== item.id) }
    })
  }

  /**
   * Updates quantity for selected service.
   */
  function changeQty(serviceId: string, qty: number) {
    const nextQty = Number.isNaN(qty) ? 1 : Math.max(1, qty)
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.serviceId === serviceId ? { ...item, qty: nextQty } : item)),
    }))
  }

  /**
   * Switches between official and alternative pricing instantly.
   */
  function switchPriceMode(checked: boolean) {
    setForm((prev) => {
      const nextPriceMode = checked ? "alt" : "official"
      const nextItems = prev.items.map((selected) => {
        const source = PRICE_LIST.flatMap((category) => category.items).find((item) => item.id === selected.serviceId)
        if (!source) return selected
        return { ...selected, price: nextPriceMode === "alt" ? getAltPrice(source.price) : source.price }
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
    if (form.items.length < 1) {
      toast.error("Добавьте хотя бы одну позицию")
      return
    }

    try {
      setIsSaving(true)
      const isEdit = mode === "edit" && initialData?.id
      const response = await fetch(isEdit ? `/api/estimates/${initialData.id}` : "/api/estimates", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      if (!response.ok) {
        throw new Error("save_failed")
      }
      const data = await response.json()
      toast.success(isEdit ? "Смета обновлена" : "Смета сохранена")
      if (isEdit) {
        router.refresh()
      } else {
        router.push(`/estimates/${data.id}`)
      }
    } catch {
      toast.error("Не удалось сохранить смету")
    } finally {
      setIsSaving(false)
    }
  }

  function resetAll() {
    setForm({
      title: "",
      clientName: "",
      clientCompany: "",
      note: "",
      discount: 0,
      vatEnabled: false,
      priceMode: "official",
      items: [],
    })
    setSearch("")
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
          <Label htmlFor="price-mode">Официальный</Label>
          <Switch
            id="price-mode"
            checked={form.priceMode === "alt"}
            onCheckedChange={switchPriceMode}
          />
          <Label htmlFor="price-mode">Альтернативный (x1.15)</Label>
          <Badge variant="secondary">{form.items.length} выбрано</Badge>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9 pr-9" placeholder="Поиск услуг..." value={search} onChange={(event) => setSearch(event.target.value)} />
          {search && (
            <button className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => setSearch("")} type="button">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <Accordion className="w-full space-y-3">
          {PRICE_LIST.map((category) => (
            <AccordionItem key={category.category} value={category.category} className="rounded-lg border px-3">
              <AccordionTrigger>
                <div className="flex items-center gap-2">
                  <span>{category.emoji}</span>
                  <span>{category.category}</span>
                  <Badge variant="outline">{category.items.length}</Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <TooltipProvider delay={150}>
                  <div className="space-y-1">
                    {category.items
                      .filter((item) => item.name.toLowerCase().includes(lowerSearch) || item.desc.toLowerCase().includes(lowerSearch))
                      .map((item) => {
                        const selected = form.items.find((current) => current.serviceId === item.id)
                        const checked = Boolean(selected)
                        const price = getPrice(item.price)
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "grid cursor-pointer grid-cols-[20px_1fr_50px_96px_84px] items-center gap-2 rounded-md p-2 text-sm transition-colors",
                              checked && "bg-blue-50/70"
                            )}
                            onClick={() => toggleItem(item, !checked)}
                          >
                            <Checkbox checked={checked} />
                            <Tooltip>
                              <TooltipTrigger render={<Label className="cursor-pointer truncate" />}>
                                {item.name}
                              </TooltipTrigger>
                              <TooltipContent side="right" className="max-w-xs">
                                {item.desc}
                              </TooltipContent>
                            </Tooltip>
                            <div className="w-12 text-center text-xs text-muted-foreground">{item.unit}</div>
                            <div className="w-24 text-right tabular-nums">{price === 0 ? "по запросу" : formatPrice(price)}</div>
                            {checked ? (
                              <Input
                                className="h-7 w-20"
                                type="number"
                                min={1}
                                value={selected?.qty ?? 1}
                                onClick={(event) => event.stopPropagation()}
                                onChange={(event) => changeQty(item.id, Number(event.target.value))}
                              />
                            ) : (
                              <div />
                            )}
                          </div>
                        )
                      })}
                  </div>
                </TooltipProvider>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>

      <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Данные КП</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label>Название сметы *</Label>
              <Input value={form.title} onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Контактное лицо</Label>
              <Input value={form.clientName} onChange={(event) => setForm((prev) => ({ ...prev, clientName: event.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Компания</Label>
              <Input value={form.clientCompany} onChange={(event) => setForm((prev) => ({ ...prev, clientCompany: event.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Примечание</Label>
              <Textarea className="h-20 resize-none" value={form.note} onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Скидка и НДС</span>
              <Badge>{form.discount}%</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Slider
              value={[form.discount]}
              min={0}
              max={50}
              step={1}
              onValueChange={(value) =>
                setForm((prev) => ({
                  ...prev,
                  discount: Array.isArray(value) ? (value[0] ?? 0) : value,
                }))
              }
            />
            <div className="flex flex-wrap gap-2">
              {[0, 5, 10, 15, 20].map((percent) => (
                <Button key={percent} size="sm" variant={form.discount === percent ? "default" : "outline"} onClick={() => setForm((prev) => ({ ...prev, discount: percent }))}>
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
              <Switch checked={form.vatEnabled} onCheckedChange={(checked) => setForm((prev) => ({ ...prev, vatEnabled: checked }))} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Итого</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {form.items.map((item) => (
                <div key={item.serviceId} className="flex items-center justify-between text-sm">
                  <div>
                    <span>{item.name}</span>
                    {item.qty > 1 && <span className="text-muted-foreground"> x{item.qty}</span>}
                  </div>
                  <span className="tabular-nums">{formatPrice(item.price * item.qty)}</span>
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
            <Button className="w-full" onClick={onSave} disabled={isSaving}>
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {mode === "edit" ? "Сохранить изменения" : "Сохранить смету"}
            </Button>
            <Sheet>
              <SheetTrigger render={<Button className="w-full" variant="outline" />}>
                Предпросмотр КП
              </SheetTrigger>
              <SheetContent className="w-full overflow-auto sm:max-w-3xl">
                <SheetHeader>
                  <SheetTitle>Предпросмотр КП</SheetTitle>
                </SheetHeader>
                <div className="mt-4">
                  <EstimatePreview
                    estimate={{
                      title: form.title,
                      clientName: form.clientName,
                      clientCompany: form.clientCompany,
                      note: form.note,
                      discount: form.discount,
                      vatEnabled: form.vatEnabled,
                      items: form.items.map((item, index) => ({ id: `${item.serviceId}-${index}`, ...item })),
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
    </div>
  )
}
