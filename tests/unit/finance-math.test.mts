// تست واحد محاسبات مالی — P&L و سنین بدهی (بدون دیتابیس)
// قفل قراردادهای فاز ۲ پرامپت کارفرما:
//  • سود خالص = درآمد − COGS − هزینه‌ها ؛ حاشیهٔ درصدی فقط با درآمد غیرصفر
//  • سررسید = صدور + مهلت اعتبار مشتری؛ سطل‌ها ۰-۳۰/۳۱-۶۰/۶۱-۹۰/+۹۰
//  • سری زمانی: بازهٔ ≤ ۶۲ روز روزانه وگرنه ماهانه؛ جمع سری = جمع کل (هیچ ریالی گم نمی‌شود)
import { test } from 'node:test'
import assert from 'node:assert/strict'

const {
  computePnl, daysPastDue, agingBucket, AGING_BUCKET_ORDER,
  seriesGranularity, seriesBucketKey, buildPnlSeries,
} = await import('../../src/lib/finance-reports.ts')

// ─── P&L ───

test('computePnl — فرمول پرامپت: درآمد − COGS − هزینه = سود خالص', () => {
  const r = computePnl({ revenueRls: 100_000_000, cogsRls: 60_000_000, expensesRls: 15_000_000 })
  assert.equal(r.grossProfitRls, 40_000_000)
  assert.equal(r.netProfitRls, 25_000_000)
  assert.equal(r.grossMarginPct, 40)
  assert.equal(r.netMarginPct, 25)
})

test('computePnl — زیان منفی و حاشیهٔ منفی حفظ می‌شود؛ بدون درآمد حاشیه null است نه صفر', () => {
  const loss = computePnl({ revenueRls: 10_000_000, cogsRls: 12_000_000, expensesRls: 3_000_000 })
  assert.equal(loss.netProfitRls, -5_000_000)
  assert.equal(loss.netMarginPct, -50)
  const noRevenue = computePnl({ revenueRls: 0, cogsRls: 0, expensesRls: 5_000_000 })
  assert.equal(noRevenue.netProfitRls, -5_000_000)
  assert.equal(noRevenue.grossMarginPct, null, 'بدون درآمد حاشیه تعریف‌نشده است — lesson pct undefined')
  assert.equal(noRevenue.netMarginPct, null)
})

// ─── سنین بدهی ───

test('daysPastDue — سررسید = صدور + مهلت اعتبار؛ مهلت صفر همان روز صدور', () => {
  const now = new Date('2026-12-13T12:00:00')
  assert.equal(daysPastDue(new Date('2026-12-13T08:00:00'), 0, now), 0, 'همان روز هنوز سررسید نشده')
  assert.equal(daysPastDue(new Date('2026-11-13T08:00:00'), 0, now), 30)
  // صدور ۱۴ اکتبر + ۳۰ روز مهلت = سررسید ۱۳ نوامبر → تا ۱۳ دسامبر ۳۰ روز گذشته
  assert.equal(daysPastDue(new Date('2026-10-14T08:00:00'), 30, now), 30)
  // صدور ۲۰ دسامبر + ۱۰ روز مهلت = سررسید ۳۰ دسامبر → هفت روز مانده به سررسید (−۷)... نه: تا ۱۳ دسامبر ۱۷ روز فاصله
  assert.equal(daysPastDue(new Date('2026-12-20T08:00:00'), 10, now), -17, 'آینده = منفی (سررسید نشده)')
})

test('agingBucket — مرزهای دقیق سطل‌ها', () => {
  assert.equal(agingBucket(-100), 'NOT_DUE')
  assert.equal(agingBucket(0), 'NOT_DUE')
  assert.equal(agingBucket(1), 'B0_30')
  assert.equal(agingBucket(30), 'B0_30')
  assert.equal(agingBucket(31), 'B31_60')
  assert.equal(agingBucket(60), 'B31_60')
  assert.equal(agingBucket(61), 'B61_90')
  assert.equal(agingBucket(90), 'B61_90')
  assert.equal(agingBucket(91), 'B90P')
  assert.equal(agingBucket(400), 'B90P')
  assert.equal(AGING_BUCKET_ORDER.length, 5)
})

// ─── سری زمانی ───

test('seriesGranularity — بازهٔ کوتاه روزانه، بازهٔ بلند ماهانه', () => {
  assert.equal(seriesGranularity(new Date('2026-11-01'), new Date('2026-12-01')), 'day')
  assert.equal(seriesGranularity(new Date('2026-01-01'), new Date('2026-12-13')), 'month')
  assert.equal(seriesGranularity(new Date('2026-10-01'), new Date('2026-12-03')), 'month')
})

test('seriesBucketKey — کلید روز و ماه', () => {
  assert.equal(seriesBucketKey(new Date(2026, 11, 5), 'day'), '2026-12-05')
  assert.equal(seriesBucketKey(new Date(2026, 0, 5), 'month'), '2026-01')
})

test('buildPnlSeries — تفکیک درآمد/COGS/هزینه در سطل‌ها + سود هر سطل؛ رویداد خارج از بازه نادیده', () => {
  const from = new Date(2026, 11, 1)
  const to = new Date(2026, 11, 3)
  const series = buildPnlSeries(from, to, [
    { at: new Date(2026, 11, 1, 10), kind: 'revenue', amountRls: 10_000_000 },
    { at: new Date(2026, 11, 1, 11), kind: 'revenue', amountRls: 5_000_000 },
    { at: new Date(2026, 11, 1, 12), kind: 'cogs', amountRls: 6_000_000 },
    { at: new Date(2026, 11, 2, 9), kind: 'expenses', amountRls: 1_000_000 },
    { at: new Date(2026, 10, 30), kind: 'revenue', amountRls: 999_999_999 }, // خارج از بازه
  ])
  assert.equal(series.length, 3)
  assert.equal(series[0].revenueRls, 15_000_000)
  assert.equal(series[0].cogsRls, 6_000_000)
  assert.equal(series[0].profitRls, 9_000_000)
  assert.equal(series[1].expensesRls, 1_000_000)
  assert.equal(series[1].profitRls, -1_000_000)
  assert.equal(series[2].revenueRls + series[2].cogsRls + series[2].expensesRls, 0)
  // جمع سری = مجموع رویدادهای داخل بازه
  const sumRevenue = series.reduce((s, p) => s + p.revenueRls, 0)
  assert.equal(sumRevenue, 15_000_000)
})

test('buildPnlSeries — بازهٔ بلند ماهانه؛ برچسب فارسی سطل‌ها', () => {
  const from = new Date(2026, 9, 1)
  const to = new Date(2026, 11, 20)
  const series = buildPnlSeries(from, to, [
    { at: new Date(2026, 9, 5), kind: 'revenue', amountRls: 1 },
    { at: new Date(2026, 10, 5), kind: 'revenue', amountRls: 2 },
    { at: new Date(2026, 11, 5), kind: 'revenue', amountRls: 3 },
  ])
  assert.equal(series.length, 3)
  assert.deepEqual(series.map(p => p.key), ['2026-10', '2026-11', '2026-12'])
  assert.deepEqual(series.map(p => p.revenueRls), [1, 2, 3])
  assert.ok(series[0].label.length > 0, 'برچسب فارسی خالی نیست')
})
