import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireOwner } from "@/lib/session"
import { createGoogleDocImportSession } from "@/lib/import-session"

/**
 * POST — создать draft-сессию импорта из публичного Google Docs.
 */
export async function POST(request: Request) {
  const authResult = await requireOwner()
  if (authResult.error) return authResult.error

  let body: { docUrl?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const docUrl = String(body.docUrl ?? "").trim()
  if (!docUrl) {
    return NextResponse.json({ error: "Нужен docUrl" }, { status: 400 })
  }

  const created = await createGoogleDocImportSession(prisma, {
    userId: authResult.session.user.id,
    docUrl,
  })
  if (!created.ok) {
    return NextResponse.json({ error: created.error }, { status: created.status })
  }
  return NextResponse.json({ sessionId: created.sessionId })
}
