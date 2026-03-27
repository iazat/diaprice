import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EstimateCalculator } from "@/components/estimate-calculator"

/**
 * Wrapper page for creating a new estimate.
 */
export default function NewEstimatePage() {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/estimates">
          <Button variant="ghost" size="sm" className="-ml-2 mb-2 gap-1">
            <ChevronLeft className="h-4 w-4" />
            Назад
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">Новая смета</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Выберите услуги из прайса и заполните данные клиента
        </p>
      </div>
      <EstimateCalculator mode="new" />
    </div>
  )
}
