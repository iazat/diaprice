import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

type RouteParams = { params: Promise<{ id: string }> }

/**
 * PUT — обновить категорию (owner).
 * DELETE — удалить категорию каскадно (owner).
 */
export async function PUT(request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const categoryId = Number.parseInt(id, 10)
  if (Number.isNaN(categoryId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  let body: { name?: string; order?: number; isActive?: boolean }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const data: { name?: string; order?: number; isActive?: boolean } = {}
  if (typeof body.name === "string") data.name = body.name.trim()
  if (typeof body.order === "number" && !Number.isNaN(body.order)) data.order = body.order
  if (typeof body.isActive === "boolean") data.isActive = body.isActive

  try {
    const category = await prisma.serviceCategory.update({
      where: { id: categoryId },
      data,
    })
    return NextResponse.json(category)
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
  const categoryId = Number.parseInt(id, 10)
  if (Number.isNaN(categoryId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  try {
    await prisma.serviceCategory.delete({ where: { id: categoryId } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
}
