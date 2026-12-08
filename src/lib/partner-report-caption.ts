// سازندهٔ caption پیام تلگرام برای فایل گزارش شریک — فاز ۳ بخش D (d5)
// خالص و بدون DB/React (hermetic) — مشترک بین دو مسیر send (me و [id])
// تست: tests/unit/partner-report-send.test.mts
// caption متن ساده است (telegramSendDocument بدون parse_mode) — بدون نیاز به escape HTML
import { formatFaNumber, formatToman, jalaliDate } from '@/lib/format'

export type PartnerReportCaptionInput = {
  partnerName: string
  fromIso: string
  toIso: string
  totalAvailableBase: number
  salesTotalRls: number
  salesQtyBase: number
  returnsQtyBase: number
  returnsCount: number
  /** فقط اگر pl محاسبه شده باشد؛ null یعنی سطر سود حذف شود */
  grossEstimatedRls: number | null
  format: 'CSV' | 'XLSX'
  /** فقط برای CSV — نام دیتاست در سطر عنوان می‌آید */
  dataset?: string | null
  fileName: string
  bytes: number
}

/** حجم خوانا به فارسی — بایت/کیلوبایت/مگابایت با حداکثر یک رقم اعشار */
export function formatBytesFa(n: number): string {
  if (!Number.isFinite(n) || n < 0) return `${formatFaNumber(0)} بایت`
  if (n < 1024) return `${formatFaNumber(n)} بایت`
  if (n < 1024 * 1024) return `${formatFaNumber(Math.round((n / 1024) * 10) / 10)} کیلوبایت`
  return `${formatFaNumber(Math.round((n / (1024 * 1024)) * 10) / 10)} مگابایت`
}

/** caption فایل گزارش — خط اول عنوان، بعد خلاصهٔ KPI و نام/حجم فایل */
export function buildPartnerReportCaption(i: PartnerReportCaptionInput): string {
  const head = i.format === 'CSV'
    ? `گزارش شریک تجاری — ${i.partnerName} (CSV — ${i.dataset ?? 'inventory'})`
    : `گزارش شریک تجاری — ${i.partnerName} (Excel چندشیت)`
  const lines = [
    head,
    `بازه: ${jalaliDate(i.fromIso)} تا ${jalaliDate(i.toIso)}`,
    `قابل‌فروش: ${formatFaNumber(i.totalAvailableBase)} پایه`,
    `فروش بازه: ${formatFaNumber(i.salesQtyBase)} پایه (${formatToman(i.salesTotalRls)})`,
    `عودت بازه: ${formatFaNumber(i.returnsQtyBase)} پایه در ${formatFaNumber(i.returnsCount)} ردیف`,
  ]
  if (i.grossEstimatedRls !== null) {
    lines.push(`سود ناخالص تخمینی: ${formatToman(i.grossEstimatedRls)}`)
  }
  lines.push(`فایل: ${i.fileName} (${formatBytesFa(i.bytes)})`)
  return lines.join('\n')
}
