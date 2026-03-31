import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

type RouteParams = { params: Promise<{ id: string }> }

/**
 * GET — один снимок с полным JSON для просмотра (только owner).
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Некорректный id" }, { status: 400 })
  }

  const snap = await prisma.aiPriceImportSnapshot.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true, login: true } },
    },
  })

  if (!snap) {
    return NextResponse.json({ error: "Не найдено" }, { status: 404 })
  }

  const globalWarnings = Array.isArray(snap.globalWarningsJson)
    ? (snap.globalWarningsJson as unknown[]).filter((x): x is string => typeof x === "string")
    : []

  const skipReasons = Array.isArray(snap.skipReasonsJson) ? snap.skipReasonsJson : []

  const rowsJson = snap.rowsJson
  const committedStagedJson = snap.committedStagedJson

  return NextResponse.json({
    snapshot: {
      id: snap.id,
      createdAt: snap.createdAt.toISOString(),
      sourceName: snap.sourceName,
      requestedAdapter: snap.requestedAdapter,
      effectiveAdapter: snap.effectiveAdapter,
      usedFallbackToMock: snap.usedFallbackToMock,
      fallbackReason: snap.fallbackReason,
      mappingPolicy: snap.mappingPolicy,
      allowLowConfidence: snap.allowLowConfidence,
      importedCount: snap.importedCount,
      skippedCount: snap.skippedCount,
      createdBy: snap.createdBy,
      globalWarnings,
      skipReasons,
      rowsJson,
      committedStagedJson,
    },
  })
}
