/**
 * Ошибка разбора JSON ответа модели извлечения прайса (не откатываемся на mock без явного решения маршрута).
 */
export class PriceExtractionParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PriceExtractionParseError"
  }
}
