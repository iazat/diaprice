"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ChevronLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/layout/page-header"
import { EstimateCalculator } from "@/components/estimates/estimate-calculator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  apiCategoriesToPriceList,
  PRICE_LIST,
  type ApiServiceCategory,
  type PriceCategory,
} from "@/lib/price-data"

/**
 * Wrapper page for creating a new estimate (client: beforeunload при несохранённых изменениях).
 */
export default function NewEstimatePage() {
  const [priceCatalog, setPriceCatalog] = useState<PriceCategory[] | null>(null)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadPrices() {
      try {
        const res = await fetch("/api/categories")
        if (!res.ok) {
          if (!cancelled) setPriceCatalog(PRICE_LIST)
          return
        }
        const data = (await res.json()) as { categories: ApiServiceCategory[] }
        const mapped = apiCategoriesToPriceList(data.categories)
        if (!cancelled) setPriceCatalog(mapped.length > 0 ? mapped : PRICE_LIST)
      } catch {
        if (!cancelled) setPriceCatalog(PRICE_LIST)
      }
    }
    void loadPrices()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link href="/estimates">
          <Button variant="ghost" size="sm" className="-ml-2 gap-1">
            <ChevronLeft className="h-4 w-4" />
            Назад к списку
          </Button>
        </Link>
        <PageHeader title="Новая смета" description="Выберите услуги из прайса и заполните данные клиента" />
      </div>
      {priceCatalog === null ? (
        <Skeleton className="min-h-[480px] w-full" />
      ) : (
        <EstimateCalculator mode="new" priceList={priceCatalog} onDirtyChange={setDirty} />
      )}
    </div>
  )
}
