"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, LayoutDashboard, FileText, Users, LogOut } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

type User = { name?: string | null; role: string }

/**
 * Renders desktop and mobile app navigation with active links.
 */
export function AppShell({
  user,
  onSignOut,
  children,
}: {
  user: User
  onSignOut: () => Promise<void>
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const links = [
    { href: "/dashboard", label: "Дашборд", icon: LayoutDashboard, ownerOnly: false },
    { href: "/estimates", label: "Сметы", icon: FileText, ownerOnly: false },
    { href: "/users", label: "Пользователи", icon: Users, ownerOnly: true },
  ].filter((link) => (link.ownerOnly ? user.role === "owner" : true))

  function Nav() {
    return (
      <nav className="grid gap-1">
        {links.map((link) => {
          const Icon = link.icon
          const active = pathname.startsWith(link.href)
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              {link.label}
            </Link>
          )
        })}
      </nav>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-4 py-3 md:hidden">
        <div className="font-semibold">Студия ДИА</div>
        <Sheet>
          <SheetTrigger render={<Button variant="outline" size="icon" />}>
            <Menu className="h-4 w-4" />
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <div className="flex h-full flex-col p-4">
              <div className="mb-4">
                <p className="font-semibold">Студия ДИА</p>
                <p className="text-xs text-muted-foreground">Система смет</p>
              </div>
              <Separator className="mb-3" />
              <Nav />
              <div className="flex-1" />
              <Separator className="my-3" />
              <div className="flex items-center gap-3">
                <Avatar className="h-9 w-9">
                  <AvatarFallback>{(user.name ?? "U").slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{user.name ?? "Пользователь"}</p>
                  <Badge variant="secondary" className="text-xs">{user.role}</Badge>
                </div>
              </div>
              <form action={onSignOut} className="mt-3">
                <Button variant="outline" className="w-full gap-2">
                  <LogOut className="h-4 w-4" />
                  Выйти
                </Button>
              </form>
            </div>
          </SheetContent>
        </Sheet>
      </header>

      <div className="grid md:grid-cols-[256px_1fr]">
        <aside data-sidebar className="hidden h-screen border-r md:sticky md:top-0 md:flex md:flex-col md:p-4">
          <div className="mb-4">
            <p className="font-semibold">Студия ДИА</p>
            <p className="text-xs text-muted-foreground">Система смет</p>
          </div>
          <Separator className="mb-3" />
          <Nav />
          <div className="flex-1" />
          <Separator className="my-3" />
          <div className="flex items-center gap-3">
            <Avatar className="h-9 w-9">
              <AvatarFallback>{(user.name ?? "U").slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.name ?? "Пользователь"}</p>
              <Badge variant="secondary" className="text-xs">{user.role}</Badge>
            </div>
          </div>
          <form action={onSignOut} className="mt-3">
            <Button variant="outline" className="w-full gap-2">
              <LogOut className="h-4 w-4" />
              Выйти
            </Button>
          </form>
        </aside>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  )
}
