import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Consistent page title row: heading, optional description, action slot (responsive).
 */
export function PageHeader({
  title,
  titleAddon,
  description,
  className,
  children,
}: {
  title: string
  description?: string
  /** e.g. status badge next to the title */
  titleAddon?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {titleAddon}
        </div>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  )
}
