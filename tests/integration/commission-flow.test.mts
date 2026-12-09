// تست یکپارچه جریان پورسانت چندشریکی — سطح کتابخانه (بدون HTTP) — فاز پورسانت
// سناریوهای پرامپت کارفرما (بخش ۱۱):
//  ۱) سفارش دو شریک + کالای بی‌شریک → markPaid → یک ردیف per شریک با مبالغ درست (۵۰۰bp)
//  ۲) idempotency — complete دوباره → ردیف تکراری ساخته نمی‌شود
//  ۳) cancel از PAID → پورسانت‌های PENDING همان سفارش CANCELLED می‌شوند
//  ۴) recalculate — قانون جدید → فقط PENDING بازسازی؛ PAID دست‌نخورده
//  ۵) گزارش «چه کسی به چه کسی» — aggregateByVisitorPartner جمع per شریک/ویزیتور
//  ۶) تحریک مسیر راننده — accrual مستقیم روی سفارش COMPLETED (هم‌ارز completeDelivery)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const {
  accrueCommissionsForOrder, cancelCommissionsForOrder, recalculateCommissions,
  aggregateByVisitorPartner, COMMISSION_BASE_STATUSES,
} = await import('../../src/lib/commissions.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const PERM_VISITOR = { id: '', permissions: ['orders.create', 'commissions.view.own'] as string[], roles: ['VISITOR'] as string[] }
const PERM_ADMIN = { id: '', permissions: ['orders.create', 'orders.confirm', 'orders.cancel', 'finance.receipts', 'commissions.view.all', 'commissions.manage', 'commissions.pay'] as string[] }

let partnerAId = ''
let partnerBId = ''
let prodAId = ''
let prodBId = ''
let prodFreeId = ''
let customerId = ''
let ruleDefaultId = ''
let orderId1 = ''
let orderId2 = ''
const cleanupIds: Array<{ phone?: string; sku?: string }> = []

before(async () => {
  const admin = await db.user.upsert({
    where: { phone: '09120000000' },
    update: {},
    create: { phone: '09120000000', name: 'مدیر تست', passwordHash: 'test', phoneVerified: true },
  })
  PERM_ADMIN.id = admin.id

  // ویزیتور با نقش واقعی VISITOR در DB — pickRecipientRole از رکورد نقش می‌خواند
  const visitorRole = await db.role.upsert({ where: { name: 'VISITOR' }, update: {}, create: { name: 'VISITOR', label: 'ویزیتور تست', isSystem: true } })
  const visitor = await db.user.create({
    data: { phone: `0919${SFX.slice(-7).padStart(7, '0')}`, name: 'ویزیتور پورسانت', passwordHash: 'test', phoneVerified: true, roles: { create: { roleId: visitorRole.id } } },
  })
  PERM_VISITOR.id = visitor.id
  cleanupIds.push({ phone: visitor.phone! })

  // دو شریک (هر یک با User یکتا) + کالای هر شریک + یک کالای بی‌شریک
  const uA = await db.user.create({ data: { phone: `0921${SFX.slice(-7).padStart(7, '0')}`, name: 'شرکت الف', passwordHash: 'test', phoneVerified: true } })
  const uB = await db.user.create({ data: { phone: `0922${SFX.slice(-7).padStart(7, '0')}`, name: 'شرکت ب', passwordHash: 'test', phoneVerified: true } })
  cleanupIds.push({ phone: uA.phone! }, { phone: uB.phone! })
  const pA = await db.partner.create({ data: { userId: uA.id, businessName: 'شرکت الف تست' } })
  const pB = await db.partner.create({ data: { userId: uB.id, businessName: 'شرکت ب تست' } })
  partnerAId = pA.id
  partnerBId = pB.id

  const prodA = await db.product.create({ data: { sku: `CMA-${SFX}`, name: 'کالای الف', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: pA.id } })
  const prodB = await db.product.create({ data: { sku: `CMB-${SFX}`, name: 'کالای ب', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: pB.id } })
  const prodFree = await db.product.create({ data: { sku: `CMF-${SFX}`, name: 'کالای بی‌شریک', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true } })
  prodAId = prodA.id
  prodBId = prodB.id
  prodFreeId = prodFree.id

  const baseUnit = async (productId: string, name: string) => db.productUnit.create({ data: { productId, name, factor: 1, isBase: true } })
  const unitA = await baseUnit(prodA.id, 'عدد')
  const unitB = await baseUnit(prodB.id, 'عدد')
  const unitF = await baseUnit(prodFree.id, 'عدد')
  const mkPrice = (productId: string, unitId: string, priceRls: number) => db.priceRule.create({ data: { productId, unitId, scope: 'DEFAULT', priceRls, minQtyBase: 1, isActive: true } })
  await mkPrice(prodA.id, unitA.id, 1_000_000) // هر واحد پایه الف: ۱M
  await mkPrice(prodB.id, unitB.id, 500_000) // هر واحد پایه ب: ۰٫۵M
  await mkPrice(prodFree.id, unitF.id, 200_000)

  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-CM-${SFX}`, name: 'انبار پورسانت', isDefault: true } })
  for (const [pid, qty] of [[prodA.id, 30], [prodB.id, 30], [prodFree.id, 30]] as const) {
    await db.$transaction(tx => receiveStock(tx, { productId: pid, warehouseId: wh!.id, qtyBase: qty, lotNo: `LOT-CM-${SFX}-${pid.slice(-4)}` }, { refType: 'RECEIVE', refId: null, userId: admin.id }))
  }

  const customer = await db.customer.create({
    data: { code: `CUS-CM${SFX}`, shopName: 'فروشگاه پورسانت تست', phone: `062${SFX}1`, salesRepId: visitor.id, createdById: visitor.id },
  })
  customerId = customer.id

  // قانون پیش‌فرض ۵۰۰bp برای VISITOR
  const rule = await db.commissionRule.create({ data: { partnerId: null, role: 'VISITOR', rateBp: 500 } })
  ruleDefaultId = rule.id
})

after(async () => {
  for (const id of [orderId1, orderId2]) {
    if (id) await db.order.delete({ where: { id } }).catch(() => undefined)
  }
  await db.commissionRule.delete({ where: { id: ruleDefaultId } }).catch(() => undefined)
  await db.product.delete({ where: { id: prodAId } }).catch(() => undefined)
  await db.product.delete({ where: { id: prodBId } }).catch(() => undefined)
  await db.product.delete({ where: { id: prodFreeId } }).catch(() => undefined)
  await db.partner.delete({ where: { id: partnerAId } }).catch(() => undefined)
  await db.partner.delete({ where: { id: partnerBId } }).catch(() => undefined)
  for (const c of cleanupIds) if (c.phone) await db.user.delete({ where: { phone: c.phone } }).catch(() => undefined)
  await db.customer.delete({ where: { id: customerId } }).catch(() => undefined)
  await db.$disconnect()
})

test('۱) markPaid → یک پورسانت per شریک با مبالغ درست (۵۰۰bp) و نقش VISITOR', async () => {
  // سفارش: ۱۰ عدد الف (۱۰M) + ۴ عدد ب (۲M) + ۵ عدد بی‌شریک (۱M)
  const res = await createOrder(PERM_VISITOR, {
    customerId,
    payMethod: 'CASH',
    items: [
      { productId: prodAId, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: prodAId, isBase: true } })).id, qty: 10 },
      { productId: prodBId, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: prodBId, isBase: true } })).id, qty: 4 },
      { productId: prodFreeId, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: prodFreeId, isBase: true } })).id, qty: 5 },
    ],
    notes: 'تست پورسانت ۱',
  })
  orderId1 = res.order.id
  await transitionOrder(PERM_ADMIN, orderId1, 'confirm', { note: 'تأیید تست' })
  const paid = await transitionOrder(PERM_ADMIN, orderId1, 'markPaid', { note: 'تسویه تست' })
  assert.ok((COMMISSION_BASE_STATUSES as readonly string[]).includes(paid.status))

  const comms = await db.commission.findMany({ where: { orderId: orderId1 } })
  assert.equal(comms.length, 3, 'سه شریک → سه ردیف')
  const byPartner = new Map(comms.map(c => [c.partnerId ?? 'null', c]))
  assert.equal(byPartner.get(partnerAId)?.baseAmountRls, 10_000_000)
  assert.equal(byPartner.get(partnerAId)?.amountRls, 500_000)
  assert.equal(byPartner.get(partnerBId)?.baseAmountRls, 2_000_000)
  assert.equal(byPartner.get(partnerBId)?.amountRls, 100_000)
  assert.equal(byPartner.get('null')?.baseAmountRls, 1_000_000)
  assert.equal(byPartner.get('null')?.amountRls, 50_000)
  for (const c of comms) {
    assert.equal(c.rateBp, 500)
    assert.equal(c.role, 'VISITOR')
    assert.equal(c.visitorId, PERM_VISITOR.id)
    assert.equal(c.status, 'PENDING')
  }
})

test('۲) idempotency — تحریک دوباره (complete از PAID) ردیف تکراری نمی‌سازد', async () => {
  // complete از وضعیت PAID مجاز است (TRANSITIONS) — تحریک دوباره پورسانت باید idempotent باشد
  const done = await transitionOrder(PERM_ADMIN, orderId1, 'complete', { note: 'بستن تست' })
  assert.equal(done.status, 'COMPLETED')
  const comms = await db.commission.findMany({ where: { orderId: orderId1 } })
  assert.equal(comms.length, 3, 'همچنان سه ردیف')
})

test('۳) cancel از وضعیت پرداخت → پورسانت‌های PENDING همان سفارش CANCELLED', async () => {
  // سفارش با ویزیتور ساخته می‌شود تا گیرندهٔ پورسانت، VISITORِ دارای قانون باشد
  const res = await createOrder(PERM_VISITOR, {
    customerId,
    payMethod: 'CASH',
    items: [{ productId: prodAId, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: prodAId, isBase: true } })).id, qty: 2 }],
    notes: 'تست پورسانت ۳',
  })
  orderId2 = res.order.id
  await transitionOrder(PERM_ADMIN, orderId2, 'confirm', { note: 'تأیید تست' })
  await transitionOrder(PERM_ADMIN, orderId2, 'markPaid', { note: 'پرداخت تست' })
  const before = await db.commission.count({ where: { orderId: orderId2, status: 'PENDING' } })
  assert.equal(before, 1)
  await transitionOrder(PERM_ADMIN, orderId2, 'cancel', { note: 'لغو از پرداخته' })
  const cancelled = await db.commission.findFirst({ where: { orderId: orderId2 } })
  assert.equal(cancelled?.status, 'CANCELLED')
  assert.equal(cancelled?.notes, 'CANCELLED_WITH_ORDER')
})

test('۴) recalculate — قانون جدید فقط PENDING را بازمیسازد و PAID دست‌نخورده می‌ماند', async () => {
  // یک پورسانت سفارش ۱ را PAID می‌کنیم
  const target = await db.commission.findFirstOrThrow({ where: { orderId: orderId1, partnerId: partnerAId } })
  await db.commission.update({ where: { id: target.id }, data: { status: 'PAID', paidAt: new Date(), paidById: PERM_ADMIN.id } })
  // قانون پیش‌فرض را به ۷۰۰bp تغییر می‌دهیم
  await db.commissionRule.update({ where: { id: ruleDefaultId }, data: { rateBp: 700 } })
  const res = await recalculateCommissions(db, new Date(Date.now() - 3600_000), new Date())
  assert.ok(res.orders >= 1)
  const after = await db.commission.findFirstOrThrow({ where: { orderId: orderId1, partnerId: partnerAId } })
  assert.equal(after.id, target.id, 'ردیف PAID همان ردیف قبلی است — بازسازی نشده')
  assert.equal(after.rateBp, 500)
  const partnerBComm = await db.commission.findFirstOrThrow({ where: { orderId: orderId1, partnerId: partnerBId } })
  assert.equal(partnerBComm.rateBp, 700, 'ردیف PENDING با نرخ جدید بازسازی شده')
  assert.equal(partnerBComm.amountRls, 140_000) // 2M × 7%
  // بازگردانی نرخ برای سایر تست‌ها — ردیف B بازسازی‌شده (id جدید) حذف می‌شود
  await db.commissionRule.update({ where: { id: ruleDefaultId }, data: { rateBp: 500 } })
  await db.commission.delete({ where: { id: partnerBComm.id } }).catch(() => undefined)
})

test('۵) aggregateByVisitorPartner — جمع per شریک مطابق جدول مثال پرامپت', async () => {
  const rows = await db.commission.findMany({
    where: { orderId: { in: [orderId1, orderId2] } },
    include: { visitor: { select: { name: true } }, partner: { select: { businessName: true } } },
  })
  const agg = aggregateByVisitorPartner(rows)
  const salesManager = agg.rows.find(r => r.partnerId === partnerAId)
  assert.ok(salesManager)
  assert.equal(salesManager.partnerName, 'شرکت الف تست')
  assert.equal(salesManager.visitorName, 'ویزیتور پورسانت')
  const paidRow = await db.commission.findFirstOrThrow({ where: { orderId: orderId1, partnerId: partnerAId } })
  assert.equal(paidRow.status, 'PAID')
  assert.ok(agg.totals.paidRls >= paidRow.amountRls, 'جمع پرداخت‌شده شامل ردیف PAID است')
  const pendingSum = rows.filter(r => r.status === 'PENDING').reduce((s, r) => s + r.amountRls, 0)
  const cancelledSum = rows.filter(r => r.status === 'CANCELLED').reduce((s, r) => s + r.amountRls, 0)
  assert.equal(agg.totals.amountRls, agg.totals.paidRls + agg.totals.pendingRls + cancelledSum)
  assert.ok(cancelledSum > 0, 'ردیف لغوشده سفارش ۲ در جمع دیده می‌شود اما در paid/pending نیست')
  assert.equal(agg.totals.pendingRls, pendingSum)
})

test('۶) مسیر راننده — accrual مستقیم روی سفارش COMPLETED (هم‌ارز completeDelivery)', async () => {
  // سفارش COMPLETED که هنوز پورسانت ندارد — accrual مستقیم داخل ترنزکشن باید ردیف بسازد
  const res = await createOrder(PERM_VISITOR, {
    customerId,
    payMethod: 'CASH',
    items: [{ productId: prodBId, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: prodBId, isBase: true } })).id, qty: 6 }],
    notes: 'تست مسیر راننده',
  })
  // شبیه‌سازی مسیر completeDelivery: وضعیت → COMPLETED سپس accrual در همان ترنزکشن
  const done = await db.$transaction(async tx => {
    await tx.order.update({ where: { id: res.order.id }, data: { status: 'COMPLETED', completedAt: new Date() } })
    return accrueCommissionsForOrder(tx, res.order.id)
  })
  assert.equal(done.created, 1)
  const comm = await db.commission.findFirstOrThrow({ where: { orderId: res.order.id } })
  assert.equal(comm.baseAmountRls, 3_000_000) // ۶ × ۰٫۵M
  assert.equal(comm.amountRls, 150_000)
  await db.order.delete({ where: { id: res.order.id } }).catch(() => undefined)
})
