import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const STATUS_CONFIG = {
  draft: { label: "Черновик", className: "bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-100" },
  sent: { label: "Отправлено", className: "bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-100" },
  accepted: { label: "Принято", className: "bg-green-100 text-green-700 border-green-200 hover:bg-green-100" },
  rejected: { label: "Отклонено", className: "bg-red-100 text-red-700 border-red-200 hover:bg-red-100" },
} as const

type Status = keyof typeof STATUS_CONFIG

/**
 * Colored status badge used in estimate tables and headers.
 */
export function EstimateStatusBadge({ status }: { status: string }) {
  const config = STATUS_CONFIG[status as Status] ?? STATUS_CONFIG.draft
  return (
    <Badge variant="outline" className={cn("font-medium text-xs", config.className)}>
      {config.label}
    </Badge>
  )
}
