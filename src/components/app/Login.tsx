'use client'
// ورود به سامانه — بازنویسی دقیق بر اساس bonakdari-auth.html (طرح دو ستونه)
// ستون فرم سفید با تب‌های ورود/ثبت‌نام + ستون بنر فروشگاه؛ در موبایل فقط فرم با هدر تصویری بنر
// منطق احراز هویت دست‌نخورده: همان سه useEffect، apiFetch('/api/auth/login')، startGoogle با
// تشخیص iframe و حساب‌های نمایشی — فقط ظاهر عوض شده است
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiFetch, type SiteIdentity, type LoginConfig, type LoginFormConfig } from './kit'
import { toast } from 'sonner'
import {
  BannerAside,
  BrandLogo,
  DemoAccounts,
  GoogleG48,
  MailIcon,
  MobileHead,
  PasswordControl,
  TabsBar,
  type BdTab,
} from '@/components/auth/bonakdari'
import { RegisterForm } from '@/components/auth/RegisterForm'

// پیکربندی پیش‌فرض سمت کلاینت — وقتی API تنظیمات در دسترس نبود؛ مطابق پیش‌فرض‌های سرور
// (فقط پرچم showDemo در ظاهر جدید مصرف می‌شود؛ بقیهٔ سفارشی‌سازی پنل مدیریت در طرح ثابت bonakdari اعمال نمی‌شود)
function fallbackForm(siteName: string): LoginFormConfig {
  return {
    bgKind: 'none',
    bgUrl: null,
    color: '#ffffff',
    transparency: 0,
    blur: 0,
    title: `ورود به ${siteName}`,
    subtitle: 'با شماره موبایل و رمز عبور خود وارد شوید',
    footer: '',
    textTone: 'auto',
    showDemo: true,
  }
}

export default function Login({ onSuccess, authError, onRetry, site }: {
  onSuccess: (u: { id: string; name: string; phone: string | null }) => void
  authError?: string | null
  onRetry?: () => void
  site?: SiteIdentity | null
}) {
  const siteName = site?.name ?? 'بنکداری هوشمند'
  const [phone, setPhone] = useState('09120000000')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<BdTab>('login')
  // وضعیت ورود با گوگل — فقط وقتی مدیر فعال کرده و شناسه/رمز تنظیم شده دکمه نشان داده می‌شود
  const [googleAvailable, setGoogleAvailable] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)
  // پیکربندی صفحه ورود از پنل مدیریت — تا زمان پاسخ سرور، پیش‌فرض‌ها نمایش داده می‌شوند
  const [cfg, setCfg] = useState<LoginConfig | null>(null)

  // خطای بازگشت از گوگل — ?googleError=... از ریدایرکت callback
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const ge = p.get('googleError')
    if (ge) {
      setGoogleError(ge)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    apiFetch<{ enabled: boolean; configured: boolean }>('/api/auth/google/status')
      .then(s => setGoogleAvailable(s.enabled && s.configured))
      .catch(() => setGoogleAvailable(false))
  }, [])

  useEffect(() => {
    apiFetch<LoginConfig>('/api/login-settings')
      .then(setCfg)
      .catch(() => setCfg(null))
  }, [])

  const form = cfg?.form ?? fallbackForm(siteName)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      // پاسخ /api/auth/login فقط شناسه‌های پایه را برمی‌گرداند؛ نشست کامل پس از آن از /api/auth/me خوانده می‌شود
      const me = await apiFetch<{ id: string; name: string; phone: string | null }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      })
      toast.success(`خوش آمدید ${me.name}`)
      onSuccess(me)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ورود ناموفق بود')
    } finally {
      setBusy(false)
    }
  }

  // شروع ورود با گوگل — داخل iframe (پیش‌نمایش) گوگل اجرا نمی‌شود؛ در تب جدید باز می‌کنیم
  const startGoogle = () => {
    try {
      if (window.self !== window.top) {
        window.open('/api/auth/google/start', '_blank')
        toast.info('ورود با گوگل در تب جدید باز شد؛ پس از ورود، تب را ببیندید و این صفحه را بازخوانی کنید.')
        return
      }
    } catch { /* دسترسی به top ممکن نیست — همان جابه‌جایی عادی */ }
    window.location.href = '/api/auth/google/start'
  }

  const fill = (p: string, pass: string) => {
    setPhone(p)
    setPassword(pass)
  }

  return (
    <div className="bd-page">
      <div className="bd-shell">
        {/* هدر موبایل — لوگو + بنر کوچک (فقط ≤900px) */}
        <MobileHead logoUrl={site?.logoUrl} siteName={siteName} />

        {/* بخش فرم — ستون راست در RTL */}
        <section className="bd-form-side">
          <div className="bd-logo-slot">
            <BrandLogo logoUrl={site?.logoUrl} siteName={siteName} />
          </div>

          <TabsBar tab={tab} onChange={setTab} />

          <div className="bd-views">
            {tab === 'login' ? (
              <form className="bd-view active" onSubmit={submit}>
                <h1>خوش برگشتید</h1>
                <p className="bd-lead">برای مشاهده قیمت‌های عمده و ثبت سفارش وارد حساب خود شوید.</p>

                {/* ورود با گوگل — فقط وقتی مدیر فعال و پیکربندی کرده باشد */}
                {googleAvailable && (
                  <>
                    <button type="button" className="bd-gbtn" onClick={startGoogle}>
                      <GoogleG48 /> ورود با حساب گوگل
                    </button>
                    <div className="bd-divider">یا با شماره موبایل</div>
                  </>
                )}

                <div className="bd-field">
                  <label htmlFor="phone">شماره موبایل</label>
                  <div className="bd-control">
                    <input
                      id="phone"
                      type="text"
                      dir="ltr"
                      className="ltr"
                      inputMode="numeric"
                      placeholder="09xxxxxxxxx"
                      autoComplete="username"
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      required
                    />
                    <MailIcon />
                  </div>
                </div>

                <div className="bd-field">
                  <label htmlFor="password">رمز عبور</label>
                  <PasswordControl
                    id="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </div>

                {authError && (
                  <div className="bd-alert" role="alert">
                    <span>{authError}</span>
                    {onRetry && (
                      <button type="button" className="bd-link" onClick={onRetry}>
                        تلاش مجدد برای برقراری نشست
                      </button>
                    )}
                  </div>
                )}

                <div className="bd-row">
                  <label className="bd-check">
                    <input type="checkbox" defaultChecked /> مرا به خاطر بسپار
                  </label>
                  <Link href="/forgot-password" className="bd-link">فراموشی رمز عبور؟</Link>
                </div>

                <button className={`bd-btn${busy ? ' loading' : ''}`} type="submit" disabled={busy}>
                  <span className="bd-btn-t">{busy ? 'در حال ورود…' : 'ورود به حساب'}</span>
                  <span className="bd-sp" aria-hidden />
                </button>

                <p className="bd-foot">
                  حساب ندارید؟{' '}
                  <button type="button" className="bd-link" onClick={() => setTab('register')}>
                    ثبت‌نام کنید
                  </button>
                </p>

                {googleError && (
                  <div className="bd-alert bd-alert-danger" role="alert">
                    ورود با گوگل ناموفق بود: {googleError}
                  </div>
                )}

                {/* حساب‌های نمایشی — پرچم showDemo از پنل مدیریت */}
                {form.showDemo && <DemoAccounts onFill={fill} />}
              </form>
            ) : (
              <RegisterForm onBack={() => setTab('login')} />
            )}
          </div>
        </section>

        {/* ستون بنر فروشگاه — فقط دسکتاپ */}
        <BannerAside />
      </div>
    </div>
  )
}
