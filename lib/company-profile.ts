import { prisma } from "@/lib/prisma"

/** Singleton row id for global company profile (Variant A). */
export const COMPANY_PROFILE_SINGLETON_ID = "default" as const

/**
 * Company profile fields for server-side consumers (previews, API later).
 * Always resolved via getCompanyProfile() so missing DB row is safe.
 */
export type CompanyProfileDto = {
  id: typeof COMPANY_PROFILE_SINGLETON_ID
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
  updatedAt: Date
}

/** Defaults when no CompanyProfile row exists (legacy hardcoded preview copy). */
function fallbackCompanyProfile(): CompanyProfileDto {
  return {
    id: COMPANY_PROFILE_SINGLETON_ID,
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
    updatedAt: new Date(0),
  }
}

/**
 * Loads the global company profile for server components and routes.
 * Returns in-memory defaults if the singleton row is missing (pre-migration or fresh DB).
 */
export async function getCompanyProfile(): Promise<CompanyProfileDto> {
  const row = await prisma.companyProfile.findUnique({
    where: { id: COMPANY_PROFILE_SINGLETON_ID },
  })
  if (!row) return fallbackCompanyProfile()
  return {
    id: COMPANY_PROFILE_SINGLETON_ID,
    logoUrl: row.logoUrl,
    companyName: row.companyName,
    legalName: row.legalName,
    phone: row.phone,
    email: row.email,
    website: row.website,
    address: row.address,
    contactPerson: row.contactPerson,
    contactPosition: row.contactPosition,
    requisitesText: row.requisitesText,
    footerText: row.footerText,
    updatedAt: row.updatedAt,
  }
}
