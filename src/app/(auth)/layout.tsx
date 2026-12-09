// چیدمان گروه auth — صحنهٔ «Makan × Tunely»
// سه لایهٔ ثابت: گرادیانت صحنه (-z-30) → تصویر بهینه‌شده auth-bg (-z-20) → دانهٔ بتن (-z-10)
// تصویر: public/images/auth-bg.webp (۱۳۶KB، استخراج‌شده از base64 نسخهٔ قدیمی صفحه ورود)
import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="mk-bg-scene fixed inset-0 -z-30" />
      <Image
        src="/images/auth-bg.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        aria-hidden
        className="pointer-events-none -z-20 object-cover opacity-25 mix-blend-soft-light"
      />
      <div aria-hidden className="mk-grain fixed inset-0 -z-10" />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col items-center justify-center gap-4 p-4 md:p-6">
        {children}
        <Link
          href="/"
          className="rounded-full px-4 py-1.5 text-[11px] font-medium text-white/85 outline-none transition-all duration-200 motion-reduce:transition-none hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-300/60"
        >
          بازگشت به صفحه اصلی سامانه
        </Link>
      </div>
    </div>
  )
}
