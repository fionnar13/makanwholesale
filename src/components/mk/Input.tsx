'use client'
// کیت مشترک «Makan × Tunely» — ورودی شیشه‌ای
// قرارداد بصری مرجع: h-12 px-4 rounded-2xl bg-white/40 backdrop-blur border-white/60
// فوکوس: ring-2 ring-brand-500/50 — حالت خطا با پرچم invalid فعال می‌شود
import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

export function Input({
  className,
  invalid = false,
  ...props
}: ComponentProps<"input"> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        "input-glass w-full text-sm placeholder:text-ink-500 outline-none",
        "transition-all duration-200 motion-reduce:transition-none",
        "focus:ring-2 focus:ring-brand-500/50 focus:border-white/80",
        invalid && "ring-2 ring-rose-400/60 border-rose-300/70",
        className,
      )}
      {...props}
    />
  )
}
