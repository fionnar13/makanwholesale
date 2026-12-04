// تست واحد موتور گزارش شریک تجاری — فاز ۳ بخش D (d2) — بدون دیتابیس (hermetic)
// قفل قراردادهای تأییدشدهٔ فاز ۰ (docs/PHASE3_PARTD_PHASE0.md بخش ۸):
//  ۱) D3 — فرمول سود-زیان تخمینی: (درآمد − ارزش مرجوعی) − (COGS − اعتبار مرجوعی RESTOCK)؛
//     SCRAP/QUARANTINE/PENDING بدون اعتبار هزینه؛ RESTOCK بدون لات بی‌هزینه → اعتبار صفر (نه خطا)
//  ۲) aggregateReturnsByReason — fallback «آیتم → درخواست → نامشخص»، مرتب‌سازی نزولی qtyBase
//  ۳) D5 — horizon پیش‌فرض ۹۰ (مطابق expiringDays مسیر inventory)؛ ۳۰ قابل انتخاب؛ منقضی‌ها جدا
//  ۴) COGS از الگوی /api/dashboard — Σ|physDelta|×costRls فقط روی movement OUT؛ لات بی‌costRls
//     در cogsUnavailableQtyBase شماره می‌شود (شفاف، نه صفرِ بی‌صدا)
//  ۵) گیت سازگاری d3 — خروجی buildPartnerReport بدون options دقیقاً همان شکل فعلی
//     /api/partners/me/reports (همان کلیدها و مرتب‌سازی‌ها؛ بدون pl/expiry/dispositions)
//  ۶) قرارداد schema — همهٔ فیلدهای لازم موجودند؛ بدون migration جدید
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// ورود ماژول گزارش — در سطح ماژول به دیتابیس وصل نمی‌شود (فقط تعریف تابع و نوع)
const mod = await import(join(ROOT, 'src/lib/partner-reports.ts'))
const { calcProfitLoss, aggregateReturnsByReason, buildPartnerReport, UNKNOWN_REASON_LABEL } = mod as {
  calcProfitLoss: (
    revenueRls: number,
    cogsRls: number,
    returns: Array<{ qtyBase: number; unitPriceRls: number; disposition?: string; unitCostRls?: number | null }>,
  ) => {
    revenueRls: number; cogsRls: number; returnsValueRls: number; returnsCogsRls: number; grossEstimatedRls: number
  }
  aggregateReturnsByReason: (
    returns: Array<{ qtyBase: number; reason?: string | null; requestReason?: string | null }>,
  ) => Array<{ reason: string; qtyBase: number; count: number }>
  buildPartnerReport: (
    tx: unknown,
    params: { partnerId: string; from: Date; to: Date; options?: Record<string, unknown> },
  ) => Promise<Record<string, any>>
  UNKNOWN_REASON_LABEL: string
}

function src(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

// ===== دادهٔ کنترل‌شدهٔ مشترک — همهٔ عدد انتظاری به‌صورت دستی محاسبه شده است =====
const META_P1 = { name: 'محصول الف', sku: 'SKU-A', baseUnitName: 'عدد' }
const META_P2 = { name: 'محصول ب', sku: 'SKU-B', baseUnitName: 'کارتن' }

// موجودی دو انباری برای یک کالا → تجمیع (D2): p1: فیزیکی ۱۳۰ / رزرو ۲۵ / قابل‌فروش ۱۰۵
const BALANCES = [
  { productId: 'p1', physicalQtyBase: 100, reservedQtyBase: 20, product: META_P1 },
  { productId: 'p1', physicalQtyBase: 30, reservedQtyBase: 5, product: META_P1 },
  { productId: 'p2', physicalQtyBase: 50, reservedQtyBase: 0, product: META_P2 },
]

// فروش: p1 دو خط (۱۰+۵ واحد، ۱٬۰۰۰٬۰۰۰+۴۸۰٬۰۰۰) و p2 یک خط (۴ واحد، ۸۰۰٬۰۰۰)
const SALES_ITEMS = [
  { productId: 'p1', qtyBase: 10, lineTotalRls: 1_000_000, product: META_P1 },
  { productId: 'p1', qtyBase: 5, lineTotalRls: 480_000, product: META_P1 },
  { productId: 'p2', qtyBase: 4, lineTotalRls: 800_000, product: META_P2 },
]

// عودت: r1 → p1 با reason خالی (fallback به درخواست) و RESTOCK؛ r2 → p2 با reason صریح و SCRAP
const RETURN_ITEMS = [
  {
    id: 'ri1', productId: 'p1', qtyBase: 2, reason: null, disposition: 'RESTOCK', returnRequestId: 'R1',
    request: { id: 'R1', orderId: 'o1', reason: 'آسیب در حمل' }, product: META_P1,
  },
  {
    id: 'ri2', productId: 'p2', qtyBase: 1, reason: 'تاریخ انقضا', disposition: 'SCRAP', returnRequestId: 'R2',
    request: { id: 'R2', orderId: 'o1', reason: null }, product: META_P2,
  },
]

// خط‌های سفارش مرجع (o1) — قیمت مؤثر: p1 = ۱٬۰۰۰٬۰۰۰/۱۰ = ۱۰۰٬۰۰۰؛ p2 = ۸۰۰٬۰۰۰/۴ = ۲۰۰٬۰۰۰
const REF_ITEMS = [
  { orderId: 'o1', productId: 'p1', qtyBase: 10, lineTotalRls: 1_000_000, unitPriceRls: 100_000 },
  { orderId: 'o1', productId: 'p2', qtyBase: 4, lineTotalRls: 800_000, unitPriceRls: 200_000 },
]

// COGS الگوی داشبورد: p1 خروج ۸×۶۰٬۰۰۰=۴۸۰٬۰۰۰؛ p2 خروج ۳ واحد لاتِ بی‌costRls → شفاف
const LEDGER_OUT = [
  { productId: 'p1', physDelta: -8, lot: { costRls: 60_000 } },
  { productId: 'p2', physDelta: -3, lot: { costRls: null } },
]

// لات RESTOCK عودت R1 — بهای واحد پایه ۵۵٬۰۰۰ (الگوی returns/[id])
const RESTOCK_LOTS = [{ refId: 'R1', productId: 'p1', costRls: 55_000 }]

// انقضا (D5) — نسبت به NOW ثابت: L1 → +۱۰ روز، L2 → منقضی (−۵ روز)، L3 → +۲۰۰ روز، L4 → +۴۵ روز
const NOW = new Date('2026-12-03T00:00:00Z')
const d = (days: number): Date => new Date(NOW.getTime() + days * 86400000)
const EXPIRY_LOTS = [
  { id: 'L1', lotNo: 'LOT-101', productId: 'p1', remainingQtyBase: 40, expiresAt: d(10), costRls: 60_000, product: META_P1, warehouse: { name: 'انبار مرکزی' } },
  { id: 'L2', lotNo: 'LOT-102', productId: 'p2', remainingQtyBase: 10, expiresAt: d(-5), costRls: null, product: META_P2, warehouse: { name: 'انبار شعبه' } },
  { id: 'L3', lotNo: 'LOT-103', productId: 'p1', remainingQtyBase: 25, expiresAt: d(200), costRls: 61_000, product: META_P1, warehouse: { name: 'انبار مرکزی' } },
  { id: 'L4', lotNo: 'LOT-104', productId: 'p2', remainingQtyBase: 8, expiresAt: d(45), costRls: 70_000, product: META_P2, warehouse: { name: 'انبار مرکزی' } },
]

// fake tx — فقط متدهایی که buildPartnerReport می‌خواند؛ تفکیک کوئری‌ها با شکل where
function makeFakeTx(data: {
  partner?: { id: string; businessName: string } | null
  balances?: typeof BALANCES
  salesItems?: typeof SALES_ITEMS
  returnItems?: typeof RETURN_ITEMS
  ledgerOut?: typeof LEDGER_OUT
  refItems?: typeof REF_ITEMS
  restockLots?: typeof RESTOCK_LOTS
  expiryLots?: typeof EXPIRY_LOTS
} = {}) {
  const calls: string[] = []
  return {
    calls,
    partner: { findUnique: async () => data.partner ?? null },
    inventoryBalance: { findMany: async () => data.balances ?? [] },
    orderItem: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        calls.push('orderItem.findMany')
        return 'order' in args.where ? (data.salesItems ?? []) : (data.refItems ?? [])
      },
    },
    returnItem: { findMany: async () => data.returnItems ?? [] },
    inventoryLedger: { findMany: async () => { calls.push('ledger'); return data.ledgerOut ?? [] } },
    inventoryLot: {
      findMany: async (args: { where: Record<string, unknown> }) =>
        'refType' in args.where ? (data.restockLots ?? []) : (data.expiryLots ?? []),
    },
    product: { findMany: async () => [] },
  }
}

const PARTNER = { id: 'P1', businessName: 'شرکت نمونه' }
const FROM = new Date('2026-11-01T00:00:00Z')
const TO = new Date('2026-12-03T00:00:00Z')

function fullData() {
  return {
    partner: PARTNER,
    balances: BALANCES,
    salesItems: SALES_ITEMS,
    returnItems: RETURN_ITEMS,
    ledgerOut: LEDGER_OUT,
    refItems: REF_ITEMS,
    restockLots: RESTOCK_LOTS,
    expiryLots: EXPIRY_LOTS,
  }
}

// ===== ۱) calcProfitLoss — فرمول D3 =====

test('۱) calcProfitLoss — بازهٔ خالی (بدون عودت): سود = درآمد − COGS', () => {
  const r = calcProfitLoss(2_280_000, 480_000, [])
  assert.equal(r.returnsValueRls, 0)
  assert.equal(r.returnsCogsRls, 0)
  assert.equal(r.grossEstimatedRls, 1_800_000)
})

test('۲) calcProfitLoss — زیان: درآمد کمتر از بهای تمام‌شده → منفی دقیق', () => {
  const r = calcProfitLoss(500_000, 800_000, [])
  assert.equal(r.grossEstimatedRls, -300_000)
})

test('۳) calcProfitLoss — عودت RESTOCK با بهای معلوم: هم ارزش و هم اعتبار هزینه اعمال می‌شود', () => {
  const r = calcProfitLoss(1_000_000, 400_000, [
    { qtyBase: 2, unitPriceRls: 100_000, disposition: 'RESTOCK', unitCostRls: 55_000 },
  ])
  assert.equal(r.returnsValueRls, 200_000)
  assert.equal(r.returnsCogsRls, 110_000) // ۲ × ۵۵٬۰۰۰
  // فرمول مصوب: (۱٬۰۰۰٬۰۰۰ − ۲۰۰٬۰۰۰) − (۴۰۰٬۰۰۰ − ۱۱۰٬۰۰۰)
  assert.equal(r.grossEstimatedRls, 510_000)
})

test('۴) calcProfitLoss — عودت SCRAP: بهای معلوم نادیده گرفته می‌شود (کامل در زیان می‌ماند)', () => {
  const r = calcProfitLoss(1_000_000, 400_000, [
    { qtyBase: 3, unitPriceRls: 50_000, disposition: 'SCRAP', unitCostRls: 40_000 },
  ])
  assert.equal(r.returnsValueRls, 150_000)
  assert.equal(r.returnsCogsRls, 0)
  assert.equal(r.grossEstimatedRls, 450_000)
})

test('۵) calcProfitLoss — QUARANTINE و PENDING: بدون اعتبار هزینه (کالا هنوز برنگشته)', () => {
  const r = calcProfitLoss(1_000_000, 400_000, [
    { qtyBase: 1, unitPriceRls: 80_000, disposition: 'QUARANTINE', unitCostRls: 50_000 },
    { qtyBase: 2, unitPriceRls: 80_000, disposition: 'PENDING' },
  ])
  assert.equal(r.returnsValueRls, 240_000)
  assert.equal(r.returnsCogsRls, 0)
  assert.equal(r.grossEstimatedRls, 360_000)
})

test('۶) calcProfitLoss — RESTOCK بدون بهای معتبر (null): اعتبار صفر، نه خطا', () => {
  const r = calcProfitLoss(600_000, 200_000, [
    { qtyBase: 4, unitPriceRls: 25_000, disposition: 'RESTOCK', unitCostRls: null },
  ])
  assert.equal(r.returnsValueRls, 100_000)
  assert.equal(r.returnsCogsRls, 0)
  assert.equal(r.grossEstimatedRls, 300_000)
})

test('۷) calcProfitLoss — خط‌های مخلوط RESTOCK+SCRAP در یک فراخوان', () => {
  const r = calcProfitLoss(2_000_000, 900_000, [
    { qtyBase: 2, unitPriceRls: 100_000, disposition: 'RESTOCK', unitCostRls: 50_000 },
    { qtyBase: 1, unitPriceRls: 200_000, disposition: 'SCRAP' },
  ])
  assert.equal(r.returnsValueRls, 400_000)
  assert.equal(r.returnsCogsRls, 100_000)
  assert.equal(r.grossEstimatedRls, 800_000)
})

test('۸) calcProfitLoss — مرزی صفر: عودت بدون فروش → سود منفی فقط از مرجوعی', () => {
  const r = calcProfitLoss(0, 0, [
    { qtyBase: 5, unitPriceRls: 20_000, disposition: 'RESTOCK', unitCostRls: 10_000 },
  ])
  assert.equal(r.returnsValueRls, 100_000)
  assert.equal(r.returnsCogsRls, 50_000)
  assert.equal(r.grossEstimatedRls, -50_000)
})

// ===== ۲) aggregateReturnsByReason — fallback و مرتب‌سازی =====

test('۹) aggregateReturnsByReason — reason خالی در آیتم و درخواست → گروه «نامشخص»', () => {
  const r = aggregateReturnsByReason([
    { qtyBase: 2, reason: null, requestReason: null },
    { qtyBase: 3, reason: '', requestReason: undefined },
    { qtyBase: 1, reason: undefined, requestReason: '   ' }, // فقط فاصله → نامشخص
  ])
  assert.deepEqual(r, [{ reason: UNKNOWN_REASON_LABEL, qtyBase: 6, count: 3 }])
  assert.equal(UNKNOWN_REASON_LABEL, 'نامشخص')
})

test('۱۰) aggregateReturnsByReason — fallback به reason درخواست وقتی آیتم خالی است', () => {
  const r = aggregateReturnsByReason([
    { qtyBase: 2, reason: null, requestReason: 'آسیب در حمل' },
    { qtyBase: 1, reason: null, requestReason: 'آسیب در حمل' },
  ])
  assert.deepEqual(r, [{ reason: 'آسیب در حمل', qtyBase: 3, count: 2 }])
})

test('۱۱) aggregateReturnsByReason — اولویت reason آیتم بر reason درخواست', () => {
  const r = aggregateReturnsByReason([
    { qtyBase: 1, reason: 'کسری کالا', requestReason: 'آسیب در حمل' },
  ])
  assert.deepEqual(r, [{ reason: 'کسری کالا', qtyBase: 1, count: 1 }])
})

test('۱۲) aggregateReturnsByReason — مرتب‌سازی نزولی qtyBase؛ تساوی → نزولی count', () => {
  const r = aggregateReturnsByReason([
    { qtyBase: 5, reason: 'گروه آ' },            // ۵ — یک ردیف
    { qtyBase: 7, reason: 'گروه پ' },            // ۷ — بیشترین
    { qtyBase: 2, reason: 'گروه ب' },            // جمع ۵ — دو ردیف
    { qtyBase: 3, reason: 'گروه ب' },
  ])
  assert.deepEqual(r, [
    { reason: 'گروه پ', qtyBase: 7, count: 1 },
    { reason: 'گروه ب', qtyBase: 5, count: 2 },
    { reason: 'گروه آ', qtyBase: 5, count: 1 },
  ])
})

test('۱۳) aggregateReturnsByReason — ورودی خالی → خروجی خالی؛ فاصله‌های اضافه حذف می‌شود', () => {
  assert.deepEqual(aggregateReturnsByReason([]), [])
  const r = aggregateReturnsByReason([{ qtyBase: 4, reason: '  کسری کالا  ' }])
  assert.deepEqual(r, [{ reason: 'کسری کالا', qtyBase: 4, count: 1 }])
})

// ===== ۳) buildPartnerReport — سازندهٔ مشترک با fake tx =====

test('۱۴) buildPartnerReport — بدون options: دقیقاً همان شکل فعلی me/reports (گیت سازگاری d3)', async () => {
  const tx = makeFakeTx(fullData())
  const res = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })

  // فقط پنج کلید فعلی — هیچ کلید additive بدون پارامتر
  assert.deepEqual(Object.keys(res).sort(), ['inventory', 'partner', 'range', 'returns', 'sales'])
  assert.equal(res.pl, undefined)
  assert.equal(res.expiry, undefined)
  assert.deepEqual(res.partner, PARTNER)
  assert.equal(res.range.from, FROM)
  assert.equal(res.range.to, TO)

  // موجودی — تجمیع دو انبار per product (D2)، مرتب نزولی قابل‌فروش
  assert.deepEqual(res.inventory, [
    { productId: 'p1', ...META_P1, physicalBase: 130, reservedBase: 25, availableBase: 105 },
    { productId: 'p2', ...META_P2, physicalBase: 50, reservedBase: 0, availableBase: 50 },
  ])

  // فروش — جمع کل ۲٬۲۸۰٬۰۰۰ / ۱۹ واحد، مرتب نزولی درآمد
  // (در مسیر فعلی byProduct فروش baseUnitName ندارد — فقط inventory دارد؛ موتور همان را بازتولید می‌کند)
  assert.deepEqual(res.sales, {
    totalRls: 2_280_000,
    totalQtyBase: 19,
    byProduct: [
      { productId: 'p1', name: META_P1.name, sku: META_P1.sku, qtyBase: 15, revenueRls: 1_480_000 },
      { productId: 'p2', name: META_P2.name, sku: META_P2.sku, qtyBase: 4, revenueRls: 800_000 },
    ],
  })

  // عودت — ۳ واحد در ۲ ردیف، مرتب نزولی مقدار؛ بدون reasons/dispositions
  assert.equal('dispositions' in res.returns, false)
  assert.deepEqual(res.returns, {
    totalQtyBase: 3,
    count: 2,
    byProduct: [
      { productId: 'p1', name: META_P1.name, sku: META_P1.sku, qtyBase: 2, count: 1 },
      { productId: 'p2', name: META_P2.name, sku: META_P2.sku, qtyBase: 1, count: 1 },
    ],
  })
  for (const e of res.returns.byProduct) {
    assert.deepEqual(Object.keys(e).sort(), ['count', 'name', 'productId', 'qtyBase', 'sku'])
  }
})

test('۱۵) buildPartnerReport — options.pl: فرمول D3 با COGS داشبورد و لات RESTOCK', async () => {
  const tx = makeFakeTx(fullData())
  const res = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO, options: { pl: true } })

  // ارزش مرجوعی: ۲×۱۰۰٬۰۰۰ + ۱×۲۰۰٬۰۰۰ = ۴۰۰٬۰۰۰؛ اعتبار RESTOCK: ۲×۵۵٬۰۰۰ = ۱۱۰٬۰۰۰
  // COGS: ۸×۶۰٬۰۰۰ = ۴۸۰٬۰۰۰؛ لات بی‌هزینه p2 → ۳ واحد در cogsUnavailableQtyBase
  assert.deepEqual(res.pl, {
    revenueRls: 2_280_000,
    cogsRls: 480_000,
    returnsValueRls: 400_000,
    returnsCogsRls: 110_000,
    grossEstimatedRls: 1_510_000, // (۲٬۲۸۰٬۰۰۰ − ۴۰۰٬۰۰۰) − (۴۸۰٬۰۰۰ − ۱۱۰٬۰۰۰)
    byProduct: [
      { productId: 'p1', ...META_P1, revenueRls: 1_480_000, cogsRls: 480_000, returnsValueRls: 200_000, returnsCogsRls: 110_000, grossEstimatedRls: 910_000 },
      { productId: 'p2', ...META_P2, revenueRls: 800_000, cogsRls: 0, returnsValueRls: 200_000, returnsCogsRls: 0, grossEstimatedRls: 600_000 },
    ],
    cogsUnavailableQtyBase: 3,
  })
  // پنج کلید پیش‌فرض + pl
  assert.deepEqual(Object.keys(res).sort(), ['inventory', 'partner', 'pl', 'range', 'returns', 'sales'])
})

test('۱۶) buildPartnerReport — options.reasons: fallback نامشخص + dispositions مرتب', async () => {
  const tx = makeFakeTx(fullData())
  const res = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO, options: { reasons: true } })

  const byP = new Map(res.returns.byProduct.map((e: any) => [e.productId, e]))
  // r1 بدون reason آیتم → reason درخواست «آسیب در حمل»
  assert.deepEqual(byP.get('p1').reasons, [{ reason: 'آسیب در حمل', qtyBase: 2, count: 1 }])
  // r2 reason صریح آیتم
  assert.deepEqual(byP.get('p2').reasons, [{ reason: 'تاریخ انقضا', qtyBase: 1, count: 1 }])
  // توزیع وضعیت کیفیت — نزولی مقدار
  assert.deepEqual(res.returns.dispositions, [
    { disposition: 'RESTOCK', qtyBase: 2, count: 1 },
    { disposition: 'SCRAP', qtyBase: 1, count: 1 },
  ])
  // d3 — byReason تجمیع کل شریک (قرارداد d3): آسیب در حمل (۲) سپس تاریخ انقضا (۱)
  assert.deepEqual(res.returns.byReason, [
    { reason: 'آسیب در حمل', qtyBase: 2, count: 1 },
    { reason: 'تاریخ انقضا', qtyBase: 1, count: 1 },
  ])
  // بدون pl/expiry
  assert.equal(res.pl, undefined)
  assert.equal(res.expiry, undefined)
})

test('۱۷) buildPartnerReport — options.expiry با D5: پیش‌فرض ۹۰ روز؛ منقضی‌ها جدا از نزدیک', async () => {
  const tx = makeFakeTx(fullData())
  const res = await buildPartnerReport(tx, {
    partnerId: 'P1', from: FROM, to: TO, options: { expiry: true, now: NOW },
  })

  assert.equal(res.expiry.horizonDays, 90)
  // +۱۰ و +۴۵ روز → نزدیک‌انقضای ۹۰ روزه؛ +۲۰۰ روز → خارج از افق؛ منقضی (−۵ روز) → expired
  assert.deepEqual(res.expiry.near.map((l: any) => l.id), ['L1', 'L4'])
  assert.deepEqual(res.expiry.expired.map((l: any) => l.id), ['L2'])
  assert.equal(res.expiry.near[0].state, 'NEAR_EXPIRY')
  assert.equal(res.expiry.near[0].warehouse, 'انبار مرکزی')
  assert.equal(res.expiry.near[0].remainingBase, 40)
  assert.equal(res.expiry.near[0].costRls, 60_000)
  assert.equal(res.expiry.expired[0].state, 'EXPIRED')
  // لات خارج از افق در هیچ فهرستی نیست
  assert.equal(JSON.stringify(res.expiry).includes('LOT-103'), false)
})

test('۱۸) buildPartnerReport — options.horizonDays=30: افق کوتاه‌تر، لات +۴۵ روز خارج می‌شود', async () => {
  const tx = makeFakeTx(fullData())
  const res = await buildPartnerReport(tx, {
    partnerId: 'P1', from: FROM, to: TO, options: { expiry: true, horizonDays: 30, now: NOW },
  })
  assert.equal(res.expiry.horizonDays, 30)
  assert.deepEqual(res.expiry.near.map((l: any) => l.id), ['L1'])
  assert.deepEqual(res.expiry.expired.map((l: any) => l.id), ['L2'])
})

test('۱۹) buildPartnerReport — شریک ناموجود → ApiError 404 PARTNER_NOT_FOUND', async () => {
  const tx = makeFakeTx({}) // partner ندارد → null
  await assert.rejects(
    buildPartnerReport(tx, { partnerId: 'P-NA', from: FROM, to: TO }),
    (err: any) => err.code === 'PARTNER_NOT_FOUND' && err.status === 404,
  )
})

test('۲۰) buildPartnerReport — شریک بدون هیچ داده‌ای → صفرهای صریح (نه خطا)', async () => {
  const tx = makeFakeTx({ partner: PARTNER })
  const res = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })
  assert.deepEqual(res.inventory, [])
  assert.deepEqual(res.sales, { totalRls: 0, totalQtyBase: 0, byProduct: [] })
  assert.deepEqual(res.returns, { totalQtyBase: 0, count: 0, byProduct: [] })
})

// ===== ۴) قراردادهای منبع — schema بدون migration و سازگاری با مسیر فعلی =====

test('۲۱) قرارداد schema — همهٔ فیلدهای مورد استفادهٔ موتور گزارش موجودند (بدون migration جدید)', () => {
  const schema = src('prisma/schema.prisma')
  const model = (name: string) => {
    const m = schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))
    assert.ok(m, `مدل ${name} در schema یافت نشد`)
    return m[1]
  }
  // مبنای scoping و COGS
  assert.match(model('Partner'), /userId\s+String\s+@unique/)
  assert.match(model('InventoryLot'), /costRls\s+Int\?/) // nullable — مبنای cogsUnavailableQtyBase
  assert.match(model('InventoryLot'), /expiresAt\s+DateTime\?/)
  assert.match(model('InventoryLot'), /refType\s+String\?/) // 'RETURN' برای لات RESTOCK
  // ارزش و دلیل عودت
  assert.match(model('OrderItem'), /lineTotalRls\s+Int/)
  assert.match(model('OrderItem'), /unitPriceRls\s+Int/)
  assert.match(model('ReturnItem'), /reason\s+String\?/)
  assert.match(model('ReturnItem'), /disposition\s+String\s+@default\("PENDING"\)/)
  assert.match(model('ReturnRequest'), /orderId\s+String/)
  // هیچ فیلد جدیدی لازم نیست — Partner.telegramChatId هم در این بخش اضافه نمی‌شود (D4)
  assert.equal(schema.includes('telegramChatId'), false)
})

test('۲۲) قرارداد منابع — سازندهٔ مشترک الگوی مسیرها است (d3: هر دو مسیر از یک موتور می‌خوانند)', () => {
  const lib = src('src/lib/partner-reports.ts')
  // COGS فقط روی حرکت OUT (الگوی /api/dashboard)
  assert.match(lib, /movement: 'OUT'/)
  // D5 — افق پیش‌فرض ۹۰ روز
  assert.match(lib, /DEFAULT_HORIZON_DAYS = 90/)
  // وضعیت‌های فروش و مرتب‌سازی‌ها حالا در موتور مشترک‌اند
  assert.match(lib, /'DELIVERED', 'COMPLETED'/)
  assert.match(lib, /b\.availableBase - a\.availableBase/)
  assert.match(lib, /b\.revenueRls - a\.revenueRls/)
  assert.match(lib, /b\.qtyBase - a\.qtyBase/)
  assert.ok(lib.includes('grossEstimatedRls'))
  assert.ok(lib.includes(UNKNOWN_REASON_LABEL))
  // مسیر me/reports — بدون منطق تجمیع تکراری؛ سازندهٔ مشترک + گیت سازگاری مستند
  const meRoute = src('src/app/api/partners/me/reports/route.ts')
  assert.match(meRoute, /buildPartnerReport/)
  assert.ok(!meRoute.includes("'DELIVERED'"), 'تجمیع فقط در موتور مشترک است')
  assert.match(meRoute, /reports\.view\.own/)
  // مسیر مدیریتی جدید (D6) — partners.manage + همان سازنده + alias profitLoss
  const idRoute = src('src/app/api/partners/[id]/reports/route.ts')
  assert.match(idRoute, /buildPartnerReport/)
  assert.match(idRoute, /partners\.manage/)
  assert.match(idRoute, /profitLoss/)
})

// ===== ۵) d3 — لایهٔ کوئری و خروجی فایل =====

const { parsePartnerReportQuery, partnerReportRows, partnerReportWorkbook, partnerReportFile, PARTNER_REPORT_COLUMNS } = mod as {
  parsePartnerReportQuery: (url: URL) => { options: Record<string, unknown>; format: string; dataset: string }
  partnerReportRows: (report: Record<string, any>, dataset: string) => Array<Record<string, unknown>>
  partnerReportWorkbook: (report: Record<string, any>) => Array<{ dataset: { key: string; label: string } }>
  partnerReportFile: (report: Record<string, any>, q: { format: string; dataset: string }, partnerId: string) => Promise<{ name: string; contentType: string; body: Buffer | string }>
  PARTNER_REPORT_COLUMNS: Record<string, Array<{ label: string; field: string }>>
}

const u = (q: string): URL => new URL(`http://localhost:3000/api/partners/me/reports${q}`)

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (e: any) {
    return `${e.status ?? ''}:${e.code ?? ''}`
  }
  return 'NO_THROW'
}

test('۲۳) parsePartnerReportQuery — پیش‌فرض‌ها: JSON و dataset=inventory؛ پرچم‌ها و horizon=60 parse می‌شود', () => {
  const d = parsePartnerReportQuery(u(''))
  assert.deepEqual(d.options, { reasons: false, pl: false, expiry: false, warehouse: false })
  assert.equal(d.format, 'JSON')
  assert.equal(d.dataset, 'inventory')

  const q = parsePartnerReportQuery(u('?reasons=1&pl=1&expiry=1&horizon=60&format=csv&dataset=sales'))
  assert.deepEqual(q.options, { reasons: true, pl: true, expiry: true, warehouse: false, horizonDays: 60 })
  assert.equal(q.format, 'CSV')
  assert.equal(q.dataset, 'sales')
  // warehouse=1 رزروشده — parse می‌شود ولی در MVP اثری ندارد (D2)
  const w = parsePartnerReportQuery(u('?warehouse=1'))
  assert.equal(w.options.warehouse, true)
})

test('۲۴) parsePartnerReportQuery — مقادیر نامعتبر → 400 صریح با کد تشخیص‌پذیر', () => {
  assert.equal(codeOf(() => parsePartnerReportQuery(u('?horizon=45'))), '400:BAD_HORIZON')
  assert.equal(codeOf(() => parsePartnerReportQuery(u('?format=pdf'))), '400:BAD_FORMAT')
  assert.equal(codeOf(() => parsePartnerReportQuery(u('?dataset=stocks'))), '400:BAD_DATASET')
})

test('۲۵) partnerReportRows — سه بخش پایه از گزارش default؛ عدد و ستون‌ها هم‌قرارداد', async () => {
  const tx = makeFakeTx(fullData())
  const rep = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })

  const inv = partnerReportRows(rep as any, 'inventory')
  assert.deepEqual(inv[0], { name: 'محصول الف', sku: 'SKU-A', baseUnitName: 'عدد', physicalBase: 130, reservedBase: 25, availableBase: 105 })
  assert.deepEqual(PARTNER_REPORT_COLUMNS.inventory.map((c: any) => c.field), Object.keys(inv[0]))

  const sales = partnerReportRows(rep as any, 'sales')
  assert.deepEqual(sales, [
    { name: 'محصول الف', sku: 'SKU-A', qtyBase: 15, revenueRls: 1_480_000 },
    { name: 'محصول ب', sku: 'SKU-B', qtyBase: 4, revenueRls: 800_000 },
  ])
  const ret = partnerReportRows(rep as any, 'returns')
  assert.equal(ret.length, 2)
})

test('۲۶) partnerReportRows — datasetهای additive فقط با پارامتر متناظر؛ وگرنه 400 DATASET_NOT_REQUESTED', async () => {
  const tx = makeFakeTx(fullData())
  const def = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })
  assert.equal(codeOf(() => partnerReportRows(def as any, 'pl')), '400:DATASET_NOT_REQUESTED')
  assert.equal(codeOf(() => partnerReportRows(def as any, 'reasons')), '400:DATASET_NOT_REQUESTED')
  assert.equal(codeOf(() => partnerReportRows(def as any, 'expiry')), '400:DATASET_NOT_REQUESTED')

  const tx2 = makeFakeTx(fullData())
  const all = await buildPartnerReport(tx2, {
    partnerId: 'P1', from: FROM, to: TO,
    options: { pl: true, reasons: true, expiry: true, now: NOW },
  })
  const pl = partnerReportRows(all as any, 'pl')
  assert.deepEqual(pl[0], { name: 'محصول الف', sku: 'SKU-A', revenueRls: 1_480_000, cogsRls: 480_000, returnsValueRls: 200_000, returnsCogsRls: 110_000, grossEstimatedRls: 910_000 })
  const reasons = partnerReportRows(all as any, 'reasons')
  assert.deepEqual(reasons, [
    { name: 'محصول الف', sku: 'SKU-A', reason: 'آسیب در حمل', qtyBase: 2, count: 1 },
    { name: 'محصول ب', sku: 'SKU-B', reason: 'تاریخ انقضا', qtyBase: 1, count: 1 },
  ])
  const disp = partnerReportRows(all as any, 'dispositions')
  assert.equal(disp.length, 2)
  const exp = partnerReportRows(all as any, 'expiry')
  assert.equal(exp.length, 3) // دو نزدیک + یک منقضی؛ لات +۲۰۰ روز نیست
  assert.equal((exp.find(r => r.state === 'EXPIRED') as any).lotNo, 'LOT-102')
})

test('۲۷) partnerReportWorkbook — سه شیت پایه؛ با همهٔ گزینه‌ها هفت شیت', async () => {
  const tx = makeFakeTx(fullData())
  const def = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })
  assert.deepEqual(partnerReportWorkbook(def as any).map(s => s.dataset.key),
    ['partner-inventory', 'partner-sales', 'partner-returns'])

  const tx2 = makeFakeTx(fullData())
  const all = await buildPartnerReport(tx2, {
    partnerId: 'P1', from: FROM, to: TO,
    options: { pl: true, reasons: true, expiry: true, now: NOW },
  })
  assert.deepEqual(partnerReportWorkbook(all as any).map(s => s.dataset.key),
    ['partner-inventory', 'partner-sales', 'partner-returns', 'partner-reasons', 'partner-dispositions', 'partner-pl', 'partner-expiry'])
})

test('۲۸) partnerReportFile — CSV با BOM و هدر فارسی؛ XLSX با جادوگاه zip (PK)', async () => {
  const tx = makeFakeTx(fullData())
  const rep = await buildPartnerReport(tx, { partnerId: 'P1', from: FROM, to: TO })

  const csv = await partnerReportFile(rep as any, { format: 'CSV', dataset: 'sales' } as any, 'P1')
  assert.match(csv.name, /^partner-P1-sales-.*\.csv$/)
  assert.equal(csv.contentType, 'text/csv; charset=utf-8')
  assert.ok(typeof csv.body === 'string')
  assert.ok((csv.body as string).startsWith('\uFEFF'), 'BOM برای اکسل فارسی')
  assert.ok((csv.body as string).includes('کد کالا'))
  assert.ok((csv.body as string).includes('SKU-A'))

  const xlsx = await partnerReportFile(rep as any, { format: 'XLSX', dataset: 'inventory' } as any, 'P1')
  assert.match(xlsx.name, /^partner-P1-report-.*\.xlsx$/)
  assert.ok(Buffer.isBuffer(xlsx.body))
  assert.equal((xlsx.body as Buffer).subarray(0, 2).toString('latin1'), 'PK', 'فرمت xlsx = zip')
})
