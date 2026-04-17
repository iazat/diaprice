import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { CompanySettingsForm } from "./company-settings-form"

/**
 * Глобальные реквизиты компании — только owner.
 */
export default async function CompanyPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "owner") redirect("/dashboard")

  return <CompanySettingsForm />
}
