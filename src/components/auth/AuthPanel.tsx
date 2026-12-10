'use client'
// پنل ورود مسیر مستقل /login — شِل دو ستونهٔ دقیق bonakdari-auth.html
// (ستون فرم سفید با تب‌ها + ستون بنر فروشگاه) — پس از ورود موفق به / هدایت می‌شود؛ نشست از کوکی HttpOnly
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiFetch, type LoginConfig } from '@/components/app/kit'
import { BannerAside, BrandLogo, MobileHead } from './bonakdari'
import { AuthTabs } from './AuthTabs'
import { LoginForm, type LoginSuccessUser } from './LoginForm'
import { RegisterForm } from './RegisterForm'
import type { AuthTab } from './validation'

const SITE_NAME = 'بنکداری هوشمند'

export function AuthPanel({ initialTab = 'login' }: { initialTab?: AuthTab }) {
  const [tab, setTab] = useState<AuthTab>(initialTab)
  // پرچم نمایش حساب‌های نمایشی — همان قرارداد /api/login-settings که Login.tsx SPA هم مصرف می‌کند
  const [cfg, setCfg] = useState<LoginConfig | null>(null)
  const router = useRouter()

  useEffect(() => {
    apiFetch<LoginConfig>('/api/login-settings')
      .then(setCfg)
      .catch(() => setCfg(null))
  }, [])

  const onSuccess = (_u: LoginSuccessUser) => {
    // نشست با کوکی ساخته شده است؛ اپ تک‌صفحه‌ای در / نشست را از /api/auth/me می‌خواند
    router.push('/')
    router.refresh()
  }

  const showDemo = cfg?.form.showDemo ?? true

  return (
    <div className="bd-shell">
      {/* هدر موبایل — لوگو + بنر کوچک (فقط ≤900px) */}
      <MobileHead logoUrl={null} siteName={SITE_NAME} />

      <section className="bd-form-side">
        <div className="bd-logo-slot">
          <BrandLogo logoUrl={null} siteName={SITE_NAME} />
        </div>

        <AuthTabs tab={tab} onTabChange={setTab} />

        <div className="bd-views">
          {tab === 'login' ? (
            <LoginForm
              onSuccess={onSuccess}
              showDemo={showDemo}
              onGoRegister={() => setTab('register')}
            />
          ) : (
            <RegisterForm onBack={() => setTab('login')} />
          )}
        </div>
      </section>

      {/* ستون بنر فروشگاه — فقط دسکتاپ */}
      <BannerAside />
    </div>
  )
}
