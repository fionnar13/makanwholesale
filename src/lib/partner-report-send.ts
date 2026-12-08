// ارسال فایل گزارش شریک به کانال تلگرام — فاز ۳ بخش D (d5)
// مشترک بین دو مسیر POST:
//   POST /api/partners/me/reports/send    — نقش PARTNER (reports.view.own + scoping خودش)
//   POST /api/partners/[id]/reports/send  — تیم داخلی (partners.manage — تصمیم D6)
// جریان: buildPartnerReport → partnerReportFile (CSV/XLSX موجود از d3) → telegramSendDocument (موجود)
// در صورت فعال بودن رویداد PARTNER_REPORT در پنل یکپارچه‌سازی‌ها، پیام خلاصهٔ متنی هم ارسال می‌شود
// (emitTelegramEvent). همهٔ گام‌ها در IntegrationLog ثبت می‌شود؛ شکست تلگرام داده‌ای تغییر نمی‌دهد
// — مسیرها 502 TELEGRAM_SEND_FAILED برمی‌گردانند. خطای PARTNER_NOT_FOUND از buildPartnerReport می‌آید.
import type { PrismaClient } from '@prisma/client'
import { buildPartnerReport, partnerReportFile, parsePartnerReportQuery } from '@/lib/partner-reports'
import { emitTelegramEvent, telegramSendDocument } from '@/lib/integrations/telegram'
import { integrationLog } from '@/lib/integrations/logs'
import { buildPartnerReportCaption, formatBytesFa } from '@/lib/partner-report-caption'
import { formatToman, jalaliDate } from '@/lib/format'

export type PartnerReportSendInput = {
  partnerId: string
  from: Date
  to: Date
  format: 'CSV' | 'XLSX'
  /** فقط برای CSV — پیش‌فرض inventory (همان قرارداد d3) */
  dataset?: string
  /** افق انقضا — پیش‌فرض ۹۰ (D5) */
  horizonDays?: number
  /** برای لاگ — شناسهٔ کاربر درخواست‌دهنده */
  requestedBy?: string
}

export type PartnerReportSendResult =
  | { ok: true; fileName: string; bytes: number; messageId: number; eventNotified: boolean }
  | { ok: false; error: string }

export async function sendPartnerReportToChannel(
  db: PrismaClient,
  opts: PartnerReportSendInput,
): Promise<PartnerReportSendResult> {
  // ۱) همان اعتبارسنجی سخت‌گیر d3 — از طریق parsePartnerReportQuery روی URL مصنوعی
  //    (همیشه reasons/pl/expiry=۱ — فایلِ ارسالی همان چیزی باشد که کاربر در پنل می‌بیند)
  const u = new URL('https://local/query')
  u.searchParams.set('reasons', '1')
  u.searchParams.set('pl', '1')
  u.searchParams.set('expiry', '1')
  u.searchParams.set('horizon', String(opts.horizonDays ?? 90))
  u.searchParams.set('format', opts.format.toLowerCase())
  if (opts.format === 'CSV') u.searchParams.set('dataset', opts.dataset ?? 'inventory')
  const q = parsePartnerReportQuery(u)

  // ۲) گزارش و فایل — همان سازندهٔ دو مسیر GET (شریک ناموجود → 404 PARTNER_NOT_FOUND)
  const report = await buildPartnerReport(db, { partnerId: opts.partnerId, from: opts.from, to: opts.to, options: q.options })
  const file = await partnerReportFile(report, q, opts.partnerId)
  const bytes = Buffer.isBuffer(file.body) ? file.body.length : Buffer.byteLength(file.body, 'utf8')

  // ۳) caption خلاصه (متن ساده)
  const pl = report.pl ?? null
  const totalAvailable = report.inventory.reduce((s, r) => s + r.availableBase, 0)
  const caption = buildPartnerReportCaption({
    partnerName: report.partner.businessName,
    fromIso: opts.from.toISOString(),
    toIso: opts.to.toISOString(),
    totalAvailableBase: totalAvailable,
    salesTotalRls: report.sales.totalRls,
    salesQtyBase: report.sales.totalQtyBase,
    returnsQtyBase: report.returns.totalQtyBase,
    returnsCount: report.returns.count,
    grossEstimatedRls: pl ? pl.grossEstimatedRls : null,
    format: opts.format,
    dataset: opts.format === 'CSV' ? (opts.dataset ?? 'inventory') : null,
    fileName: file.name,
    bytes,
  })

  // ۴) ارسال فایل — telegramSendDocument خودش DOCUMENT_FAILED را لاگ می‌کند
  const res = await telegramSendDocument({ name: file.name, body: file.body, mimeType: file.contentType }, caption)
  if (!res.ok) return { ok: false, error: res.error }

  // ۵) رویداد PARTNER_REPORT — اگر در پنل فعال باشد پیام متنی خلاصه هم به کانال می‌رود
  const eventNotified = await emitTelegramEvent('PARTNER_REPORT', {
    partnerName: report.partner.businessName,
    range: `${jalaliDate(opts.from.toISOString())} تا ${jalaliDate(opts.to.toISOString())}`,
    salesTotal: formatToman(report.sales.totalRls),
    returnsQty: report.returns.totalQtyBase,
    fileName: file.name,
    size: formatBytesFa(bytes),
  })

  // ۶) لاگ یکپارچه‌سازی — برای تب «لاگ‌ها»ی پنل
  await integrationLog('telegram', 'PARTNER_REPORT_SENT', {
    message: 'فایل گزارش شریک به کانال ارسال شد',
    data: { partnerId: opts.partnerId, format: opts.format, fileName: file.name, bytes, eventNotified, requestedBy: opts.requestedBy ?? null },
  })

  return { ok: true, fileName: file.name, bytes, messageId: res.messageId, eventNotified }
}
