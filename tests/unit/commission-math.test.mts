// تست واحد ریاضی پورسانت چندشریکی — بدون دیتابیس (فاز پورسانت)
// پوشش: resolveRule (partner vs default / پنجرهٔ اعتبار / غیرفعال / تقدم) —
//       calcCommissionAmount (نرخ، گرد کردن، min/max، ورودی نامعتبر) —
//       aggregateItemsByPartner (چند قلم یک شریک / بی‌شریک null) — pickRecipient/pickRecipientRole
import { test } from 'node:test'
import assert from 'node:assert/strict'

const c = await import('../../src/lib/commissions.ts')

const t0 = new Date('2026-12-01T00:00:00Z')
const day = (n: number) => new Date(t0.getTime() + n * 86400000)

function rule(over: Partial<c.RuleLike> & { id?: string }): c.RuleLike & { id: string } {
  return {
    id: over.id ?? 'r-default',
    partnerId: over.partnerId ?? null,
    role: over.role ?? 'VISITOR',
    isActive: over.isActive ?? true,
    effectiveFrom: over.effectiveFrom ?? day(-30),
    effectiveTo: over.effectiveTo ?? null,
  }
}

// ─── resolveRule ───

test('resolveRule — Partner-specific مقدم بر پیش‌فرض است', () => {
  const rules = [rule({ id: 'd1', partnerId: null }), rule({ id: 'p1', partnerId: 'P-A' })]
  const got = c.resolveRule(rules, 'P-A', 'VISITOR', t0)
  assert.equal(got?.id, 'p1')
})

test('resolveRule — شریک بدون قانون اختصاصی به پیش‌فرض می‌رسد', () => {
  const rules = [rule({ id: 'd1', partnerId: null })]
  const got = c.resolveRule(rules, 'P-B', 'VISITOR', t0)
  assert.equal(got?.id, 'd1')
})

test('resolveRule — قانون منقضی‌شده اعمال نمی‌شود (effectiveTo گذشته)', () => {
  const rules = [rule({ id: 'd1', partnerId: null, effectiveTo: day(-1) })]
  assert.equal(c.resolveRule(rules, null, 'VISITOR', t0), null)
})

test('resolveRule — قانونی که هنوز شروع نشده اعمال نمی‌شود (effectiveFrom آینده)', () => {
  const rules = [rule({ id: 'd1', partnerId: null, effectiveFrom: day(5) })]
  assert.equal(c.resolveRule(rules, null, 'VISITOR', t0), null)
})

test('resolveRule — قانون غیرفعال نادیده گرفته می‌شود', () => {
  const rules = [rule({ id: 'd1', partnerId: null, isActive: false })]
  assert.equal(c.resolveRule(rules, null, 'VISITOR', t0), null)
})

test('resolveRule — بین دو قانون معتبر، effectiveFrom جدیدتر برنده است', () => {
  const old1 = rule({ id: 'old', partnerId: null, effectiveFrom: day(-30) })
  const new1 = rule({ id: 'new', partnerId: null, effectiveFrom: day(-2) })
  const got = c.resolveRule([old1, new1], null, 'VISITOR', t0)
  assert.equal(got?.id, 'new')
})

test('resolveRule — قانون اختصاصیِ منقضی، مسیر را به پیش‌فرضِ فعال می‌دهد', () => {
  const rules = [
    rule({ id: 'p-expired', partnerId: 'P-A', effectiveTo: day(-1) }),
    rule({ id: 'd-active', partnerId: null }),
  ]
  const got = c.resolveRule(rules, 'P-A', 'VISITOR', t0)
  assert.equal(got?.id, 'd-active')
})

// ─── calcCommissionAmount ───

test('calcCommissionAmount — نرخ ثابت ۵۰۰bp روی ۱۰۰M = ۵M', () => {
  assert.equal(c.calcCommissionAmount(100_000_000, 500), 5_000_000)
})

test('calcCommissionAmount — گرد کردن: نرخ‌های غیررُند به نزدیک‌ترین ریال', () => {
  assert.equal(c.calcCommissionAmount(10_001, 333), 333) // 10001*333/10000 = 333.03 → 333
  assert.equal(c.calcCommissionAmount(100_001, 250), 2500) // 100001*250/10000 = 2500.25 → 2500
  assert.equal(c.calcCommissionAmount(10_000, 250), 250)
  assert.equal(c.calcCommissionAmount(1_000_007, 150), 15000) // 15000.105 → 15000
  assert.equal(c.calcCommissionAmount(1_000_040, 150), 15001) // 15000.6 → 15001
})

test('calcCommissionAmount — زیر minAmount رد می‌شود (null)', () => {
  assert.equal(c.calcCommissionAmount(1_000_000, 500, 1_000_000), null) // پورسانت ۵۰K < min ۱M
})

test('calcCommissionAmount — سقف maxAmount اعمال می‌شود', () => {
  assert.equal(c.calcCommissionAmount(100_000_000, 500, null, 2_000_000), 2_000_000)
})

test('calcCommissionAmount — min و max با هم: فقط بازهٔ [min,max]', () => {
  assert.equal(c.calcCommissionAmount(100_000, 500, 10_000, null), null) // 5K < 10K
  assert.equal(c.calcCommissionAmount(100_000, 500, 1_000, 4_000), 4_000) // 5K > 4K cap
  assert.equal(c.calcCommissionAmount(100_000, 500, 1_000, null), 5_000) // در بازه
})

test('calcCommissionAmount — صفر و ورودی نامعتبر', () => {
  assert.equal(c.calcCommissionAmount(0, 500), 0)
  assert.throws(() => c.calcCommissionAmount(-1, 500))
  assert.throws(() => c.calcCommissionAmount(100.5, 500))
  assert.throws(() => c.calcCommissionAmount(100, 500.25))
})

// ─── aggregateItemsByPartner ───

test('aggregateItemsByPartner — چند قلم یک شریک جمع می‌شود', () => {
  const items = [
    { lineTotalRls: 3_000_000, product: { partnerId: 'P-A' } },
    { lineTotalRls: 1_000_000, product: { partnerId: 'P-A' } },
    { lineTotalRls: 2_500_000, product: { partnerId: 'P-B' } },
  ]
  const got = c.aggregateItemsByPartner(items)
  assert.deepEqual(got, [
    { partnerId: 'P-A', baseAmountRls: 4_000_000 },
    { partnerId: 'P-B', baseAmountRls: 2_500_000 },
  ])
})

test('aggregateItemsByPartner — کالای بی‌شریک → partnerId null و مرتب‌سازی نزولی', () => {
  const items = [
    { lineTotalRls: 500_000, product: { partnerId: null } },
    { lineTotalRls: 9_000_000, product: { partnerId: 'P-A' } },
  ]
  const got = c.aggregateItemsByPartner(items)
  assert.equal(got[0].partnerId, 'P-A')
  assert.equal(got[1].partnerId, null)
  assert.equal(got[1].baseAmountRls, 500_000)
})

// ─── pickRecipient / pickRecipientRole ───

test('pickRecipient — سفارش ویزیتور به ویزیتور و سفارش دفتری به سازنده تعلق دارد', () => {
  assert.equal(c.pickRecipient({ visitorId: 'v1', createdById: 'u1' }), 'v1')
  assert.equal(c.pickRecipient({ visitorId: null, createdById: 'u1' }), 'u1')
})

test('pickRecipientRole — اولویت VISITOR سپس SALES_MANAGER سپس الفبایی', () => {
  assert.equal(c.pickRecipientRole(['ONLINE_USER', 'VISITOR']), 'VISITOR')
  assert.equal(c.pickRecipientRole(['ONLINE_USER', 'SALES_MANAGER']), 'SALES_MANAGER')
  assert.equal(c.pickRecipientRole(['ONLINE_USER', 'ACCOUNTANT']), 'ACCOUNTANT')
  assert.equal(c.pickRecipientRole([]), null)
})
