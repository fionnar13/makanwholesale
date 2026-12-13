// ─────────────────────────────────────────────────────────────────────────
// ماژول خالص عملکرد ویزیتورها — فاز ۲ — بدون I/O و بدون Prisma
// ورودی: ردیف‌های بازدید (Visit)، سفارش (Order) و پورسانت (Commission)
// خروجی: جمع خلاصه، ردیف هر ویزیتور و تفکیک هر ویزیتور کنار هر شریک تجاری
//
// تعریف نرخ تبدیل (تصمیم مستند):
//   بازدید «منجر به سفارش» = بازدیدی که result آن ORDERED است
//   نرخ تبدیل = orderedVisits ÷ totalVisits (درصد، گرد به نزدیک‌ترین عدد صحیح)
//   بدون بازدید: نرخ تبدیل ۰ — هرگز NaN/undefined (درس ثبت‌شدهٔ داشبورد)
// ─────────────────────────────────────────────────────────────────────────

export type VisitLike = { visitorId: string; result: string | null }
export type VisitorOrderLike = { visitorId: string | null; totalRls: number }
export type CommissionLike = {
  visitorId: string
  partnerId: string | null
  baseAmountRls: number
  orderId: string
}

/** نرخ تبدیل درصدی — بدون بازدید یا مخرج صفر: ۰ (همیشه عدد، هرگز undefined) */
export function conversionRate(orderedVisits: number, totalVisits: number): number {
  if (!totalVisits || totalVisits <= 0) return 0
  return Math.round((Math.max(0, orderedVisits) / totalVisits) * 100)
}

export type VisitorPerfRow = {
  visitorId: string
  visits: number
  orderedVisits: number
  noOrderVisits: number
  notPresentVisits: number
  paymentVisits: number
  conversionPct: number
  /** سفارش‌های ثبت‌شدهٔ همین ویزیتور در بازه (بدون لغو/ردشده) — ممکن است بدون بازدید ثبت شده باشد */
  ordersCount: number
  orderedAmountRls: number
}

export type VisitSummary = {
  totalVisits: number
  orderedVisits: number
  noOrderVisits: number
  notPresentVisits: number
  paymentVisits: number
  conversionPct: number
}

/** جمع کل بازدیدها در بازه — مستقل از ویزیتور */
export function summarizeVisits(visits: readonly VisitLike[]): VisitSummary {
  let orderedVisits = 0, noOrderVisits = 0, notPresentVisits = 0, paymentVisits = 0
  for (const v of visits) {
    if (v.result === 'ORDERED') orderedVisits++
    else if (v.result === 'NO_ORDER') noOrderVisits++
    else if (v.result === 'NOT_PRESENT') notPresentVisits++
    else if (v.result === 'PAYMENT_COLLECTED') paymentVisits++
  }
  return {
    totalVisits: visits.length,
    orderedVisits,
    noOrderVisits,
    notPresentVisits,
    paymentVisits,
    conversionPct: conversionRate(orderedVisits, visits.length),
  }
}

/**
 * تجمیع عملکرد به تفکیک ویزیتور — بازدیدها مبنا؛ سفارش‌های همان ویزیتور
 * (شماره و مبلغ) به ردیف او اضافه می‌شود حتی اگر بازدید ثبت‌شده‌ای نداشته باشد.
 */
export function aggregateVisitorPerformance(
  visits: readonly VisitLike[],
  orders: readonly VisitorOrderLike[],
): Map<string, VisitorPerfRow> {
  const map = new Map<string, VisitorPerfRow>()
  const rowOf = (visitorId: string): VisitorPerfRow => {
    const existing = map.get(visitorId)
    if (existing) return existing
    const row: VisitorPerfRow = {
      visitorId,
      visits: 0, orderedVisits: 0, noOrderVisits: 0, notPresentVisits: 0, paymentVisits: 0,
      conversionPct: 0, ordersCount: 0, orderedAmountRls: 0,
    }
    map.set(visitorId, row)
    return row
  }

  for (const v of visits) {
    const row = rowOf(v.visitorId)
    row.visits++
    if (v.result === 'ORDERED') row.orderedVisits++
    else if (v.result === 'NO_ORDER') row.noOrderVisits++
    else if (v.result === 'NOT_PRESENT') row.notPresentVisits++
    else if (v.result === 'PAYMENT_COLLECTED') row.paymentVisits++
  }
  for (const o of orders) {
    if (!o.visitorId) continue
    const row = rowOf(o.visitorId)
    row.ordersCount++
    row.orderedAmountRls += o.totalRls
  }
  for (const row of map.values()) {
    row.conversionPct = conversionRate(row.orderedVisits, row.visits)
  }
  return map
}

export type VisitorPartnerRow = {
  /** کلید ترکیبی visitorId::partnerId برای ردیابی در UI */
  key: string
  visitorId: string
  partnerId: string | null // null = کالاهای بی‌شریک
  ordersCount: number
  amountRls: number
}

/**
 * تفکیک عملکرد هر ویزیتور کنار هر شریک تجاری — از پورسانت‌های سفارش‌های بازه؛
 * شمارش سفارشِ یکتا (یک سفارش چند قلم از یک شریک = یک سفارش).
 */
export function aggregateVisitorPartner(
  commissions: readonly CommissionLike[],
): VisitorPartnerRow[] {
  const map = new Map<string, VisitorPartnerRow>()
  const ordersByPair = new Map<string, Set<string>>()
  for (const c of commissions) {
    const key = `${c.visitorId}::${c.partnerId ?? '_none'}`
    const row = map.get(key) ?? { key, visitorId: c.visitorId, partnerId: c.partnerId, ordersCount: 0, amountRls: 0 }
    row.amountRls += c.baseAmountRls
    map.set(key, row)
    const set = ordersByPair.get(key) ?? new Set<string>()
    set.add(c.orderId)
    ordersByPair.set(key, set)
  }
  for (const [key, set] of ordersByPair) {
    const row = map.get(key)
    if (row) row.ordersCount = set.size
  }
  return [...map.values()].sort((a, b) => b.amountRls - a.amountRls)
}
