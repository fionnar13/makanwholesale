// چیدمان گروه auth — صحنهٔ دقیق bonakdari-auth.html (پس‌زمینهٔ صفحه + شِل وسط)
// تصاویر: public/images/auth-page-bg.webp (پس‌زمینهٔ صفحه) و auth-grocery.webp (بنر فروشگاه)
// جایگزین نسخهٔ شیشه‌ای Tunely قبلی — طبق درخواست، ورود باید مطابق فایل HTML مرجع باشد
import Link from 'next/link'
import type { ReactNode } from 'react'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bd-page">
      <div className="bd-auth-inner">
        {children}
        <Link href="/" className="bd-back-link">بازگشت به صفحه اصلی سامانه</Link>
      </div>
    </div>
  )
}
