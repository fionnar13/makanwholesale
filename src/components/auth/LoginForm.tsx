'use client'
// فرم ورود — کیت «Makan × Tunely» (فاز ۲ بازطراحی)
// منطق احراز هویت دست‌نخورده: همان POST /api/auth/login با apiFetch موجود پروژه؛
// فقط اعتبارسنجی سمت کلاینت (validation.ts) و زبان بصری جدید اضافه شده است
import { useState, type FormEvent } from "react"
import { ShieldAlert } from "lucide-react"
import { toast } from "sonner"
import { apiFetch, ApiClientError } from "@/components/app/kit"
import { Button } from "@/components/mk/Button"
import { Input } from "@/components/mk/Input"
import { validatePhone, validatePassword } from "./validation"
import { GoogleButton } from "./GoogleButton"

export type LoginSuccessUser = { id: string; name: string; phone: string | null }

export function LoginForm({
  onSuccess,
  authError,
  onRetry,
}: {
  onSuccess: (u: LoginSuccessUser) => void
  authError?: string | null
  onRetry?: () => void
}) {
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ phone?: string; password?: string }>({})

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // اعتبارسنجی پیش از ارسال — همان قرارداد سرور (^09\d{9}$ و رمز >= ۶ کاراکتر)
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
      const me = await apiFetch<LoginSuccessUser>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ phone: phone.trim(), password }),
      })
      toast.success(`خوش آمدید ${me.name}`)
      onSuccess(me)
    } catch (err) {
      toast.error(err instanceof ApiClientError || err instanceof Error ? err.message : "ورود ناموفق بود")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-1.5">
        <label htmlFor="mk-login-phone" className="text-xs font-medium text-ink-700">
          شماره موبایل
        </label>
        <Input
          id="mk-login-phone"
          name="phone"
          dir="ltr"
          inputMode="numeric"
          autoComplete="username"
          placeholder="09xxxxxxxxx"
          value={phone}
          invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? "mk-login-phone-error" : undefined}
          onChange={e => {
            setPhone(e.target.value)
            if (errors.phone) setErrors(prev => ({ ...prev, phone: undefined }))
          }}
          required
        />
        {errors.phone && (
          <p id="mk-login-phone-error" role="alert" className="text-[11px] text-rose-600">
            {errors.phone}
          </p>
        )}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="mk-login-password" className="text-xs font-medium text-ink-700">
          رمز عبور
        </label>
        <Input
          id="mk-login-password"
          name="password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "mk-login-password-error" : undefined}
          onChange={e => {
            setPassword(e.target.value)
            if (errors.password) setErrors(prev => ({ ...prev, password: undefined }))
          }}
          required
        />
        {errors.password && (
          <p id="mk-login-password-error" role="alert" className="text-[11px] text-rose-600">
            {errors.password}
          </p>
        )}
      </div>

      {authError && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 grid gap-2" role="alert">
          <div className="flex items-start gap-2 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{authError}</span>
          </div>
          {onRetry && (
            <Button
              type="button"
              variant="secondary"
              className="h-8 w-auto px-3 py-1 text-xs"
              onClick={onRetry}
            >
              تلاش مجدد برای برقراری نشست
            </Button>
          )}
        </div>
      )}

      {/* دکمهٔ اصلی — پیل فیروزه‌ای کیت */}
      <Button type="submit" disabled={busy} className="mt-1 w-full">
        {busy ? "در حال ورود…" : "ورود به حساب"}
      </Button>

      <GoogleButton />
    </form>
  )
}
