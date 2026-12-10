'use client'
// فرم ورود — بازنویسی دقیق bonakdari-auth.html (فیلدهای ۵۰px با آیکون + دکمهٔ سبز گرادیانت)
// منطق احراز هویت دست‌نخورده: همان POST /api/auth/login با apiFetch موجود پروژه؛
// اعتبارسنجی سمت کلاینت همان validation.ts تحت تست unit (^09\d{9}$ و رمز >= ۶ کاراکتر)
import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { apiFetch, ApiClientError } from '@/components/app/kit'
import { validatePhone, validatePassword } from './validation'
import { GoogleButton } from './GoogleButton'
import { DemoAccounts, MailIcon, PasswordControl } from './bonakdari'

export type LoginSuccessUser = { id: string; name: string; phone: string | null }

export function LoginForm({
  onSuccess,
  authError,
  onRetry,
  showDemo = true,
  onGoRegister,
}: {
  onSuccess: (u: LoginSuccessUser) => void
  authError?: string | null
  onRetry?: () => void
  showDemo?: boolean
  onGoRegister: () => void
}) {
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ phone?: string; password?: string }>({})

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // اعتبارسنجی پیش از ارسال — همان قرارداد سرور
    const errs: { phone?: string; password?: string } = {}
    const phoneErr = validatePhone(phone)
    const passErr = validatePassword(password)
    if (phoneErr) errs.phone = phoneErr
    if (passErr) errs.password = passErr
    setErrors(errs)
    if (phoneErr || passErr) return

    setBusy(true)
    try {
      // پاسخ /api/auth/login فقط شناسه‌های پایه را برمی‌گرداند (مطابق Login.tsx موجود)
      const me = await apiFetch<LoginSuccessUser>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), password }),
      })
      toast.success(`خوش آمدید ${me.name}`)
      onSuccess(me)
    } catch (err) {
      toast.error(err instanceof ApiClientError || err instanceof Error ? err.message : 'ورود ناموفق بود')
    } finally {
      setBusy(false)
    }
  }

  const fill = (p: string, pass: string) => {
    setPhone(p)
    setPassword(pass)
    setErrors({})
  }

  return (
    <form className="bd-view active" onSubmit={submit} noValidate>
      <h1>خوش برگشتید</h1>
      <p className="bd-lead">برای مشاهده قیمت‌های عمده و ثبت سفارش وارد حساب خود شوید.</p>

      {/* ورود با گوگل + خطای callback گوگل — وقتی مدیر فعال و پیکربندی کرده باشد */}
      <GoogleButton />

      <div className={`bd-field${errors.phone ? ' invalid' : ''}`}>
        <label htmlFor="bd-login-phone">شماره موبایل</label>
        <div className="bd-control">
          <input
            id="bd-login-phone"
            name="phone"
            type="text"
            dir="ltr"
            className="ltr"
            inputMode="numeric"
            autoComplete="username"
            placeholder="09xxxxxxxxx"
            value={phone}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={errors.phone ? 'bd-login-phone-error' : undefined}
            onChange={e => {
              setPhone(e.target.value)
              if (errors.phone) setErrors(prev => ({ ...prev, phone: undefined }))
            }}
            required
          />
          <MailIcon />
        </div>
        <div className="bd-err" id="bd-login-phone-error" role="alert">
          {errors.phone ?? 'شماره موبایل معتبر وارد کنید.'}
        </div>
      </div>

      <div className={`bd-field${errors.password ? ' invalid' : ''}`}>
        <label htmlFor="bd-login-password">رمز عبور</label>
        <PasswordControl
          id="bd-login-password"
          value={password}
          onChange={e => {
            setPassword(e.target.value)
            if (errors.password) setErrors(prev => ({ ...prev, password: undefined }))
          }}
          autoComplete="current-password"
          invalid={Boolean(errors.password)}
        />
        <div className="bd-err" id="bd-login-password-error" role="alert">
          {errors.password ?? 'رمز عبور حداقل ۶ کاراکتر است.'}
        </div>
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
        <button type="button" className="bd-link" onClick={onGoRegister}>
          ثبت‌نام کنید
        </button>
      </p>

      {/* حساب‌های نمایشی — پایین فرم؛ کلیک = پر شدن فیلدها */}
      {showDemo && <DemoAccounts onFill={fill} />}
    </form>
  )
}
