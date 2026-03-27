import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

/**
 * Returns public estimate data by publicId.
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const estimate = await prisma.estimate.findUnique({
    where: { publicId: id },
    include: { items: true, author: true },
  })

  if (!estimate) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  return NextResponse.json(estimate)
}
