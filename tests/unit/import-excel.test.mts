// تست واحد ورود داده (Excel) — منطق خالص import-excel.ts بدون دیتابیس
// قفل قراردادهای فاز ۱ پرامپت کارفرما:
//  • ارقام فارسی/عربی و جداکنندهٔ هزار در ستون‌های عددی پذیرفته می‌شود
//  • تکرار داخل فایل خطاست (SKU تکراری، موبایل تکراری) با الگوی پیام «ردیف N: …»
//  • ردیف‌های خطادار هرگز به فهرست ردیف‌های معتبر راه نمی‌یابند
//  • ستون‌های قالب (فارسی) و نام‌های انگلیسی جایگزین به یک فیلد نگاشت می‌شوند
import { test } from 'node:test'
import assert from 'node:assert/strict'

const {
  toLatinDigits, parseIntCell, normalizeHeader, stringCell, normalizeCell,
  validateRows, templateSheets, entityColumns, isImportEntity,
} = await import('../../src/lib/import-excel.ts')

// ─── ارقام و اعداد ───

test('toLatinDigits — ارقام فارسی و عربی به لاتین', () => {
  assert.equal(toLatinDigits('۱۲۳'), '123')
  assert.equal(toLatinDigits('٠٤٥'), '045')
  assert.equal(toLatinDigits('a1۲b'), 'a12b')
})

test('parseIntCell — ارقام فارسی با جداکنندهٔ هزار، عدد خام، رد اعشار/منفی/متن/خالی', () => {
  assert.deepEqual(parseIntCell('۱۲٬۵۰۰', 'تعداد'), { ok: true, value: 12500 })
  assert.deepEqual(parseIntCell('1,250 000', 'مبلغ'), { ok: true, value: 1250000 })
  assert.deepEqual(parseIntCell(48500, 'مبلغ'), { ok: true, value: 48500 })
  assert.equal(parseIntCell('12.5', 'مبلغ').ok, false, 'اعشار رد می‌شود')
  assert.equal(parseIntCell('-5', 'تعداد').ok, false, 'منفی رد می‌شود')
  assert.equal(parseIntCell('abc', 'تعداد').ok, false, 'متن رد می‌شود')
  assert.equal(parseIntCell('', 'تعداد').ok, false, 'خالی رد می‌شود')
  const err = parseIntCell('x', 'قیمت خرید (ریال)')
  assert.ok(!err.ok && err.error.includes('قیمت خرید'), 'پیام خطا شامل برچسب ستون است')
})

// ─── نرمال‌سازی سرستون و سلول ───

test('normalizeHeader — نویسهٔ نامرئی (ZWNJ)، فاصلهٔ اضافی و بزرگ/کوچکی', () => {
  assert.equal(normalizeHeader('کد کالا (SKU)'), 'کد کالا (sku)')
  assert.equal(normalizeHeader('نام‌کالا'), normalizeHeader('نامکالا'), 'ZWNJ در مقایسهٔ سرستون حذف می‌شود')
  assert.equal(normalizeHeader('  SHOP   Name '), 'shop name')
})

test('stringCell/normalizeCell — هایپرلینک، richText و فرمول اکسل', () => {
  assert.equal(stringCell({ text: 'روغن ۱', hyperlink: 'http://x' }), 'روغن ۱')
  assert.equal(stringCell({ richText: [{ text: 'قند ' }, { text: 'شکر' }] }), 'قند شکر')
  assert.equal(stringCell({ result: 42, formula: 'A1*2' }), '42')
  assert.equal(normalizeCell(125000), 125000)
  assert.equal(normalizeCell('  متن‌متن  '), 'متن‌متن', 'نیم‌فاصلهٔ دادهٔ واقعی حفظ می‌شود')
  assert.equal(normalizeCell(null), null)
})

// ─── اعتبارسنجی ردیف‌ها ───

test('محصولات — ردیف معتبر کامل؛ الزامی‌ها خطا می‌دهند', () => {
  const res = validateRows('products', [
    { name: 'روغن سرخ‌کردنی', sku: 'OIL-1', purchasePriceRls: '۱٬۸۵۰٬۰۰۰', salePriceRls: '2,200,000', category: 'روغن', barcode: '62601' },
    { sku: 'OIL-2' }, // بدون نام
    { name: 'بی‌کد' }, // بدون SKU
  ])
  assert.equal(res.totalRows, 3)
  assert.equal(res.rows.length, 1)
  assert.equal(res.errors.length, 2)
  assert.equal(res.rows[0].products!.purchasePriceRls, 1850000)
  assert.equal(res.rows[0].products!.salePriceRls, 2200000)
  assert.ok(res.errors.some(e => e.field === 'name'))
  assert.ok(res.errors.some(e => e.field === 'sku'))
})

test('محصولات — SKU تکراری داخل فایل خطاست و ردیف دوم وارد نمی‌شود', () => {
  const res = validateRows('products', [
    { name: 'الف', sku: 'DUP-1' },
    { name: 'ب', sku: 'dup-1' }, // همان کد با بزرگ/کوچکی متفاوت
  ])
  assert.equal(res.rows.length, 1, 'فقط ردیف اول معتبر می‌ماند')
  assert.ok(res.errors[0].message.includes('تکراری'))
  assert.equal(res.errors[0].row, 3, 'شمارهٔ ردیف با احتساب سرستون است')
})

test('مشتریان — الگوی دقیق پیام موبایل تکراری پرامپت کارفرما', () => {
  const res = validateRows('customers', [
    { shopName: 'سوپرمارکت نور', phone: '09121234567' },
    { shopName: 'فروشگاه مهر', phone: '۰۹۱۲۱۲۳۴۵۶۷' }, // همان شماره با ارقام فارسی
  ])
  assert.equal(res.rows.length, 1)
  assert.ok(res.errors[0].message.includes('ردیف 3'))
  assert.ok(res.errors[0].message.includes('شماره موبایل تکراری است'))
})

test('مشتریان — موبایل کوتاه رد می‌شود؛ کد اقتصادی اختیاری خالی null', () => {
  const res = validateRows('customers', [
    { shopName: 'الف', phone: '123' },
    { shopName: 'ب', phone: '09123456789', taxId: '' },
  ])
  assert.equal(res.rows.length, 1)
  assert.equal(res.errors[0].field, 'phone')
  assert.equal(res.rows[0].customers!.taxId, null)
})

test('موجودی اولیه — تعداد باید صحیح مثبت؛ SKU الزامی؛ بهای اختیاری', () => {
  const res = validateRows('inventory', [
    { sku: 'OIL-1', qty: '۱۲۰' },
    { sku: 'OIL-1', qty: '0' }, // صفر رد می‌شود
    { sku: 'OIL-1', qty: '2.5' }, // اعشار رد می‌شود
    { qty: '10' }, // بدون SKU
    { sku: 'OIL-2', qty: '5', costRls: '۱٬۸۵۰٬۰۰۰' },
  ])
  assert.equal(res.rows.length, 2)
  assert.equal(res.rows[1].inventory!.costRls, 1850000)
  assert.equal(res.errors.filter(e => e.field === 'qty').length, 2)
  assert.ok(res.errors.some(e => e.field === 'sku'))
})

// ─── قالب و موجودیت‌ها ───

test('isImportEntity و ستون‌های هر موجودیت با الگوی پرامپت کارفرما', () => {
  assert.equal(isImportEntity('products'), true)
  assert.equal(isImportEntity('nope'), false)
  const pFields = entityColumns('products').map(c => c.field)
  assert.deepEqual(pFields, ['name', 'sku', 'purchasePriceRls', 'salePriceRls', 'category', 'barcode'])
  const cFields = entityColumns('customers').map(c => c.field)
  assert.deepEqual(cFields, ['shopName', 'ownerName', 'phone', 'taxId'])
  const iFields = entityColumns('inventory').map(c => c.field)
  assert.deepEqual(iFields, ['sku', 'qty', 'lotNo', 'costRls', 'warehouseCode'])
})

test('templateSheets — سرستون فارسی + ردیف نمونه + راهنمای الزامی/اختیاری', () => {
  const tpl = templateSheets('customers')
  assert.equal(tpl.name, 'قالب')
  assert.deepEqual(tpl.header, ['نام مغازه', 'نام مالک', 'شماره موبایل', 'کد اقتصادی'])
  assert.equal(tpl.samples.length, 1)
  assert.equal(tpl.guide.length, 4)
  assert.ok(tpl.guide[0][1] === 'الزامی', 'نام مغازه الزامی است')
  assert.ok(tpl.guide[3][1] === 'اختیاری', 'کد اقتصادی اختیاری است')
})
