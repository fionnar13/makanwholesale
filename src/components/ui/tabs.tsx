"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"
import { useLgSkin } from "@/hooks/use-lg-skin"

/**
 * Tabs — در پوستهٔ کلاسیک دقیقاً همان shadcn/ui قبلی است.
 * زیر پوستهٔ Liquid Glass (data-lg="on") کلاس‌های کیت کارفرما اضافه می‌شوند:
 *   لیست → .lg-tabs (شیشه) + قرص لغزان .lg-tabs__pill با افکت قطره <i/>
 *   تب   → .lg-tab (حالت فعال با [data-state="active"] در liquid-glass-theme.css)
 * اندازهٔ قرص از تبِ فعال اندازه‌گیری می‌شود (offsetLeft/offsetWidth/offsetTop)
 * و با transition خودِ CSS نرم می‌لغزد — دقیقاً مثل HTML مرجع.
 */

// موقعیت قرص نسبت به لیست (بر حسب px)
type PillBox = { left: number; top: number; width: number; height: number }

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const lgOn = useLgSkin()
  const listRef = React.useRef<HTMLDivElement>(null)
  const [pill, setPill] = React.useState<PillBox | null>(null)

  // اندازه‌گیری تبِ فعال → موقعیت قرص لغزان
  React.useEffect(() => {
    if (!lgOn) {
      setPill(null)
      return
    }
    const list = listRef.current
    if (!list) return

    const measure = () => {
      const active = list.querySelector<HTMLButtonElement>(
        '[data-slot="tabs-trigger"][data-state="active"]'
      )
      if (!active) {
        setPill(null)
        return
      }
      setPill({
        left: active.offsetLeft,
        top: active.offsetTop,
        width: active.offsetWidth,
        height: active.offsetHeight,
      })
    }

    measure()
    // تغییر چیدمان (ریسایز، فونت، تغییر تعداد تب‌ها)
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    // جابه‌جایی تب فعال (Radix فقط data-state را عوض می‌کند)
    const mo = new MutationObserver(measure)
    mo.observe(list, { subtree: true, attributes: true, attributeFilter: ["data-state"] })
    // بعد از لود فودها عرض متن‌ها عوض می‌شود
    let cancelled = false
    document.fonts?.ready.then(() => { if (!cancelled) measure() })

    return () => {
      cancelled = true
      ro.disconnect()
      mo.disconnect()
    }
  }, [lgOn])

  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      ref={listRef}
      className={cn(
        "bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]",
        lgOn && "lg-glass lg-tabs",
        className
      )}
      {...props}
    >
      {lgOn && pill && (
        <span
          aria-hidden="true"
          className="lg-tabs__pill"
          style={{ left: pill.left, top: pill.top, width: pill.width, height: pill.height }}
        >
          <i />
        </span>
      )}
      {props.children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const lgOn = useLgSkin()
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "data-[state=active]:bg-background dark:data-[state=active]:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 text-foreground dark:text-muted-foreground inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        lgOn && "lg-tab",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
