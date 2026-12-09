// اسکلت بازیابی رمز عبور — عمداً خالی
// در نسخهٔ فعلی endpoint بازیابی خودکار رمز وجود ندارد؛ این صفحه صادقانه فقط راهنمایی می‌کند
// و هیچ فرم جعلی‌ای که درخواست بی‌مقصد بفرستد نمایش نمی‌دهد
import type { Metadata } from "next"
import Link from "next/link"
import { KeyRound } from "lucide-react"

export const metadata: Metadata = {
  title: "بازیابی رمز | بنکداری هوشمند",
}

export default function ForgotPasswordPage() {
  return (
    <div className="glass w-full max-w-md rounded-[36px] p-6 text-center sm:p-8 grid gap-4 justify-items-center text-ink-900">
      <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-b from-[#56a3aa] to-brand-700 text-white shadow-lg shadow-teal-900/30">
        <KeyRound className="size-5" aria-hidden />
      </span>
      <h1 className="text-xl font-bold">بازیابی رمز عبور</h1>
      <p className="text-sm leading-7 text-ink-700">
        بازیابی خودکار رمز در این نسخه فعال نیست. برای بازنشانی رمز، با مدیر سامانه تماس بگیرید؛
        پس از بازنشانی، با همان شماره موبایل و رمز جدید از صفحهٔ ورود وارد شوید.
      </p>
      <Link
        href="/login"
        className="pill text-sm outline-none transition-all duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 hover:-translate-y-0.5 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand-500/50"
      >
        بازگشت به صفحه ورود
      </Link>
    </div>
  )
}
