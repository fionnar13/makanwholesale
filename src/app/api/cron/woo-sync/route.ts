// Vercel Cron — همگام‌سازی خودکار ووکامرس (فاز یکپارچه‌سازی ووکامرس)
// مشابه /api/cron/backup — گیت CRON_SECRET با هدر Authorization: Bearer وِرچِل
// یا سازگاری با cron بیرونی با هدر x-cron-secret = INTEGRATION_SECRET_KEY
// تصمیم اجرا از WooCommerceConfig می‌آید: syncEnabled + syncIntervalMinutes + nextSyncAt
import { NextRequest } from 'next/server'
import { ApiError, handler, ok } from '@/lib/api'
import { checkCronAccess } from '@/lib/cron-auth'
import { readWooConfig, runWooSync } from '@/lib/integrations/woocommerce'
import { db } from '@/lib/db'
import { integrationLog } from '@/lib/integrations/logs'

async function runCronWooSync(req: NextRequest) {
  const auth = checkCronAccess(req)
  // خطا با شکل استاندارد {ok:false, error:{code, message}} و کد HTTP درست برمی‌گردد
  if (!auth.ok) throw new ApiError(auth.status, auth.code, auth.message)

  const cfg = await readWooConfig()
  if (!cfg) {
    return ok({ ok: true, skipped: true, reason: 'not-configured', message: 'تنظیمات ووکامرس ثبت نشده است' })
  }
  if (!cfg.syncEnabled) {
    return ok({ ok: true, skipped: true, reason: 'disabled', message: 'همگام‌سازی خودکار ووکامرس خاموش است' })
  }
  if (cfg.syncIntervalMinutes <= 0) {
    return ok({ ok: true, skipped: true, reason: 'interval-off', message: 'بازه همگام‌سازی خودکار صفر است' })
  }
  const now = Date.now()
  const nextDue = cfg.nextSyncAt?.getTime() ?? 0
  if (cfg.nextSyncAt && nextDue > now) {
    return ok({
      ok: true, skipped: true, reason: 'not-due',
      message: 'زمان همگام‌سازی بعدی هنوز نرسیده است', nextSyncAt: cfg.nextSyncAt.toISOString(),
    })
  }

  await integrationLog('woocommerce', 'CRON_TRIGGER', { message: 'اجرای همگام‌سازی برنامه‌ریزی‌شده ووکامرس از مسیر cron' })
  const result = await runWooSync({ scope: 'all' })
  // برنامه‌ریزی بعدی — بر اساس بازه تنظیم‌شده در پنل
  const nextSyncAt = new Date(now + cfg.syncIntervalMinutes * 60_000)
  await db.wooCommerceConfig.updateMany({ data: { nextSyncAt } })
  return ok({
    ok: result.ok,
    status: result.ok ? 'SUCCESS' : 'FAILED',
    message: result.message,
    stats: result.stats,
    durationMs: result.durationMs,
    nextSyncAt: nextSyncAt.toISOString(),
  })
}

// GET — مسیر پیش‌فرض Vercel Cron Jobs
export async function GET(req: NextRequest) {
  return handler(() => runCronWooSync(req))
}

// POST — سازگار با سرویس‌های cron بیرونی
export async function POST(req: NextRequest) {
  return handler(() => runCronWooSync(req))
}
