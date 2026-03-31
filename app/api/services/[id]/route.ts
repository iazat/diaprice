import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

type RouteParams = { params: Promise<{ id: string }> }

/**
 * PUT — обновить услугу (owner).
 * DELETE — удалить услугу (owner).
 */
export async function PUT(request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const serviceId = Number.parseInt(id, 10)
  if (Number.isNaN(serviceId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  let body: { name?: string; unit?: string; priceBase?: number; altPrice?: number | null; order?: number; isActive?: boolean }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const data: {
    name?: string
    unit?: string
    priceBase?: number
    altPrice?: number | null
    order?: number
    isActive?: boolean
  } = {}

  if (typeof body.name === "string") data.name = body.name.trim()
  if (typeof body.unit === "string") data.unit = body.unit.trim()
  if (typeof body.priceBase === "number" && !Number.isNaN(body.priceBase)) data.priceBase = body.priceBase
  if (body.altPrice === null) data.altPrice = null
  else if (typeof body.altPrice === "number" && !Number.isNaN(body.altPrice)) data.altPrice = body.altPrice
  if (typeof body.order === "number" && !Number.isNaN(body.order)) data.order = body.order
  if (typeof body.isActive === "boolean") data.isActive = body.isActive

  try {
    const service = await prisma.service.update({
      where: { id: serviceId },
      data,
    })
    return NextResponse.json(service)
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const serviceId = Number.parseInt(id, 10)
  if (Number.isNaN(serviceId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  try {
    await prisma.service.delete({ where: { id: serviceId } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
}
