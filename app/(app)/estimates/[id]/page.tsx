"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { EstimateCalculator } from "@/components/estimates/estimate-calculator"
import { EstimatePreview } from "@/components/estimates/estimate-preview"
import { EstimateStatusBadge } from "@/components/estimates/estimate-status-badge"
import { CopyLinkButton } from "@/components/shared/copy-link-button"
import { calcEstimate } from "@/lib/calc-estimate"
import {
  apiCategoriesToPriceList,
  formatPrice,
  PRICE_LIST,
  type ApiServiceCategory,
  type PriceCategory,
} from "@/lib/price-data"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { PageHeader } from "@/components/layout/page-header"

type EstimateData = {
  id: string
  publicId: string
  title: string
  clientName: string
  clientCompany: string
  intro?: string
  note: string
  discount: number
  vatEnabled: boolean
  priceMode: "official" | "alt"
  status: string
  total: number
  createdAt: string
  authorId: string
  author: { id: string; name: string }
  items: { id: string; serviceId: string | null; name: string; unit: string; price: number; qty: number }[]
}

/**
 * Estimate details page with edit, status, delete and preview tabs.
 */
export default function EstimateDetailsPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const estimateId = typeof params?.id === "string" ? params.id : ""
  const [loading, setLoading] = useState(true)
  const [estimate, setEstimate] = useState<EstimateData | null>(null)
  const [me, setMe] = useState<{ id: string; role: string } | null>(null)
  const [priceCatalog, setPriceCatalog] = useState<PriceCategory[] | null>(null)
  const [estimateDirty, setEstimateDirty] = useState(false)

  useEffect(() => {
    if (!estimateDirty) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [estimateDirty])

  useEffect(() => {
    let cancelled = false
    async function loadPrices() {
      try {
        const res = await fetch("/api/categories")
        if (!res.ok) {
          if (!cancelled) setPriceCatalog(PRICE_LIST)
          return
        }
        const data = (await res.json()) as { categories: ApiServiceCategory[] }
        const mapped = apiCategoriesToPriceList(data.categories)
        if (!cancelled) setPriceCatalog(mapped.length > 0 ? mapped : PRICE_LIST)
      } catch {
        if (!cancelled) setPriceCatalog(PRICE_LIST)
      }
    }
    void loadPrices()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!estimateId) return
    async function load() {
      setLoading(true)
      const [meRes, estRes] = await Promise.all([fetch("/api/me"), fetch(`/api/estimates/${estimateId}`)])
      if (meRes.ok) setMe(await meRes.json())
      if (estRes.ok) {
        setEstimate(await estRes.json())
      } else {
        router.push("/estimates")
      }
      setLoading(false)
    }
    void load()
  }, [estimateId, router])

  const totals = useMemo(() => {
    if (!estimate) return { subtotal: 0, discountAmt: 0, vatAmt: 0, total: 0 }
    return calcEstimate(estimate.items, estimate.discount, estimate.vatEnabled)
  }, [estimate])

  async function updateStatus(status: string) {
    if (!estimate) return
    const previous = estimate.status
    setEstimate((prev) => (prev ? { ...prev, status } : prev))
    const response = await fetch(`/api/estimates/${estimate.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...estimate, status }),
    })
    if (!response.ok) {
      setEstimate((prev) => (prev ? { ...prev, status: previous } : prev))
      toast.error("Не удалось обновить статус")
      return
    }
    toast.success("Статус обновлён")
  }

  async function deleteEstimate() {
    if (!estimate) return
    const response = await fetch(`/api/estimates/${estimate.id}`, { method: "DELETE" })
    if (!response.ok) {
      toast.error("Не удалось удалить смету")
      return
    }
    toast.success("Смета удалена")
    router.push("/estimates")
  }

  if (loading || !estimate) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    )
  }

  const canDelete = me?.role === "owner" || me?.id === estimate.authorId
  const meta = [
    new Date(estimate.createdAt).toLocaleDateString("ru-RU"),
    me?.role === "owner" ? `Автор: ${estimate.author.name}` : null,
    `Сумма: ${formatPrice(estimate.total)}`,
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link href="/estimates">
          <Button variant="ghost" className="-ml-2 gap-2">
            <ArrowLeft className="h-4 w-4" />
            Назад к сметам
          </Button>
        </Link>

        <PageHeader
          title={estimate.title}
          titleAddon={<EstimateStatusBadge status={estimate.status} />}
          description={meta}
        >
          <Select value={estimate.status} onValueChange={(value) => value && updateStatus(value)}>
            <SelectTrigger className="w-full sm:w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Черновик</SelectItem>
              <SelectItem value="sent">Отправлено</SelectItem>
              <SelectItem value="accepted">Принято</SelectItem>
              <SelectItem value="rejected">Отклонено</SelectItem>
            </SelectContent>
          </Select>
          <CopyLinkButton publicId={estimate.publicId} showLabel />
          {canDelete ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-destructive">
                  <Trash2 className="mr-2 h-4 w-4" />
                  Удалить
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Удалить смету?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Смета «{estimate.title}» будет удалена безвозвратно. Публичная ссылка перестанет работать.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Отмена</AlertDialogCancel>
                  <AlertDialogAction onClick={deleteEstimate}>Удалить</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </PageHeader>
      </div>

      <Tabs defaultValue="edit" className="space-y-4">
        <TabsList>
          <TabsTrigger value="edit">Редактор</TabsTrigger>
          <TabsTrigger value="preview">Предпросмотр КП</TabsTrigger>
        </TabsList>
        <TabsContent value="edit">
          {priceCatalog === null ? (
            <Skeleton className="min-h-[480px] w-full" />
          ) : (
            <EstimateCalculator
              priceList={priceCatalog}
              initialData={{
                id: estimate.id,
                title: estimate.title,
                clientName: estimate.clientName,
                clientCompany: estimate.clientCompany,
                intro: estimate.intro ?? "",
                note: estimate.note,
                discount: estimate.discount,
                vatEnabled: estimate.vatEnabled,
                priceMode: estimate.priceMode,
                status: estimate.status,
                items: estimate.items.map((row) => ({
                  id: row.id,
                  serviceId: row.serviceId,
                  name: row.name,
                  unit: row.unit,
                  price: row.price,
                  qty: row.qty,
                })),
              }}
              mode="edit"
              onDirtyChange={setEstimateDirty}
            />
          )}
        </TabsContent>
        <TabsContent value="preview">
          <EstimatePreview
            estimate={{
              title: estimate.title,
              clientName: estimate.clientName,
              clientCompany: estimate.clientCompany,
              intro: estimate.intro ?? "",
              note: estimate.note,
              discount: estimate.discount,
              vatEnabled: estimate.vatEnabled,
              items: estimate.items.map((item) => ({ id: item.id, name: item.name, unit: item.unit, price: item.price, qty: item.qty })),
              subtotal: totals.subtotal,
              discountAmt: totals.discountAmt,
              vatAmt: totals.vatAmt,
              total: totals.total,
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
