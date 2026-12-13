// گزارش‌های مالی و تحلیلی — فاز ۲ پرامپت کارفرما (P&L، سنین بدهی، تسویه شرکا)
// دو لایه (الگوی رسمی پروژه — مانند commissions.ts و partner-shares.ts):
//   ۱) توابع خالص قابل تست واحد بدون دیتابیس: computePnl / agingBucket / daysPastDue / seriesBucketKey
//   ۲) جریان‌های DB: buildPnlReport / buildAgingReport / buildPartnerLedger
//
// قراردادهای مالی پروژه:
//   • همهٔ مبالغ صحیح در ریال — بدون Float
//   • درآمد = فاکتورهای صادرشده (Invoice، بدون CANCELLED) بر issuedAt
//   • COGS = خروج‌های واقعی انبار (InventoryLedger OUT) × costRls لات — همان فرمول داشبورد
//   • هزینه‌های عملیاتی = Expense بر createdAt
//   • سود ناخالص = درآمد − COGS ؛ سود خالص = سود ناخالص − هزینه‌ها
//   • سررسید فاکتور = issuedAt + creditDays مشتری؛ سنین بدهی بر «روزهای گذشته از سررسید»
import type { PrismaClient, Prisma } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

const DAY_MS = 86_400_000

// ═════════════════════ ۱) سود و زیان — توابع خالص ═════════════════════

export type PnlInput = { revenueRls: number; cogsRls: number; expensesRls: number }

export type PnlResult = {
  revenueRls: number
  cogsRls: number
  expensesRls: number
  grossProfitRls: number // درآمد − COGS
  netProfitRls: number // سود ناخالص − هزینه‌ها
  grossMarginPct: number | null // حاشیهٔ ناخالص ٪ — بدون درآمد null (نه صفرِ گمراه‌کننده)
  netMarginPct: number | null
}

/** محاسبهٔ خالص سود و زیان — پول صحیح ریال؛ حاشیه round تا یک‌دهم درصد */
export function computePnl(input: PnlInput): PnlResult {
  const grossProfitRls = input.revenueRls - input.cogsRls
  const netProfitRls = grossProfitRls - input.expensesRls
  const pct = (profit: number) => input.revenueRls > 0
    ? Math.round((profit / input.revenueRls) * 1000) / 10
    : null
  return {
    revenueRls: input.revenueRls,
    cogsRls: input.cogsRls,
    expensesRls: input.expensesRls,
    grossProfitRls,
    netProfitRls,
    grossMarginPct: pct(grossProfitRls),
    netMarginPct: pct(netProfitRls),
  }
}

/** دانه‌بندی سری زمانی — بازهٔ ≤ ۶۲ روز روزانه، وگرنه ماهانه */
export function seriesGranularity(from: Date, to: Date): 'day' | 'month' {
  return to.getTime() - from.getTime() > 62 * DAY_MS ? 'month' : 'day'
}

/** کلید سطل سری — روز: YYYY-MM-DD ، ماه: YYYY-MM */
export function seriesBucketKey(d: Date, granularity: 'day' | 'month'): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  if (granularity === 'month') return `${y}-${m}`
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const faDay = new Intl.DateTimeFormat('fa-IR', { calendar: 'persian', day: 'numeric', month: 'short' })
const faMonth = new Intl.DateTimeFormat('fa-IR', { calendar: 'persian', month: 'long', year: 'numeric' })

/** برچسب فارسی سطل برای نمودار */
export function seriesBucketLabel(key: string, granularity: 'day' | 'month'): string {
  if (granularity === 'month') {
    const [y, m] = key.split('-').map(Number)
    return faMonth.format(new Date(y, m - 1, 15))
  }
  return faDay.format(new Date(key + 'T12:00:00'))
}

export type PnlSeriesPoint = {
  key: string
  label: string
  revenueRls: number
  cogsRls: number
  expensesRls: number
  profitRls: number // سود خالص سطل
}

/** ساخت سری زمانی از رویدادهای خام — خالص و قابل تست */
export function buildPnlSeries(
  from: Date,
  to: Date,
  events: Array<{ at: Date; kind: 'revenue' | 'cogs' | 'expenses'; amountRls: number }>,
): PnlSeriesPoint[] {
  const granularity = seriesGranularity(from, to)
  const buckets = new Map<string, { revenueRls: number; cogsRls: number; expensesRls: number }>()
  for (let d = new Date(from); d <= to; d = granularity === 'day' ? new Date(d.getTime() + DAY_MS) : new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    buckets.set(seriesBucketKey(d, granularity), { revenueRls: 0, cogsRls: 0, expensesRls: 0 })
  }
  for (const e of events) {
    if (e.at < from || e.at > to) continue
    const key = seriesBucketKey(e.at, granularity)
    const b = buckets.get(key)
    if (!b) continue
    if (e.kind === 'revenue') b.revenueRls += e.amountRls
    else if (e.kind === 'cogs') b.cogsRls += e.amountRls
    else b.expensesRls += e.amountRls
  }
  return [...buckets.entries()].map(([key, b]) => ({
    key,
    label: seriesBucketLabel(key, granularity),
    revenueRls: b.revenueRls,
    cogsRls: b.cogsRls,
    expensesRls: b.expensesRls,
    profitRls: b.revenueRls - b.cogsRls - b.expensesRls,
  }))
}

// ═════════════════════ ۲) سنین بدهی — توابع خالص ═════════════════════

export type AgingBucketKey = 'NOT_DUE' | 'B0_30' | 'B31_60' | 'B61_90' | 'B90P'

export const AGING_BUCKET_LABELS: Record<AgingBucketKey, string> = {
  NOT_DUE: 'سررسید نشده',
  B0_30: '۰ تا ۳۰ روز',
  B31_60: '۳۱ تا ۶۰ روز',
  B61_90: '۶۱ تا ۹۰ روز',
  B90P: 'بیش از ۹۰ روز',
}

export const AGING_BUCKET_ORDER: AgingBucketKey[] = ['NOT_DUE', 'B0_30', 'B31_60', 'B61_90', 'B90P']

/**
 * روزهای گذشته از سررسید — سررسید = صدور + مهلت اعتبار مشتری.
 * منفی = هنوز به سررسید نرسیده. مهلت صفر یا کمتر → همان روز صدور ملاک است.
 */
export function daysPastDue(issuedAt: Date, creditDays: number, now: Date): number {
  const dueMs = issuedAt.getTime() + Math.max(0, creditDays) * DAY_MS
  return Math.floor((now.getTime() - dueMs) / DAY_MS)
}

/** سطل سن بدهی بر اساس روزهای گذشته از سررسید */
export function agingBucket(days: number): AgingBucketKey {
  if (days <= 0) return 'NOT_DUE'
  if (days <= 30) return 'B0_30'
  if (days <= 60) return 'B31_60'
  if (days <= 90) return 'B61_90'
  return 'B90P'
}

// ═════════════════════ ۳) جریان‌های DB ═════════════════════

// ─── ۳.۱ سود و زیان ───

export type PnlExpenseCategoryRow = { label: string; amountRls: number }

export type PnlReport = {
  from: Date
  to: Date
  granularity: 'day' | 'month'
  totals: PnlResult
  invoiceCount: number
  expensesByCategory: PnlExpenseCategoryRow[]
  series: PnlSeriesPoint[]
  /** بهای تمام‌شدهٔ بدون لات هزینه‌دار — برای شفافیت گزارش (سود ناخالص برآوردی است) */
  cogsUnavailableQtyBase: number
}

export async function buildPnlReport(db: Db, params: { from: Date; to: Date }): Promise<PnlReport> {
  const from = params.from
  const to = params.to

  const [invoices, outLedger, expenses, expCategories] = await Promise.all([
    db.invoice.findMany({
      where: { status: { not: 'CANCELLED' }, issuedAt: { gte: from, lte: to } },
      select: { issuedAt: true, totalRls: true },
    }),
    db.inventoryLedger.findMany({
      where: { movement: 'OUT', createdAt: { gte: from, lte: to } },
      select: { physDelta: true, createdAt: true, lot: { select: { costRls: true } } },
    }),
    db.expense.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: { amountRls: true, createdAt: true, category: true, categoryRef: { select: { name: true } } },
    }),
    db.expenseCategory.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
  ])

  let revenueRls = 0
  const events: Array<{ at: Date; kind: 'revenue' | 'cogs' | 'expenses'; amountRls: number }> = []
  for (const inv of invoices) {
    revenueRls += inv.totalRls
    events.push({ at: inv.issuedAt, kind: 'revenue', amountRls: inv.totalRls })
  }

  let cogsRls = 0
  let cogsUnavailableQtyBase = 0
  for (const l of outLedger) {
    const qty = Math.abs(l.physDelta)
    if (l.lot?.costRls != null && l.lot.costRls > 0) {
      const c = qty * l.lot.costRls
      cogsRls += c
      events.push({ at: l.createdAt, kind: 'cogs', amountRls: c })
    } else {
      cogsUnavailableQtyBase += qty
    }
  }

  let expensesRls = 0
  const catMap = new Map<string, number>()
  for (const e of expenses) {
    expensesRls += e.amountRls
    events.push({ at: e.createdAt, kind: 'expenses', amountRls: e.amountRls })
    const label = e.categoryRef?.name ?? e.category ?? 'سایر'
    catMap.set(label, (catMap.get(label) ?? 0) + e.amountRls)
  }
  // دسته‌های فعال بدون هزینه هم در جدول تفکیک بیایند (با صفر) — خوانایی گزارش مدیر
  for (const c of expCategories) {
    if (!catMap.has(c.name)) catMap.set(c.name, 0)
  }

  const granularity = seriesGranularity(from, to)
  return {
    from,
    to,
    granularity,
    totals: computePnl({ revenueRls, cogsRls, expensesRls }),
    invoiceCount: invoices.length,
    expensesByCategory: [...catMap.entries()]
      .map(([label, amountRls]) => ({ label, amountRls }))
      .sort((a, b) => b.amountRls - a.amountRls),
    series: buildPnlSeries(from, to, events),
    cogsUnavailableQtyBase,
  }
}

// ─── ۳.۲ سنین بدهی ───

export type AgingCustomerRow = {
  customerId: string
  code: string
  shopName: string
  creditDays: number
  invoiceCount: number
  totalRls: number
  buckets: Record<AgingBucketKey, number>
  oldestIssuedAt: Date | null
  maxDaysPastDue: number
}

export type AgingReport = {
  asOf: Date
  rows: AgingCustomerRow[]
  totals: Record<AgingBucketKey, number>
  totalOutstandingRls: number
}

export async function buildAgingReport(db: Db, params: { asOf?: Date } = {}): Promise<AgingReport> {
  const asOf = params.asOf ?? new Date()
  // مدل Invoice رابطهٔ customer ندارد — مشتریان جداگانه خوانده و در حافظه ادغام می‌شوند
  const invoices = await db.invoice.findMany({
    where: { status: 'ISSUED' },
    select: { id: true, customerId: true, totalRls: true, issuedAt: true },
    orderBy: { issuedAt: 'asc' },
  })
  const customerIds = [...new Set(invoices.map(i => i.customerId))]
  const customers = await db.customer.findMany({
    where: { id: { in: customerIds } },
    select: { id: true, code: true, shopName: true, creditDays: true },
  })
  const customerById = new Map(customers.map(c => [c.id, c]))

  const byCustomer = new Map<string, AgingCustomerRow>()
  const totals: Record<AgingBucketKey, number> = { NOT_DUE: 0, B0_30: 0, B31_60: 0, B61_90: 0, B90P: 0 }

  for (const inv of invoices) {
    const cust = customerById.get(inv.customerId)
    if (!cust) continue // مشتری حذف‌شده — فاکتور یتیم (عملی نمی‌شود؛ دفاعی)
    const days = daysPastDue(inv.issuedAt, cust.creditDays, asOf)
    const key = agingBucket(days)
    totals[key] += inv.totalRls
    let row = byCustomer.get(cust.id)
    if (!row) {
      row = {
        customerId: cust.id, code: cust.code, shopName: cust.shopName,
        creditDays: cust.creditDays, invoiceCount: 0, totalRls: 0,
        buckets: { NOT_DUE: 0, B0_30: 0, B31_60: 0, B61_90: 0, B90P: 0 },
        oldestIssuedAt: inv.issuedAt, maxDaysPastDue: days,
      }
      byCustomer.set(cust.id, row)
    }
    row.invoiceCount++
    row.totalRls += inv.totalRls
    row.buckets[key] += inv.totalRls
    row.maxDaysPastDue = Math.max(row.maxDaysPastDue, days)
    if (row.oldestIssuedAt && inv.issuedAt < row.oldestIssuedAt) row.oldestIssuedAt = inv.issuedAt
  }

  const rows = [...byCustomer.values()]
    .map(r => ({ ...r, buckets: { ...r.buckets } }))
    .sort((a, b) => b.maxDaysPastDue - a.maxDaysPastDue || b.totalRls - a.totalRls)

  return {
    asOf,
    rows,
    totals,
    totalOutstandingRls: Object.values(totals).reduce((s, v) => s + v, 0),
  }
}

// ─── ۳.۳ تسویه شرکا — پورسانت (Commission) + سهام (PartnerShare) ───

export type PartnerLedgerVisitorRow = {
  partnerId: string | null
  visitorId: string
  visitorName: string
  baseAmountRls: number
  commissionRls: number
  paidRls: number
  payableRls: number
  count: number
}

export type PartnerLedgerShareholderRow = {
  userId: string
  userName: string
  percent: number // ۰ تا ۱۰۰
  salesShareRls: number
  profitShareRls: number
}

export type PartnerLedgerRow = {
  partnerId: string | null
  partnerName: string | null
  salesRls: number // مجموع فروش مربوط به شریک (پایهٔ پورسانت‌ها)
  commissionRls: number // پورسانت محاسبه‌شده
  paidRls: number // پورسانت واریز شده
  payableRls: number // مانده قابل پرداخت
  count: number
  visitors: PartnerLedgerVisitorRow[]
  shareholders: PartnerLedgerShareholderRow[] // سهام‌داران — سهم از فروش/سود دوره
  shareSalesAllocatedRls: number
  shareProfitAllocatedRls: number
  shareUnallocated: { percent: number; salesRls: number; profitRls: number } // سهم صاحب کار
}

export type PartnerLedgerReport = {
  from: Date
  to: Date
  rows: PartnerLedgerRow[]
  totals: { salesRls: number; commissionRls: number; paidRls: number; payableRls: number }
}

/**
 * گزارش تسویه هر شریک در یک بازه:
 *   • پورسانت: از Commission (به‌جز CANCELLED) — محاسبه‌شده / واریزشده / مانده
 *   • سهام: توزیع فروش و سود تخمینی دوره بین سهام‌داران (الگوی buildPartnerShareReport)
 * شرکای بدون پورسانت اما دارای سهام‌دار هم در خروجی می‌آیند (مدیر دید کامل دارد).
 */
export async function buildPartnerLedger(db: Db, params: { from: Date; to: Date }): Promise<PartnerLedgerReport> {
  // import دینامیک برای پرهیز از وابستگی دوری (partner-shares خودش partner-reports را می‌آورد)
  const { buildPartnerShareReport } = await import('./partner-shares')

  const [commissions, shareReport] = await Promise.all([
    db.commission.findMany({
      where: { status: { not: 'CANCELLED' }, createdAt: { gte: params.from, lte: params.to } },
      include: {
        visitor: { select: { id: true, name: true } },
        partner: { select: { id: true, businessName: true } },
      },
    }),
    buildPartnerShareReport(db, { from: params.from, to: params.to }),
  ])

  const map = new Map<string, PartnerLedgerRow>()
  const ensure = (partnerId: string | null, partnerName: string | null): PartnerLedgerRow => {
    const key = partnerId ?? '_none'
    let row = map.get(key)
    if (!row) {
      row = {
        partnerId, partnerName, salesRls: 0, commissionRls: 0, paidRls: 0, payableRls: 0, count: 0,
        visitors: [], shareholders: [], shareSalesAllocatedRls: 0, shareProfitAllocatedRls: 0,
        shareUnallocated: { percent: 100, salesRls: 0, profitRls: 0 },
      }
      map.set(key, row)
    }
    return row
  }

  for (const c of commissions) {
    const row = ensure(c.partnerId, c.partner?.businessName ?? null)
    row.salesRls += c.baseAmountRls
    row.commissionRls += c.amountRls
    if (c.status === 'PAID') row.paidRls += c.amountRls
    row.count++
    let v = row.visitors.find(x => x.visitorId === c.visitorId)
    if (!v) {
      v = { partnerId: c.partnerId, visitorId: c.visitorId, visitorName: c.visitor.name, baseAmountRls: 0, commissionRls: 0, paidRls: 0, payableRls: 0, count: 0 }
      row.visitors.push(v)
    }
    v.baseAmountRls += c.baseAmountRls
    v.commissionRls += c.amountRls
    if (c.status === 'PAID') v.paidRls += c.amountRls
    v.payableRls = v.commissionRls - v.paidRls
    v.count++
  }

  // ادغام سهام‌داران — شرکای دارای سهام اما بدون پورسانت در دوره هم می‌آیند
  for (const sp of shareReport.partners) {
    const row = ensure(sp.partnerId, sp.businessName)
    row.shareholders = sp.shares.map(s => ({
      userId: s.userId, userName: s.userName, percent: s.percent,
      salesShareRls: s.salesShareRls, profitShareRls: s.profitShareRls,
    }))
    row.shareSalesAllocatedRls = sp.allocatedSalesRls
    row.shareProfitAllocatedRls = sp.allocatedProfitRls
    row.shareUnallocated = sp.unallocated
  }

  const rows = [...map.values()].map(r => ({ ...r, payableRls: r.commissionRls - r.paidRls }))
    .sort((a, b) => b.commissionRls - a.commissionRls || b.salesRls - a.salesRls)

  return {
    from: params.from,
    to: params.to,
    rows,
    totals: {
      salesRls: rows.reduce((s, r) => s + r.salesRls, 0),
      commissionRls: rows.reduce((s, r) => s + r.commissionRls, 0),
      paidRls: rows.reduce((s, r) => s + r.paidRls, 0),
      payableRls: rows.reduce((s, r) => s + r.payableRls, 0),
    },
  }
}
