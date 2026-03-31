/**
 * Попытка получить список вкладок публичной Google Таблицы без API-ключа (HTML).
 * Может не сработать при изменении вёрстки Google — тогда используйте gid вручную.
 */

import { extractSheetId } from "./google-sheet-export"

export type GoogleSheetTabInfo = { gid: string; name: string }

const FETCH_TIMEOUT_MS = 12_000

/** Нормализация ключа для сопоставления строк между листами. */
export function normalizeSheetRowKey(category: string, serviceName: string): string {
  const a = category.toLowerCase().replace(/[^a-zа-яёіїäöü0-9]+/gi, "")
  const b = serviceName.toLowerCase().replace(/[^a-zа-яёіїäöü0-9]+/gi, "")
  return `${a}|${b}`
}

/**
 * Загружает HTML страницы таблицы и извлекает пары (gid, имя вкладки).
 */
export async function fetchGoogleSheetTabList(sheetUrl: string): Promise<
  | { ok: true; tabs: GoogleSheetTabInfo[] }
  | { ok: false; error: string }
> {
  const sheetId = extractSheetId(sheetUrl)
  if (!sheetId) {
    return { ok: false, error: "Некорректная ссылка на Google Sheets" }
  }

  const pageUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit?usp=sharing`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(pageUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; DiaEstimates/1.0; +https://example.invalid)",
      },
    })
  } catch (e) {
    clearTimeout(timer)
    if (e instanceof Error && e.name === "AbortError") {
      return { ok: false, error: "Таймаут при загрузке списка вкладок" }
    }
    return { ok: false, error: "Не удалось загрузить страницу таблицы" }
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    return { ok: false, error: `Не удалось прочитать таблицу (HTTP ${res.status})` }
  }

  const html = await res.text()
  const tabs = parseTabsFromSpreadsheetHtml(html)
  if (tabs.length === 0) {
    return { ok: false, error: "Не удалось определить вкладки (ограничение доступа или формат страницы)" }
  }
  return { ok: true, tabs: dedupeTabs(tabs) }
}

function dedupeTabs(tabs: GoogleSheetTabInfo[]): GoogleSheetTabInfo[] {
  const seen = new Set<string>()
  const out: GoogleSheetTabInfo[] = []
  for (const t of tabs) {
    if (seen.has(t.gid)) continue
    seen.add(t.gid)
    out.push(t)
  }
  return out
}

/**
 * Извлекает gid и подписи из HTML (несколько эвристик).
 */
function parseTabsFromSpreadsheetHtml(html: string): GoogleSheetTabInfo[] {
  const tabs: GoogleSheetTabInfo[] = []

  // Вкладки внизу: ссылки с gid=
  const linkRe = /<a[^>]+href="[^"]*[#&?]gid=(\d+)[^"]*"[^>]*>([^<]{1,120})<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = linkRe.exec(html)) !== null) {
    const gid = m[1]!
    const name = stripTags(m[2]!.trim())
    if (gid.length >= 6 && name) tabs.push({ gid, name })
  }

  // data-sheet-id="..." рядом с именем
  const dataRe = /data-sheet-id="(\d{6,})"[^>]{0,200}>([^<]{1,120})</gi
  while ((m = dataRe.exec(html)) !== null) {
    tabs.push({ gid: m[1]!, name: stripTags(m[2]!.trim()) })
  }

  // JSON-фрагменты: "sheetId":"1234567890","name":"Лист1"
  const jsonRe = /"sheetId"\s*:\s*"(\d{6,})"[^}]{0,120}"name"\s*:\s*"([^"]*)"/g
  while ((m = jsonRe.exec(html)) !== null) {
    tabs.push({ gid: m[1]!, name: m[2]!.replace(/\\"/g, '"') })
  }

  return tabs
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, "").trim()
}

/** Выбор вкладки «официальной» цены по имени. */
export function pickOfficialTab(tabs: GoogleSheetTabInfo[]): GoogleSheetTabInfo | null {
  if (tabs.length === 0) return null
  const byName = tabs.find((t) =>
    /офиц|базов|основ|клиент|прайс|официальн|стандарт/i.test(t.name)
  )
  if (byName) return byName
  return tabs[0] ?? null
}

/** Выбор вкладки «альтернативной» цены по имени. */
export function pickAlternativeTab(tabs: GoogleSheetTabInfo[]): GoogleSheetTabInfo | null {
  if (tabs.length === 0) return null
  const byName = tabs.find((t) =>
    /альт|рын|market|внутр|дисконт|спец|неофиц/i.test(t.name)
  )
  if (byName) return byName
  if (tabs.length >= 2) {
    const first = tabs[0]!
    return tabs.find((t) => t.gid !== first.gid) ?? null
  }
  return null
}
