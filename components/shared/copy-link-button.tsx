"use client"

import { useState } from "react"
import { Link2, Check } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

/**
 * Copies estimate public link to clipboard.
 */
export function CopyLinkButton({
  publicId,
  showLabel = false,
}: {
  publicId: string
  showLabel?: boolean
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async (event?: React.MouseEvent) => {
    event?.stopPropagation()
    const url = `${window.location.origin}/public/${publicId}`
    await navigator.clipboard.writeText(url)
    setCopied(true)
    toast.success("Ссылка скопирована", { description: url, duration: 3000 })
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Button variant="outline" size={showLabel ? "sm" : "icon"} className={showLabel ? "gap-2" : "h-8 w-8"} onClick={handleCopy}>
      {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Link2 className="h-3.5 w-3.5" />}
      {showLabel && (copied ? "Скопировано" : "Скопировать ссылку")}
    </Button>
  )
}
