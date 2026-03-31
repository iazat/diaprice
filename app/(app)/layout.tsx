import { redirect } from "next/navigation"
import { auth, signOut } from "@/lib/auth"
import { AppShell } from "@/components/layout/app-shell"

/**
 * Authenticated app layout with role-aware navigation.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  async function onSignOut() {
    "use server"
    await signOut({ redirectTo: "/login" })
  }

  return (
    <AppShell user={{ name: session.user.name, role: session.user.role }} onSignOut={onSignOut}>
      {children}
    </AppShell>
  )
}
