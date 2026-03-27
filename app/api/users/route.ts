import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { requireOwner } from "@/lib/session"

/**
 * Lists users for owner management.
 */
export async function GET() {
  const { error } = await requireOwner()
  if (error) return error

  const users = await prisma.user.findMany({
    include: { _count: { select: { estimates: true } } },
    orderBy: { createdAt: "asc" },
  })
  return NextResponse.json(users)
}

/**
 * Creates a new user with hashed password.
 */
export async function POST(req: NextRequest) {
  const { error } = await requireOwner()
  if (error) return error

  const body = await req.json()
  try {
    const user = await prisma.user.create({
      data: {
        name: body.name,
        login: body.login,
        role: body.role,
        password: await bcrypt.hash(body.password, 12),
      },
      select: { id: true, name: true, login: true, role: true, createdAt: true },
    })

    return NextResponse.json(user, { status: 201 })
  } catch {
    return NextResponse.json({ error: "Логин уже занят" }, { status: 400 })
  }
}
