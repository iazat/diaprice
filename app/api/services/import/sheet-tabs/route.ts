import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { fetchGoogleSheetTabList } from "@/lib/google-sheet-tabs"

/**
 * GET — список вкладок публичной таблицы (best-effort HTML-парсинг).
 * Query: sheetUrl
 */
export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const rawUrl = new URL(request.url)
  const sheetUrl = rawUrl.searchParams.get("sheetUrl")?.trim() ?? ""
  if (!sheetUrl) {
    return NextResponse.json({ error: "Нужен параметр sheetUrl" }, { status: 400 })
  }

  const r = await fetchGoogleSheetTabList(sheetUrl)
  if (!r.ok) {
    return NextResponse.json({ error: r.error, tabs: [] }, { status: 502 })
  }
  return NextResponse.json({ tabs: r.tabs })
}
