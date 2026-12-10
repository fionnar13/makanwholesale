'use client'
// مشترکات بصری «ورود بنکداری» — پیاده‌سازی دقیق bonakdari-auth.html
// آیکون‌ها مو‌به‌مو همان SVGهای فایل مرجع هستند؛ ساختارهای تکراری (لوگو/بنر/تب‌ها/فیلد رمز/
// حساب‌های نمایشی) اینجا یک‌بار تعریف شده‌اند تا Login.tsx و مسیر /login هر دو دقیقاً یک شکل باشند
import { useState } from 'react'
import { LogoImg } from '@/components/app/kit'

/* لوگوی گوگل — دقیقاً همان SVG چهاررنگ فایل مرجع (viewBox 48) */
export function GoogleG48() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

/* سبد خرید — آیکون داخل .bd-mark در مرجع (fallback لوگوی سایت) */
export function BagMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 11h14l-1.5 15a2 2 0 0 1-2 1.8h-7a2 2 0 0 1-2-1.8z" />
      <path d="M12 11c0-3 1.8-5 4-5s4 2 4 5" />
      <path d="M13 17c1 .8 2 1.2 3 1.2s2-.4 3-1.2" stroke="#ffc66b" />
    </svg>
  )
}

/* آیکون فیلد ایمیل/موبایل — همان envelope مرجع */
export function MailIcon() {
  return (
    <svg className="bd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  )
}

/* آیکون قفل — همان مرجع */
export function LockIcon() {
  return (
    <svg className="bd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      <rect x="4" y="10" width="16" height="11" rx="3" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function EyeOnSvg() {
  return (
    <svg className="on" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffSvg() {
  return (
    <svg className="off" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  )
}

/* چورون بازگشت — برای لینک «بازگشت به ورود» در بازیابی رمز */
export function BackChevron() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

/* لوگو — mark سبز گرادیانت + نام سایت؛ فال‌بک: آیکون سبد مرجع */
export function BrandLogo({ logoUrl, siteName, slogan = 'پخش عمده خواروبار' }: {
  logoUrl?: string | null
  siteName: string
  slogan?: string
}) {
  return (
    <div className="bd-logo">
      <div className="bd-mark">
        <LogoImg
          src={logoUrl ?? null}
          alt={siteName}
          className="h-full w-full object-contain"
          fallback={<BagMark />}
        />
      </div>
      <div className="bd-name">
        <b>{siteName}</b>
        <small>{slogan}</small>
      </div>
    </div>
  )
}

/* تب‌های ورود/ثبت‌نام — با نشانگر سفید کشویی (.bd-ind) دقیقاً مثل مرجع */
export type BdTab = 'login' | 'register'
export function TabsBar({ tab, onChange }: { tab: BdTab; onChange: (t: BdTab) => void }) {
  return (
    <div className={`bd-tabs${tab === 'register' ? ' reg' : ''}`} role="tablist" aria-label="ورود یا ثبت‌نام">
      <span className="bd-ind" aria-hidden />
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'login'}
        className={tab === 'login' ? 'active' : ''}
        onClick={() => onChange('login')}
      >
        ورود
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'register'}
        className={tab === 'register' ? 'active' : ''}
        onClick={() => onChange('register')}
      >
        ثبت‌نام
      </button>
    </div>
  )
}

/* فیلد رمز عبور با دکمهٔ چشم — همان ساختار .control مرجع */
export function PasswordControl({
  id,
  value,
  onChange,
  autoComplete = 'current-password',
  placeholder = '••••••••',
  invalid,
}: {
  id: string
  value: string
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  autoComplete?: string
  placeholder?: string
  invalid?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="bd-control">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        dir="ltr"
        className="ltr"
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        aria-invalid={invalid || undefined}
        required
      />
      <LockIcon />
      <button
        type="button"
        className={`bd-eye${show ? ' on' : ''}`}
        aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'}
        aria-pressed={show}
        onClick={() => setShow(s => !s)}
      >
        <EyeOnSvg />
        <EyeOffSvg />
      </button>
    </div>
  )
}

/* ستون بنر فروشگاه — متن‌ها و آمار دقیقاً از مرجع */
export function BannerAside() {
  return (
    <aside className="bd-banner">
      <span className="bd-badge">
        <i aria-hidden /> ارسال رایگان سفارش‌های بالای ۵۰ میلیون تومان
      </span>
      <div>
        <h2>
          خرید عمده <em>خواروبار</em>
          <br />
          مستقیم از انبار به مغازه شما
        </h2>
        <p>برنج، حبوبات، روغن، ادویه، چای و بیش از ۲٬۰۰۰ قلم کالا با قیمت همکاری، فاکتور رسمی و تحویل سریع.</p>
        <div className="bd-perks">
          <div className="bd-perk"><b>۲٬۰۰۰+</b>قلم کالا</div>
          <div className="bd-perk"><b>۲۴ ساعته</b>تحویل در شهر</div>
          <div className="bd-perk"><b>تا ۱۸٪</b>تخفیف همکار</div>
        </div>
      </div>
    </aside>
  )
}

/* هدر موبایل — فقط در عرض ≤900px دیده می‌شود (قانون CSS) */
export function MobileHead({ logoUrl, siteName }: { logoUrl?: string | null; siteName: string }) {
  return (
    <header className="bd-mobile-head">
      <BrandLogo logoUrl={logoUrl} siteName={siteName} />
      <p>خرید عمده مستقیم از انبار، با قیمت همکاری</p>
    </header>
  )
}

/* حساب‌های نمایشی — پایین فرم؛ کلیک روی هر ردیف فیلدها را پر می‌کند */
export function DemoAccounts({ onFill }: { onFill: (phone: string, password: string) => void }) {
  return (
    <div className="bd-demo">
      <span className="bd-demo-title">حساب‌های نمایشی این محیط:</span>
      <button type="button" onClick={() => onFill('09120000000', 'Admin#1404')}>
        مدیر کل: <span className="bd-num">09120000000</span> — <span className="bd-num">Admin#1404</span>
      </button>
      <button type="button" onClick={() => onFill('09120000005', 'Demo#1404')}>
        ویزیتور: <span className="bd-num">09120000005</span> — <span className="bd-num">Demo#1404</span>
      </button>
      <span>
        سایر نقش‌ها با همان رمز نمایشی (<span className="bd-num">Demo#1404</span>) از{' '}
        <span className="bd-num">09120000001</span> تا <span className="bd-num">09120000009</span>
      </span>
    </div>
  )
}
