// تست یکپارچه شماره‌گذاری ماهانهٔ فاکتور + مدل InvoiceDeliveryLog — فاز ۲ بخش A
// ۷ سناریو روی PostgreSQL واقعی:
//  ۱) nextMonthlyNumber توالی یکتا در یک ماه با خروجی MK-YYMM-NNNN
//  ۲) مرز ماه — شمارندهٔ مستقل برای هر ماه میلادی
//  ۳) هم‌زمانی — تراکنش‌های موازی شمارهٔ تکراری نمی‌گیرند (UPSERT اتمیک)
//  ۴) جداسازی از شمارندهٔ روزانهٔ nextNumber (کلیدهای Setting مستقل)
//  ۵) ثبت InvoiceDeliveryLog با همهٔ فیلدها + خواندن مرتب‌شده بر اساس createdAt
//  ۶) حذف کاسکادی لاگ‌ها با حذف فاکتور
//  ۷) nullable بودن error/chatId/sentById + وجود ایندکس ترکیبی [invoiceId, createdAt]
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { nextMonthlyNumber, nextNumber, monthKeyOf } = await import('../../src/lib/numbering.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

/** استخراج شمارنده از شمارهٔ سه‌تکه PREFIX-YYMM-NNNN */
function seqOf(no: string): number {
  return Number(no.split('-')[2])
}

function mkPrefix(tag: string): string {
  return `MK${SFX}${tag}`
}

async function cleanupCounters() {
  await db.setting.deleteMany({
    where: {
      OR: [
        { key: { startsWith: `seq:MK${SFX}` } },
        { key: { startsWith: `seq:INV${SFX}` } },
      ],
    },
  })
}

let createdInvoiceIds: string[] = []

async function testInvoice(tag: string) {
  const inv = await db.invoice.create({
    data: { invoiceNo: `T${SFX}-${tag}`, customerId: `cust-${SFX}`, totalRls: 150000 },
  })
  createdInvoiceIds.push(inv.id)
  return inv
}

before(async () => {
  await cleanupCounters()
})

after(async () => {
  // فاکتورها حذف شوند — لاگ‌ها با کاسکاد همراهشان حذف می‌شوند (خودش سناریوی تست ۶ است)
  for (const id of createdInvoiceIds) {
    await db.invoice.deleteMany({ where: { id } })
  }
  await cleanupCounters()
})

test('شماره‌گذاری ماهانه — توالی یکتا با خروجی MK-YYMM-NNNN', async () => {
  const prefix = mkPrefix('P1')
  const no1 = await nextMonthlyNumber(db, prefix)
  const no2 = await nextMonthlyNumber(db, prefix)
  const ym = monthKeyOf(new Date())
  const expectedPrefix = `${prefix}-${ym.slice(2, 4)}${ym.slice(4, 6)}-`
  assert.match(no1, new RegExp(`^${expectedPrefix}\\d{4}$`))
  assert.match(no2, new RegExp(`^${expectedPrefix}\\d{4}$`))
  assert.equal(seqOf(no2), seqOf(no1) + 1)
  assert.notEqual(no1, no2)
})

test('مرز ماه — شمارندهٔ هر ماه میلادی مستقل و از ۱ شروع می‌شود', async () => {
  const prefix = mkPrefix('P2')
  // آخر دسامبر ۲۰۲۶ و اول ژانویهٔ ۲۰۲۷ — دو ماه متفاوت با تاریخ ثابت (مستقل از زمان اجرا)
  const dec = await nextMonthlyNumber(db, prefix, new Date(2026, 11, 31, 23, 59, 59))
  const jan = await nextMonthlyNumber(db, prefix, new Date(2027, 0, 1, 0, 0, 1))
  assert.match(dec, new RegExp(`^${prefix}-2612-0001$`))
  assert.match(jan, new RegExp(`^${prefix}-2701-0001$`))
  // شمارندهٔ ماه قبلی با ماه جدید تداخل ندارد
  const dec2 = await nextMonthlyNumber(db, prefix, new Date(2026, 11, 31))
  assert.equal(seqOf(dec2), 2)
})

test('هم‌زمانی — تراکنش‌های موازی روی یک ماه شمارهٔ تکراری نمی‌گیرند', async () => {
  const prefix = mkPrefix('P3')
  const numbers = await Promise.all(
    Array.from({ length: 4 }, () =>
      db.$transaction((tx) => nextMonthlyNumber(tx, prefix)),
    ),
  )
  const seqs = numbers.map(seqOf).sort((a, b) => a - b)
  // چهار تراکنش موازی — دقیقاً ۱ تا ۴ بدون تکرار (UPSERT اتمیک روی ردیف شمارنده)
  assert.deepEqual(seqs, [1, 2, 3, 4])
})

test('جداسازی از شمارندهٔ روزانه — کلیدهای Setting مستقل‌اند', async () => {
  const prefix = `INV${SFX}`
  const dailyNo = await nextNumber(db, prefix)
  const monthlyNo = await nextMonthlyNumber(db, prefix)
  // روزانه: PREFIX-YYYYMMDD-NNNN — ماهانه: PREFIX-YYMM-NNNN
  assert.match(dailyNo, new RegExp(`^${prefix}-\\d{8}-0001$`))
  assert.match(monthlyNo, new RegExp(`^${prefix}-\\d{4}-0001$`))
  // دو ردیف شمارندهٔ جدا در Setting — روزانه YYYYMMDD و ماهانه YYYYMM
  const ym = monthKeyOf(new Date())
  const dailyKey = `seq:${prefix}:${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}`
  const monthlyKey = `seq:${prefix}:${ym}`
  assert.notEqual(dailyKey, monthlyKey)
  const rows = await db.setting.findMany({ where: { key: { in: [dailyKey, monthlyKey] } } })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((r) => r.value).sort(), ['1', '1'])
  // ماهانه روی ردیف روزانه اضافه نشد — هر دو دقیقاً ۱
  assert.equal(seqOf(monthlyNo), 1)
})

test('InvoiceDeliveryLog — ثبت SENT و FAILED با همهٔ فیلدها و خواندن مرتب‌شده', async () => {
  const inv = await testInvoice('L1')
  const base = Date.now()
  await db.invoiceDeliveryLog.create({
    data: {
      invoiceId: inv.id, channel: 'TELEGRAM', status: 'SENT', chatId: '982100000001',
      sentById: 'user-admin-1', createdAt: new Date(base - 2 * 3600_000),
    },
  })
  await db.invoiceDeliveryLog.create({
    data: {
      invoiceId: inv.id, channel: 'TELEGRAM', status: 'FAILED',
      error: 'chat not found', chatId: '982100000002', createdAt: new Date(base - 3600_000),
    },
  })
  await db.invoiceDeliveryLog.create({
    data: { invoiceId: inv.id, channel: 'PRINT', status: 'SENT', createdAt: new Date(base) },
  })
  const logs = await db.invoiceDeliveryLog.findMany({
    where: { invoiceId: inv.id },
    orderBy: { createdAt: 'desc' },
  })
  assert.equal(logs.length, 3)
  // جدیدترین اول — PRINT همین حالا
  assert.equal(logs[0].channel, 'PRINT')
  assert.equal(logs[0].status, 'SENT')
  // ردیف FAILED متن خطا و مقصد را نگه می‌دارد
  assert.equal(logs[1].status, 'FAILED')
  assert.equal(logs[1].error, 'chat not found')
  assert.equal(logs[1].chatId, '982100000002')
  assert.equal(logs[2].sentById, 'user-admin-1')
  // رابطهٔ معکوس از سمت فاکتور
  const fromInvoice = await db.invoice.findUnique({ where: { id: inv.id }, include: { logs: true } })
  assert.equal(fromInvoice?.logs.length, 3)
})

test('InvoiceDeliveryLog — حذف فاکتور، لاگ‌ها را کاسکادی حذف می‌کند', async () => {
  const inv = await testInvoice('L2')
  await db.invoiceDeliveryLog.createMany({
    data: [
      { invoiceId: inv.id, channel: 'TELEGRAM', status: 'SENT' },
      { invoiceId: inv.id, channel: 'PDF', status: 'FAILED', error: 'font missing' },
    ],
  })
  assert.equal(await db.invoiceDeliveryLog.count({ where: { invoiceId: inv.id } }), 2)
  await db.invoice.delete({ where: { id: inv.id } })
  assert.equal(await db.invoiceDeliveryLog.count({ where: { invoiceId: inv.id } }), 0)
  createdInvoiceIds = createdInvoiceIds.filter((id) => id !== inv.id)
})

test('InvoiceDeliveryLog — فیلدهای اختیاری null می‌مانند + ایندکس ترکیبی موجود است', async () => {
  const inv = await testInvoice('L3')
  const log = await db.invoiceDeliveryLog.create({
    data: { invoiceId: inv.id, channel: 'PRINT', status: 'SENT' },
  })
  const fromDb = await db.invoiceDeliveryLog.findUnique({ where: { id: log.id } })
  assert.equal(fromDb?.error, null)
  assert.equal(fromDb?.chatId, null)
  assert.equal(fromDb?.sentById, null)
  // ایندکس [invoiceId, createdAt] توسط migration additive ساخته شده است
  const indexes = await db.$queryRaw<Array<{ indexname: string }>>`
    SELECT indexname FROM pg_indexes WHERE tablename = 'InvoiceDeliveryLog'`
  assert.ok(indexes.some((i) => i.indexname === 'InvoiceDeliveryLog_invoiceId_createdAt_idx'))
})
