// تست واحد d5 — ارسال گزارش شریک به کانال تلگرام — بدون دیتابیس (hermetic)
// قفل قراردادهای d5:
//  ۱) سازندهٔ caption خلاصهٔ فایل — سطر عنوان/بازه/KPI/فایل + سطر شرطی سود تخمینی
//  ۲) formatBytesFa — بایت/کیلوبایت/مگابایت
//  ۳) قراردادهای سورس — رویداد PARTNER_REPORT در telegram.ts (لیست + الگو)،
//     پیش‌فرض events در config.ts، دو مسیر send با مجوزهای درست، دکمهٔ پنل با ${base}/send
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const capMod = await import(join(ROOT, 'src/lib/partner-report-caption.ts'))
const { buildPartnerReportCaption, formatBytesFa } = capMod as {
  buildPartnerReportCaption: (i: Record<string, unknown>) => string
  formatBytesFa: (n: number) => string
}

const baseInput = {
  partnerName: 'شرکت بازرگانی نمونه',
  fromIso: '2026-12-01T00:00:00.000Z',
  toIso: '2026-12-08T10:00:00.000Z',
  totalAvailableBase: 120,
  salesTotalRls: 54000000,
  salesQtyBase: 45,
  returnsQtyBase: 3,
  returnsCount: 2,
  grossEstimatedRls: 12000000,
  format: 'XLSX',
  dataset: null,
  fileName: 'partner-PRT-DEFAULT-0001-report.xlsx',
  bytes: 2048,
}

test('formatBytesFa — بایت/کیلوبایت/مگابایت', () => {
  assert.ok(formatBytesFa(0).includes('۰'), 'صفر باید فارسی باشد')
  assert.ok(formatBytesFa(512).includes('بایت'))
  assert.ok(formatBytesFa(2048).includes('کیلوبایت'))
  assert.ok(formatBytesFa(2048).includes('۲'), '۲۰۴۸ بایت = ۲ کیلوبایت')
  assert.ok(formatBytesFa(3 * 1024 * 1024).includes('۳ مگابایت'))
})

test('caption XLSX — عنوان چندشیت + KPI + نام فایل', () => {
  const c = buildPartnerReportCaption(baseInput)
  assert.ok(c.includes('شرکت بازرگانی نمونه'), 'نام شریک')
  assert.ok(c.includes('Excel چندشیت'), 'عنوان فرمت XLSX')
  assert.ok(c.includes('بازه:'), 'سطر بازه')
  assert.ok(c.includes('تا'), 'جداساز بازه')
  assert.ok(c.includes('قابل‌فروش:'), 'KPI موجودی')
  assert.ok(c.includes('فروش بازه:'), 'KPI فروش')
  assert.ok(c.includes('عودت بازه:'), 'KPI عودت')
  assert.ok(c.includes('سود ناخالص تخمینی:'), 'سطر شرطی سود — با pl')
  assert.ok(c.includes('partner-PRT-DEFAULT-0001-report.xlsx'), 'نام فایل')
  assert.ok(c.includes(formatBytesFa(2048)), 'حجم فایل')
})

test('caption CSV — نام دیتاست در عنوان و بدون ادعای چندشیت', () => {
  const c = buildPartnerReportCaption({ ...baseInput, format: 'CSV', dataset: 'sales' })
  assert.ok(c.includes('CSV — sales'))
  assert.ok(!c.includes('چندشیت'))
})

test('caption بدون pl — سطر سود حذف می‌شود', () => {
  const c = buildPartnerReportCaption({ ...baseInput, grossEstimatedRls: null })
  assert.ok(!c.includes('سود ناخالص'), 'سود تخمینی نباید بیاید')
})

// ─── قفل‌های قرارداد سورس ───
function src(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

test('قرارداد سورس — رویداد و الگوی PARTNER_REPORT در telegram.ts', () => {
  const t = src('src/lib/integrations/telegram.ts')
  assert.equal((t.match(/key: 'PARTNER_REPORT'/g) ?? []).length, 1, 'رویداد در TELEGRAM_EVENTS')
  assert.equal((t.match(/PARTNER_REPORT: '/g) ?? []).length, 1, 'الگوی پیش‌فرض پیام')
  assert.ok(t.includes('telegramSendDocument'), 'ارسال فایل موجود است')
})

test('قرارداد سورس — PARTNER_REPORT در پیش‌فرض events و تنها یک‌بار', () => {
  const c = src('src/lib/integrations/config.ts')
  assert.equal((c.match(/PARTNER_REPORT/g) ?? []).length, 1, 'فقط در DEFAULTS.telegram.events')
  assert.ok(c.includes("'BACKUP_STALE', 'PARTNER_REPORT'"))
})

test('قرارداد سورس — دو مسیر send با مجوزهای درست', () => {
  const me = src('src/app/api/partners/me/reports/send/route.ts')
  assert.ok(me.includes("requireAnyPerm(req, 'reports.view', 'reports.view.own')"), 'مجوز شریک')
  assert.ok(me.includes('getScopingFilter'), 'scoping خودش')
  assert.ok(me.includes('TELEGRAM_SEND_FAILED'), 'خطای ۵۰۲ صریح')
  const idr = src('src/app/api/partners/[id]/reports/send/route.ts')
  assert.ok(idr.includes("requirePerm(req, 'partners.manage')"), 'مجوز تیم داخلی (D6)')
  assert.ok(idr.includes('partner.report.send'), 'audit ارسال')
})

test('قرارداد سورس — دکمهٔ پنل مشترک به ${base}/send می‌خورد', () => {
  const p = src('src/components/app/PartnerReportPanel.tsx')
  assert.ok(p.includes('`${base}/send`'), 'مسیر نسبی — هر دو نما را پوشش می‌دهد')
  assert.ok(p.includes('ارسال به کانال'), 'دکمهٔ اصلی')
  assert.ok(p.includes('CSV به کانال'), 'دکمهٔ CSV تب جدولی')
  assert.equal((p.match(/sendChannel = async/g) ?? []).length, 1, 'یک پیاده‌سازی مشترک')
})
