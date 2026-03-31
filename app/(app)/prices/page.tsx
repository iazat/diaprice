import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { PricesClient } from "./prices-client"

/**
 * Управление прайсом — только owner.
 */
export default async function PricesPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "owner") redirect("/dashboard")

  return <PricesClient />
}
