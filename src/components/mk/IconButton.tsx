'use client'
// کیت مشترک «Makan × Tunely» — دکمهٔ آیکنی دایره‌ای (معادل icon-btn مرجع)
// دو گونه: light (نورمحور) و brand (فیروزه‌ای) + شمارندهٔ اختیاری badgeCount
import type { ComponentProps, ReactNode } from "react"
import { cn } from "@/lib/utils"

export function IconButton({
  className,
  variant = "light",
  badgeCount,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: "light" | "brand"; badgeCount?: number; children?: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "relative grid place-items-center size-12 rounded-full outline-none",
        "transition-all duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        "hover:-translate-y-0.5 active:translate-y-0",
        "focus-visible:ring-2 focus-visible:ring-brand-500/50",
        variant === "light"
          ? "bg-gradient-to-b from-[#e6edf3] to-[#bfcdd9] text-ink-700 shadow-[0_8px_16px_-8px_rgba(30,45,60,0.6)] ring-1 ring-white/60"
          : "bg-gradient-to-b from-brand-700 to-[#275962] text-white shadow-[0_8px_16px_-8px_rgba(30,90,95,0.8)] ring-1 ring-white/30",
        className,
      )}
      {...props}
    >
      {children}
      {typeof badgeCount === "number" && badgeCount > 0 && (
        <span
          className="absolute top-0.5 end-0.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-brand-50 border border-[#9fb0bf] text-[10px] font-semibold text-ink-900"
          aria-label={`${badgeCount} مورد`}
        >
          {badgeCount}
        </span>
      )}
    </button>
  )
}
