"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, LayoutDashboard, FileText, Users, LogOut, Tag, Building2 } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Card, CardContent } from "@/components/ui/card"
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
  /** Редактор сметы на всю ширину main; список смет и дашборд остаются в max-w-7xl */
  const fullWidthEstimateEditor =
    pathname === "/estimates/new" || /^\/estimates\/[^/]+$/.test(pathname)
  const links = [
    { href: "/dashboard", label: "Дашборд", icon: LayoutDashboard, ownerOnly: false },
    { href: "/estimates", label: "Сметы", icon: FileText, ownerOnly: false },
    { href: "/prices", label: "Прайс-лист", icon: Tag, ownerOnly: true },
    { href: "/company", label: "Компания", icon: Building2, ownerOnly: true },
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
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden">
        <div>
          <p className="font-semibold leading-tight">Студия ДИА</p>
          <p className="text-xs text-muted-foreground">Сметы</p>
        </div>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon">
              <Menu className="h-4 w-4" />
            </Button>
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
              <Card className="border shadow-none">
                <CardContent className="space-y-3 pt-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarFallback>{(user.name ?? "U").slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{user.name ?? "Пользователь"}</p>
                      <Badge variant="secondary" className="text-xs capitalize">
                        {user.role === "owner" ? "Владелец" : "Менеджер"}
                      </Badge>
                    </div>
                  </div>
                  <form action={onSignOut}>
                    <Button variant="outline" className="w-full gap-2" type="submit">
                      <LogOut className="h-4 w-4" />
                      Выйти
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </SheetContent>
        </Sheet>
      </header>

      <div className="grid md:grid-cols-[minmax(0,16rem)_1fr]">
        <aside
          data-sidebar
          className="hidden h-[100dvh] border-r bg-background md:sticky md:top-0 md:flex md:flex-col md:gap-4 md:p-4"
        >
          <div className="rounded-xl border bg-card px-3 py-3 shadow-sm">
            <p className="font-semibold leading-tight">Студия ДИА</p>
            <p className="text-xs text-muted-foreground">Система смет</p>
          </div>
          <Separator />
          <Nav />
          <div className="flex-1" />
          <Card className="border shadow-none">
            <CardContent className="space-y-3 pt-4">
              <div className="flex items-center gap-3">
                <Avatar className="h-9 w-9">
                  <AvatarFallback>{(user.name ?? "U").slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{user.name ?? "Пользователь"}</p>
                  <Badge variant="secondary" className="text-xs capitalize">
                    {user.role === "owner" ? "Владелец" : "Менеджер"}
                  </Badge>
                </div>
              </div>
              <form action={onSignOut}>
                <Button variant="outline" className="w-full gap-2" type="submit">
                  <LogOut className="h-4 w-4" />
                  Выйти
                </Button>
              </form>
            </CardContent>
          </Card>
        </aside>
        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          <div
            className={cn(
              "mx-auto w-full",
              fullWidthEstimateEditor ? "max-w-none" : "max-w-7xl"
            )}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
