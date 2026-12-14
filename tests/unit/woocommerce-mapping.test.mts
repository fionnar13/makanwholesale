// تست واحد توابع خالص ووکامرس — فاز یکپارچه‌سازی ووکامرس
//   ۱) buildBasicAuthHeader — HTTP Basic Auth استاندارد
//   ۲) normalizeSiteUrl — اجبار https، حذف اسلش انتهایی، رد مسیر اضافه
//   ۳) wooPriceToRls — تبدیل قیمت با ضریب، ورودی خراب = ۰
//   ۴) wooSkuOf — SKU موجود یا fallback با شناسه
//   ۵) mapWooOrderStatus / mapWooPayMethod
//   ۶) mapWooProductToLocal / mapWooCustomerToLocal / mapWooOrderItem
//   ۷) emptySyncStats
import { test } from 'node:test'
import assert from 'node:assert/strict'

const woo = await import('../../src/lib/integrations/woocommerce.ts')

test('buildBasicAuthHeader — base64(ck:cs) استاندارد', () => {
  const h = woo.buildBasicAuthHeader('ck_abc12345678901234567890', 'cs_xyz98765432109876543210')
  const expected = `Basic ${Buffer.from('ck_abc12345678901234567890:cs_xyz98765432109876543210').toString('base64')}`
  assert.equal(h, expected)
  // رمزگشایی برگشتی
  const decoded = Buffer.from(h.replace('Basic ', ''), 'base64').toString('utf8')
  assert.equal(decoded, 'ck_abc12345678901234567890:cs_xyz98765432109876543210')
})

test('normalizeSiteUrl — https الزامی، اسلش انتهایی حذف، مسیر اضافه رد', () => {
  const ok1 = woo.normalizeSiteUrl('https://shop.com/')
  assert.ok(ok1.ok && ok1.url === 'https://shop.com')
  const ok2 = woo.normalizeSiteUrl('  https://SHOP.com/  ')
  assert.ok(ok2.ok && ok2.url === 'https://shop.com')
  const bad1 = woo.normalizeSiteUrl('http://shop.com')
  assert.ok(!bad1.ok, 'http باید رد شود')
  const bad2 = woo.normalizeSiteUrl('ftp://shop.com')
  assert.ok(!bad2.ok)
  const bad3 = woo.normalizeSiteUrl('https://shop.com/wp')
  assert.ok(!bad3.ok, 'مسیر اضافه باید رد شود')
  const bad4 = woo.normalizeSiteUrl('not a url')
  assert.ok(!bad4.ok)
  const bad5 = woo.normalizeSiteUrl('')
  assert.ok(!bad5.ok)
})

test('wooPriceToRls — ضریب تبدیل و ورودی خراب', () => {
  assert.equal(woo.wooPriceToRls('1500', 1), 1500)      // ریال مستقیم
  assert.equal(woo.wooPriceToRls('1500', 10), 15000)    // تومان → ریال
  assert.equal(woo.wooPriceToRls(99.5, 10), 995)        // گرد شدن به عدد صحیح
  assert.equal(woo.wooPriceToRls('', 10), 0)            // خالی
  assert.equal(woo.wooPriceToRls('abc', 10), 0)         // خراب
  assert.equal(woo.wooPriceToRls(null, 10), 0)
  assert.equal(woo.wooPriceToRls('120', -5), 120) // ضریب نامعتبر (منفی) → مانند ۱ عمل می‌کند
  assert.equal(woo.wooPriceToRls('120', 0), 120)  // ضریب صفر → مانند ۱
})

test('wooSkuOf — SKU موجود یا WOO-{id}', () => {
  assert.equal(woo.wooSkuOf({ id: 42, sku: ' TOM-800 ' }), 'TOM-800')
  assert.equal(woo.wooSkuOf({ id: 42, sku: null }), 'WOO-42')
  assert.equal(woo.wooSkuOf({ id: 7 }), 'WOO-7')
})

test('mapWooOrderStatus — نقشهٔ وضعیت', () => {
  assert.equal(woo.mapWooOrderStatus('processing'), 'SUBMITTED')
  assert.equal(woo.mapWooOrderStatus('completed'), 'SUBMITTED')
  assert.equal(woo.mapWooOrderStatus('pending'), 'SUBMITTED')
  assert.equal(woo.mapWooOrderStatus('cancelled'), 'CANCELLED')
  assert.equal(woo.mapWooOrderStatus('refunded'), 'CANCELLED')
})

test('mapWooPayMethod — نقشهٔ روش پرداخت', () => {
  assert.equal(woo.mapWooPayMethod('cod'), 'CASH')
  assert.equal(woo.mapWooPayMethod('bacs'), 'TRANSFER')
  assert.equal(woo.mapWooPayMethod('cheque'), 'TRANSFER')
  assert.equal(woo.mapWooPayMethod('stripe'), 'CREDIT')
  assert.equal(woo.mapWooPayMethod(null), 'CREDIT')
})

test('mapWooProductToLocal — نام، SKU، تصویر، وضعیت انتشار', () => {
  const m = woo.mapWooProductToLocal({
    id: 11, sku: 'JUICE-1', name: ' آبمیوه طبیعی ', description: '<p>سالم و تازه</p>',
    status: 'publish', images: [{ src: 'https://shop.com/a.jpg' }],
  })
  assert.equal(m.sku, 'JUICE-1')
  assert.equal(m.name, 'آبمیوه طبیعی')
  assert.equal(m.description, 'سالم و تازه')
  assert.equal(m.imageUrl, 'https://shop.com/a.jpg')
  assert.equal(m.isActive, true)
  const draft = woo.mapWooProductToLocal({ id: 12, name: 'پیش‌نویس', status: 'draft' })
  assert.equal(draft.isActive, false)
  assert.equal(draft.sku, 'WOO-12')
})

test('mapWooCustomerToLocal — کد WOO-{id}، شرکت یا نام شخص، تلفن fallback', () => {
  const c1 = woo.mapWooCustomerToLocal({ id: 5, billing: { company: 'هایپر ستاره', phone: '09121112233', address_1: 'تهران' } })
  assert.equal(c1.code, 'WOO-5')
  assert.equal(c1.shopName, 'هایپر ستاره')
  assert.equal(c1.phone, '09121112233')
  const c2 = woo.mapWooCustomerToLocal({ id: 6, first_name: 'علی', last_name: 'رضایی', billing: {} })
  assert.equal(c2.shopName, 'علی رضایی')
  assert.equal(c2.ownerName, 'علی رضایی')
  assert.equal(c2.phone, '—')
  assert.equal(c2.businessType, 'OTHER')
})

test('mapWooOrderItem — قلم با محصول، و رد بدون محصول', () => {
  const ok = woo.mapWooOrderItem(
    { id: 9, sku: 'TOM-800', quantity: 3, price: '48000' },
    { product: { id: 'p1', baseUnitId: 'u1', baseUnitName: 'شیشه' }, multiplier: 10 },
  )
  assert.ok(ok.ok)
  if (ok.ok) {
    assert.equal(ok.item.qtyBase, 3)
    assert.equal(ok.item.unitPriceRls, 480000)
    assert.equal(ok.item.lineTotalRls, 1440000)
    assert.equal(ok.item.unitName, 'شیشه')
    assert.ok(ok.item.priceSnapshotJson.includes('woocommerce'))
  }
  const fail = woo.mapWooOrderItem({ sku: 'UNKNOWN-1', quantity: 1 }, { product: null, multiplier: 1 })
  assert.ok(!fail.ok)
  if (!fail.ok) assert.ok(fail.reason.includes('UNKNOWN-1'))
})

test('emptySyncStats — سه بخش صفر', () => {
  const s = woo.emptySyncStats()
  assert.equal(s.products.created, 0)
  assert.equal(s.customers.updated, 0)
  assert.equal(s.orders.skipped, 0)
})
