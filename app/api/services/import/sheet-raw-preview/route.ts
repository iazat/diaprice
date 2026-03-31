import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { suggestSheetStructureMapping } from "@/lib/sheet-structure-mapping"
import { resolveSheetPreviewCsvs, type SheetSourceMode } from "@/lib/resolve-ai-preview-sheet"

function isSheetSourceMode(s: string): s is SheetSourceMode {
  return s === "link" || s === "official" || s === "alternative" || s === "both"
}

/**
 * POST — сырой предпросмотр листа(ов) до ИИ-анализа: первые строки CSV в виде сетки + suggested mapping.
 * Только owner.
 */
export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: {
    sheetUrl?: string
    sheetSource?: string
    gidOfficial?: string
    gidAlternative?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const sheetUrl = typeof body.sheetUrl === "string" ? body.sheetUrl.trim() : ""
  if (!sheetUrl) {
    return NextResponse.json({ error: "Укажите ссылку на Google Sheets" }, { status: 400 })
  }

  const sheetSourceRaw = typeof body.sheetSource === "string" ? body.sheetSource.trim() : ""
  const sheetSource: SheetSourceMode | undefined =
    sheetSourceRaw && isSheetSourceMode(sheetSourceRaw) ? sheetSourceRaw : undefined
  const gidOfficial = typeof body.gidOfficial === "string" ? body.gidOfficial : undefined
  const gidAlternative = typeof body.gidAlternative === "string" ? body.gidAlternative : undefined

  const resolved = await resolveSheetPreviewCsvs({
    sheetUrl,
    sheetSource,
    gidOfficial,
    gidAlternative,
  })
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status })
  }

  const sheets = resolved.sheets.map((s) => {
    const suggestedMapping = s.grid.length > 0 ? suggestSheetStructureMapping(s.grid) : {}
    return {
      role: s.role,
      gid: s.gid,
      label: s.label,
      grid: s.grid,
      rowCount: s.rowCount,
      colCount: s.colCount,
      suggestedMapping,
    }
  })

  return NextResponse.json({
    summary: resolved.summary,
    sheets,
  })
}
