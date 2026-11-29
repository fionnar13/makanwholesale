// تست واحد تصمیم‌ساز فاکتور (resolveInvoicePlan) — فاز ۲ بخش B — بدون دیتابیس
// ۵ تست: مسیر مشاهده (DRAFT/بازسازی/لغو)، مسیر تحویل (ISSUED/PAID)، فعال‌سازی DRAFT،
// جلوگیری از دوگانه‌ثبتی (keep بدون سند) و اولویت پرداخت در محل بر پیش‌پرداخت
// سناریوهای واقعی دیتابیس (ساخت ردیف، سند Ledger، اتمیک بودن) در تست‌های یکپارچهٔ بخش B است
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { resolveInvoicePlan } = await import('../../src/lib/invoices.ts')

type Order = { status: string; paidAt: Date | null }
const order = (status: string, paidAt: Date | null = null): Order => ({ status, paidAt })

test('مسیر VIEW — سفارش در جریان بدون فاکتور → پیش‌نمایش DRAFT بدون سند بدهی', () => {
  for (const st of ['SUBMITTED', 'RESERVED', 'CONFIRMED', 'PICKING', 'DISPATCHED']) {
    const plan = resolveInvoicePlan(null, order(st), 'VIEW')
    assert.equal(plan.action, 'create', `status=${st}`)
    assert.equal(plan.status, 'DRAFT', `status=${st}`)
    assert.equal(plan.ledger, false, `status=${st} — DRAFT هرگز سند بدهی ندارد`)
  }
})

test('مسیر VIEW — سفارش تحویل‌شده بدون فاکتور (قدیمی) → بازسازی ISSUED + سند بدهی؛ با پیش‌پرداخت → PAID', () => {
  const issued = resolveInvoicePlan(null, order('DELIVERED'), 'VIEW')
  assert.equal(issued.action, 'create')
  assert.equal(issued.status, 'ISSUED')
  assert.equal(issued.ledger, true)

  const completedPaid = resolveInvoicePlan(null, order('COMPLETED', new Date('2026-11-01')), 'VIEW')
  assert.equal(completedPaid.action, 'create')
  assert.equal(completedPaid.status, 'PAID')
  assert.equal(completedPaid.ledger, true)

  // سفارش لغو/ردشده بدون فاکتور — فاکتوری معنا ندارد
  assert.equal(resolveInvoicePlan(null, order('CANCELLED'), 'VIEW').action, 'unavailable')
  assert.equal(resolveInvoicePlan(null, order('REJECTED'), 'VIEW').action, 'unavailable')
})

test('مسیر DELIVERY — پرداخت در محل → PAID؛ اعتباری → ISSUED؛ هر دو با سند بدهی', () => {
  const onSpot = resolveInvoicePlan(null, order('DISPATCHED'), 'DELIVERY', 'CASH')
  assert.equal(onSpot.action, 'create')
  assert.equal(onSpot.status, 'PAID')
  assert.equal(onSpot.ledger, true)

  const card = resolveInvoicePlan(null, order('DISPATCHED'), 'DELIVERY', 'CARD')
  assert.equal(card.status, 'PAID')

  const credit = resolveInvoicePlan(null, order('DISPATCHED'), 'DELIVERY', 'CREDIT')
  assert.equal(credit.status, 'ISSUED')
  assert.equal(credit.ledger, true)
})

test('مسیر DELIVERY — پیش‌نمایش DRAFT موجود با تحویل قطعی می‌شود (activate) بدون شمارهٔ جدید؛ قطعی موجود keep بدون سند', () => {
  // DRAFT موجود — همان ردیف قطعی می‌شود و سند بدهی یک‌بار ثبت می‌گردد
  const draft = resolveInvoicePlan({ status: 'DRAFT' }, order('DISPATCHED'), 'DELIVERY', 'CREDIT')
  assert.equal(draft.action, 'activate')
  assert.equal(draft.status, 'ISSUED')
  assert.equal(draft.ledger, true)

  // فاکتور قطعی موجود — keep؛ سند بدهی تکرار نمی‌شود (هرگز دوگانه‌ثبتی)
  for (const st of ['ISSUED', 'PAID']) {
    const keep = resolveInvoicePlan({ status: st }, order('DISPATCHED'), 'DELIVERY', 'CASH')
    assert.equal(keep.action, 'keep', `status=${st}`)
    assert.equal(keep.status as string, st, `status=${st}`)
    assert.equal(keep.ledger, false, `status=${st} — سند تکراری ممنوع`)
  }
})

test('مسیر VIEW — فاکتور موجود همیشه keep است (بدون سند جدید) و پرداخت در محل بر پیش‌پرداخت مقدم است', () => {
  // فاکتور موجود در هر وضعیت سفارش — دست‌نخورده
  for (const st of ['SUBMITTED', 'DELIVERED', 'COMPLETED']) {
    const keep = resolveInvoicePlan({ status: 'PAID' }, order(st), 'VIEW')
    assert.equal(keep.action, 'keep', `status=${st}`)
    assert.equal(keep.status, 'PAID')
    assert.equal(keep.ledger, false)
  }
  // اولویت: پرداخت در محل (paymentMethod ≠ CREDIT) بر paidAt — هر دو PAID می‌دهند ولی مسیر تصمیم یکسان است
  assert.equal(resolveInvoicePlan(null, order('DISPATCHED', new Date()), 'DELIVERY', 'CASH').status, 'PAID')
  assert.equal(resolveInvoicePlan(null, order('DISPATCHED'), 'DELIVERY', null).status, 'ISSUED')
})
