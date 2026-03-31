import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"

const MAX_LIMIT = 500
const DEFAULT_LIMIT = 100

/**
 * GET — список снимков ИИ-импорта (только owner). Query: limit, requestedProvider, fallback, mappingPolicy, effectiveContains
 */
export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  let limit = Number.parseInt(searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10)
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_LIMIT
  limit = Math.min(limit, MAX_LIMIT)

  const requestedProvider = searchParams.get("requestedProvider")?.trim()
  const fallbackRaw = searchParams.get("fallback")?.trim()
  const mappingPolicy = searchParams.get("mappingPolicy")?.trim()
  const effectiveContains = searchParams.get("effectiveContains")?.trim()

  const where: Prisma.AiPriceImportSnapshotWhereInput = {}
  if (requestedProvider === "mock" || requestedProvider === "openai") {
    where.requestedAdapter = requestedProvider
  }
  if (fallbackRaw === "true" || fallbackRaw === "1") {
    where.usedFallbackToMock = true
  }
  if (fallbackRaw === "false" || fallbackRaw === "0") {
    where.usedFallbackToMock = false
  }
  if (mappingPolicy) {
    where.mappingPolicy = mappingPolicy
  }
  if (effectiveContains) {
    where.effectiveAdapter = { contains: effectiveContains, mode: "insensitive" }
  }

  const rows = await prisma.aiPriceImportSnapshot.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      createdAt: true,
      sourceName: true,
      requestedAdapter: true,
      effectiveAdapter: true,
      usedFallbackToMock: true,
      mappingPolicy: true,
      importedCount: true,
      skippedCount: true,
      createdByUserId: true,
      createdBy: {
        select: { id: true, name: true, login: true },
      },
    },
  })

  return NextResponse.json({ snapshots: rows })
}
