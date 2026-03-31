/**
 * Публичный экспорт Google Sheets в CSV (текст).
 * Используется простым импортом и ИИ-предпросмотром по URL.
 */

export function extractSheetId(url: string): string | null {
  const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  return m?.[1] ?? null
}

export function extractGid(url: string): string | null {
  const m = url.match(/[?&]gid=(\d+)/)
  return m?.[1] ?? null
}

export type FetchGoogleSheetCsvResult =
  | { ok: true; text: string }
  | { ok: false; error: string; status?: number }

const FETCH_TIMEOUT_MS = 10_000

/** Загружает CSV по ссылке на таблицу (должна быть доступна по ссылке для просмотра). */
export async function fetchGoogleSheetCsvText(sheetUrl: string): Promise<FetchGoogleSheetCsvResult> {
  const url = String(sheetUrl ?? "").trim()
  const sheetId = extractSheetId(url)
  if (!sheetId) {
    return { ok: false, error: "Некорректная ссылка на Google Sheets" }
  }

  const gid = extractGid(url)
  let exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`
  if (gid) exportUrl += `&gid=${gid}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(exportUrl, { signal: controller.signal, redirect: "follow" })
  } catch (error) {
    clearTimeout(timer)
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, error: "Таймаут 10 с: сеть недоступна или ответ слишком долгий" }
    }
    return { ok: false, error: "Не удалось загрузить таблицу" }
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        error:
          "Таблица недоступна: включите доступ «Всем, у кого есть ссылка» (просмотр) в настройках Google Таблицы",
        status: res.status,
      }
    }
    return { ok: false, error: `Ошибка загрузки CSV: HTTP ${res.status}`, status: res.status }
  }

  const text = await res.text()
  return { ok: true, text }
}
