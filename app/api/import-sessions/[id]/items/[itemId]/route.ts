import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireOwner } from "@/lib/session"
import { updateImportSessionItem } from "@/lib/import-session"

/**
 * PUT — обновить одну строку draft-сессии.
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string; itemId: string }> }) {
  const authResult = await requireOwner()
  if (authResult.error) return authResult.error

  const { id, itemId } = await context.params
  let patch: Record<string, unknown>
  try {
    patch = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const out = await updateImportSessionItem(prisma, {
    sessionId: id,
    itemId,
    userId: authResult.session.user.id,
    patch: {
      categoryName: typeof patch.categoryName === "string" ? patch.categoryName : undefined,
      serviceName: typeof patch.serviceName === "string" ? patch.serviceName : undefined,
      description:
        patch.description === null || typeof patch.description === "string" ? (patch.description as string | null) : undefined,
      unit: typeof patch.unit === "string" ? patch.unit : undefined,
      price:
        patch.price === null
          ? null
          : typeof patch.price === "number" && Number.isFinite(patch.price)
            ? patch.price
            : undefined,
      serviceType: typeof patch.serviceType === "string" ? patch.serviceType : undefined,
      status: typeof patch.status === "string" ? patch.status : undefined,
      comment: patch.comment === null || typeof patch.comment === "string" ? (patch.comment as string | null) : undefined,
      approved: typeof patch.approved === "boolean" ? patch.approved : undefined,
      skipped: typeof patch.skipped === "boolean" ? patch.skipped : undefined,
      chosenAction:
        patch.chosenAction === "import_new" || patch.chosenAction === "update_existing" || patch.chosenAction === "skip"
          ? patch.chosenAction
          : undefined,
      chosenExistingServiceId:
        patch.chosenExistingServiceId === null
          ? null
          : typeof patch.chosenExistingServiceId === "number" && Number.isFinite(patch.chosenExistingServiceId)
            ? patch.chosenExistingServiceId
            : undefined,
    },
  })
  if (!out.ok) {
    return NextResponse.json({ error: out.error }, { status: out.status })
  }
  return NextResponse.json({ item: out.item })
}
