import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"

/**
 * Redirects root to login or dashboard based on session.
 */
export default async function Home() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  redirect("/dashboard")
}
