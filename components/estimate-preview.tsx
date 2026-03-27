import { formatPrice } from "@/lib/price-data"
import { Button } from "@/components/ui/button"

export type PreviewEstimate = {
  title: string
  clientName: string
  clientCompany: string
  note: string
  discount: number
  vatEnabled: boolean
  items: { id: string; name: string; unit: string; price: number; qty: number }[]
  subtotal: number
  discountAmt: number
  vatAmt: number
  total: number
}

/**
 * Printable commercial proposal preview document.
 */
export function EstimatePreview({ estimate }: { estimate: PreviewEstimate }) {
  const today = new Date().toLocaleDateString("ru-RU")

  return (
    <div className="print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <Button onClick={() => window.print()}>Печать / PDF</Button>
      </div>

      <div
        id="kp-document"
        className="mx-auto max-w-3xl rounded-lg border bg-white p-8 shadow-sm print:max-w-full print:border-0 print:p-0 print:shadow-none"
      >
        <div className="mb-6 flex items-start justify-between border-b pb-4">
          <div>
            <div className="mb-1 text-lg font-bold">Студия ДИА</div>
            <div className="text-2xl font-semibold">Коммерческое предложение</div>
            <div className="mt-1 text-sm text-muted-foreground">{estimate.title}</div>
          </div>
          <div className="text-right text-sm">
            <div>Дата: {today}</div>
            <div className="text-muted-foreground">Действительно 14 дней</div>
          </div>
        </div>

        {(estimate.clientName || estimate.clientCompany) && (
          <div className="mb-5 grid gap-4 rounded-md bg-gray-50 p-4 text-sm sm:grid-cols-2">
            <div>Клиент: {estimate.clientName || "—"}</div>
            <div>Компания: {estimate.clientCompany || "—"}</div>
          </div>
        )}

        <table className="mb-6 w-full overflow-hidden rounded-md border text-sm">
          <thead className="bg-gray-900 text-white">
            <tr>
              <th className="w-10 p-2 text-left">№</th>
              <th className="p-2 text-left">Услуга</th>
              <th className="w-14 p-2 text-center">Кол.</th>
              <th className="w-14 p-2 text-center">Ед.</th>
              <th className="w-28 p-2 text-right">Цена</th>
              <th className="w-32 p-2 text-right">Сумма</th>
            </tr>
          </thead>
          <tbody>
            {estimate.items.map((item, index) => (
              <tr key={item.id} className={index % 2 === 0 ? "bg-white" : "bg-gray-50/50"}>
                <td className="p-2">{index + 1}</td>
                <td className="p-2">{item.name}</td>
                <td className="p-2 text-center">{item.qty}</td>
                <td className="p-2 text-center">{item.unit}</td>
                <td className="p-2 text-right">{item.price === 0 ? "по запросу" : formatPrice(item.price)}</td>
                <td className="p-2 text-right">{item.price === 0 ? "по запросу" : formatPrice(item.price * item.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="ml-auto w-80 space-y-2 text-sm">
          <div className="flex justify-between">
            <span>Итого без скидки</span>
            <span>{formatPrice(estimate.subtotal)}</span>
          </div>
          {estimate.discount > 0 && (
            <div className="flex justify-between text-red-600">
              <span>Скидка {estimate.discount}%</span>
              <span>-{formatPrice(estimate.discountAmt)}</span>
            </div>
          )}
          {estimate.vatEnabled && (
            <div className="flex justify-between">
              <span>НДС 5%</span>
              <span>+{formatPrice(estimate.vatAmt)}</span>
            </div>
          )}
          <div className="mt-2 flex justify-between border-t-2 border-gray-900 pt-2 text-lg font-bold">
            <span>ИТОГО К ОПЛАТЕ</span>
            <span>{formatPrice(estimate.total)}</span>
          </div>
        </div>

        {estimate.note.trim() && (
          <div className="mt-6 border-t pt-4 text-sm">
            <div className="mb-1 font-medium">Примечание</div>
            <div>{estimate.note}</div>
          </div>
        )}

        <div className="mt-8 border-t pt-3 text-center text-xs text-muted-foreground">
          Студия ДИА · Документ сформирован автоматически
        </div>
      </div>
    </div>
  )
}
