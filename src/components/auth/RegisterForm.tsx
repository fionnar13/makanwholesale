'use client'
// ثبت‌نام — در این سامانه ساخت حساب توسط مدیر انجام می‌شود و endpoint عمومی ثبت‌نام وجود ندارد
// بنابراین این فرم عمداً هیچ درخواست جعلی نمی‌فرستد؛ فقط راهنمایی صادقانه ارائه می‌کند
import { UserPlus } from "lucide-react"
import { Button } from "@/components/mk/Button"

export function RegisterForm({ onBack }: { onBack: () => void }) {
  return (
    <div className="grid gap-4" role="note">
      <div className="card-soft grid gap-2 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-ink-900">
          <UserPlus className="size-4 text-brand-700" aria-hidden />
          <span>ساخت حساب توسط مدیر سامانه انجام می‌شود</span>
        </div>
        <p className="leading-6 text-ink-700">
          شماره موبایل خود را به مدیر سامانه اعلام کنید تا حساب شما با نقش مناسب ساخته شود.
          پس از فعال‌سازی، از تب «ورود» با همان شماره و رمز دریافتی وارد شوید.
        </p>
        <p className="text-xs leading-6 text-ink-500">
          حساب‌های نمایشی این محیط: مدیر کل <span dir="ltr">09120000000</span> و ویزیتور <span dir="ltr">09120000005</span> (رمز نمایشی <span dir="ltr">Demo#1404</span>)
        </p>
      </div>
      <Button variant="secondary" onClick={onBack} className="w-full">
        بازگشت به ورود
      </Button>
    </div>
  )
}
