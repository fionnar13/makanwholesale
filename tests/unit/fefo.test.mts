// تست واحد ماژول خالص FEFO — فاز انبارداری پیشرفته — بدون دیتابیس (hermetic)
// قراردادهای قفل‌شده:
//  ۱) ترتیب FEFO: انقضای نزدیک‌تر اول؛ لات بی‌انقضا در انتها؛ هم‌انقضا قدیمی‌ترِ createdAt اول
//  ۲) سیاست لات منقضی: فروش (issueStockFEFO) excludeExpired=false — رفتار تاریخی؛
//     انتقال (splitFefo) excludeExpired=true — تصمیم تأییدشدهٔ کارفرما
//  ۳) delegate: inventory.splitFefo خروجی‌اش با allocateFefo({excludeExpired:true}) یکسان است
//  ۴) قرارداد schema: InventoryLot.expiresAt (با ایندکس) و Product.reorderPointBase موجودند
//     (additive از فازهای پیشین — فاز فعلی migration جدید برای این دو لازم ندارد)
//  ۵) هشدار انقضا: آستانه‌ها ۷ روز (CRITICAL) و ۳۰ روز (WARNING) — مبنای رنگ قرمز/نارنجی داشبورد
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const fefoMod = await import(join(ROOT, 'src/lib/fefo.ts'))
const {
  allocateFefo, sortFefo, daysUntilExpiry, expiryUrgency, summarizeByUrgency,
  EXPIRY_CRITICAL_DAYS, EXPIRY_WARNING_DAYS, MS_PER_DAY,
} = fefoMod as {
  allocateFefo: (lots: unknown[], qty: number, now: Date, policy?: { excludeExpired?: boolean }) => {
    allocations: Array<{ lot: { id: string }; takeQtyBase: number }>
    shortfallBase: number
    expiredRemainingBase: number
  }
  sortFefo: (lots: unknown[]) => Array<{ id: string; expiresAt: Date | null; createdAt: Date }>
  daysUntilExpiry: (d: Date | null, now: Date) => number | null
  expiryUrgency: (d: Date | null, now: Date) => string
  summarizeByUrgency: (lots: unknown[], now: Date) => Record<string, { lots: number; qtyBase: number }>
  EXPIRY_CRITICAL_DAYS: number
  EXPIRY_WARNING_DAYS: number
  MS_PER_DAY: number
}

const invMod = await import(join(ROOT, 'src/lib/inventory.ts'))
const { splitFefo } = invMod as {
  splitFefo: (lots: unknown[], qty: number, now: Date) => {
    allocations: Array<{ lot: { id: string }; takeQtyBase: number }>
    shortfallBase: number
    expiredRemainingBase: number
  }
}

const NOW = new Date('2026-12-01T10:00:00Z')
const D = (iso: string) => new Date(iso)
const C = (iso: string) => D(iso)

function mkLot(id: string, lotNo: string, remainingQtyBase: number, expiresAt: Date | null, createdAt: string) {
  return { id, lotNo, remainingQtyBase, expiresAt, createdAt: C(createdAt) }
}

function readSrc(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

// ─── ۱) sortFefo — ترتیب FEFO ───

test('sortFefo — انقضای نزدیک‌تر اول؛ نه بر اساس ورود قدیمی‌تر (تعریف FEFO)', () => {
  const lots = [
    mkLot('L-old-in', 'LOT-A', 10, D('2027-06-01'), '2026-01-01T00:00:00Z'), // ورود قدیمی ولی انقضای دور
    mkLot('L-new-in', 'LOT-B', 10, D('2027-01-01'), '2026-11-30T00:00:00Z'), // ورود جدید ولی انقضای نزدیک
  ]
  const sorted = sortFefo(lots)
  assert.equal(sorted[0].id, 'L-new-in')
  assert.equal(sorted[1].id, 'L-old-in')
})

test('sortFefo — لات بی‌انقضا همیشه در انتها؛ هم‌انقضا با createdAt قدیمی‌تر اول', () => {
  const lots = [
    mkLot('L-noexp', 'LOT-C', 10, null, '2026-06-01T00:00:00Z'),
    mkLot('L-tie-b', 'LOT-B', 10, D('2027-02-01'), '2026-11-01T00:00:00Z'),
    mkLot('L-tie-a', 'LOT-A', 10, D('2027-02-01'), '2026-10-01T00:00:00Z'),
  ]
  const sorted = sortFefo(lots)
  assert.deepEqual(sorted.map(l => l.id), ['L-tie-a', 'L-tie-b', 'L-noexp'])
})

test('sortFefo — ورودی جهش نمی‌کند (خالص)', () => {
  const lots = [
    mkLot('L-1', 'A', 5, D('2027-05-01'), '2026-01-01T00:00:00Z'),
    mkLot('L-2', 'B', 5, D('2027-01-01'), '2026-01-01T00:00:00Z'),
  ]
  sortFefo(lots)
  assert.equal(lots[0].id, 'L-1')
})

// ─── ۲) allocateFefo — تخصیص ───

test('allocateFefo — تک‌لات کافی: کل مقدار از همان لات', () => {
  const lots = [mkLot('L1', 'LOT-A', 100, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = allocateFefo(lots, 40, NOW)
  assert.equal(r.allocations.length, 1)
  assert.equal(r.allocations[0].lot.id, 'L1')
  assert.equal(r.allocations[0].takeQtyBase, 40)
  assert.equal(r.shortfallBase, 0)
  assert.equal(r.expiredRemainingBase, 0)
})

test('allocateFefo — تقسیم روی سه لات به ترتیب FEFO', () => {
  const lots = [
    mkLot('L-far', 'FAR', 10, D('2027-08-01'), '2026-11-01T00:00:00Z'),
    mkLot('L-mid', 'MID', 10, D('2027-03-01'), '2026-11-02T00:00:00Z'),
    mkLot('L-near', 'NEAR', 8, D('2027-01-01'), '2026-11-03T00:00:00Z'),
  ]
  const r = allocateFefo(lots, 25, NOW)
  assert.deepEqual(r.allocations.map(a => [a.lot.id, a.takeQtyBase]), [['L-near', 8], ['L-mid', 10], ['L-far', 7]])
  assert.equal(r.shortfallBase, 0)
})

test('allocateFefo — کمبود: shortfallBase گزارش می‌شود', () => {
  const lots = [mkLot('L1', 'A', 30, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = allocateFefo(lots, 45, NOW)
  assert.equal(r.allocations[0].takeQtyBase, 30)
  assert.equal(r.shortfallBase, 15)
})

test('allocateFefo — لات‌های با موجودی صفر کاندید نیستند؛ qty صفر خروجی خالی', () => {
  const lots = [mkLot('L0', 'A', 0, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = allocateFefo(lots, 5, NOW)
  assert.equal(r.allocations.length, 0)
  assert.equal(r.shortfallBase, 5)
  const r0 = allocateFefo(lots, 0, NOW)
  assert.equal(r0.allocations.length, 0)
  assert.equal(r0.shortfallBase, 0)
})

// ─── ۳) سیاست لات منقضی ───

test('allocateFefo — پیش‌فرض فروش: لات منقضی هم برداشته می‌شود (رفتار تاریخی)', () => {
  const lots = [
    mkLot('L-exp', 'EXP', 10, D('2026-11-01'), '2026-10-01T00:00:00Z'), // منقضی قبل از NOW
    mkLot('L-ok', 'OK', 10, D('2027-01-01'), '2026-11-01T00:00:00Z'),
  ]
  const r = allocateFefo(lots, 15, NOW)
  assert.deepEqual(r.allocations.map(a => a.lot.id), ['L-exp', 'L-ok'])
  assert.equal(r.expiredRemainingBase, 0) // لات منقضی مصرف شد
})

test('allocateFefo — excludeExpired (انتقال): لات منقضی کاندید نیست و شمارش می‌شود', () => {
  const lots = [
    mkLot('L-exp', 'EXP', 10, D('2026-11-01'), '2026-10-01T00:00:00Z'),
    mkLot('L-ok', 'OK', 6, D('2027-01-01'), '2026-11-01T00:00:00Z'),
  ]
  const r = allocateFefo(lots, 8, NOW, { excludeExpired: true })
  assert.deepEqual(r.allocations.map(a => a.lot.id), ['L-ok'])
  assert.equal(r.allocations[0].takeQtyBase, 6)
  assert.equal(r.shortfallBase, 2)
  assert.equal(r.expiredRemainingBase, 10)
})

test('allocateFefo — مرز لحظه انقضا: expiresAt == now هنوز سالم است (>=)', () => {
  const lots = [mkLot('L-edge', 'E', 5, NOW, '2026-11-01T00:00:00Z')]
  const r = allocateFefo(lots, 5, NOW, { excludeExpired: true })
  assert.equal(r.shortfallBase, 0)
  assert.equal(r.allocations[0].takeQtyBase, 5)
})

// ─── ۴) delegate — splitFefo انبار با allocateFefo یکسان است ───

test('splitFefo موتور انبار = allocateFefo با excludeExpired:true', () => {
  const lots = [
    mkLot('L-exp', 'EXP', 10, D('2026-11-01'), '2026-10-01T00:00:00Z'),
    mkLot('L-b', 'B', 6, D('2027-02-01'), '2026-11-01T00:00:00Z'),
    mkLot('L-a', 'A', 6, D('2027-02-01'), '2026-10-01T00:00:00Z'),
  ]
  const a = splitFefo(lots, 20, NOW)
  const b = allocateFefo(lots, 20, NOW, { excludeExpired: true })
  assert.deepEqual(a, b)
  assert.equal(a.expiredRemainingBase, 10)
  assert.equal(a.shortfallBase, 8)
})

// ─── ۵) هشدار انقضا — آستانه‌ها و خلاصه ───

test('daysUntilExpiry — روز کامل، مرز منفی و بدون تاریخ', () => {
  assert.equal(daysUntilExpiry(D('2026-12-11T10:00:00Z'), NOW), 10)
  assert.equal(daysUntilExpiry(D('2026-12-01T09:59:00Z'), NOW), -1) // کمتر از یک روز مانده → منفی (منقضی)
  assert.equal(daysUntilExpiry(null, NOW), null)
})

test('expiryUrgency — طبقه‌بندی NONE/EXPIRED/CRITICAL/WARNING/OK', () => {
  assert.equal(expiryUrgency(null, NOW), 'NONE')
  assert.equal(expiryUrgency(D('2026-11-30T00:00:00Z'), NOW), 'EXPIRED')
  assert.equal(expiryUrgency(D('2026-12-05T00:00:00Z'), NOW), 'CRITICAL') // ۴ روز
  assert.equal(expiryUrgency(D('2026-12-25T00:00:00Z'), NOW), 'WARNING') // ۲۴ روز
  assert.equal(expiryUrgency(D('2027-03-01T00:00:00Z'), NOW), 'OK') // ۹۰ روز
  assert.equal(EXPIRY_CRITICAL_DAYS, 7)
  assert.equal(EXPIRY_WARNING_DAYS, 30)
})

test('summarizeByUrgency — شمارش لات‌ها و مقدار بر حسب شدت؛ لات صفر نادیده', () => {
  const lots = [
    mkLot('L1', 'A', 10, D('2026-11-15T00:00:00Z'), '2026-10-01T00:00:00Z'), // EXPIRED
    mkLot('L2', 'B', 5, D('2026-12-05T00:00:00Z'), '2026-10-01T00:00:00Z'), // CRITICAL
    mkLot('L3', 'C', 7, D('2026-12-20T00:00:00Z'), '2026-10-01T00:00:00Z'), // WARNING
    mkLot('L4', 'D', 9, D('2027-06-01T00:00:00Z'), '2026-10-01T00:00:00Z'), // OK
    mkLot('L5', 'E', 4, null, '2026-10-01T00:00:00Z'), // NONE
    mkLot('L6', 'F', 0, D('2026-11-15T00:00:00Z'), '2026-10-01T00:00:00Z'), // موجودی صفر — نادیده
  ]
  const s = summarizeByUrgency(lots, NOW)
  assert.equal(s.EXPIRED.qtyBase, 10)
  assert.equal(s.CRITICAL.qtyBase, 5)
  assert.equal(s.WARNING.qtyBase, 7)
  assert.equal(s.OK.qtyBase, 9)
  assert.equal(s.NONE.qtyBase, 4)
  assert.equal(s.EXPIRED.lots, 1)
  assert.equal(MS_PER_DAY, 86_400_000)
})

// ─── ۶) قرارداد schema — فیلدهای موجود (بدون migration جدید برای این فاز) ───

test('schema — InventoryLot.expiresAt با ایندکس + Product.reorderPointBase موجودند', () => {
  const schema = readSrc('prisma/schema.prisma')
  assert.ok(/model InventoryLot \{[\s\S]*?expiresAt\s+DateTime\?/.test(schema), 'InventoryLot.expiresAt باید موجود باشد')
  assert.ok(/@@index\(\[expiresAt\]\)/.test(schema), 'ایندکس expiresAt باید موجود باشد')
  assert.ok(/reorderPointBase Int\s+@default\(20\)/.test(schema), 'Product.reorderPointBase باید موجود باشد')
})

test('schema — inventory.ts از ماژول خالص fefo.ts استفاده می‌کند (تک‌منبع حقیقت)', () => {
  const inv = readSrc('src/lib/inventory.ts')
  assert.ok(inv.includes("from '@/lib/fefo'"), 'import ماژول fefo')
  assert.ok(inv.includes('allocateFefo(lots, it.qtyBase, new Date())'), 'خروج فروش با تابع خالص FEFO')
  assert.ok(inv.includes('allocateFefo(lots, qtyBase, now, { excludeExpired: true })'), 'splitFefo با سیاست excludeExpired')
})
