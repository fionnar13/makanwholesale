// اعتبارسنجی فرم‌های ورود — توابع خالص و بدون React (قابل تست با node:test)
// قرارداد سرور: Zod در POST /api/auth/login با الگوی ^09\d{9}$ و رمز حداقل ۶ کاراکتر
// این توابع همان قرارداد را سمت کلاینت تکرار می‌کنند تا خطا پیش از ارسال دیده شود.

export const PHONE_PATTERN = /^09\d{9}$/

/** پیام خطای فارسی برمی‌گرداند یا null اگر معتبر باشد */
export function validatePhone(value: string): string | null {
  const v = value.trim()
  if (!v) return "شماره موبایل را وارد کنید"
  if (!/^\d+$/.test(v)) return "شماره موبایل فقط باید شامل رقم باشد"
  if (!PHONE_PATTERN.test(v)) return "شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود"
  return null
}

/** پیام خطای فارسی برمی‌گرداند یا null اگر معتبر باشد */
export function validatePassword(value: string): string | null {
  if (!value) return "رمز عبور را وارد کنید"
  if (value.length < 6) return "رمز عبور حداقل ۶ کاراکتر است"
  return null
}

/** تب فعال صفحه ورود */
export type AuthTab = "login" | "register"

/** سوییچ بین ورود و ثبت‌نام (تست unit: سوییچ تب‌ها) */
export function toggleTab(current: AuthTab): AuthTab {
  return current === "login" ? "register" : "login"
}
