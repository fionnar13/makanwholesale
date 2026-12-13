// تست واحد تحلیل RFM — فاز تکمیل مشتریان — hermetic و قطعی (now تزریقی)
// قراردادهای قفل‌شده:
//  ۱) امتیاز ۰..۵ با آستانه‌های مستند در rfm.ts — بدون وابستگی به توزیع داده
//  ۲) گروه‌بندی آبشاری: بدون خرید → تازه‌وارد → وفادار → از دست رفته → در خطر ریزش → بالقوه
//  ۳) مشتری بدون خرید: recencyDays = null و گروه NO_PURCHASE — هرگز NaN
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const mod = await import(join(ROOT, 'src/lib/rfm.ts'))
const { computeRfm, summarizeSegments, RFM_SEGMENT_LABELS } = mod as {
  computeRfm: (input: { customerId: string; lastPurchaseAt: Date | null; purchaseCount: number; totalAmountRls: number }, now: Date) => {
    customerId: string
    recencyDays: number | null
    frequency: number
    monetaryRls: number
    scores: { r: number; f: number; m: number }
    segment: string
    segmentLabel: string
  }
  summarizeSegments: (results: Array<{ segment: string }>) => Record<string, number>
  RFM_SEGMENT_LABELS: Record<string, string>
}

const NOW = new Date('2026-12-13T10:00:00Z')
const D = (iso: string) => new Date(iso)

function mk(customerId: string, daysAgo: number | null, count: number, amountRls: number) {
  return {
    customerId,
    lastPurchaseAt: daysAgo === null ? null : new Date(NOW.getTime() - daysAgo * 86_400_000),
    purchaseCount: count,
    totalAmountRls: amountRls,
  }
}

test('مشتری وفادار — خرید مکررِ اخیر', () => {
  const r = computeRfm(mk('C1', 10, 6, 120_000_000), NOW)
  assert.equal(r.recencyDays, 10)
  assert.equal(r.scores.r, 4)
  assert.equal(r.scores.f, 3)
  assert.equal(r.scores.m, 3)
  assert.equal(r.segment, 'LOYAL')
  assert.equal(r.segmentLabel, 'وفادار')
})

test('مشتری تازه‌وارد — اولین خریدهای اخیر', () => {
  const r = computeRfm(mk('C2', 5, 1, 30_000_000), NOW)
  assert.equal(r.scores.r, 5)
  assert.equal(r.scores.f, 1)
  assert.equal(r.segment, 'NEW')
})

test('مشتری در خطر ریزش — قبلاً خریده، ۹۰ روز غایب', () => {
  const r = computeRfm(mk('C3', 90, 8, 300_000_000), NOW)
  assert.equal(r.scores.r, 2)
  assert.equal(r.scores.f, 3)
  assert.equal(r.segment, 'AT_RISK')
  assert.equal(r.segmentLabel, 'در خطر ریزش')
})

test('مشتری از دست رفته — بیش از ۱۲۰ روز', () => {
  const r = computeRfm(mk('C4', 150, 12, 800_000_000), NOW)
  assert.equal(r.segment, 'LOST')
  assert.equal(r.scores.r, 1) // امتیاز تازگی حداقلی ولی گروه LOST مقدم است
})

test('مشتری بدون خرید — همه چیز صفر و امن', () => {
  const r = computeRfm(mk('C5', null, 0, 0), NOW)
  assert.equal(r.recencyDays, null)
  assert.equal(r.frequency, 0)
  assert.deepEqual(r.scores, { r: 0, f: 0, m: 0 })
  assert.equal(r.segment, 'NO_PURCHASE')
  assert.equal(RFM_SEGMENT_LABELS.NO_PURCHASE, 'بدون خرید')
})

test('مرزهای گروه — بالقوه (خرید تکی متوسط‌قدیمی) و وفادار در مرز ۶۰ روز', () => {
  // یک خرید ۴۵ روز پیش → نه تازه‌وارد (>۳۰)، نه وفادار (f<4)، نه AT_RISK (f<2) → بالقوه
  const promising = computeRfm(mk('C6', 45, 1, 60_000_000), NOW)
  assert.equal(promising.segment, 'PROMISING')
  // ۴ خرید در روز ۶۰ → مرز وفادار (≤۶۰)
  const loyalEdge = computeRfm(mk('C7', 60, 4, 100_000_000), NOW)
  assert.equal(loyalEdge.segment, 'LOYAL')
  // ۴ خرید در روز ۶۱ → دیگر وفادار نیست → در خطر ریزش (f≥2، >60)
  const atRiskEdge = computeRfm(mk('C8', 61, 4, 100_000_000), NOW)
  assert.equal(atRiskEdge.segment, 'AT_RISK')
})

test('summarizeSegments — شمارش گروه‌ها', () => {
  const rows = [
    { segment: 'LOYAL' }, { segment: 'LOYAL' }, { segment: 'NEW' },
    { segment: 'AT_RISK' }, { segment: 'NO_PURCHASE' },
  ]
  const s = summarizeSegments(rows)
  assert.equal(s.LOYAL, 2)
  assert.equal(s.NEW, 1)
  assert.equal(s.AT_RISK, 1)
  assert.equal(s.NO_PURCHASE, 1)
  assert.equal(s.LOST, 0)
  assert.equal(s.PROMISING, 0)
})
