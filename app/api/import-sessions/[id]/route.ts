import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireOwner } from "@/lib/session"
import { getImportSession } from "@/lib/import-session"

/**
 * GET — получить draft-сессию с items.
 */
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireOwner()
  if (authResult.error) return authResult.error

  const { id } = await context.params
  const session = await getImportSession(prisma, id, authResult.session.user.id)
  if (!session) {
    return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 })
  }
  return NextResponse.json({ session })
}
