// کیت مشترک «Makan × Tunely» — کارت شیشه‌ای (سطح اصلی محتوا)
// شعاع پیش‌فرض rounded-3xl؛ برای کارت بزرگ‌تر از کلاس rounded-[36px] استفاده کنید
import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("glass rounded-3xl text-ink-900", className)} {...props} />
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
  return <h3 className={cn("text-base font-semibold text-ink-900", className)} {...props} />
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5", className)} {...props} />
}
