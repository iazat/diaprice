import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { fetchGoogleSheetCsvText } from "@/lib/google-sheet-export"
import {
  normalizeImportPrice,
  parsePriceImportCsv,
  trimTrailingEmptyColumns,
} from "@/lib/import-price-csv"
import { inferDiaSevenColumnSheetImport } from "@/lib/sheet-structure-mapping"

function isHeaderRow(cells: string[]): boolean {
  const a = cells[0]?.toLowerCase() ?? ""
  const b = cells[1]?.toLowerCase() ?? ""
  return a.includes("категор") || a.includes("category") || b.includes("назван")
}

/**
 * POST — импорт прайса из публичной Google Таблицы (CSV), только owner.
 */
export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user || session.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: { sheetUrl?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const url = String(body.sheetUrl ?? "").trim()
  const fetched = await fetchGoogleSheetCsvText(url)
  if (!fetched.ok) {
    let status = 502
    if (fetched.error.includes("Некорректная ссылка")) status = 400
    else if (fetched.error.includes("Таймаут")) status = 504
    else if (fetched.status === 403 || fetched.status === 401) status = 400
    return NextResponse.json(
      { error: fetched.error, imported: 0, categories: 0, errors: [] },
      { status }
    )
  }

  const text = fetched.text
  const { rows: parsedRows, structuralError } = parsePriceImportCsv(text)

  if (structuralError) {
    return NextResponse.json(
      { error: structuralError, imported: 0, categories: 0, errors: [] },
      { status: 400 }
    )
  }

  if (parsedRows.length < 2) {
    return NextResponse.json(
      {
        error: "Пустой или слишком короткий CSV (нужна строка заголовков и хотя бы одна строка данных)",
        imported: 0,
        categories: 0,
        errors: [],
      },
      { status: 400 }
    )
  }

  const { dataStart: start, useDiaFormat } = inferDiaSevenColumnSheetImport(parsedRows)

  const first = trimTrailingEmptyColumns(parsedRows[0]!.map((c) => c.trim()))
  if (!useDiaFormat && isHeaderRow(first) && first.length < 4) {
    return NextResponse.json(
      {
        error: `Строка заголовков: нужно минимум 4 колонки (A–D), получено ${first.length}`,
        imported: 0,
        categories: 0,
        errors: [],
      },
      { status: 400 }
    )
  }

  const errors: string[] = []
  let imported = 0
  const categoriesSeen = new Set<string>()

  for (let i = start; i < parsedRows.length; i++) {
    const rawRow = trimTrailingEmptyColumns(parsedRows[i]!.map((c) => c.trim()))
    const dataRecordNumber = i - start + 1
    const fileLineHint = `запись данных №${dataRecordNumber} (строка таблицы после заголовка)`

    if (rawRow.length === 0 || rawRow.every((c) => c === "")) {
      continue
    }

    if (useDiaFormat) {
      if (rawRow.length < 7) {
        errors.push(
          `${fileLineHint}: формат DIA A–G — нужно 7 колонок (F=офиц., G=альт.); получено ${rawRow.length}`
        )
        continue
      }
      const catName = rawRow[0]!
      const svcName = rawRow[1]!
      const unit = rawRow[2]! || "шт"
      const officialStr = rawRow[5]!
      const altStr = rawRow[6]!

      if (!catName.trim() || !svcName.trim()) {
        errors.push(`${fileLineHint}: пустые категория или название услуги`)
        continue
      }

      const priceNorm = normalizeImportPrice(officialStr)
      if (!priceNorm.ok) {
        errors.push(`${fileLineHint}: официальная цена (кол. F) — ${priceNorm.reason}`)
        continue
      }

      let altStored: number | null = null
      if (altStr.trim()) {
        const altNorm = normalizeImportPrice(altStr)
        if (!altNorm.ok) {
          errors.push(`${fileLineHint}: альтернативная цена (кол. G) — ${altNorm.reason}`)
          continue
        }
        altStored = altNorm.value
      }

      const cat = await prisma.serviceCategory.upsert({
        where: { name: catName },
        create: { name: catName, order: 0, isActive: true },
        update: {},
      })
      categoriesSeen.add(catName)

      await prisma.service.upsert({
        where: {
          categoryId_name: {
            categoryId: cat.id,
            name: svcName,
          },
        },
        create: {
          categoryId: cat.id,
          name: svcName,
          unit,
          priceBase: priceNorm.value,
          altPrice: altStored,
          order: imported,
          isActive: true,
        },
        update: {
          unit,
          priceBase: priceNorm.value,
          altPrice: altStored,
        },
      })
      imported += 1
      continue
    }

    if (rawRow.length < 4) {
      errors.push(
        `${fileLineHint}: минимум 4 колонки (A–D) или 7 для формата DIA A–G; получено ${rawRow.length}`
      )
      continue
    }

    const catName = rawRow[0]!
    const svcName = rawRow[1]!
    const unit = rawRow[2]! || "шт"
    const priceStr = rawRow[3]!

    if (!catName || !svcName) {
      errors.push(`${fileLineHint}: пустые категория или название услуги`)
      continue
    }

    const priceNorm = normalizeImportPrice(priceStr)
    if (!priceNorm.ok) {
      errors.push(`${fileLineHint}: цена — ${priceNorm.reason}`)
      continue
    }

    let altStored: number | null = null
    if (rawRow.length >= 5) {
      const altCell = rawRow[4]!.trim()
      if (altCell) {
        const altNorm = normalizeImportPrice(altCell)
        if (!altNorm.ok) {
          errors.push(`${fileLineHint}: альтернативная цена (кол. E) — ${altNorm.reason}`)
          continue
        }
        altStored = altNorm.value
      }
    }

    const cat = await prisma.serviceCategory.upsert({
      where: { name: catName },
      create: { name: catName, order: 0, isActive: true },
      update: {},
    })
    categoriesSeen.add(catName)

    await prisma.service.upsert({
      where: {
        categoryId_name: {
          categoryId: cat.id,
          name: svcName,
        },
      },
      create: {
        categoryId: cat.id,
        name: svcName,
        unit,
        priceBase: priceNorm.value,
        altPrice: altStored,
        order: imported,
        isActive: true,
      },
      update: {
        unit,
        priceBase: priceNorm.value,
        altPrice: altStored,
      },
    })
    imported += 1
  }

  return NextResponse.json({
    imported,
    categories: categoriesSeen.size,
    errors,
  })
}
