// کیت مشترک «Makan × Tunely» — نشان/چیپ (معادل chip مرجع)
import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

export type MkBadgeVariant = "soft" | "brand" | "dark"

const styles: Record<MkBadgeVariant, string> = {
  soft: "bg-gradient-to-b from-brand-50 to-brand-100 text-ink-700",
  brand: "bg-gradient-to-b from-brand-700 to-[#275962] text-white",
  dark: "bg-gradient-to-b from-navy-700 to-navy-800 text-white",
}

export function Badge({
  variant = "soft",
  className,
  ...props
}: ComponentProps<"span"> & { variant?: MkBadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium",
        "shadow-[0_4px_8px_-4px_rgba(0,0,0,0.35)] ring-1 ring-white/60",
        styles[variant],
        className,
      )}
      {...props}
    />
  )
}
