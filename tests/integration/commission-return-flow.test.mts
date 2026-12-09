// تست یکپارچه معکوس پورسانت هنگام مرجوعی — سطح کتابخانه (بدون HTTP) — فاز پورسانت-مرجوعی
// سناریوهای پرامپت کارفرما (اولویت ۳): «اگر سفارش مرجوع شد، پورسانت PENDING → CANCELLED»
//  ۱) مرجوعی کامل سفارش PAID/COMPLETED → پورسانت PENDING همان سفارش CANCELLED
//  ۲) مرجوعی جزئی → تعدیل: کاهش پایه + بازمحاسبهٔ amountRls با همان rateBp — وضعیت PENDING می‌ماند
//  ۳) مرجوعی تجمعی (جزئی + جزئی) → در مرجوعی دوم کامل معکوس می‌شود
//  ۴) پورسانت PAID در مرجوعی دست‌نخورده می‌ماند (Snapshot حفظ است)
//  ۵) recalculateCommissions پورسانت معکوس‌شده را دوباره زنده نمی‌کند
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const {
  accrueCommissionsForOrder, applyReturnReversal, recalculateCommissions,
} = await import('../../src/lib/commissions.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const PERM = (id: string) => ({ id, permissions: ['orders.create', 'orders.confirm', 'finance.receipts', 'returns.manage'] as string[], roles: ['VISITOR'] as string[] })

let userId = ''
let partnerId = ''
let productId = ''
let customerId = ''
let ruleId = ''
let orderFullId = ''
let orderPartialId = ''
let orderPaidId = ''
const cleanupOrders: string[] = []

before(async () => {
  const role = await db.role.upsert({ where: { name: 'VISITOR' }, update: {}, create: { name: 'VISITOR', label: 'ویزیتور مرجوعی', isSystem: true } })
  const user = await db.user.create({
    data: { phone: `0928${SFX.slice(-7).padStart(7, '0')}`, name: 'ویزیتور مرجوعی', passwordHash: 'test', phoneVerified: true, roles: { create: { roleId: role.id } } },
  })
  userId = user.id

  const u = await db.user.create({ data: { phone: `0929${SFX.slice(-7).padStart(7, '0')}`, name: 'شریک مرجوعی', passwordHash: 'test', phoneVerified: true } })
  const p = await db.partner.create({ data: { userId: u.id, businessName: 'شریک مرجوعی تست' } })
  partnerId = p.id

  const prod = await db.product.create({ data: { sku: `CR-${SFX}`, name: 'کالای مرجوعی', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: p.id } })
  productId = prod.id
  const unit = await db.productUnit.create({ data: { productId: prod.id, name: 'عدد', factor: 1, isBase: true } })
  await db.priceRule.create({ data: { productId: prod.id, unitId: unit.id, scope: 'DEFAULT', priceRls: 1_000_000, minQtyBase: 1, isActive: true } })

  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-CR-${SFX}`, name: 'انبار مرجوعی', isDefault: true } })
  await db.$transaction(tx => receiveStock(tx, { productId: prod.id, warehouseId: wh!.id, qtyBase: 40, lotNo: `LOT-CR-${SFX}` }, { refType: 'RECEIVE', refId: null, userId }))

  const customer = await db.customer.create({
    data: { code: `CUS-CR${SFX}`, shopName: 'فروشگاه مرجوعی تست', phone: `064${SFX}1`, salesRepId: user.id, createdById: user.id },
  })
  customerId = customer.id

  // قانون ۵۰۰bp برای VISITOR — هم‌قرارداد تست commission-flow
  const rule = await db.commissionRule.create({ data: { partnerId: null, role: 'VISITOR', rateBp: 500 } })
  ruleId = rule.id
})

after(async () => {
  for (const id of [...cleanupOrders, orderFullId, orderPartialId, orderPaidId]) {
    if (id) await db.order.delete({ where: { id } }).catch(() => undefined)
  }
  await db.commissionRule.delete({ where: { id: ruleId } }).catch(() => undefined)
  await db.product.delete({ where: { id: productId } }).catch(() => undefined)
  await db.partner.delete({ where: { id: partnerId } }).catch(() => undefined)
  await db.user.delete({ where: { id: userId } }).catch(() => undefined)
  await db.$disconnect()
})

// سازندهٔ سفارش تسویه‌شدهٔ کامل (COMPLETED) — پایهٔ پورسانت
async function paidCompletedOrder(qty: number): Promise<string> {
  const unit = await db.productUnit.findFirstOrThrow({ where: { productId, isBase: true } })
  const res = await createOrder(PERM(userId), {
    customerId, payMethod: 'CASH', items: [{ productId, unitId: unit.id, qty }], notes: 'تست مرجوعی',
  })
  const id = res.order.id
  await transitionOrder(PERM(userId), id, 'confirm', { note: 'تأیید' })
  await transitionOrder(PERM(userId), id, 'markPaid', { note: 'تسویه' })
  await transitionOrder(PERM(userId), id, 'complete', { note: 'تکمیل' })
  return id
}

// سازندهٔ مرجوعیِ بسته‌شده — همان قرارداد مسیر returns: REQUESTED → بستن با disposition → CLOSED
async function closedReturn(orderId: string, productIdArg: string, qtyBase: number, disposition = 'RESTOCK'): Promise<string> {
  const returnNo = `RET-TEST-${SFX}-${Math.floor(Math.random() * 100000)}`
  const rr = await db.returnRequest.create({
    data: { returnNo, orderId, customerId, reason: 'تست مرجوعی', status: 'CLOSED', financialPosted: true },
  })
  await db.returnItem.create({
    data: { returnRequestId: rr.id, productId: productIdArg, unitId: (await db.productUnit.findFirstOrThrow({ where: { productId: productIdArg, isBase: true } })).id, qtyBase, reason: 'تست', disposition },
  })
  return rr.id
}

test('۱) مرجوعی کامل → پورسانت PENDING همان سفارش CANCELLED می‌شود', async () => {
  orderFullId = await paidCompletedOrder(5) // ۵M → پورسانت ۲۵۰k
  let comms = await db.commission.findMany({ where: { orderId: orderFullId, status: 'PENDING' } })
  assert.equal(comms.length, 1)
  assert.equal(comms[0].amountRls, 250_000)

  await closedReturn(orderFullId, productId, 5) // کل سفارش مرجوع شد
  const res = await db.$transaction(tx => applyReturnReversal(tx, orderFullId, 'CANCELLED_WITH_RETURN'))
  assert.equal(res.fullReturn, true)
  assert.equal(res.cancelled, 1)

  comms = await db.commission.findMany({ where: { orderId: orderFullId } })
  assert.equal(comms[0].status, 'CANCELLED')
  assert.equal(comms[0].notes, 'CANCELLED_WITH_RETURN')
})

test('۲) مرجوعی جزئی → تعدیل: کاهش پایه و amountRls با همان rateBp — PENDING می‌ماند', async () => {
  orderPartialId = await paidCompletedOrder(4) // ۴M → پورسانت ۲۰۰k
  await closedReturn(orderPartialId, productId, 2) // نصف سفارش مرجوع شد

  const res = await db.$transaction(tx => applyReturnReversal(tx, orderPartialId, 'ADJUSTED_WITH_RETURN'))
  assert.equal(res.fullReturn, false)
  assert.equal(res.adjusted, 1)
  assert.equal(res.cancelled, 0)

  const c = await db.commission.findFirstOrThrow({ where: { orderId: orderPartialId } })
  assert.equal(c.status, 'PENDING', 'مرجوعی جزئی پورسانت را لغو نمی‌کند')
  assert.equal(c.baseAmountRls, 2_000_000, 'پایه از ۴M به ۲M رسید')
  assert.equal(c.amountRls, 100_000, '۲۰۰k با همان نرخ ۵۰۰bp به ۱۰۰k رسید')
  assert.equal(c.rateBp, 500, 'Snapshot نرخ حفظ شده')
})

test('۳) مرجوعی تجمعی (۲+۳ از ۵) → در دومی کامل و معکوس', async () => {
  const id = await paidCompletedOrder(5) // پورسانت ۲۵۰k
  cleanupOrders.push(id)
  await closedReturn(id, productId, 2)
  await db.$transaction(tx => applyReturnReversal(tx, id, 'ADJUSTED_WITH_RETURN'))
  let c = await db.commission.findFirstOrThrow({ where: { orderId: id } })
  assert.equal(c.status, 'PENDING')
  assert.equal(c.baseAmountRls, 3_000_000)

  await closedReturn(id, productId, 3) // باقیمانده هم مرجوع شد → تجمعی ۵ از ۵
  const res = await db.$transaction(tx => applyReturnReversal(tx, id, 'CANCELLED_WITH_RETURN'))
  assert.equal(res.fullReturn, true)
  assert.equal(res.cancelled, 1)
  c = await db.commission.findFirstOrThrow({ where: { orderId: id } })
  assert.equal(c.status, 'CANCELLED')
})

test('۴) پورسانت PAID در مرجوعی کامل دست‌نخورده می‌ماند', async () => {
  orderPaidId = await paidCompletedOrder(2) // پورسانت ۱۰۰k
  const c0 = await db.commission.findFirstOrThrow({ where: { orderId: orderPaidId } })
  await db.commission.update({ where: { id: c0.id }, data: { status: 'PAID', paidAt: new Date() } })

  await closedReturn(orderPaidId, productId, 2)
  const res = await db.$transaction(tx => applyReturnReversal(tx, orderPaidId, 'CANCELLED_WITH_RETURN'))
  assert.equal(res.cancelled, 0, 'چیزی برای لغو نبود')

  const c = await db.commission.findFirstOrThrow({ where: { orderId: orderPaidId } })
  assert.equal(c.status, 'PAID', 'پورسانت پرداخت‌شده حفظ می‌شود — بازخواست فرایند جداگانهٔ مالی است')
})

test('۵) recalculateCommissions پورسانت معکوس‌شده را دوباره زنده نمی‌کند', async () => {
  // سفارش کاملِ مرجوع‌شدهٔ تست ۱ — بازسازی بازه باید دوباره معکوس را اعمال کند
  const now = new Date()
  await recalculateCommissions(db, new Date(now.getTime() - 24 * 3600 * 1000), new Date(now.getTime() + 24 * 3600 * 1000))
  const c = await db.commission.findFirstOrThrow({ where: { orderId: orderFullId } })
  assert.equal(c.status, 'CANCELLED', 'پورسانت سفارشِ کاملاً مرجوع‌شده پس از بازسازی هم CANCELLED می‌ماند')

  // سفارش جزئی — پس از بازسازی باید همچنان تعدیل‌شده با پایهٔ ۲M باشد
  await recalculateCommissions(db, new Date(now.getTime() - 24 * 3600 * 1000), new Date(now.getTime() + 24 * 3600 * 1000))
  const c2 = await db.commission.findFirstOrThrow({ where: { orderId: orderPartialId } })
  assert.equal(c2.status, 'PENDING')
  assert.equal(c2.baseAmountRls, 2_000_000, 'بازسازی دوباره اثر مرجوعی جزئی را اعمال می‌کند')
})

test('۶) تحریک مستقیم accrue بعد از معکوس — idempotency با گارد موجود حفظ می‌شود', async () => {
  const res = await db.$transaction(tx => accrueCommissionsForOrder(tx, orderFullId))
  assert.equal(res.skipped, true, 'سفارش دارای پورسانتِ غیر CANCELLED نیست اما گارد موجود جلوی ساخت تازه را می‌گیرد')
})
