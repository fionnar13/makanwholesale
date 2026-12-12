'use client'
// کیت مشترک «Makan × Tunely» — تب‌های سگمنتی شیشه‌ای (کنترل‌شده)
// ARIA کامل: role=tablist/tab + aria-selected + ناوبری کلیدی.
// جهت کلیدها RTL است: ArrowRight → تب قبلی، ArrowLeft → تب بعدی (مطابق جریان بصری راست‌به‌چپ)
import { useRef, type KeyboardEvent, type ReactNode } from "react"
import { cn } from "@/lib/utils"

export type MkTabItem = { value: string; label: string; icon?: ReactNode }

export function Tabs({
  items,
  value,
  onValueChange,
  ariaLabel,
  className,
}: {
  items: MkTabItem[]
  value: string
  onValueChange: (value: string) => void
  ariaLabel: string
  className?: string
}) {
  const listRef = useRef<HTMLDivElement>(null)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = items.findIndex(it => it.value === value)
    if (idx < 0) return
    let next = -1
    if (e.key === "ArrowRight") next = (idx - 1 + items.length) % items.length
    else if (e.key === "ArrowLeft") next = (idx + 1) % items.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = items.length - 1
    else return
    e.preventDefault()
    const target = items[next]
    onValueChange(target.value)
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons?.[next]?.focus()
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn("glass inline-flex items-center gap-1 rounded-full p-1.5", className)}
    >
      {items.map(it => {
        const active = it.value === value
        return (
          <button
            key={it.value}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onValueChange(it.value)}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-medium outline-none",
              "transition-all duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
              "focus-visible:ring-2 focus-visible:ring-brand-500/50",
              active
                ? "bg-gradient-to-b from-[#e9f0f5] to-[#c7d5e0] text-navy-800 shadow-[0_8px_18px_-8px_rgba(0,0,0,0.55)] ring-1 ring-white/70 [&_svg]:text-brand-700"
                : "text-ink-700 hover:bg-white/30 hover:text-ink-900",
            )}
          >
            {it.icon}
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
