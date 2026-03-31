/**
 * Разрешение URL Google Sheets для ИИ-предпросмотра: одна вкладка или объединение офиц./альт.
 */

import { parsePriceImportCsv, trimTrailingEmptyColumns } from "./import-price-csv"
import { extractGid, extractSheetId, fetchGoogleSheetCsvText } from "./google-sheet-export"
import {
  fetchGoogleSheetTabList,
  pickAlternativeTab,
  pickOfficialTab,
} from "./google-sheet-tabs"
export type SheetSourceMode = "link" | "official" | "alternative" | "both"

export type ResolvedAiPreviewSheet =
  | {
      kind: "csv_text"
      rawText: string
      summary: string[]
      /** Для структурного разбора: слой источника */
      layerHint?: "official" | "alternative"
    }
  | {
      kind: "merged_sheets"
      officialCsv: string
      altCsv: string
      summary: string[]
    }

function sheetEditUrl(sheetId: string, gid: string): string {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/edit?gid=${gid}`
}

function httpStatusForFetchError(error: string, status?: number): number {
  if (error.includes("Некорректная ссылка")) return 400
  if (error.includes("Таймаут")) return 504
  if (status === 403 || status === 401) return 400
  return 502
}

const PREVIEW_MAX_ROWS = 40

export type SheetPreviewSheet = {
  role: "link" | "official" | "alternative"
  gid: string
  label: string
  /** Усечённая сетка для UI */
  grid: string[][]
  rowCount: number
  colCount: number
}

/**
 * Загружает CSV(ы) и возвращает сырые сетки для предпросмотра до анализа (без ИИ).
 */
export async function resolveSheetPreviewCsvs(params: {
  sheetUrl: string
  sheetSource?: SheetSourceMode
  gidOfficial?: string
  gidAlternative?: string
}): Promise<
  | { ok: true; sheets: SheetPreviewSheet[]; summary: string[] }
  | { ok: false; error: string; status: number }
> {
  const sheetUrl = params.sheetUrl.trim()
  const sheetId = extractSheetId(sheetUrl)
  if (!sheetId) {
    return { ok: false, error: "Некорректная ссылка на Google Sheets", status: 400 }
  }

  const mode: SheetSourceMode = params.sheetSource ?? "link"

  const toGrid = (csv: string): { grid: string[][]; rowCount: number; colCount: number } => {
    const { rows, structuralError } = parsePriceImportCsv(csv)
    if (structuralError || rows.length === 0) {
      return { grid: [], rowCount: 0, colCount: 0 }
    }
    const grid = rows.map((r) => trimTrailingEmptyColumns(r.map((c) => c.trim())))
    const slice = grid.slice(0, PREVIEW_MAX_ROWS)
    const colCount =
      slice.length === 0 ? 0 : Math.max(0, ...slice.map((r) => r.length))
    return { grid: slice, rowCount: grid.length, colCount }
  }

  if (mode === "link") {
    const fetched = await fetchGoogleSheetCsvText(sheetUrl)
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    const gid = extractGid(sheetUrl) ?? "0"
    const { grid, rowCount, colCount } = toGrid(fetched.text)
    return {
      ok: true,
      sheets: [
        {
          role: "link",
          gid,
          label: "Вкладка из ссылки",
          grid,
          rowCount,
          colCount,
        },
      ],
      summary: ["Использована вкладка из ссылки (gid в URL или первая по умолчанию)."],
    }
  }

  const tabsListed = await fetchGoogleSheetTabList(sheetUrl)
  const tabs = tabsListed.ok ? tabsListed.tabs : []

  if (mode === "official") {
    let gid = params.gidOfficial?.trim() || extractGid(sheetUrl) || pickOfficialTab(tabs)?.gid || tabs[0]?.gid
    if (!gid) {
      return {
        ok: false,
        error:
          "Не удалось определить вкладку «официального» прайса. Укажите gid или откройте таблицу с нужной вкладкой.",
        status: 400,
      }
    }
    const fetched = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gid))
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    const { grid, rowCount, colCount } = toGrid(fetched.text)
    return {
      ok: true,
      sheets: [{ role: "official", gid, label: `Официальный (gid=${gid})`, grid, rowCount, colCount }],
      summary: [`Официальный прайс: вкладка gid=${gid}.`],
    }
  }

  if (mode === "alternative") {
    let gid = params.gidAlternative?.trim() || extractGid(sheetUrl) || pickAlternativeTab(tabs)?.gid || tabs[1]?.gid
    if (!gid) {
      return {
        ok: false,
        error: "Не удалось определить вкладку альтернативного прайса. Укажите gid второй вкладки.",
        status: 400,
      }
    }
    const fetched = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gid))
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    const { grid, rowCount, colCount } = toGrid(fetched.text)
    return {
      ok: true,
      sheets: [{ role: "alternative", gid, label: `Альтернативный (gid=${gid})`, grid, rowCount, colCount }],
      summary: [`Альтернативный прайс: вкладка gid=${gid}.`],
    }
  }

  let gOff = params.gidOfficial?.trim() || pickOfficialTab(tabs)?.gid || tabs[0]?.gid
  let gAlt = params.gidAlternative?.trim() || pickAlternativeTab(tabs)?.gid || tabs[1]?.gid
  if (gOff && gAlt && gOff === gAlt && tabs.length >= 2) {
    gAlt = tabs.find((t) => t.gid !== gOff)?.gid ?? gAlt
  }
  if (!gOff || !gAlt || gOff === gAlt) {
    return {
      ok: false,
      error:
        "Нужны две разные вкладки (официальный и альтернативный прайс). Укажите gid в полях или переименуйте листы.",
      status: 400,
    }
  }

  const off = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gOff))
  const alt = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gAlt))
  if (!off.ok) return { ok: false, error: off.error, status: httpStatusForFetchError(off.error, off.status) }
  if (!alt.ok) return { ok: false, error: alt.error, status: httpStatusForFetchError(alt.error, alt.status) }

  const offG = toGrid(off.text)
  const altG = toGrid(alt.text)

  return {
    ok: true,
    sheets: [
      {
        role: "official",
        gid: gOff,
        label: `Официальный (gid=${gOff})`,
        grid: offG.grid,
        rowCount: offG.rowCount,
        colCount: offG.colCount,
      },
      {
        role: "alternative",
        gid: gAlt,
        label: `Альтернативный (gid=${gAlt})`,
        grid: altG.grid,
        rowCount: altG.rowCount,
        colCount: altG.colCount,
      },
    ],
    summary: [`Два листа: официальный gid=${gOff}, альтернативный gid=${gAlt}.`],
  }
}

/**
 * Загружает CSV(ы) по режиму: как в ссылке, только официальный лист, только альтернативный или оба с merge.
 */
export async function resolveAiPreviewSheetInput(params: {
  sheetUrl: string
  sheetSource?: SheetSourceMode
  gidOfficial?: string
  gidAlternative?: string
}): Promise<{ ok: true; data: ResolvedAiPreviewSheet } | { ok: false; error: string; status: number }> {
  const sheetUrl = params.sheetUrl.trim()
  const sheetId = extractSheetId(sheetUrl)
  if (!sheetId) {
    return { ok: false, error: "Некорректная ссылка на Google Sheets", status: 400 }
  }

  const mode: SheetSourceMode = params.sheetSource ?? "link"

  if (mode === "link") {
    const fetched = await fetchGoogleSheetCsvText(sheetUrl)
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    return {
      ok: true,
      data: {
        kind: "csv_text",
        rawText: fetched.text,
        summary: ["Использована вкладка из ссылки (gid в URL или первая вкладка по умолчанию)."],
      },
    }
  }

  const tabsListed = await fetchGoogleSheetTabList(sheetUrl)
  const tabs = tabsListed.ok ? tabsListed.tabs : []

  if (mode === "official") {
    let gid = params.gidOfficial?.trim() || extractGid(sheetUrl) || pickOfficialTab(tabs)?.gid || tabs[0]?.gid
    if (!gid) {
      return {
        ok: false,
        error:
          "Не удалось определить вкладку «официального» прайса. Укажите gid в расширенных настройках или откройте таблицу по ссылке с нужной вкладкой.",
        status: 400,
      }
    }
    const fetched = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gid))
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    return {
      ok: true,
      data: {
        kind: "csv_text",
        rawText: fetched.text,
        summary: [`Официальный прайс: вкладка gid=${gid}.`],
        layerHint: "official",
      },
    }
  }

  if (mode === "alternative") {
    let gid = params.gidAlternative?.trim() || extractGid(sheetUrl) || pickAlternativeTab(tabs)?.gid || tabs[1]?.gid
    if (!gid) {
      return {
        ok: false,
        error:
          "Не удалось определить вкладку альтернативного прайса. Укажите gid второй вкладки вручную или выберите режим «Вкладка из ссылки».",
        status: 400,
      }
    }
    const fetched = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gid))
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, status: httpStatusForFetchError(fetched.error, fetched.status) }
    }
    return {
      ok: true,
      data: {
        kind: "csv_text",
        rawText: fetched.text,
        summary: [`Альтернативный прайс: вкладка gid=${gid}.`],
        layerHint: "alternative",
      },
    }
  }

  // both
  let gOff = params.gidOfficial?.trim() || pickOfficialTab(tabs)?.gid || tabs[0]?.gid
  let gAlt = params.gidAlternative?.trim() || pickAlternativeTab(tabs)?.gid || tabs[1]?.gid
  if (gOff && gAlt && gOff === gAlt && tabs.length >= 2) {
    gAlt = tabs.find((t) => t.gid !== gOff)?.gid ?? gAlt
  }
  if (!gOff || !gAlt || gOff === gAlt) {
    return {
      ok: false,
      error:
        "Нужны две разные вкладки (официальный и альтернативный прайс). Укажите gid в полях ниже или переименуйте листы так, чтобы в названии были «офиц» и «альт»/«рын».",
      status: 400,
    }
  }

  const off = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gOff))
  const alt = await fetchGoogleSheetCsvText(sheetEditUrl(sheetId, gAlt))
  if (!off.ok) return { ok: false, error: off.error, status: httpStatusForFetchError(off.error, off.status) }
  if (!alt.ok) return { ok: false, error: alt.error, status: httpStatusForFetchError(alt.error, alt.status) }

  return {
    ok: true,
    data: {
      kind: "merged_sheets",
      officialCsv: off.text,
      altCsv: alt.text,
      summary: [
        `Два листа загружены отдельно: официальный gid=${gOff}, альтернативный gid=${gAlt}. Разбор и сопоставление выполняются на сервере после извлечения.`,
      ],
    },
  }
}
