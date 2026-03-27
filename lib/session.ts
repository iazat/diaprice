import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"

/**
 * Loads current session and ensures user is authenticated.
 */
export async function requireAuth() {
  const session = await auth()
  if (!session?.user) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
  }
  return { session, error: null }
}

/**
 * Validates owner role for admin-only endpoints.
 */
export async function requireOwner() {
  const authResult = await requireAuth()
  if (authResult.error) return authResult
  if (authResult.session.user.role !== "owner") {
    return { session: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) }
  }
  return authResult
}
