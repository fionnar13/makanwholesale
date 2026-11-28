// شماره‌گذاری اسناد — ORD-20261122-0001 / INV-... / RCP-... / PAY-... / RET-...
// داخل Transaction استفاده شود.
//
// نکتهٔ هم‌زمانی (Concurrency): تخصیص شماره با UPSERT اتمیک PostgreSQL انجام می‌شود
// (INSERT … ON CONFLICT DO UPDATE … RETURNING). دو تراکنش هم‌زمان روی ردیف شمارنده
// قفل می‌شوند و هر کدام عدد یکتای خود را می‌گیرند — بدون شمارهٔ تکراری و بدون خطای
// Unique constraint روی orderNo/invoiceNo/… در سفارش‌های هم‌زمان.
import { Prisma, PrismaClient } from '@prisma/client'

type Tx = Prisma.TransactionClient | PrismaClient

export async function nextNumber(tx: Tx, prefix: string): Promise<string> {
  const today = new Date()
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const key = `seq:${prefix}:${ymd}`

  // افزایش اتمیک شمارنده روزانه — مقدار برگشتی برای هر تراکنش یکتاست
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "Setting" ("key", "value", "updatedAt")
    VALUES (${key}, '1', NOW())
    ON CONFLICT ("key")
    DO UPDATE SET "value" = (CAST("Setting"."value" AS INTEGER) + 1)::TEXT, "updatedAt" = NOW()
    RETURNING CAST("value" AS INTEGER) AS "value"
  `
  const n = rows[0]?.value ?? 1
  return `${prefix}-${ymd}-${String(n).padStart(4, '0')}`
}

// ─── شماره‌گذاری ماهانه فاکتور — فاز ۲ بخش A ───
// الگوی خروجی: MK-YYMM-NNNN  (YY = دو رقم آخر سال میلادی، MM = ماه میلادی صدور)
// تاریخ شمسی جداگانه در صفحهٔ فاکتور نمایش داده می‌شود؛ این کلید فقط ماه میلادی است.

/** کلید ماه میلادی به قالب YYYYMM — مثلاً ۲۶ نوامبر ۲۰۲۶ → 202611 */
export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`
}

/** قالب نهایی شمارهٔ ماهانه: PREFIX-YYMM-NNNN — شمارنده همیشه چهاررقمی با صفر پیش‌رو */
export function formatMonthlyNumber(prefix: string, monthKey: string, seq: number): string {
  const yy = monthKey.slice(2, 4)
  const mm = monthKey.slice(4, 6)
  return `${prefix}-${yy}${mm}-${String(seq).padStart(4, '0')}`
}

/**
 * شمارهٔ ماهانهٔ بعدی — همان UPSERT اتمیک nextNumber با کلید ماهانه.
 * کلید شمارنده: seq:PREFIX:YYYYMM — با ورود ماه جدید، شمارنده از ۱ شروع می‌شود.
 * فاکتورهای قدیمی INV- روزانه دست‌نخورده می‌مانند؛ از این پس صدور با MK است.
 * پارامتر now برای تست (مرز ماه) است؛ در مسیر تولیدی مقدار پیش‌فرض دارد.
 */
export async function nextMonthlyNumber(tx: Tx, prefix: string, now: Date = new Date()): Promise<string> {
  const monthKey = monthKeyOf(now)
  const key = `seq:${prefix}:${monthKey}`

  // افزایش اتمیک شمارندهٔ ماه — دو تراکنش هم‌زمان روی ردیف شمارندهٔ همان ماه قفل می‌شوند
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "Setting" ("key", "value", "updatedAt")
    VALUES (${key}, '1', NOW())
    ON CONFLICT ("key")
    DO UPDATE SET "value" = (CAST("Setting"."value" AS INTEGER) + 1)::TEXT, "updatedAt" = NOW()
    RETURNING CAST("value" AS INTEGER) AS "value"
  `
  const n = rows[0]?.value ?? 1
  return formatMonthlyNumber(prefix, monthKey, n)
}
