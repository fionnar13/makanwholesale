// تست واحد شماره‌گذاری ماهانه فاکتور — فاز ۲ بخش A — بدون دیتابیس
// ۵ تست: monthKeyOf، formatMonthlyNumber و nextMonthlyNumber (با tx شبیه‌سازی‌شده)
// سناریوهای اتمیک و مرز ماه روی دیتابیس واقعی در tests/integration/invoice-numbering.test.mts است
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { monthKeyOf, formatMonthlyNumber, nextMonthlyNumber } = await import('../../src/lib/numbering.ts')

test('monthKeyOf — قالب YYYYMM با padding صحیح ماه و سال', () => {
  // ماه تک‌رقمی → صفر پیش‌رو (نوامبر ۲۰۲۶)
  assert.equal(monthKeyOf(new Date(2026, 10, 5)), '202611')
  // دی ۲۰۲۷ — مرز سال
  assert.equal(monthKeyOf(new Date(2027, 0, 9)), '202701')
  // آخر سال میلادی
  assert.equal(monthKeyOf(new Date(2026, 11, 31)), '202612')
  // ماه دونقتی از قبل — بدون تغییر
  assert.equal(monthKeyOf(new Date(2026, 5, 15)), '202606')
})

test('formatMonthlyNumber — خروجی MK-YYMM-NNNN با شمارندهٔ چهاررقمی', () => {
  assert.equal(formatMonthlyNumber('MK', '202611', 1), 'MK-2611-0001')
  assert.equal(formatMonthlyNumber('MK', '202611', 42), 'MK-2611-0042')
  assert.equal(formatMonthlyNumber('MK', '202701', 1234), 'MK-2701-1234')
  // شمارندهٔ بالای ۹۹۹۹ — پنج‌رقمی می‌شود (بدون از دست رفتن رقم)
  assert.equal(formatMonthlyNumber('MK', '202612', 12345), 'MK-2612-12345')
})

test('nextMonthlyNumber — کلید ماهانهٔ seq:MK:YYYYMM و خروجی فرمت‌شده از مقدار RETURNING', async () => {
  // tx شبیه‌سازی‌شده — فقط $queryRaw لازم است؛ ورودی‌های SQL ثبت می‌شوند
  const captured: { values: unknown[] } = { values: [] }
  const fakeTx = {
    $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      captured.values = values
      return [{ value: 7 }]
    },
  }
  const no = await nextMonthlyNumber(fakeTx as never, 'MK', new Date(2026, 10, 26))
  // کلید شمارندهٔ ماهانه در پارامترهای SQL
  assert.deepEqual(captured.values, ['seq:MK:202611'])
  // خروجی با همان شمارهٔ برگشتی (۷) و ماه تاریخ صدور
  assert.equal(no, 'MK-2611-0007')
})

test('nextMonthlyNumber — مرز ماه: آذر و دی کلیدهای جدا و شمارندهٔ مستقل می‌سازند', async () => {
  const counters = new Map<string, number>()
  const dbTx = {
    $queryRaw: async (_strings: TemplateStringsArray, key: string) => {
      const next = (counters.get(key) ?? 0) + 1
      counters.set(key, next)
      return [{ value: next }]
    },
  }
  // آخر آذر ۱۴۰۵ میلادی = دسامبر ۲۰۲۶
  const azar = await nextMonthlyNumber(dbTx as never, 'MK', new Date(2026, 11, 31))
  // اول دی = ژانویهٔ ۲۰۲۷ — کلید ماه جدید
  const dey = await nextMonthlyNumber(dbTx as never, 'MK', new Date(2027, 0, 1))
  assert.equal(azar, 'MK-2612-0001')
  assert.equal(dey, 'MK-2701-0001')
  // هر ماه شمارندهٔ خودش — هر دو از ۱ شروع شده‌اند
  assert.equal(counters.size, 2)
  assert.equal(await nextMonthlyNumber(dbTx as never, 'MK', new Date(2026, 11, 31)), 'MK-2612-0002')
})

test('nextMonthlyNumber — fallback وقتی RETURNING خالی است شمارنده از ۱ شروع می‌شود', async () => {
  const emptyTx = { $queryRaw: async () => [] as Array<{ value: number }> }
  const no = await nextMonthlyNumber(emptyTx as never, 'INV', new Date(2026, 10, 1))
  assert.equal(no, 'INV-2611-0001')
})
