"use client"

import { formatPrice } from "@/lib/price-data"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type PreviewEstimate = {
  title: string
  clientName: string
  clientCompany: string
  /** Текст в начале документа (до таблицы) */
  intro: string
  note: string
  discount: number
  vatEnabled: boolean
  items: { id: string; name: string; unit: string; price: number; qty: number }[]
  subtotal: number
  discountAmt: number
  vatAmt: number
  total: number
}

/** Поля компании для шапки/подвала КП (без HTML, только текст). */
export type EstimatePreviewCompany = {
  logoUrl: string
  companyName: string
  legalName: string
  phone: string
  email: string
  website: string
  address: string
  contactPerson: string
  contactPosition: string
  requisitesText: string
  footerText: string
}

/** Запасной профиль, если API недоступен (совпадает с логикой getCompanyProfile). */
export const ESTIMATE_PREVIEW_COMPANY_FALLBACK: EstimatePreviewCompany = {
  logoUrl: "",
  companyName: "Студия ДИА",
  legalName: "",
  phone: "",
  email: "",
  website: "",
  address: "",
  contactPerson: "",
  contactPosition: "",
  requisitesText: "",
  footerText: "Студия ДИА · Документ сформирован автоматически",
}

/**
 * Printable commercial proposal preview document.
 */
export function EstimatePreview({
  estimate,
  company,
  onSave,
  isSaving = false,
  documentClassName,
}: {
  estimate: PreviewEstimate
  company: EstimatePreviewCompany
  onSave?: () => void
  isSaving?: boolean
  documentClassName?: string
}) {
  const today = new Date().toLocaleDateString("ru-RU")
  const hasContacts =
    company.phone.trim() ||
    company.email.trim() ||
    company.website.trim() ||
    company.address.trim() ||
    company.contactPerson.trim() ||
    company.contactPosition.trim()

  return (
    <div className="print:p-0">
      <div className="mb-6 flex justify-end gap-2 print:hidden">
        {onSave ? (
          <Button variant="outline" onClick={onSave} disabled={isSaving}>
            {isSaving ? "Сохранение…" : "Сохранить смету"}
          </Button>
        ) : null}
        <Button onClick={() => window.print()}>Печать / PDF</Button>
      </div>

      <div
        id="kp-document"
        className={cn(
          "mx-auto max-w-3xl rounded-lg border bg-card p-8 shadow-sm print:max-w-full print:border-0 print:bg-white print:p-0 print:shadow-none",
          documentClassName
        )}
      >
        <div className="mb-6 flex items-start justify-between gap-4 border-b pb-4">
          <div className="flex min-w-0 flex-1 gap-3">
            {company.logoUrl.trim() ? (
              // eslint-disable-next-line @next/next/no-img-element -- внешние logoUrl без настройки remotePatterns
              <img
                src={company.logoUrl.trim()}
                alt=""
                className="h-12 w-auto max-w-[140px] shrink-0 object-contain"
              />
            ) : null}
            <div className="min-w-0">
              <div className="text-lg font-bold">{company.companyName.trim() || "—"}</div>
              {company.legalName.trim() ? (
                <div className="text-sm text-muted-foreground whitespace-pre-wrap">{company.legalName}</div>
              ) : null}
              <div className="mt-1 text-2xl font-semibold">Коммерческое предложение</div>
              <div className="mt-1 text-sm text-muted-foreground">{estimate.title}</div>
              {hasContacts ? (
                <div className="mt-2 space-y-0.5 text-sm text-muted-foreground">
                  {company.contactPerson.trim() || company.contactPosition.trim() ? (
                    <div>
                      {[company.contactPerson.trim(), company.contactPosition.trim()].filter(Boolean).join(", ")}
                    </div>
                  ) : null}
                  {company.phone.trim() ? <div>{company.phone.trim()}</div> : null}
                  {company.email.trim() ? <div>{company.email.trim()}</div> : null}
                  {company.website.trim() ? <div className="break-all">{company.website.trim()}</div> : null}
                  {company.address.trim() ? (
                    <div className="whitespace-pre-wrap">{company.address.trim()}</div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="shrink-0 text-right text-sm">
            <div>Дата: {today}</div>
            <div className="text-muted-foreground">Действительно 14 дней</div>
          </div>
        </div>

        {(estimate.clientName || estimate.clientCompany) && (
          <div className="mb-5 grid gap-4 rounded-md border bg-muted/40 p-4 text-sm sm:grid-cols-2">
            <div>Клиент: {estimate.clientName || "—"}</div>
            <div>Компания: {estimate.clientCompany || "—"}</div>
          </div>
        )}

        {(estimate.intro ?? "").trim() && (
          <div className="mb-5 rounded-md border bg-muted/20 p-4 text-sm whitespace-pre-wrap">
            <div className="mb-1 font-medium">Пояснение</div>
            <div>{estimate.intro}</div>
          </div>
        )}

        <table className="mb-6 w-full overflow-hidden rounded-md border text-sm">
          <thead className="bg-foreground text-background">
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
              <tr key={item.id} className={index % 2 === 0 ? "bg-card" : "bg-muted/30"}>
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
            <div className="flex justify-between text-destructive">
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
          <div className="mt-2 flex justify-between border-t-2 border-foreground pt-2 text-lg font-bold">
            <span>ИТОГО К ОПЛАТЕ</span>
            <span>{formatPrice(estimate.total)}</span>
          </div>
        </div>

        {(estimate.note ?? "").trim() && (
          <div className="mt-6 border-t pt-4 text-sm">
            <div className="mb-1 font-medium">Примечание</div>
            <div className="whitespace-pre-wrap">{estimate.note}</div>
          </div>
        )}

        {company.requisitesText.trim() ? (
          <div className="mt-6 border-t pt-4 text-sm">
            <div className="mb-1 font-medium">Реквизиты</div>
            <div className="whitespace-pre-wrap text-muted-foreground">{company.requisitesText.trim()}</div>
          </div>
        ) : null}

        {company.footerText.trim() ? (
          <div className="mt-8 border-t pt-3 text-center text-xs text-muted-foreground whitespace-pre-wrap">
            {company.footerText.trim()}
          </div>
        ) : null}
      </div>
    </div>
  )
}
