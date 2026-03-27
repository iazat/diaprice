import { auth } from "@/lib/auth"
import { NextResponse } from "next/server"

/**
 * Returns current authenticated user profile.
 */
export async function GET() {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({
    id: session.user.id,
    name: session.user.name,
    role: session.user.role,
  })
}
