import { nanoid } from "nanoid"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAuth } from "@/lib/session"
import { calcEstimate } from "@/lib/calc-estimate"

/**
 * Returns estimates list with role-aware visibility.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error || !session) return error

  const status = req.nextUrl.searchParams.get("status")
  const where: Record<string, unknown> = {}

  if (status) where.status = status
  if (session.user.role !== "owner") where.authorId = session.user.id

  const isOwner = session.user.role === "owner"
  const estimates = await prisma.estimate.findMany({
    where,
    select: {
      id: true,
      publicId: true,
      title: true,
      clientName: true,
      clientCompany: true,
      total: true,
      status: true,
      createdAt: true,
      ...(isOwner ? { author: { select: { name: true } } } : {}),
    },
    orderBy: { createdAt: "desc" },
  })

  return NextResponse.json(estimates)
}

/**
 * Creates estimate with generated public id.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error || !session) return error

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

  const estimate = await prisma.estimate.create({
    data: {
      title: body.title,
      clientName: body.clientName ?? "",
      clientCompany: body.clientCompany ?? "",
      intro: body.intro ?? "",
      note: body.note ?? "",
      discount,
      vatEnabled,
      priceMode: body.priceMode ?? "official",
      total,
      publicId: nanoid(10),
      authorId: session.user.id,
      ...(items.length > 0
        ? {
            items: {
              createMany: { data: items },
            },
          }
        : {}),
    },
    select: { id: true, publicId: true },
  })

  return NextResponse.json(estimate, { status: 201 })
}
