"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { EstimateCalculator } from "@/components/estimate-calculator"
import { EstimatePreview } from "@/components/estimate-preview"
import { EstimateStatusBadge } from "@/components/estimate-status-badge"
import { CopyLinkButton } from "@/components/copy-link-button"
import { calcEstimate } from "@/lib/calc-estimate"
import { formatPrice } from "@/lib/price-data"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"

type EstimateData = {
  id: string
  publicId: string
  title: string
  clientName: string
  clientCompany: string
  note: string
  discount: number
  vatEnabled: boolean
  priceMode: "official" | "alt"
  status: string
  total: number
  createdAt: string
  authorId: string
  author: { id: string; name: string }
  items: { id: string; serviceId: string; name: string; unit: string; price: number; qty: number }[]
}

/**
 * Estimate details page with edit, status, delete and preview tabs.
 */
export default function EstimateDetailsPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [estimate, setEstimate] = useState<EstimateData | null>(null)
  const [me, setMe] = useState<{ id: string; role: string } | null>(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      const [meRes, estRes] = await Promise.all([fetch("/api/me"), fetch(`/api/estimates/${params.id}`)])
      if (meRes.ok) setMe(await meRes.json())
      if (estRes.ok) {
        setEstimate(await estRes.json())
      } else {
        router.push("/estimates")
      }
      setLoading(false)
    }
    void load()
  }, [params.id, router])

  const totals = useMemo(() => {
    if (!estimate) return { subtotal: 0, discountAmt: 0, vatAmt: 0, total: 0 }
    return calcEstimate(estimate.items, estimate.discount, estimate.vatEnabled)
  }, [estimate])

  async function updateStatus(status: string) {
    if (!estimate) return
    const response = await fetch(`/api/estimates/${estimate.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...estimate, status }),
    })
    if (!response.ok) {
      toast.error("Не удалось обновить статус")
      return
    }
    setEstimate((prev) => (prev ? { ...prev, status } : prev))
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
  return (
    <div className="space-y-6">
      <Link href="/estimates">
        <Button variant="ghost" className="-ml-3 gap-2">
          <ArrowLeft className="h-4 w-4" />
          Назад к сметам
        </Button>
      </Link>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold">{estimate.title}</h1>
          <EstimateStatusBadge status={estimate.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {new Date(estimate.createdAt).toLocaleDateString("ru-RU")} · {me?.role === "owner" ? `Автор: ${estimate.author.name} · ` : ""}
          Сумма: {formatPrice(estimate.total)}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={estimate.status} onValueChange={(value) => value && updateStatus(value)}>
          <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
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
            <AlertDialogTrigger render={<Button variant="outline" className="text-destructive" />}>
              <Trash2 className="h-4 w-4 mr-2" />
              Удалить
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
      </div>

      <Tabs defaultValue="edit" className="space-y-4">
        <TabsList>
          <TabsTrigger value="edit">Редактор</TabsTrigger>
          <TabsTrigger value="preview">Предпросмотр КП</TabsTrigger>
        </TabsList>
        <TabsContent value="edit">
          <EstimateCalculator
            initialData={{
              id: estimate.id,
              title: estimate.title,
              clientName: estimate.clientName,
              clientCompany: estimate.clientCompany,
              note: estimate.note,
              discount: estimate.discount,
              vatEnabled: estimate.vatEnabled,
              priceMode: estimate.priceMode,
              items: estimate.items.map(({ serviceId, name, unit, price, qty }) => ({ serviceId, name, unit, price, qty })),
            }}
            mode="edit"
          />
        </TabsContent>
        <TabsContent value="preview">
          <EstimatePreview
            estimate={{
              title: estimate.title,
              clientName: estimate.clientName,
              clientCompany: estimate.clientCompany,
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
