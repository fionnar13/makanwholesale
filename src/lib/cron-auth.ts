// احراز هویت مسیرهای cron — مشترک بین /api/cron/backup و /api/cron/woo-sync
// قاعدهٔ Vercel Cron: اگر متغیر محیطی CRON_SECRET تنظیم شده باشد، وِرچِل خودش
// هدر Authorization: Bearer <CRON_SECRET> را به درخواست‌های زمان‌بندی‌شده اضافه می‌کند.
// سازگاری با cron بیرونی موجود: هدر x-cron-secret با INTEGRATION_SECRET_KEY هم پذیرفته می‌شود.
// امنیت fail-closed: اگر هیچ رمزی روی سرور تنظیم نشده باشد، مسیر ۵۰۰ می‌دهد و هرگز باز اجرا نمی‌شود.
import { NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

export type CronAuthResult = { ok: true } | { ok: false; status: 403 | 500; code: string; message: string }

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

/** استخراج رمز ارائه‌شده از هدرها — Authorization: Bearer <token> یا x-cron-secret */
export function extractProvidedSecret(headers: { get(name: string): string | null }): string | null {
  const auth = headers.get('authorization')?.trim() ?? ''
  if (auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim()
    if (token) return token
  }
  const legacy = headers.get('x-cron-secret')?.trim() ?? ''
  return legacy || null
}

/** بررسی دسترسی cron با هدرهای NextRequest — تابع خالص و قابل تست (env تزریق‌شدنی) */
export function checkCronAccess(req: NextRequest, env: NodeJS.ProcessEnv = process.env): CronAuthResult {
  const cronSecret = env.CRON_SECRET?.trim() ?? ''
  const integrationSecret = env.INTEGRATION_SECRET_KEY?.trim() ?? ''
  const expected = cronSecret || integrationSecret
  if (!expected) {
    return {
      ok: false, status: 500, code: 'NO_SECRET',
      message: 'CRON_SECRET روی سرور تنظیم نشده است — برای محافظت از مسیر cron، متغیر محیطی CRON_SECRET را مقداردهی کنید',
    }
  }
  const provided = extractProvidedSecret(req.headers)
  if (!provided || !safeEqual(provided, expected)) {
    return {
      ok: false, status: 403, code: 'FORBIDDEN',
      message: 'رمز cron نامعتبر است — هدر Authorization: Bearer <CRON_SECRET> لازم است',
    }
  }
  return { ok: true }
}
