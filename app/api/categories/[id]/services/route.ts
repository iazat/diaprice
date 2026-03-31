import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET — услуги категории (owner).
 * POST — создать услугу (owner).
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const categoryId = Number.parseInt(id, 10)
  if (Number.isNaN(categoryId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  const services = await prisma.service.findMany({
    where: { categoryId },
    orderBy: { order: "asc" },
  })

  return NextResponse.json({ services })
}

export async function POST(request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const categoryId = Number.parseInt(id, 10)
  if (Number.isNaN(categoryId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  let body: { name?: string; unit?: string; priceBase?: number; altPrice?: number | null; order?: number }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const name = String(body.name ?? "").trim()
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 })
  }

  const unit = String(body.unit ?? "шт").trim() || "шт"
  const priceBase = typeof body.priceBase === "number" && !Number.isNaN(body.priceBase) ? body.priceBase : NaN
  if (Number.isNaN(priceBase)) {
    return NextResponse.json({ error: "priceBase is required" }, { status: 400 })
  }

  const order = typeof body.order === "number" && !Number.isNaN(body.order) ? body.order : 0

  let altPrice: number | null | undefined = undefined
  if (body.altPrice === null) altPrice = null
  else if (typeof body.altPrice === "number" && !Number.isNaN(body.altPrice)) altPrice = body.altPrice

  try {
    const service = await prisma.service.create({
      data: {
        categoryId,
        name,
        unit,
        priceBase,
        ...(altPrice !== undefined ? { altPrice } : {}),
        order,
      },
    })
    return NextResponse.json(service)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Create failed"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
