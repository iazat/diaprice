"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Search, Pencil, Plus } from "lucide-react"
import { formatPrice } from "@/lib/price-data"
import { EstimateStatusBadge } from "@/components/estimates/estimate-status-badge"
import { CopyLinkButton } from "@/components/shared/copy-link-button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { PageHeader } from "@/components/layout/page-header"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type EstimateRow = {
  id: string
  publicId: string
  title: string
  clientName: string
  clientCompany: string
  total: number
  status: string
  createdAt: string
  author?: { name: string }
}

type Me = { role: string }

/**
 * Estimates list with filters and row actions.
 */
export default function EstimatesPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [me, setMe] = useState<Me | null>(null)
  const [estimates, setEstimates] = useState<EstimateRow[]>([])
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")

  useEffect(() => {
    async function load() {
      setLoading(true)
      const [meRes, estRes] = await Promise.all([fetch("/api/me"), fetch("/api/estimates")])
      if (meRes.ok) setMe(await meRes.json())
      if (estRes.ok) setEstimates(await estRes.json())
      setLoading(false)
    }
    void load()
  }, [])

  const filtered = useMemo(() => {
    return estimates.filter((estimate) => {
      const byStatus = status === "all" || estimate.status === status
      const target = `${estimate.title} ${estimate.clientName} ${estimate.clientCompany}`.toLowerCase()
      const bySearch = target.includes(search.toLowerCase())
      return byStatus && bySearch
    })
  }, [estimates, search, status])

  return (
    <div className="space-y-6">
      <PageHeader title="Сметы" description="Поиск, фильтр по статусу и быстрые действия">
        <Button asChild>
          <Link href="/estimates/new">
            <Plus className="mr-2 h-4 w-4" />
            Новая смета
          </Link>
        </Button>
      </PageHeader>

      <Card>
        <CardHeader className="pb-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_minmax(0,12rem)]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Поиск по названию, клиенту или компании" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <Select value={status} onValueChange={(value) => value && setStatus(value)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все статусы</SelectItem>
                <SelectItem value="draft">Черновик</SelectItem>
                <SelectItem value="sent">Отправлено</SelectItem>
                <SelectItem value="accepted">Принято</SelectItem>
                <SelectItem value="rejected">Отклонено</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Название</TableHead>
            <TableHead>Клиент / Компания</TableHead>
            <TableHead className="text-right">Сумма</TableHead>
            <TableHead>Статус</TableHead>
            {me?.role === "owner" ? <TableHead>Автор</TableHead> : null}
            <TableHead>Дата</TableHead>
            <TableHead>Действия</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  <TableCell colSpan={me?.role === "owner" ? 7 : 6}>
                    <Skeleton className="h-10 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : filtered.map((estimate) => (
                <TableRow key={estimate.id} className="cursor-pointer" onClick={() => router.push(`/estimates/${estimate.id}`)}>
                  <TableCell className="font-medium">{estimate.title}</TableCell>
                  <TableCell>
                    <div>{estimate.clientName || "—"}</div>
                    <div className="text-xs text-muted-foreground">{estimate.clientCompany || "—"}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatPrice(estimate.total)}</TableCell>
                  <TableCell><EstimateStatusBadge status={estimate.status} /></TableCell>
                  {me?.role === "owner" ? (
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6"><AvatarFallback>{(estimate.author?.name ?? "?").slice(0, 1).toUpperCase()}</AvatarFallback></Avatar>
                        <span>{estimate.author?.name ?? "—"}</span>
                      </div>
                    </TableCell>
                  ) : null}
                  <TableCell>{new Date(estimate.createdAt).toLocaleDateString("ru-RU")}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2" onClick={(event) => event.stopPropagation()}>
                      <CopyLinkButton publicId={estimate.publicId} />
                      <Link href={`/estimates/${estimate.id}`}>
                        <Button variant="ghost" size="icon"><Pencil className="h-4 w-4" /></Button>
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            </Table>
          </div>
          {!loading && filtered.length === 0 ? (
            <div className="border-t border-dashed p-8 text-center text-sm text-muted-foreground">Ничего не найдено по текущим фильтрам</div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
