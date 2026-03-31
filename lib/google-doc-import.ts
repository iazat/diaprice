import { normalizeImportPrice } from "@/lib/import-price-csv"

export type GoogleDocExtractResult =
  | { ok: true; docId: string; exportUrl: string; text: string }
  | { ok: false; error: string; status: number }

const DOC_TIMEOUT_MS = 15_000

/** Поддержка основных форматов ссылок Google Docs. */
export function extractGoogleDocId(url: string): string | null {
  const s = String(url ?? "").trim()
  if (!s) return null
  const direct = s.match(/\/document\/d\/([a-zA-Z0-9_-]{20,})/)
  if (direct?.[1]) return direct[1]
  const openId = s.match(/[?&]id=([a-zA-Z0-9_-]{20,})/)
  if (openId?.[1]) return openId[1]
  return null
}

/** Загружает публичный документ в txt-формате. */
export async function fetchPublicGoogleDocText(docUrl: string): Promise<GoogleDocExtractResult> {
  const docId = extractGoogleDocId(docUrl)
  if (!docId) {
    return { ok: false, error: "Некорректная ссылка Google Docs", status: 400 }
  }
  const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DOC_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(exportUrl, { signal: controller.signal, redirect: "follow" })
  } catch (error) {
    clearTimeout(timer)
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, error: "Таймаут при загрузке Google Docs", status: 504 }
    }
    return { ok: false, error: "Не удалось загрузить Google Docs", status: 502 }
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        error: "Документ недоступен: откройте доступ «всем, у кого есть ссылка»",
        status: 400,
      }
    }
    return { ok: false, error: `Ошибка загрузки документа: HTTP ${res.status}`, status: 502 }
  }

  const text = (await res.text()).replace(/\u00a0/g, " ").trim()
  if (!text) {
    return { ok: false, error: "Документ пустой или не содержит текстовых данных", status: 400 }
  }

  return { ok: true, docId, exportUrl, text }
}

export type ParsedDocDraftRow = {
  sourceText: string
  categoryName: string
  serviceName: string
  description: string | null
  unit: string
  price: number | null
  serviceType: string
  status: string
  comment: string | null
  confidence: number
  needsReview: boolean
  reviewReason: string | null
}

const UNCERTAIN_PATTERNS = [
  /\bfrom\b/i,
  /от\s+\d/i,
  /starting at/i,
  /средн/i,
  /обсужда/i,
  /custom/i,
  /индивид/i,
  /договорн/i,
  /to be approved/i,
  /manual/i,
]

function detectUnit(line: string): string {
  const s = line.toLowerCase()
  if (/\/\s*час|\bчас\b|\bhour\b|per hour|часов/.test(s)) return "час"
  if (/\/\s*мес|\bмес\b|monthly|subscription/.test(s)) return "мес"
  if (/пакет|package|bundle/.test(s)) return "пакет"
  if (/день|day/.test(s)) return "день"
  return "шт"
}

function detectServiceType(line: string, hasPrice: boolean): string {
  const s = line.toLowerCase()
  if (/контрактор|подрядчик|contractor|freelance/.test(s)) {
    if (UNCERTAIN_PATTERNS.some((p) => p.test(s)) || !hasPrice) return "contractor_custom"
    return "contractor_fixed"
  }
  if (/час|hour|hr|per hour|почас/.test(s)) return "hourly"
  if (/monthly|ежемесяч|подписк|subscription|retainer/.test(s)) return "subscription"
  if (/пакет|bundle|package/.test(s)) return "package"
  if (UNCERTAIN_PATTERNS.some((p) => p.test(s))) return "custom_quote"
  return "fixed"
}

function looksLikeCategoryLine(line: string): boolean {
  const s = line.trim()
  if (!s) return false
  if (s.length > 120) return false
  if (/[0-9]/.test(s)) return false
  if (/[:：]$/.test(s)) return true
  if (s === s.toUpperCase() && s.length > 2) return true
  return /услуг|services|категор|раздел|направлен/i.test(s)
}

function extractPrice(line: string): number | null {
  const m = line.match(/([\d\s]{1,12}(?:[.,]\d{1,2})?)\s*(?:₽|руб\.?|RUB)?\s*$/i)
  if (!m?.[1]) return null
  const n = normalizeImportPrice(m[1])
  return n.ok ? n.value : null
}

function splitServiceAndComment(line: string): { name: string; comment: string | null } {
  const cleaned = line.replace(/\s+/g, " ").trim()
  const parts = cleaned.split(/\s+[—-]\s+/)
  if (parts.length <= 1) return { name: cleaned.slice(0, 500), comment: null }
  return {
    name: parts[0]!.trim().slice(0, 500),
    comment: parts.slice(1).join(" — ").trim().slice(0, 500) || null,
  }
}

/** Консервативный парсер документа в черновые строки импорта. */
export function parseGoogleDocToDraftRows(rawText: string): ParsedDocDraftRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const rows: ParsedDocDraftRow[] = []
  let currentCategory = "Без категории"

  for (const line of lines) {
    if (looksLikeCategoryLine(line)) {
      currentCategory = line.replace(/[:：]\s*$/, "").trim().slice(0, 200)
      continue
    }
    const price = extractPrice(line)
    const hasPrice = price != null
    const unit = detectUnit(line)
    const serviceType = detectServiceType(line, hasPrice)
    const split = splitServiceAndComment(line.replace(/([\d\s]{1,12}(?:[.,]\d{1,2})?)\s*(?:₽|руб\.?|RUB)?\s*$/i, "").trim())
    const uncertain = UNCERTAIN_PATTERNS.some((p) => p.test(line))

    const reviewReasons: string[] = []
    if (!split.name) reviewReasons.push("serviceName is missing")
    if (!hasPrice) reviewReasons.push("price is missing")
    if (price === 0) reviewReasons.push("price equals 0")
    if (!currentCategory || currentCategory === "Без категории") reviewReasons.push("category is missing")
    if (!unit) reviewReasons.push("unit is missing")
    if (uncertain) reviewReasons.push("uncertain pricing wording")
    if (line.length > 240) reviewReasons.push("long mixed row")
    if (/^\W+$/.test(split.name)) reviewReasons.push("commentary-like row")

    const needsReview = reviewReasons.length > 0
    const confidence = Math.max(0.15, Math.min(0.95, needsReview ? 0.45 : 0.82))

    rows.push({
      sourceText: line.slice(0, 4000),
      categoryName: currentCategory,
      serviceName: split.name || "(пусто)",
      description: null,
      unit: unit || "шт",
      price,
      serviceType,
      status: needsReview ? "needs_review" : "ready",
      comment: split.comment,
      confidence,
      needsReview,
      reviewReason: reviewReasons.length ? reviewReasons.join("; ") : null,
    })
  }

  return rows
}
