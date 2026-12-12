// بازیابی رمز عبور — اسکلت صادقانه با ظاهر دقیق bonakdari (کارت سفید + دکمهٔ سبز)
// در نسخهٔ فعلی endpoint بازیابی خودکار رمز وجود ندارد؛ این صفحه فرم جعلی نمایش نمی‌دهد
import type { Metadata } from 'next'
import Link from 'next/link'
import { BackChevron } from '@/components/auth/bonakdari'

export const metadata: Metadata = {
  title: 'بازیابی رمز | بنکداری هوشمند',
}

export default function ForgotPasswordPage() {
  return (
    <div className="bd-card">
      <Link href="/login" className="bd-back">
        <BackChevron /> بازگشت به ورود
      </Link>
      <h1>بازیابی رمز عبور</h1>
      <p className="bd-lead">
        برای بازنشانی رمز، با مدیر سامانه تماس بگیرید تا رمز حساب شما بازنشانی شود.
      </p>
      <div className="bd-note">
        <span><b>بازیابی خودکار رمز در این نسخه فعال نیست.</b></span>
        <span>
          پس از بازنشانی توسط مدیر، با همان شماره موبایل و رمز جدید از صفحهٔ ورود وارد شوید.
        </span>
      </div>
      <Link href="/login" className="bd-btn mt-5 no-underline">
        <span className="bd-btn-t">بازگشت به صفحه ورود</span>
      </Link>
    </div>
  )
}
