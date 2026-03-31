/**
 * Преобразование букв столбцов Excel (A, B, …, Z, AA, …) в 0-based индекс и обратно.
 */

/** A → 0, B → 1, …, Z → 25, AA → 26 */
export function columnLetterToIndex(letters: string): number {
  const s = letters.trim().toUpperCase().replace(/[^A-Z]/g, "")
  if (!s) return -1
  let n = 0
  for (let i = 0; i < s.length; i++) {
    n = n * 26 + (s.charCodeAt(i) - 64)
  }
  return n - 1
}

/** 0 → A, 25 → Z, 26 → AA */
export function indexToColumnLetter(index: number): string {
  if (index < 0 || !Number.isFinite(index)) return "A"
  let n = Math.floor(index) + 1
  let s = ""
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s || "A"
}

/** Список букв для первых maxCols столбцов (для UI селектов). */
export function columnLettersUpTo(maxCols: number): string[] {
  const n = Math.min(Math.max(1, maxCols), 78)
  return Array.from({ length: n }, (_, i) => indexToColumnLetter(i))
}
