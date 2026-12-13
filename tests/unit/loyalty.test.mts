// تست واحد باشگاه مشتریان (امتیاز و سطح) — فاز تکمیل مشتریان — hermetic
// قراردادهای قفل‌شده:
//  ۱) هر ۱۰۰٬۰۰۰ تومان = ۱٬۰۰۰٬۰۰۰ ریال = ۱ امتیاز (کف کردن، بدون گرد کردن به بالا)
//  ۲) آستانه‌های سطح: BRONZE ۰ / SILVER ۱۲ / GOLD ۳۰ — سطح فقط بالا می‌رود
//  ۳) ورودی نامعتبر (منفی/NaN) هرگز امتیاز منفی یا NaN تولید نمی‌کند
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const mod = await import(join(ROOT, 'src/lib/loyalty.ts'))
const {
  RLS_PER_POINT, TOMAN_PER_POINT, TIER_THRESHOLDS,
  pointsForAmountRls, tierForPoints, applyLoyalty, nextTierInfo,
} = mod as {
  RLS_PER_POINT: number
  TOMAN_PER_POINT: number
  TIER_THRESHOLDS: Record<string, number>
  pointsForAmountRls: (amountRls: number) => number
  tierForPoints: (points: number) => string
  applyLoyalty: (currentPoints: number, purchaseRls: number) => { points: number; tier: string; earned: number }
  nextTierInfo: (points: number) => { nextTier: string | null; pointsRemaining: number; progressPct: number }
}

test('قرارداد مبنا — ۱۰۰ هزار تومان خرید = ۱ امتیاز', () => {
  assert.equal(TOMAN_PER_POINT, 100_000)
  assert.equal(RLS_PER_POINT, 1_000_000)
  assert.equal(pointsForAmountRls(1_000_000), 1) // ۱۰۰ هزار تومان
  assert.equal(pointsForAmountRls(2_500_000), 2) // ۲۵۰ هزار تومان → کف → ۲
  assert.equal(pointsForAmountRls(999_999), 0) // کمتر از آستانه
  assert.equal(pointsForAmountRls(0), 0)
  assert.equal(pointsForAmountRls(-5_000_000), 0) // منفی — محافظت‌شده
  assert.equal(pointsForAmountRls(Number.NaN), 0)
})

test('سطح باشگاه — آستانه‌ها و مرزها', () => {
  assert.equal(TIER_THRESHOLDS.BRONZE, 0)
  assert.equal(TIER_THRESHOLDS.SILVER, 12)
  assert.equal(TIER_THRESHOLDS.GOLD, 30)
  assert.equal(tierForPoints(0), 'BRONZE')
  assert.equal(tierForPoints(11), 'BRONZE')
  assert.equal(tierForPoints(12), 'SILVER')
  assert.equal(tierForPoints(29), 'SILVER')
  assert.equal(tierForPoints(30), 'GOLD')
  assert.equal(tierForPoints(1000), 'GOLD')
  assert.equal(tierForPoints(-3), 'BRONZE') // منفی → برنزی
})

test('applyLoyalty — شارژ تدریجی و ارتقای سطح', () => {
  const a = applyLoyalty(0, 120_000_000) // ۱۲ میلیون تومان → ۱۲۰ امتیاز → طلایی
  assert.deepEqual(a, { points: 120, tier: 'GOLD', earned: 120 })
  const b = applyLoyalty(10, 2_500_000) // ۱۰ + ۲ = ۱۲ → نقره‌ای (مرز دقیق)
  assert.deepEqual(b, { points: 12, tier: 'SILVER', earned: 2 })
  const c = applyLoyalty(11, 999_999) // بدون امتیاز جدید — همان نقره‌ای
  assert.deepEqual(c, { points: 11, tier: 'BRONZE', earned: 0 })
  const d = applyLoyalty(Number.NaN, 2_000_000) // امتیاز فعلی خراب → از صفر
  assert.deepEqual(d, { points: 2, tier: 'BRONZE', earned: 2 })
})

test('nextTierInfo — پیشرفت تا سطح بعد و سقف طلایی', () => {
  const b = nextTierInfo(5) // برنزی → نقره‌ای: ۷ امتیاز مانده، ۵/۱۲ = ۴۲٪
  assert.equal(b.nextTier, 'SILVER')
  assert.equal(b.pointsRemaining, 7)
  assert.equal(b.progressPct, 42)
  const s = nextTierInfo(20) // نقره‌ای → طلایی: ۱۰ مانده، (۲۰-۱۲)/(۳۰-۱۲) = ۴۴٪
  assert.equal(s.nextTier, 'GOLD')
  assert.equal(s.pointsRemaining, 10)
  assert.equal(s.progressPct, 44)
  const g = nextTierInfo(50)
  assert.equal(g.nextTier, null)
  assert.equal(g.progressPct, 100)
  assert.equal(g.pointsRemaining, 0)
})
