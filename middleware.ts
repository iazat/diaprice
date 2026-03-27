import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"

/**
 * Guards app routes and owner-only users section.
 */
export default auth((req) => {
  const isLoggedIn = Boolean(req.auth)
  const path = req.nextUrl.pathname
  const isLoginPage = path === "/login"
  const isPublicPage = path.startsWith("/public")
  const isUsersPage = path.startsWith("/users")

  if (isPublicPage) return NextResponse.next()

  if (!isLoggedIn && !isLoginPage) {
    return NextResponse.redirect(new URL("/login", req.url))
  }

  if (isLoggedIn && isLoginPage) {
    return NextResponse.redirect(new URL("/dashboard", req.url))
  }

  if (isUsersPage && req.auth?.user?.role !== "owner") {
    return NextResponse.redirect(new URL("/dashboard", req.url))
  }

  return NextResponse.next()
})

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
}
