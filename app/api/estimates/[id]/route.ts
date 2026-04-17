import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAuth } from "@/lib/session"
import { calcEstimate } from "@/lib/calc-estimate"

/**
 * Checks estimate ownership access for current user.
 */
async function canAccessEstimate(estimateId: string, userId: string, role: string) {
  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId },
    include: { items: true, author: { select: { id: true, name: true } } },
  })
  if (!estimate) return { estimate: null, allowed: false }
  return { estimate, allowed: role === "owner" || estimate.authorId === userId }
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error || !session) return error
  const { id } = await params

  const access = await canAccessEstimate(id, session.user.id, session.user.role)
  if (!access.estimate) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  return NextResponse.json(access.estimate)
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error || !session) return error
  const { id } = await params

  const access = await canAccessEstimate(id, session.user.id, session.user.role)
  if (!access.estimate) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const body = await req.json()
  const items = (body.items ?? []).map((item: Record<string, unknown>) => {
    const rawSid = item.serviceId
    const serviceId =
      rawSid === null || rawSid === undefined || String(rawSid).trim() === "" ? null : String(rawSid)
    return {
      serviceId,
      name: String(item.name),
      unit: String(item.unit),
      price: Number(item.price),
      qty: Number(item.qty ?? 1),
    }
  })
  const discount = Number(body.discount ?? 0)
  const vatEnabled = Boolean(body.vatEnabled)
  // total только с сервера; поле total из тела запроса не используется
  const { total } = calcEstimate(items, discount, vatEnabled)

  const updated = await prisma.estimate.update({
    where: { id },
    data: {
      title: body.title,
      clientName: body.clientName ?? "",
      clientCompany: body.clientCompany ?? "",
      intro: body.intro ?? "",
      note: body.note ?? "",
      discount,
      vatEnabled,
      priceMode: body.priceMode ?? "official",
      status: body.status ?? "draft",
      total,
      items: {
        deleteMany: {},
        ...(items.length > 0 ? { createMany: { data: items } } : {}),
      },
    },
  })

  return NextResponse.json(updated)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error || !session) return error
  const { id } = await params

  const access = await canAccessEstimate(id, session.user.id, session.user.role)
  if (!access.estimate) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  await prisma.estimate.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
