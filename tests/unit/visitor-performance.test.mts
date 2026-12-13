// تست واحد ریاضی عملکرد ویزیتورها — فاز ۲ — بدون دیتابیس (hermetic)
// قراردادهای قفل‌شده:
//  ۱) نرخ تبدیل = بازدید ORDERED ÷ کل بازدید، درصد گردشده؛ بدون بازدید = ۰ (هرگز NaN)
//  ۲) ویزیتور با سفارش ولی بدون بازدید هم در جدول هست (سفارش مستقل از بازدید ثبت می‌شود)
//  ۳) تفکیک شریک: شمارش سفارش یکتا (یک سفارش چند قلم از یک شریک = یک سفارش) و جمع مبلغ پایه
//  ۴) resultهای شناخته‌شده: ORDERED | NO_ORDER | NOT_PRESENT | PAYMENT_COLLECTED | null
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const mod = await import(join(ROOT, 'src/lib/visitor-performance.ts'))
const {
  conversionRate, summarizeVisits, aggregateVisitorPerformance, aggregateVisitorPartner,
} = mod as {
  conversionRate: (ordered: number, total: number) => number
  summarizeVisits: (visits: Array<{ visitorId: string; result: string | null }>) => {
    totalVisits: number; orderedVisits: number; noOrderVisits: number
    notPresentVisits: number; paymentVisits: number; conversionPct: number
  }
  aggregateVisitorPerformance: (
    visits: Array<{ visitorId: string; result: string | null }>,
    orders: Array<{ visitorId: string | null; totalRls: number }>,
  ) => Map<string, {
    visitorId: string; visits: number; orderedVisits: number; noOrderVisits: number
    notPresentVisits: number; paymentVisits: number; conversionPct: number
    ordersCount: number; orderedAmountRls: number
  }>
  aggregateVisitorPartner: (
    commissions: Array<{ visitorId: string; partnerId: string | null; baseAmountRls: number; orderId: string }>,
  ) => Array<{ key: string; visitorId: string; partnerId: string | null; ordersCount: number; amountRls: number }>
}

test('conversionRate — حالت‌های مرزی همیشه عدد برمی‌گردانند', () => {
  assert.equal(conversionRate(0, 0), 0) // بدون بازدید
  assert.equal(conversionRate(3, 0), 0) // مخرج صفر
  assert.equal(conversionRate(0, 10), 0)
  assert.equal(conversionRate(5, 10), 50)
  assert.equal(conversionRate(1, 3), 33) // گرد به پایین
  assert.equal(conversionRate(2, 3), 67) // گرد به بالا
  assert.equal(conversionRate(7, 7), 100)
  assert.equal(conversionRate(-1, 10), 0) // ورودی منفی محافظت‌شده
})

test('summarizeVisits — شمارش همه resultها + نرخ تبدیل کل', () => {
  const visits = [
    { visitorId: 'V1', result: 'ORDERED' },
    { visitorId: 'V1', result: 'ORDERED' },
    { visitorId: 'V1', result: 'NO_ORDER' },
    { visitorId: 'V2', result: 'NOT_PRESENT' },
    { visitorId: 'V2', result: 'PAYMENT_COLLECTED' },
    { visitorId: 'V2', result: null }, // بازدید در جریان — بدون نتیجه
  ]
  const s = summarizeVisits(visits)
  assert.equal(s.totalVisits, 6)
  assert.equal(s.orderedVisits, 2)
  assert.equal(s.noOrderVisits, 1)
  assert.equal(s.notPresentVisits, 1)
  assert.equal(s.paymentVisits, 1)
  assert.equal(s.conversionPct, 33) // ۲ از ۶
})

test('summarizeVisits — خالی: همه صفر و نرخ تبدیل صفر', () => {
  const s = summarizeVisits([])
  assert.equal(s.totalVisits, 0)
  assert.equal(s.conversionPct, 0)
})

test('aggregateVisitorPerformance — ردیف هر ویزیتور با نرخ خودش', () => {
  const visits = [
    { visitorId: 'V1', result: 'ORDERED' },
    { visitorId: 'V1', result: 'NO_ORDER' },
    { visitorId: 'V1', result: 'ORDERED' },
    { visitorId: 'V2', result: 'NO_ORDER' },
    { visitorId: 'V2', result: 'NOT_PRESENT' },
  ]
  const orders = [
    { visitorId: 'V1', totalRls: 1_000_000 },
    { visitorId: 'V1', totalRls: 2_000_000 },
    { visitorId: null, totalRls: 5_000_000 }, // سفارش بی‌ویزیتور — در هیچ ردیفی نمی‌آید
  ]
  const m = aggregateVisitorPerformance(visits, orders)
  const v1 = m.get('V1')!
  assert.equal(v1.visits, 3)
  assert.equal(v1.orderedVisits, 2)
  assert.equal(v1.conversionPct, 67)
  assert.equal(v1.ordersCount, 2)
  assert.equal(v1.orderedAmountRls, 3_000_000)
  const v2 = m.get('V2')!
  assert.equal(v2.visits, 2)
  assert.equal(v2.orderedVisits, 0)
  assert.equal(v2.conversionPct, 0)
  assert.equal(v2.ordersCount, 0)
})

test('aggregateVisitorPerformance — ویزیتور فقط با سفارش (بدون بازدید) هم ردیف دارد', () => {
  const m = aggregateVisitorPerformance([], [{ visitorId: 'V9', totalRls: 700_000 }])
  const v9 = m.get('V9')!
  assert.equal(v9.visits, 0)
  assert.equal(v9.conversionPct, 0)
  assert.equal(v9.ordersCount, 1)
  assert.equal(v9.orderedAmountRls, 700_000)
})

test('aggregateVisitorPartner — سفارش یکتا و جمع مبلغ پایه هر جفت ویزیتور×شریک', () => {
  const rows = aggregateVisitorPartner([
    { visitorId: 'V1', partnerId: 'P1', baseAmountRls: 100, orderId: 'O1' },
    { visitorId: 'V1', partnerId: 'P1', baseAmountRls: 200, orderId: 'O1' }, // همان سفارش، دو قلم
    { visitorId: 'V1', partnerId: 'P2', baseAmountRls: 50, orderId: 'O2' },
    { visitorId: 'V1', partnerId: null, baseAmountRls: 10, orderId: 'O3' }, // کالای بی‌شریک
    { visitorId: 'V2', partnerId: 'P1', baseAmountRls: 400, orderId: 'O4' },
  ])
  const p1v1 = rows.find(r => r.visitorId === 'V1' && r.partnerId === 'P1')!
  assert.equal(p1v1.ordersCount, 1) // یک سفارش یکتا با دو ردیف پورسانت
  assert.equal(p1v1.amountRls, 300)
  const p2v1 = rows.find(r => r.visitorId === 'V1' && r.partnerId === 'P2')!
  assert.equal(p2v1.ordersCount, 1)
  assert.equal(p2v1.amountRls, 50)
  const noneV1 = rows.find(r => r.visitorId === 'V1' && r.partnerId === null)!
  assert.equal(noneV1.amountRls, 10)
  const p1v2 = rows.find(r => r.visitorId === 'V2' && r.partnerId === 'P1')!
  assert.equal(p1v2.amountRls, 400)
  assert.equal(rows.length, 4)
  // مرتب‌سازی نزولی بر اساس مبلغ
  assert.equal(rows[0].amountRls, 400)
})
