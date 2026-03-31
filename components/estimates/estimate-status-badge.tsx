import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const STATUS_CONFIG = {
  draft: { label: "Черновик", className: "bg-muted text-muted-foreground border-border hover:bg-muted" },
  sent: { label: "Отправлено", className: "bg-primary/10 text-primary border-primary/20 hover:bg-primary/10" },
  accepted: { label: "Принято", className: "bg-green-500/10 text-green-800 dark:text-green-400 border-green-500/20 hover:bg-green-500/10" },
  rejected: { label: "Отклонено", className: "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/10" },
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
