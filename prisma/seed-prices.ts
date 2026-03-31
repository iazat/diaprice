import { PrismaClient } from "@prisma/client"
import { PRICE_LIST } from "../lib/price-data"

const prisma = new PrismaClient()

/**
 * Импортирует категории и услуги из статичного PRICE_LIST в БД (upsert по имени).
 */
async function main() {
  let catCount = 0
  let svcCount = 0

  for (let ci = 0; ci < PRICE_LIST.length; ci++) {
    const block = PRICE_LIST[ci]
    const category = await prisma.serviceCategory.upsert({
      where: { name: block.category },
      create: {
        name: block.category,
        order: ci,
        isActive: true,
      },
      update: {
        order: ci,
      },
    })
    catCount += 1

    for (let ii = 0; ii < block.items.length; ii++) {
      const item = block.items[ii]
      await prisma.service.upsert({
        where: {
          categoryId_name: {
            categoryId: category.id,
            name: item.name,
          },
        },
        create: {
          categoryId: category.id,
          name: item.name,
          unit: item.unit,
          priceBase: item.price,
          order: ii,
          isActive: true,
        },
        update: {
          unit: item.unit,
          priceBase: item.price,
          order: ii,
        },
      })
      svcCount += 1
    }
  }

  console.log(`Добавлено ${catCount} категорий, ${svcCount} услуг`)
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (error) => {
    console.error(error)
    await prisma.$disconnect()
    process.exit(1)
  })
