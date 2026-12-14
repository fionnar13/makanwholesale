// لایه بکاپ — نقطهٔ ورود واحد برای موتور بکاپ (فاز بکاپ خودکار)
// پیاده‌سازی اصلی در src/lib/integrations/backup.ts است؛ این فایل facade رسمی آن است
// تا مسیر پایدار import برای cron route، تست‌ها و مستندات وجود داشته باشد.
//
// جریان کامل بکاپ خودکار:
//   ۱) تنظیمات (فعال/فرمت/بازه/ساعت/دیتاست‌ها) → جدول IntegrationConfig با کلید backup
//   ۲) اجرا: اسکجولر داخلی (tick هر ۶۰ ثانیه) یا Vercel Cron (POST/GET /api/cron/backup با CRON_SECRET)
//   ۳) خواندن دیتاست‌های انتخابی از دیتابیس (src/lib/integrations/datasets.ts)
//   ۴) تبدیل به JSON/CSV/XLSX/TS (src/lib/integrations/exporters.ts)
//   ۵) آپلود به Google Drive با OAuth حساب شخصی یا Service Account (src/lib/integrations/google.ts)
//   ۶) ثبت ردیف BackupRun + اعمال سیاست نگهداشت + اطلاع تلگرام
export {
  // ریاضیات اسکجول و سلامت بکاپ (توابع خالص — قابل تست)
  computeNextRunAt,
  computeBackupHealth,
  BACKUP_STALE_AFTER_HOURS,
  // اجرای کامل بکاپ — ثبت BackupRun، آپلود Drive، نگهداشت، تلگرام
  runBackup,
} from './integrations/backup'

export type { BackupConfig } from './integrations/config'
export { getConfig, saveConfig, defaultConfig } from './integrations/config'
export { DATASETS } from './integrations/datasets'
export { exportFiles } from './integrations/exporters'
