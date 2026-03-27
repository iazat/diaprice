import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"

const prisma = new PrismaClient()

/**
 * Seeds initial users for studio estimates system.
 */
async function main() {
  const users = [
    { login: "azat", name: "Азат", role: "owner", password: "dia2026owner" },
    { login: "manager1", name: "Менеджер 1", role: "manager", password: "dia2026m1" },
    { login: "manager2", name: "Менеджер 2", role: "manager", password: "dia2026m2" },
  ] as const

  for (const user of users) {
    await prisma.user.upsert({
      where: { login: user.login },
      update: {},
      create: {
        login: user.login,
        name: user.name,
        role: user.role,
        password: await bcrypt.hash(user.password, 12),
      },
    })
  }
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
