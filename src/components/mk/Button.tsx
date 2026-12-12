'use client'
// کیت مشترک «Makan × Tunely» — دکمه با سه گونهٔ primary/secondary/ghost
// افکت استاندارد کیت: transition 200ms با منحنی cubic-bezier(.2,.8,.2,1)
// + احترام به prefers-reduced-motion با motion-reduce:transition-none
import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

export type MkButtonVariant = "primary" | "secondary" | "ghost"

const styles: Record<MkButtonVariant, string> = {
  // پیل فیروزه‌ای — دکمهٔ اصلی فرم‌ها (استوپ‌های تیره برای AA متن سفید)
  primary:
    "text-white bg-gradient-to-b from-brand-700 to-[#275962] shadow-lg shadow-teal-900/30 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:brightness-100",
  // سطح شیشه‌ای روشن — دکمهٔ فرعی روی صحنه
  secondary:
    "bg-white/60 backdrop-blur-md border border-white/60 text-ink-900 hover:bg-white/80 hover:-translate-y-0.5 active:translate-y-0",
  // بدون سطح — اقدام سوم
  ghost: "text-ink-700 hover:bg-white/40 hover:text-ink-900",
}

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: MkButtonVariant }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium outline-none",
        "transition-all duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        "focus-visible:ring-2 focus-visible:ring-brand-500/50",
        "disabled:pointer-events-none disabled:opacity-55",
        styles[variant],
        className,
      )}
      {...props}
    />
  )
}
