// تست یکپارچه سهام‌داری شرکا — سطح کتابخانه (بدون HTTP) — فاز سهام‌داری
// سناریوی کارفرما: یک صاحب کار با دو شریک سهام‌دار ۵۰/۵۰
//  ۱) ثبت دو سهام‌دار ۵۰٪ — باقیماندهٔ صاحب کار صفر
//  ۲) سهام‌دار سوم → SUM_EXCEEDS؛ تکراری → SHARE_EXISTS؛ bp نامعتبر → BAD_SHARE_BP
//  ۳) ویرایش سهم با exclude درست — افزایش بالای سقف رد، کاهش مجاز
//  ۴) گزارش سهم از فروش/سود — سفارش واقعی DELIVERED/COMPLETED → سهم هر سهام‌دار round(فروش×۵۰٪)
//     + باقیماندهٔ دقیق صاحب کار + سود D3 همان گزارش شریک
//  ۵) حذف سهم → باقیمانده برمی‌گردد
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const {
  createPartnerShare, updatePartnerShare, deletePartnerShare, listPartnerShares, buildPartnerShareReport,
} = await import('../../src/lib/partner-shares.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

let ownerId = ''
let sh1Id = ''
let sh2Id = ''
let partnerId = ''
let productId = ''
let customerId = ''
let orderId = ''
let share1Id = ''
let share2Id = ''

before(async () => {
  // صاحب کار + دو سهام‌دار
  const owner = await db.user.create({ data: { phone: `0925${SFX.slice(-7).padStart(7, '0')}`, name: 'صاحب کار سهام', passwordHash: 'test', phoneVerified: true } })
  const sh1 = await db.user.create({ data: { phone: `0926${SFX.slice(-7).padStart(7, '0')}`, name: 'سهام‌دار یک', passwordHash: 'test', phoneVerified: true } })
  const sh2 = await db.user.create({ data: { phone: `0927${SFX.slice(-7).padStart(7, '0')}`, name: 'سهام‌دار دو', passwordHash: 'test', phoneVerified: true } })
  ownerId = owner.id
  sh1Id = sh1.id
  sh2Id = sh2.id

  const partner = await db.partner.create({ data: { userId: ownerId, businessName: 'بازرگانی سهام‌دار تست' } })
  partnerId = partner.id

  const prod = await db.product.create({ data: { sku: `PS-${SFX}`, name: 'کالای سهام‌دار', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: partner.id } })
  productId = prod.id
  const unit = await db.productUnit.create({ data: { productId: prod.id, name: 'عدد', factor: 1, isBase: true } })
  await db.priceRule.create({ data: { productId: prod.id, unitId: unit.id, scope: 'DEFAULT', priceRls: 1_000_000, minQtyBase: 1, isActive: true } })

  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-PS-${SFX}`, name: 'انبار سهام', isDefault: true } })
  await db.$transaction(tx => receiveStock(tx, { productId: prod.id, warehouseId: wh!.id, qtyBase: 10, lotNo: `LOT-PS-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: owner.id }))

  const customer = await db.customer.create({
    data: { code: `CUS-PS${SFX}`, shopName: 'فروشگاه سهام تست', phone: `063${SFX}1`, salesRepId: ownerId, createdById: ownerId },
  })
  customerId = customer.id
})

after(async () => {
  if (orderId) await db.order.delete({ where: { id: orderId } }).catch(() => undefined)
  await db.product.delete({ where: { id: productId } }).catch(() => undefined)
  await db.partner.delete({ where: { id: partnerId } }).catch(() => undefined)
  for (const id of [ownerId, sh1Id, sh2Id]) {
    await db.user.delete({ where: { id } }).catch(() => undefined)
  }
  await db.customer.delete({ where: { id: customerId } }).catch(() => undefined)
  await db.$disconnect()
})

test('۱) دو سهام‌دار ۵۰٪ — باقیماندهٔ صاحب کار صفر', async () => {
  const s1 = await db.$transaction(tx => createPartnerShare(tx, partnerId, { userId: sh1Id, shareBp: 5000, note: 'شریک سهام‌دار اول' }))
  const s2 = await db.$transaction(tx => createPartnerShare(tx, partnerId, { userId: sh2Id, shareBp: 5000 }))
  share1Id = s1.id
  share2Id = s2.id
  assert.equal(s1.percent, 50)

  const list = await listPartnerShares(db, partnerId)
  assert.equal(list.shares.length, 2)
  assert.equal(list.allocatedBp, 10000)
  assert.equal(list.remainingBp, 0)
})

test('۲) گاردها — سوم SUM_EXCEEDS، تکراری SHARE_EXISTS، bp نامعتبر BAD_SHARE_BP، شریک ناموجود ۴۰۴', async () => {
  // سهم سوم روی شریک پر (۱۰۰٪)
  await assert.rejects(
    () => db.$transaction(tx => createPartnerShare(tx, partnerId, { userId: ownerId, shareBp: 1000 })),
    (e: { code?: string }) => e.code === 'SUM_EXCEEDS',
  )
  // کاربر تکراری
  await assert.rejects(
    () => db.$transaction(tx => createPartnerShare(tx, partnerId, { userId: sh1Id, shareBp: 1000 })),
    (e: { code?: string }) => e.code === 'SHARE_EXISTS',
  )
  // bp نامعتبر (اعشاری/صفر)
  await assert.rejects(
    () => db.$transaction(tx => createPartnerShare(tx, partnerId, { userId: ownerId, shareBp: 50.5 })),
    (e: { code?: string }) => e.code === 'BAD_SHARE_BP',
  )
  // شریک ناموجود
  await assert.rejects(
    () => db.$transaction(tx => createPartnerShare(tx, 'no-such-partner', { userId: sh1Id, shareBp: 1000 })),
    (e: { code?: string }) => e.code === 'PARTNER_NOT_FOUND',
  )
})

test('۳) ویرایش با exclude — افزایش به ۶۰٪ رد (سایر ۵۰٪)؛ کاهش به ۳۰٪ مجاز', async () => {
  await assert.rejects(
    () => db.$transaction(tx => updatePartnerShare(tx, partnerId, share1Id, { shareBp: 6000 })),
    (e: { code?: string }) => e.code === 'SUM_EXCEEDS',
  )
  const down = await db.$transaction(tx => updatePartnerShare(tx, partnerId, share1Id, { shareBp: 3000 }))
  assert.equal(down.shareBp, 3000)
  const list = await listPartnerShares(db, partnerId)
  assert.equal(list.allocatedBp, 8000)
  assert.equal(list.remainingBp, 2000)
  // بازگرداندن به ۵۰٪ برای سناریوی گزارش
  const back = await db.$transaction(tx => updatePartnerShare(tx, partnerId, share1Id, { shareBp: 5000 }))
  assert.equal(back.shareBp, 5000)
})

test('۴) گزارش سهم — سفارش تحویل‌شدهٔ ۵M → هر سهام‌دار ۲.۵M و صاحب کار صفر؛ سود D3', async () => {
  // سفارش ۵ عدد × ۱M = ۵M — ثبت/تأیید/تسویه/تکمیل (پایهٔ فروش گزارش شریک: DELIVERED/COMPLETED)
  const unit = await db.productUnit.findFirstOrThrow({ where: { productId, isBase: true } })
  const res = await createOrder(
    { id: ownerId, permissions: ['orders.create'], roles: ['ADMIN'] },
    { customerId, payMethod: 'CASH', items: [{ productId, unitId: unit.id, qty: 5 }], notes: 'تست سهم ۴' },
  )
  orderId = res.order.id
  await transitionOrder({ id: ownerId, permissions: ['orders.create', 'orders.confirm'], roles: ['ADMIN'] }, orderId, 'confirm', { note: 'تأیید' })
  await transitionOrder({ id: ownerId, permissions: ['orders.confirm', 'finance.receipts'], roles: ['ADMIN'] }, orderId, 'markPaid', { note: 'تسویه' })
  await transitionOrder({ id: ownerId, permissions: ['orders.confirm'], roles: ['ADMIN'] }, orderId, 'complete', { note: 'تکمیل' })

  const from = new Date(Date.now() - 24 * 3600 * 1000)
  const to = new Date(Date.now() + 24 * 3600 * 1000)
  const report = await buildPartnerShareReport(db, { partnerId, from, to })

  assert.equal(report.partners.length, 1)
  const row = report.partners[0]
  assert.equal(row.businessName, 'بازرگانی سهام‌دار تست')
  assert.equal(row.salesTotalRls, 5_000_000, 'فروش بازه طبق قرارداد sales.totalRls گزارش شریک')
  assert.ok('grossEstimatedRls' in row, 'سود D3 در ردیف هست')

  assert.equal(row.shares.length, 2)
  for (const s of row.shares) {
    assert.equal(s.salesShareRls, 2_500_000, 'سهم ۵۰٪ فروش')
    assert.equal(s.profitShareRls, row.grossEstimatedRls / 2, 'سهم ۵۰٪ سود تخمینی')
  }
  assert.equal(row.allocatedSalesRls, 5_000_000)
  assert.equal(row.unallocated.salesRls, 0, 'باقیماندهٔ صاحب کار صفر')
  assert.equal(row.unallocated.percent, 0)
  // جمع‌سنجی حفظ کل — هیچ ریالی گم نمی‌شود
  const sumShares = row.shares.reduce((acc, s) => acc + s.salesShareRls, 0)
  assert.equal(sumShares + row.unallocated.salesRls, row.salesTotalRls)
})

test('۵) حذف سهم → باقیمانده به صاحب کار برمی‌گردد', async () => {
  await db.$transaction(tx => deletePartnerShare(tx, partnerId, share2Id))
  const list = await listPartnerShares(db, partnerId)
  assert.equal(list.shares.length, 1)
  assert.equal(list.allocatedBp, 5000)
  assert.equal(list.remainingBp, 5000)

  // حذف سهم ناموجود → SHARE_NOT_FOUND
  await assert.rejects(
    () => db.$transaction(tx => deletePartnerShare(tx, partnerId, 'no-such-share')),
    (e: { code?: string }) => e.code === 'SHARE_NOT_FOUND',
  )
})
