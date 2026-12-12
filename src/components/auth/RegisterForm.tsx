'use client'
// ثبت‌نام — در این سامانه ساخت حساب توسط مدیر انجام می‌شود و endpoint عمومی ثبت‌نام وجود ندارد
// بنابراین این نما عمداً هیچ فرم جعلی‌ای نمی‌سازد؛ فقط راهنمای صادقانه با ساختار بصری مرجع
import { BackChevron } from './bonakdari'

export function RegisterForm({ onBack }: { onBack: () => void }) {
  return (
    <div className="bd-view active" role="note">
      <h1>ساخت حساب همکار</h1>
      <p className="bd-lead">با ثبت‌نام، به لیست قیمت عمده و پیگیری سفارش‌ها دسترسی دارید.</p>

      <div className="bd-note">
        <span><b>ساخت حساب توسط مدیر سامانه انجام می‌شود.</b></span>
        <span>
          شماره موبایل خود را به مدیر سامانه اعلام کنید تا حساب شما با نقش مناسب ساخته شود؛
          پس از فعال‌سازی، از تب «ورود» با همان شماره و رمز دریافتی وارد شوید.
        </span>
        <span>
          حساب‌های نمایشی این محیط: مدیر کل <span className="bd-num">09120000000</span> و ویزیتور{' '}
          <span className="bd-num">09120000005</span> (رمز نمایشی <span className="bd-num">Demo#1404</span>)
        </span>
      </div>

      <button type="button" className="bd-gbtn mt-5" onClick={onBack}>
        <BackChevron /> بازگشت به ورود
      </button>
    </div>
  )
}
