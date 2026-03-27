import Link from "next/link"
import { FileText, Send, CheckCircle, TrendingUp, Inbox } from "lucide-react"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPrice } from "@/lib/price-data"
import { EstimateStatusBadge } from "@/components/estimate-status-badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

/**
 * Dashboard with KPI cards and latest estimates.
 */
export default async function DashboardPage() {
  const session = await auth()
  const where = session?.user.role === "owner" ? {} : { authorId: session?.user.id ?? "" }

  const all = await prisma.estimate.findMany({
    where,
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  })
  const latest = all.slice(0, 5)
  const sent = all.filter((item) => item.status === "sent").length
  const accepted = all.filter((item) => item.status === "accepted")
  const acceptedTotal = accepted.reduce((sum, item) => sum + item.total, 0)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Дашборд</h1>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-sm">Всего смет</CardTitle><FileText className="h-4 w-4 text-muted-foreground" /></CardHeader><CardContent className="text-2xl font-bold">{all.length}</CardContent></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-sm">Отправлено</CardTitle><Send className="h-4 w-4 text-blue-600" /></CardHeader><CardContent className="text-2xl font-bold">{sent}</CardContent></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-sm">Принято</CardTitle><CheckCircle className="h-4 w-4 text-green-600" /></CardHeader><CardContent className="text-2xl font-bold">{accepted.length}</CardContent></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-sm">Сумма принятых</CardTitle><TrendingUp className="h-4 w-4 text-emerald-600" /></CardHeader><CardContent className="text-2xl font-bold">{formatPrice(acceptedTotal)}</CardContent></Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Последние сметы</CardTitle>
          <Link href="/estimates"><Button variant="ghost">Смотреть все →</Button></Link>
        </CardHeader>
        <CardContent>
          {latest.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Inbox className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Пока нет смет</p>
              <Link href="/estimates/new"><Button>Создать первую смету</Button></Link>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Название</TableHead>
                  <TableHead>Клиент</TableHead>
                  <TableHead>Сумма</TableHead>
                  <TableHead>Статус</TableHead>
                  {session?.user.role === "owner" ? <TableHead>Автор</TableHead> : null}
                  <TableHead>Дата</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {latest.map((estimate) => (
                  <TableRow key={estimate.id}>
                    <TableCell><Link className="underline" href={`/estimates/${estimate.id}`}>{estimate.title}</Link></TableCell>
                    <TableCell>{estimate.clientName || "—"}</TableCell>
                    <TableCell>{formatPrice(estimate.total)}</TableCell>
                    <TableCell><EstimateStatusBadge status={estimate.status} /></TableCell>
                    {session?.user.role === "owner" ? <TableCell>{estimate.author.name}</TableCell> : null}
                    <TableCell>{new Date(estimate.createdAt).toLocaleDateString("ru-RU")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
