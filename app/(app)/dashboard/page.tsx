import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  FileText, Send, CheckCircle, TrendingUp, Plus, ArrowRight,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EstimateStatusBadge } from "@/components/estimates/estimate-status-badge"
import { formatPrice } from "@/lib/price-data"
import { cn } from "@/lib/utils"

export default async function DashboardPage() {
  const session = await auth()
  const isOwner = session?.user?.role === "owner"
  const userId = session?.user?.id
  if (!userId) redirect("/login")
  const where = isOwner ? {} : { authorId: userId }

  const [totalCount, sentCount, acceptedCount, acceptedSumAgg, recent] =
    await Promise.all([
      prisma.estimate.count({ where }),
      prisma.estimate.count({ where: { ...where, status: "sent" } }),
      prisma.estimate.count({ where: { ...where, status: "accepted" } }),
      prisma.estimate.aggregate({
        where: { ...where, status: "accepted" },
        _sum: { total: true },
      }),
      prisma.estimate.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          title: true,
          clientName: true,
          clientCompany: true,
          total: true,
          status: true,
          createdAt: true,
          ...(isOwner ? { author: { select: { name: true } } } : {}),
        },
      }),
    ])

  const acceptedTotal = acceptedSumAgg._sum.total ?? 0

  const stats = [
    {
      title: "Всего смет",
      value: String(totalCount),
      icon: FileText,
      desc: isOwner ? "По всем менеджерам" : "Ваши сметы",
      color: "text-foreground",
      bg: "bg-muted",
    },
    {
      title: "Отправлено",
      value: String(sentCount),
      icon: Send,
      desc: "Ожидают ответа",
      color: "text-primary",
      bg: "bg-primary/10",
    },
    {
      title: "Принято",
      value: String(acceptedCount),
      icon: CheckCircle,
      desc: "Успешных сделок",
      color: "text-green-700 dark:text-green-400",
      bg: "bg-green-500/10",
    },
    {
      title: "Сумма принятых",
      value: formatPrice(acceptedTotal),
      icon: TrendingUp,
      desc: "Общая выручка",
      color: "text-emerald-700 dark:text-emerald-400",
      bg: "bg-emerald-500/10",
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Дашборд"
        description={`Добро пожаловать, ${session?.user?.name ?? ""}`}
      >
        <Button asChild>
          <Link href="/estimates/new">
            <Plus className="h-4 w-4 mr-2" />
            Новая смета
          </Link>
        </Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardContent className="pt-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.title}</p>
                  <p className={cn("text-2xl font-bold mt-1 tabular-nums", stat.color)}>
                    {stat.value}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">{stat.desc}</p>
                </div>
                <div className={cn("p-2.5 rounded-lg shrink-0", stat.bg)}>
                  <stat.icon className={cn("h-5 w-5", stat.color)} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base font-semibold">Последние сметы</CardTitle>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/estimates" className="gap-1 flex items-center">
              Смотреть все
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {recent.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              <FileText className="h-8 w-8 mx-auto mb-3 opacity-30" />
              <p>Смет пока нет</p>
              <Button variant="link" asChild className="mt-2">
                <Link href="/estimates/new">Создать первую смету</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Название</TableHead>
                  <TableHead>Клиент</TableHead>
                  <TableHead className="text-right">Сумма</TableHead>
                  <TableHead>Статус</TableHead>
                  {isOwner && <TableHead>Автор</TableHead>}
                  <TableHead>Дата</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((est) => (
                  <TableRow key={est.id}>
                    <TableCell className="font-medium">
                      <Link
                        href={`/estimates/${est.id}`}
                        className="hover:underline"
                      >
                        {est.title}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {est.clientName || est.clientCompany || "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm font-medium">
                      {formatPrice(est.total ?? 0)}
                    </TableCell>
                    <TableCell>
                      <EstimateStatusBadge status={est.status} />
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-sm text-muted-foreground">
                        {est.author.name}
                      </TableCell>
                    )}
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(est.createdAt).toLocaleDateString("ru-RU")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
