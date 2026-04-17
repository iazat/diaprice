import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { COMPANY_PROFILE_SINGLETON_ID, getCompanyProfile } from "@/lib/company-profile"
import { requireAuth, requireOwner } from "@/lib/session"

/** Normalizes JSON body field to a string (no trim for multiline fields). */
function strField(v: unknown): string {
  if (v === null || v === undefined) return ""
  return typeof v === "string" ? v : String(v)
}

/**
 * GET: current company profile for any authenticated user.
 */
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error

  const profile = await getCompanyProfile()
  return NextResponse.json({
    ...profile,
    updatedAt: profile.updatedAt.toISOString(),
  })
}

/**
 * PUT: upsert singleton company profile — owner only.
 */
export async function PUT(req: NextRequest) {
  const { error } = await requireOwner()
  if (error) return error

  const body = (await req.json()) as Record<string, unknown>
  const data = {
    logoUrl: strField(body.logoUrl),
    companyName: strField(body.companyName),
    legalName: strField(body.legalName),
    phone: strField(body.phone),
    email: strField(body.email),
    website: strField(body.website),
    address: strField(body.address),
    contactPerson: strField(body.contactPerson),
    contactPosition: strField(body.contactPosition),
    requisitesText: strField(body.requisitesText),
    footerText: strField(body.footerText),
  }

  await prisma.companyProfile.upsert({
    where: { id: COMPANY_PROFILE_SINGLETON_ID },
    create: { id: COMPANY_PROFILE_SINGLETON_ID, ...data },
    update: data,
  })

  const profile = await getCompanyProfile()
  return NextResponse.json({
    ...profile,
    updatedAt: profile.updatedAt.toISOString(),
  })
}
