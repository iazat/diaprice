import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireOwner } from "@/lib/session"
import { finalizeImportSession } from "@/lib/import-session"

/**
 * POST — финализировать draft-сессию и импортировать approved строки.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireOwner()
  if (authResult.error) return authResult.error

  const { id } = await context.params
  let body: { sourceName?: string }
  try {
    body = (await request.json()) as { sourceName?: string }
  } catch {
    body = {}
  }

  const finalized = await finalizeImportSession(prisma, {
    sessionId: id,
    userId: authResult.session.user.id,
    sourceName: body.sourceName,
  })
  if (!finalized.ok) {
    return NextResponse.json({ error: finalized.error }, { status: finalized.status })
  }
  return NextResponse.json(finalized.result)
}
