// تست واحد سهام‌داری — ریاضیات سهم (بدون دیتابیس)
// قفل قراردادهای فاز سهام‌داری:
//  • shareBp بر نقطهٔ پایهٔ ۱۰۰۰۰ (۵۰۰۰ = ۵۰٪) — صحیح، بین ۱ تا ۱۰۰۰۰
//  • جمع سهم‌های هر شریک ≤ ۱۰۰۰۰ — سقف‌شکنی ۴۰۹ SUM_EXCEEDS با باقیماندهٔ قابل تخصیص
//  • توزیع پول Int ریال — هر سهم round؛ باقیمانده = پایه − Σ (جمع کل دقیقاً حفظ می‌شود؛ صفر گم نمی‌شود)
//  • سناریوی کارفرما: یک صاحب کار با دو سهام‌دار ۵۰/۵۰ — و سهم ۳۳/۳۳ با باقیماندهٔ ۳۴٪
import { test } from 'node:test'
import assert from 'node:assert/strict'

const {
  validateShareBp, assertSumWithinBase, splitAmountByShares, sumShareBp, SHARE_BASE_BP,
} = await import('../../src/lib/partner-shares.ts')

const throwsCode = async (fn: () => Promise<unknown> | unknown, code: string) => {
  try {
    await fn()
    assert.fail(`باید ${code} پرتاب می‌شد`)
  } catch (e) {
    const obj = e as { code?: string }
    assert.equal(obj.code, code, `کد خطا باید ${code} باشد`)
  }
}

test('validateShareBp — ۵۰٪ مجاز؛ صفر، اعشاری، منفی و بیش از ۱۰۰٪ رد', () => {
  assert.doesNotThrow(() => validateShareBp(5000))
  assert.doesNotThrow(() => validateShareBp(1))
  assert.doesNotThrow(() => validateShareBp(SHARE_BASE_BP))
  assert.throws(() => validateShareBp(0))
  assert.throws(() => validateShareBp(-500))
  assert.throws(() => validateShareBp(10001))
  assert.throws(() => validateShareBp(12.5))
  assert.throws(() => validateShareBp(Number.NaN))
})

test('assertSumWithinBase — ۵۰+۵۰ مجاز؛ ۵۰+۵۱ رد با پیام باقیمانده', () => {
  assert.equal(assertSumWithinBase(5000, 5000), 10000)
  assert.equal(assertSumWithinBase(6000, 3000), 9000)
  // exclude — ویرایش سهم فعلی از جمع کنار گذاشته می‌شود:
  // فعلی ۵۰۰۰ → جدید ۳۰۰۰ (کاهش): ۱۰۰۰۰−۵۰۰۰+۳۰۰۰ = ۸۰۰۰ مجاز
  assert.equal(assertSumWithinBase(10000, 3000, 5000), 8000)
  // فعلی ۵۰۰۰ → جدید ۶۰۰۰ (افزایش): ۱۰۰۰۰−۵۰۰۰+۶۰۰۰ = ۱۱۰۰۰ > ۱۰۰۰۰ → رد
  assert.throws(() => assertSumWithinBase(10000, 6000, 5000), /۱۰۰٪/)
  assert.throws(() => assertSumWithinBase(5000, 5001), /۱۰۰٪/)
})

test('assertSumWithinBase — سقف‌شکنی کد SUM_EXCEEDS + remainingBp صفر یا کمتر', async () => {
  await throwsCode(() => assertSumWithinBase(8000, 3000), 'SUM_EXCEEDS')
  await throwsCode(() => assertSumWithinBase(10000, 1), 'SUM_EXCEEDS')
})

test('splitAmountByShares — سناریو ۵۰/۵۰ روی مبالغ بدون باقیمانده', () => {
  const s = splitAmountByShares(10_000_000, [5000, 5000])
  assert.deepEqual(s.amountsRls, [5_000_000, 5_000_000])
  assert.equal(s.allocatedRls, 10_000_000)
  assert.equal(s.unallocatedRls, 0)
})

test('splitAmountByShares — گرد کردن: ۱۰۱ ریال بین دو ۵۰٪ — جمع کل حفظ می‌شود', () => {
  const s = splitAmountByShares(101, [5000, 5000])
  // هر سهم round(50.5)=۵۱ — باقیمانده −۱ (صاحب کار) اما Σ سهم + باقیمانده = ۱۰۱ (هیچ ریالی گم نمی‌شود)
  assert.equal(s.allocatedRls, 102)
  assert.equal(s.amountsRls[0] + s.amountsRls[1] + s.unallocatedRls, 101)
})

test('splitAmountByShares — سهم ۳۳/۳۳ با باقیماندهٔ صاحب کار ۳۴٪', () => {
  const base = 9_999_999
  const s = splitAmountByShares(base, [3300, 3300])
  assert.equal(s.amountsRls[0], Math.round(base * 0.33))
  assert.equal(s.amountsRls[0], s.amountsRls[1])
  assert.equal(s.amountsRls[0] * 2 + s.unallocatedRls, base, 'جمع کل دقیقاً پایه')
  assert.ok(s.unallocatedRls > 0, 'باقیمانده مثبت — سهم صاحب کار')
})

test('splitAmountByShares — پایهٔ منفی (زیان) متناسب توزیع می‌شود', () => {
  const s = splitAmountByShares(-1_000_000, [5000, 5000])
  assert.deepEqual(s.amountsRls, [-500_000, -500_000])
  assert.equal(s.unallocatedRls, 0)
})

test('splitAmountByShares — فهرست سهم خالی → کل مبلغ در باقیماندهٔ صاحب کار', () => {
  const s = splitAmountByShares(700_000, [])
  assert.deepEqual(s.amountsRls, [])
  assert.equal(s.unallocatedRls, 700_000)
})

test('splitAmountByShares — ورودی اعشاری رد می‌شود', () => {
  assert.throws(() => splitAmountByShares(100.5, [5000]), /صحیح/)
})

test('sumShareBp — مقادیر غیر صحیح صفر فرض می‌شوند (گارد دفاعی)', () => {
  assert.equal(sumShareBp([5000, 3000, 2000]), 10000)
  assert.equal(sumShareBp([5000, Number.NaN, undefined as unknown as number]), 5000)
})
