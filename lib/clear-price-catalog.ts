/**
 * Полное удаление услуг и категорий прайс-каталога.
 * EstimateItem не ссылается на Service по FK — сметы не ломаются.
 */

import type { PrismaClient } from "@prisma/client"

export type ClearPriceCatalogResult = {
  deletedServices: number
  deletedCategories: number
}

export async function clearPriceCatalog(prisma: PrismaClient): Promise<ClearPriceCatalogResult> {
  return prisma.$transaction(async (tx) => {
    const svc = await tx.service.deleteMany({})
    const cat = await tx.serviceCategory.deleteMany({})
    return { deletedServices: svc.count, deletedCategories: cat.count }
  })
}
