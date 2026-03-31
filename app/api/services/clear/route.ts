import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { clearPriceCatalog } from "@/lib/clear-price-catalog"
import { prisma } from "@/lib/prisma"

/**
 * POST — удалить все услуги и категории прайс-каталога (только owner).
 * Сметы и EstimateItem не затрагиваются (нет FK на Service).
 */
export async function POST() {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const result = await clearPriceCatalog(prisma)
    return NextResponse.json({
      ok: true,
      deletedServices: result.deletedServices,
      deletedCategories: result.deletedCategories,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: `Не удалось очистить каталог: ${msg}` }, { status: 500 })
  }
}
