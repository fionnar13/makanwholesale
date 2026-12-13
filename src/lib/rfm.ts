// ─────────────────────────────────────────────────────────────────────────
// تحلیل RFM مشتریان — Recency, Frequency, Monetary — ماژول خالص (فاز تکمیل مشتریان)
// ورودی از دادهٔ واقعی سفارش‌ها: آخرین خرید، تعداد خرید، جمع مبلغ خرید (تحویل‌شده)
//
// امتیازها ۰ تا ۵ (۰ = بدون داده) — آستانه‌های قطعی و مستند، بدون وابستگی به توزیع داده:
//   R (تازگی — روز از آخرین خرید):  ≤۷→۵  ≤۳۰→۴  ≤۶۰→۳  ≤۹۰→۲  بیشتر→۱  بدون خرید→۰
//   F (تعداد خرید):                 ≥۲۰→۵  ≥۱۰→۴  ≥۵→۳   ≥۲→۲   ==۱→۱    صفر→۰
//   M (مبلغ کل — ریال):             ≥۵۰۰م→۵ ≥۲۰۰م→۴ ≥۱۰۰م→۳ ≥۵۰م→۲ >۰→۱     صفر→۰
//
// گروه‌بندی (آبشاری قطعی — ترتیب اهمیت):
//   ۱) بدون خرید    NO_PURCHASE  — هیچ سفارش تحویل‌شده‌ای ندارد
//   ۲) تازه‌وارد    NEW          — آخرین خرید ≤۳۰ روز و ≤۲ خرید
//   ۳) وفادار       LOYAL        — آخرین خرید ≤۶۰ روز و ≥۴ خرید
//   ۴) از دست رفته  LOST         — بیش از ۱۲۰ روز از آخرین خرید
//   ۵) در خطر ریزش  AT_RISK      — بیش از ۶۰ روز و ≥۲ خرید (مشتری قبلاً خریده و دور شده)
//   ۶) بالقوه       PROMISING    — بقیه
// ─────────────────────────────────────────────────────────────────────────

export const MS_PER_DAY = 86_400_000

export type RfmInput = {
  customerId: string
  /** آخرین خرید تحویل‌شده — null اگر هیچ خریدی ندارد */
  lastPurchaseAt: Date | null
  /** تعداد سفارش‌های تحویل‌شده/تکمیل‌شده */
  purchaseCount: number
  /** جمع مبلغ خریدها (ریال) */
  totalAmountRls: number
}

export type RfmScores = { r: number; f: number; m: number }

export type RfmSegment = 'NO_PURCHASE' | 'NEW' | 'LOYAL' | 'LOST' | 'AT_RISK' | 'PROMISING'

/** برچسب فارسی گروه‌ها — مستقیم در UI و گزارش استفاده می‌شود */
export const RFM_SEGMENT_LABELS: Record<RfmSegment, string> = {
  NO_PURCHASE: 'بدون خرید',
  NEW: 'تازه‌وارد',
  LOYAL: 'وفادار',
  LOST: 'از دست رفته',
  AT_RISK: 'در خطر ریزش',
  PROMISING: 'بالقوه',
}

/** رنگ‌بندی گروه‌ها — چیپ و حباب نمودار */
export const RFM_SEGMENT_COLORS: Record<RfmSegment, string> = {
  NO_PURCHASE: '#a3abd0',
  NEW: '#4c78f6',
  LOYAL: '#10b981',
  LOST: '#f0447a',
  AT_RISK: '#f59e0b',
  PROMISING: '#8b5cf6',
}

export type RfmResult = {
  customerId: string
  /** روز از آخرین خرید — بدون خرید: null */
  recencyDays: number | null
  frequency: number
  monetaryRls: number
  scores: RfmScores
  segment: RfmSegment
  segmentLabel: string
}

function scoreRecency(recencyDays: number | null): number {
  if (recencyDays === null) return 0
  if (recencyDays <= 7) return 5
  if (recencyDays <= 30) return 4
  if (recencyDays <= 60) return 3
  if (recencyDays <= 90) return 2
  return 1
}

function scoreFrequency(count: number): number {
  if (count >= 20) return 5
  if (count >= 10) return 4
  if (count >= 5) return 3
  if (count >= 2) return 2
  if (count === 1) return 1
  return 0
}

function scoreMonetary(amountRls: number): number {
  if (amountRls >= 500_000_000) return 5
  if (amountRls >= 200_000_000) return 4
  if (amountRls >= 100_000_000) return 3
  if (amountRls >= 50_000_000) return 2
  if (amountRls > 0) return 1
  return 0
}

function classify(input: { purchaseCount: number; recencyDays: number | null }): RfmSegment {
  const { purchaseCount, recencyDays } = input
  if (purchaseCount <= 0 || recencyDays === null) return 'NO_PURCHASE'
  if (recencyDays <= 30 && purchaseCount <= 2) return 'NEW'
  if (recencyDays <= 60 && purchaseCount >= 4) return 'LOYAL'
  if (recencyDays > 120) return 'LOST'
  if (recencyDays > 60 && purchaseCount >= 2) return 'AT_RISK'
  return 'PROMISING'
}

/** محاسبهٔ کامل RFM یک مشتری — تابع خالص، now تزریقی برای تست قطعی */
export function computeRfm(input: RfmInput, now: Date): RfmResult {
  const recencyDays = input.lastPurchaseAt
    ? Math.floor((now.getTime() - input.lastPurchaseAt.getTime()) / MS_PER_DAY)
    : null
  const count = Number.isFinite(input.purchaseCount) && input.purchaseCount > 0 ? Math.floor(input.purchaseCount) : 0
  const amount = Number.isFinite(input.totalAmountRls) && input.totalAmountRls > 0 ? Math.floor(input.totalAmountRls) : 0
  const scores = { r: scoreRecency(recencyDays), f: scoreFrequency(count), m: scoreMonetary(amount) }
  const segment = classify({ purchaseCount: count, recencyDays })
  return {
    customerId: input.customerId,
    recencyDays,
    frequency: count,
    monetaryRls: amount,
    scores,
    segment,
    segmentLabel: RFM_SEGMENT_LABELS[segment],
  }
}

/** خلاصهٔ شمارش مشتریان بر حسب گروه — ورودی مستقیم نمای «تحلیل RFM» */
export function summarizeSegments(results: readonly RfmResult[]): Record<RfmSegment, number> {
  const out: Record<RfmSegment, number> = {
    NO_PURCHASE: 0, NEW: 0, LOYAL: 0, LOST: 0, AT_RISK: 0, PROMISING: 0,
  }
  for (const r of results) out[r.segment]++
  return out
}
