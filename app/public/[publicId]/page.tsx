import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { EstimatePreview } from "@/components/estimate-preview"
import { calcEstimate } from "@/lib/calc-estimate"

/**
 * Public commercial proposal page without auth.
 */
export async function generateMetadata({ params }: { params: Promise<{ publicId: string }> }): Promise<Metadata> {
  const { publicId } = await params
  const estimate = await prisma.estimate.findUnique({ where: { publicId }, select: { title: true } })
  if (!estimate) return { title: "КП не найдено | Студия ДИА" }
  return { title: `${estimate.title} | Студия ДИА` }
}

/**
 * Renders public estimate preview document.
 */
export default async function PublicEstimatePage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const estimate = await prisma.estimate.findUnique({
    where: { publicId },
    include: { items: true },
  })
  if (!estimate) return notFound()
  const totals = calcEstimate(estimate.items, estimate.discount, estimate.vatEnabled)

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8">
      <EstimatePreview
        estimate={{
          title: estimate.title,
          clientName: estimate.clientName,
          clientCompany: estimate.clientCompany,
          note: estimate.note,
          discount: estimate.discount,
          vatEnabled: estimate.vatEnabled,
          items: estimate.items.map((item) => ({ id: item.id, name: item.name, unit: item.unit, price: item.price, qty: item.qty })),
          subtotal: totals.subtotal,
          discountAmt: totals.discountAmt,
          vatAmt: totals.vatAmt,
          total: totals.total,
        }}
      />
    </div>
  )
}
