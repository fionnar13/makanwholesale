// Vercel Cron — اجرای بکاپ خودکار در بازه‌های زمانی مشخص (فاز بکاپ خودکار در گوگل درایو)
//
// استقرار روی Vercel:
//   ۱) در vercel.json ورودی crons این مسیر را فراخوانی می‌کند (درخواست GET).
//   ۲) اگر متغیر محیطی CRON_SECRET تنظیم شده باشد، وِرچِل خودش هدر
//      Authorization: Bearer <CRON_SECRET> را اضافه می‌کند — همین‌جا بررسی می‌شود.
//   ۳) سازگاری با cron بیرونی (cron-job.org و مانند آن): POST با هدر x-cron-secret = INTEGRATION_SECRET_KEY نیز پذیرفته است.
//
// تصمیم اجرا از تنظیمات پنل می‌آید (IntegrationConfig با کلید backup):
//   غیرفعال → skip | سررسید نبودن (nextRunAt آینده) → skip | سررسید → runBackup با trigger=SCHEDULED
// پس از اجرای موفق، زمان اجرای بعدی بر اساس بازه و ساعت تهران دوباره برنامه‌ریزی می‌شود.
//
// نکتهٔ فضای Service Account: حساب سرویس به‌طور پیش‌فرض فقط ۱۵ گیگابایت فضای خودش را دارد؛
// فایل‌ها در Drive سرویس‌اکانت ذخیره می‌شوند نه My Drive شخصی. برای انتقال مالکیت به فضای شخصی،
// پس از آپلود می‌توان با permissions.create و transferOwnership=true مالکیت را منتقل کرد
// یا از Google Workspace با Domain-Wide Delegation استفاده کرد (مستند: docs/integrations.md).
import { NextRequest } from 'next/server'
import { ApiError, handler, ok } from '@/lib/api'
import { checkCronAccess } from '@/lib/cron-auth'
import { getConfig } from '@/lib/integrations/config'
import { isBackupDue, runBackup, computeNextRunAt } from '@/lib/integrations/backup'
import { rescheduleBackup } from '@/lib/integrations/scheduler'
import { integrationLog } from '@/lib/integrations/logs'

async function runCronBackup(req: NextRequest) {
  const auth = checkCronAccess(req)
  // خطا با شکل استاندارد {ok:false, error:{code, message}} و کد HTTP درست (۵۰۰/۴۰۳) برمی‌گردد
  if (!auth.ok) throw new ApiError(auth.status, auth.code, auth.message)

  const cfg = await getConfig('backup')
  if (!cfg.enabled) {
    return ok({ ok: true, skipped: true, reason: 'disabled', message: 'بکاپ خودکار در تنظیمات خاموش است' })
  }
  if (!isBackupDue(cfg.nextRunAt)) {
    return ok({
      ok: true, skipped: true, reason: 'not-due',
      message: 'زمان اجرای بعدی هنوز نرسیده است', nextRunAt: cfg.nextRunAt,
    })
  }

  await integrationLog('backup', 'CRON_TRIGGER', { message: 'اجرای بکاپ برنامه‌ریزی‌شده از مسیر cron' })
  const result = await runBackup({ trigger: 'SCHEDULED' })
  // پس از هر اجرا (موفق یا ناموفق) زمان بعدی برنامه‌ریزی می‌شود تا اجرای تکراری روی نداد
  const nextRunAt = await rescheduleBackup()
  return ok({
    ok: result.status === 'SUCCESS',
    status: result.status, fileCount: result.fileCount, sizeBytes: result.sizeBytes,
    durationMs: result.durationMs, message: result.message, nextRunAt,
    nextRunAtTehranPlan: computeNextRunAt(cfg.interval, cfg.hour).toISOString(),
  })
}

// GET — مسیر پیش‌فرض Vercel Cron Jobs
export async function GET(req: NextRequest) {
  return handler(() => runCronBackup(req))
}

// POST — سازگار با سرویس‌های cron بیرونی و فراخوانی دستی با هدر
export async function POST(req: NextRequest) {
  return handler(() => runCronBackup(req))
}
