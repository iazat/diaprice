import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

/**
 * GET — каталог для калькулятора (активные) или полный для owner (?full=1).
 * POST — создать категорию (owner).
 */
export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const full = searchParams.get("full") === "1" && session.user.role === "owner"

  const categories = await prisma.serviceCategory.findMany({
    where: full ? {} : { isActive: true },
    orderBy: { order: "asc" },
    include: {
      services: {
        where: full ? {} : { isActive: true },
        orderBy: { order: "asc" },
      },
    },
  })

  return NextResponse.json({ categories })
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: { name?: string; order?: number }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const name = String(body.name ?? "").trim()
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 })
  }

  const order = typeof body.order === "number" && !Number.isNaN(body.order) ? body.order : 0

  const category = await prisma.serviceCategory.create({
    data: { name, order },
  })

  return NextResponse.json(category)
}
