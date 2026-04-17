import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { EstimatePreview, type EstimatePreviewCompany } from "@/components/estimates/estimate-preview"
import { calcEstimate } from "@/lib/calc-estimate"
import { getCompanyProfile } from "@/lib/company-profile"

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
  const [estimate, profile] = await Promise.all([
    prisma.estimate.findUnique({
      where: { publicId },
      include: { items: true },
    }),
    getCompanyProfile(),
  ])
  if (!estimate) return notFound()
  const totals = calcEstimate(estimate.items, estimate.discount, estimate.vatEnabled)

  const company: EstimatePreviewCompany = {
    logoUrl: profile.logoUrl,
    companyName: profile.companyName,
    legalName: profile.legalName,
    phone: profile.phone,
    email: profile.email,
    website: profile.website,
    address: profile.address,
    contactPerson: profile.contactPerson,
    contactPosition: profile.contactPosition,
    requisitesText: profile.requisitesText,
    footerText: profile.footerText,
  }

  return (
    <div className="min-h-[100dvh] bg-muted/30 px-4 py-8 sm:px-6">
      <EstimatePreview
        company={company}
        estimate={{
          title: estimate.title,
          clientName: estimate.clientName,
          clientCompany: estimate.clientCompany,
          intro: estimate.intro ?? "",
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
