'use client'
// دکمهٔ ورود با گوگل — طرح bonakdari (bd-gbtn سفید با لوگوی چهاررنگ دقیق مرجع)
// فقط وقتی مدیر سامانه ورود با گوگل را فعال و پیکربندی کرده باشد نمایش داده می‌شود
// (وضعیت از /api/auth/google/status — همان قرارداد Login.tsx)
// خطای ?googleError= بازگشتی از callback هم همین‌جا مدیریت و از URL پاک می‌شود
import { useEffect, useState } from 'react'
import { apiFetch } from '@/components/app/kit'
import { GoogleG48 } from './bonakdari'

export function GoogleButton() {
  const [available, setAvailable] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)

  useEffect(() => {
    apiFetch<{ enabled: boolean; configured: boolean }>('/api/auth/google/status')
      .then(s => setAvailable(s.enabled && s.configured))
      .catch(() => setAvailable(false))
  }, [])

  // خطای بازگشت از گوگل — ?googleError=... از ریدایرکت callback (همان قرارداد Login.tsx)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const ge = p.get('googleError')
    if (ge) {
      setGoogleError(ge)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  if (!available && !googleError) return null

  // داخل iframe (پیش‌نمایش) گوگل اجرا نمی‌شود؛ در تب جدید باز می‌کنیم — همان رفتار Login.tsx
  const start = () => {
    try {
      if (window.self !== window.top) {
        window.open('/api/auth/google/start', '_blank')
        return
      }
    } catch {
      // دسترسی به top ممکن نیست — همان جابه‌جایی عادی
    }
    window.location.href = '/api/auth/google/start'
  }

  return (
    <>
      {available && (
        <>
          <button type="button" className="bd-gbtn" onClick={start}>
            <GoogleG48 /> ورود با حساب گوگل
          </button>
          <div className="bd-divider">یا با شماره موبایل</div>
        </>
      )}
      {googleError && (
        <div className="bd-alert bd-alert-danger mt-3.5" role="alert">
          ورود با گوگل ناموفق بود: {googleError}
        </div>
      )}
    </>
  )
}
