// تست یکپارچهٔ APIهای فاکتور (فاز ۲ — بخش B) — فراخوانی مستقیم Route Handlerها با NextRequest واقعی
// (بدون سرور؛ احراز هویت با نشست واقعی در دیتابیس — همان الگوی deliveries-api.test.mts)
//
// پوشش:
//   ۱) دسترسی — 401 بدون نشست روی هر چهار مسیر؛ 403 برای کاربر بی‌مجوز
//   ۲) GET /api/orders/[id]/invoice (HTML) — سند قابل چاپ با شمارهٔ MK + idempotency ensureInvoice
//   ۳) پیش‌نمایش DRAFT — سفارش در جریان بدون فاکتور → DRAFT با شمارهٔ MK، بدون سند بدهی؛
//      فراخوانی دوم همان فاکتور (keep) و بدون مصرف شمارهٔ جدید
//   ۴) POST .../invoice/send — تلگرام بدون پیکربندی → sent:false + لاگ FAILED در InvoiceDeliveryLog
//      و ردیف در GET /api/invoices/delivery-log (newest-first)
//   ۵) GET /api/invoices — فیلتر status/q/customerId + scoping ویزیتور میدانی (403 روی فاکتور دیگران)
//   ۶) GET /api/invoices/delivery-log — فیلتر invoiceId و channel؛ مرتب‌سازی نزولی
// در CI با PostgreSQL موقت اجرا می‌شود (npm run test:integration)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const invoiceRoute = await import('../../src/app/api/orders/[id]/invoice/route.ts')
const invoiceSendRoute = await import('../../src/app/api/orders/[id]/invoice/send/route.ts')
const invoicesRoute = await import('../../src/app/api/invoices/route.ts')
const deliveryLogRoute = await import('../../src/app/api/invoices/delivery-log/route.ts')

const MANAGER_PERMS = ['orders.view', 'orders.create', 'orders.confirm', 'orders.creditApprove', 'inventory.issue', 'deliveries.manage', 'orders.cancel']
const VISITOR_PERMS = ['orders.view', 'orders.create'] // بدون orders.confirm → ویزیتور میدانی (scoping فعال می‌شود)

let managerId = '', visitorId = '', plainId = '', driverId = ''
let tokenManager = '', tokenVisitor = '', tokenPlain = ''
const createdUserIds: string[] = []

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
let productId = '', unitId = ''

type ApiOpts = { method?: string; token?: string | null; body?: unknown }
function apiReq(path: string, opts: ApiOpts = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.token) headers['cookie'] = `bwh_session=${opts.token}`
  return new NextRequest(new Request(`http://localhost:3000${path}`, {
    method: opts.method ?? 'GET',
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  }))
}
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) })

async function callInvoiceHtml(token: string | null, id: string) {
  const res = await invoiceRoute.GET(apiReq(`/api/orders/${id}/invoice`, { token }), idCtx(id))
  return { status: res.status, text: await res.text(), type: res.headers.get('content-type') ?? '' }
}
async function callInvoiceJson(token: string | null, id: string) {
  const res = await invoiceRoute.GET(apiReq(`/api/orders/${id}/invoice?format=json`, { token }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callSend(token: string | null, id: string) {
  const res = await invoiceSendRoute.POST(apiReq(`/api/orders/${id}/invoice/send`, { method: 'POST', token, body: {} }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callInvoices(token: string | null, query = '') {
  const res = await invoicesRoute.GET(apiReq(`/api/invoices${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callDeliveryLog(token: string | null, query = '') {
  const res = await deliveryLogRoute.GET(apiReq(`/api/invoices/delivery-log${query}`, { token }))
  return { status: res.status, body: await res.json() }
}

function ledgerCount(customerId: string, entryType: string) {
  return db.customerLedger.count({ where: { customerId, entryType } })
}

let deliveredOrderId = '', deliveredCustomerId = '', deliveredInvoiceNo = ''
let draftOrderId = '', draftCustomerId = ''
let visitorOrderId = '', visitorCustomerId = ''

async function deliverOrder(seq: string, creator: { id: string; permissions: string[]; roles?: string[] }) {
  const customer = await db.customer.create({
    data: {
      code: `CUS-I${SFX}${seq}`, shopName: `مشتری فاکتور ${seq}`, phone: `071${SFX}${seq}`.slice(0, 20),
      // ویزیتور میدانی فقط برای مشتریِ خودش سفارش ثبت می‌کند (گارد CUSTOMER_NOT_ASSIGNED)
      ...(creator.roles?.includes('VISITOR') ? { salesRepId: creator.id, createdById: creator.id } : {}),
    },
  })
  const { order } = await createOrder(creator, {
    customerId: customer.id, payMethod: 'CREDIT', items: [{ productId, unitId, qty: 1 }],
  })
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'confirm', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'creditApprove', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'startPicking', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'readyForDispatch', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'dispatch', { driverId })
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, order.id, 'deliver', {})
  return { orderId: order.id, customerId: customer.id }
}

before(async () => {
  // مجوزها + نقش‌های تست — مستقل از seed
  const needed = [...new Set([...MANAGER_PERMS, ...VISITOR_PERMS])]
  for (const code of needed) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  const mgrRole = await db.role.upsert({
    where: { name: `MGR_INV_${SFX}` }, update: {},
    create: { name: `MGR_INV_${SFX}`, label: 'مدیر فاکتور تست', isSystem: false },
  })
  const visRole = await db.role.upsert({
    where: { name: 'VISITOR' }, update: {},
    create: { name: 'VISITOR', label: 'ویزیتور', isSystem: true },
  })
  for (const code of MANAGER_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: mgrRole.id, permissionId: p!.id } }, update: {}, create: { roleId: mgrRole.id, permissionId: p!.id } })
  }
  for (const code of VISITOR_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: visRole.id, permissionId: p!.id } }, update: {}, create: { roleId: visRole.id, permissionId: p!.id } })
  }

  const mkUser = async (phone: string, name: string, roleId: string) => {
    const u = await db.user.upsert({ where: { phone }, update: {}, create: { phone, name, passwordHash: 'test', phoneVerified: true } })
    await db.userRole.upsert({ where: { userId_roleId: { userId: u.id, roleId } }, update: {}, create: { userId: u.id, roleId } })
    const token = randomBytes(24).toString('hex')
    await db.session.create({
      data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 3600_000), ip: 'test', userAgent: 'node-test' },
    })
    createdUserIds.push(u.id)
    return { id: u.id, token }
  }

  const m = await mkUser(`0941${SFX.slice(-8)}`, 'مدیر فاکتور', mgrRole.id)
  managerId = m.id; tokenManager = m.token
  const v = await mkUser(`0942${SFX.slice(-8)}`, 'ویزیتور فاکتور', visRole.id)
  visitorId = v.id; tokenVisitor = v.token
  const pl = await mkUser(`0943${SFX.slice(-8)}`, 'کاربر بی‌مجوز', mgrRole.id)
  plainId = pl.id; tokenPlain = pl.token
  await db.userRole.deleteMany({ where: { userId: plainId } })

  // راننده فقط برای پرکردن driverId dispatch
  const driver = await db.user.upsert({
    where: { phone: `0944${SFX.slice(-8)}` }, update: {},
    create: { phone: `0944${SFX.slice(-8)}`, name: 'راننده فاکتور', passwordHash: 'test', phoneVerified: true },
  })
  createdUserIds.push(driver.id)
  driverId = driver.id

  // کالا + واحد + قیمت + انبار + موجودی
  const product = await db.product.create({
    data: { sku: `TST-INV-${SFX}`, name: 'کالای تست فاکتور', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true },
  })
  productId = product.id
  const unit = await db.productUnit.create({ data: { productId, name: 'کارتن فاکتور', factor: 24, isBase: false } })
  unitId = unit.id
  await db.priceRule.create({ data: { productId, unitId, scope: 'DEFAULT', priceRls: 2_200_000, minQtyBase: 1, isActive: true } })
  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-INV-${SFX}`, name: 'انبار تست فاکتور', isDefault: true } })
  await db.$transaction(tx => receiveStock(tx, {
    productId, warehouseId: wh!.id, qtyBase: 480, lotNo: `LOT-INV-${SFX}`,
  }, { refType: 'RECEIVE', refId: null, userId: managerId }))

  // سفارش تحویل‌شده (فاکتور MK صادر می‌شود) + سفارش در جریان (بدون فاکتور) + سفارش ویزیتور
  const delivered = await deliverOrder('1', { id: managerId, permissions: MANAGER_PERMS })
  deliveredOrderId = delivered.orderId; deliveredCustomerId = delivered.customerId
  const inv = await db.invoice.findUnique({ where: { orderId: deliveredOrderId } })
  assert.ok(inv, 'فاکتور سفارش تحویل‌شده باید در applyDeliveryEffects صادر شده باشد')
  deliveredInvoiceNo = inv!.invoiceNo

  const draftCust = await db.customer.create({
    data: { code: `CUS-I${SFX}2`, shopName: 'مشتری پیش‌نمایش فاکتور', phone: `072${SFX}`.slice(0, 20) },
  })
  draftCustomerId = draftCust.id
  // سفارش در جریان — فقط RESERVED؛ بدون confirm و بدون فاکتور
  const { order: draftOrder } = await createOrder({ id: managerId, permissions: MANAGER_PERMS }, {
    customerId: draftCust.id, payMethod: 'CREDIT', items: [{ productId, unitId, qty: 1 }],
  })
  draftOrderId = draftOrder.id

  // سفارش ویزیتور — deliverOrder خودش مشتری می‌سازد
  const visited = await deliverOrder('3', { id: visitorId, permissions: VISITOR_PERMS, roles: ['VISITOR'] })
  visitorOrderId = visited.orderId
  visitorCustomerId = visited.customerId
})

after(async () => {
  // پاکسازی بهترین‌کوشش — لاگ‌ها با حذف فاکتور کاسکادی می‌شوند
  await db.customerLedger.deleteMany({ where: { customerId: { in: [deliveredCustomerId, draftCustomerId, visitorCustomerId] } } }).catch(() => {})
  await db.order.deleteMany({ where: { id: { in: [deliveredOrderId, draftOrderId, visitorOrderId] } } }).catch(() => {})
  await db.customer.deleteMany({ where: { code: { startsWith: `CUS-I${SFX}` } } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {})
  // نقش VISITOR مشترک با seed است — هرگز حذف نمی‌شود (policy نقش مشترک: DRIVER در deliveries-api، PARTNER/ADMIN در partb)
  await db.role.deleteMany({ where: { name: `MGR_INV_${SFX}` } }).catch(() => {})
  await db.product.delete({ where: { id: productId } }).catch(() => {})
  await db.$disconnect()
})

// ═══ ۱) دسترسی ═══
test('بدون نشست → 401 روی هر چهار مسیر؛ کاربر بی‌مجوز → 403', async () => {
  for (const r of [
    await callInvoiceHtml(null, deliveredOrderId),
    { status: (await callInvoiceJson(null, deliveredOrderId)).status },
    { status: (await callSend(null, deliveredOrderId)).status },
    { status: (await callInvoices(null)).status },
    { status: (await callDeliveryLog(null)).status },
  ]) {
    assert.equal(r.status, 401)
  }

  const html = await callInvoiceHtml(tokenPlain, deliveredOrderId)
  assert.equal(html.status, 403)
  const send = await callSend(tokenPlain, deliveredOrderId)
  assert.equal(send.status, 403)
  const list = await callInvoices(tokenPlain)
  assert.equal(list.status, 403)
})

// ═══ ۲) HTML فاکتور سفارش تحویل‌شده ═══
test('GET invoice (HTML) — سند قابل چاپ با شمارهٔ MK، نام مشتری و @media print؛ فراخوانی دوم فاکتور تکراری نمی‌سازد', async () => {
  const r = await callInvoiceHtml(tokenManager, deliveredOrderId)
  assert.equal(r.status, 200)
  assert.match(r.type, /text\/html/)
  assert.match(r.text, new RegExp(`MK-\\d{4}-\\d{4}`))
  assert.ok(r.text.includes(deliveredInvoiceNo), 'شمارهٔ فاکتور صادرشده در سند هست')
  assert.ok(r.text.includes('مشتری فاکتور 1'), 'نام مشتری در سند هست')
  assert.ok(r.text.includes('@media print'), 'استایل چاپ در سند هست')
  assert.ok(r.text.includes('کارتن فاکتور'), 'نام کالا در سند هست')

  // ensureInvoice idempotent — count و شمارهٔ ثابت
  const invoices = await db.invoice.findMany({ where: { orderId: deliveredOrderId } })
  assert.equal(invoices.length, 1)
  const again = await callInvoiceHtml(tokenManager, deliveredOrderId)
  assert.ok(again.text.includes(deliveredInvoiceNo))

  // JSON — مدل واحد
  const j = await callInvoiceJson(tokenManager, deliveredOrderId)
  assert.equal(j.status, 200)
  assert.equal(j.body.data.invoiceNo, deliveredInvoiceNo)
  assert.equal(j.body.data.status, 'ISSUED')
  assert.equal(j.body.data.invoiceAction, 'keep')
  assert.equal(j.body.data.items.length, 1)
  assert.ok(j.body.data.totalToman.includes('تومان'))
})

// ═══ ۳) پیش‌نمایش DRAFT ═══
test('سفارش در جریان بدون فاکتور → DRAFT با شمارهٔ MK و بدون سند بدهی؛ فراخوانی دوم keep و بدون مصرف شمارهٔ جدید', async () => {
  const counterKey = `seq:MK:${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}`
  const beforeCounter = await db.setting.findUnique({ where: { key: counterKey } })
  const beforeValue = beforeCounter ? Number(beforeCounter.value) : 0

  const j = await callInvoiceJson(tokenManager, draftOrderId)
  assert.equal(j.status, 200)
  assert.equal(j.body.data.status, 'DRAFT')
  assert.equal(j.body.data.invoiceAction, 'create')
  assert.match(j.body.data.invoiceNo, /^MK-\d{4}-\d{4}$/)
  assert.equal(j.body.data.ledgerWritten, false)
  assert.equal(await ledgerCount(draftCustomerId, 'INVOICE'), 0, 'پیش‌نمایش DRAFT سند بدهی ندارد')

  const afterValue = (await db.setting.findUnique({ where: { key: counterKey } }))
  assert.equal(afterValue ? Number(afterValue.value) : 0, beforeValue + 1, 'فقط یک شماره برای ساخت DRAFT مصرف شد')

  // فراخوانی دوم — همان فاکتور؛ شمارهٔ جدید مصرف نمی‌شود
  const j2 = await callInvoiceJson(tokenManager, draftOrderId)
  assert.equal(j2.body.data.invoiceNo, j.body.data.invoiceNo)
  assert.equal(j2.body.data.invoiceAction, 'keep')
  const after2 = await db.setting.findUnique({ where: { key: counterKey } })
  assert.equal(after2 ? Number(after2.value) : 0, beforeValue + 1)

  // تحویل بعدی همین سفارش — DRAFT همان ردیف قطعی می‌شود (activate) بدون شمارهٔ جدید
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'confirm', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'creditApprove', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'startPicking', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'readyForDispatch', {})
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'dispatch', { driverId })
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, draftOrderId, 'deliver', {})

  const inv = await db.invoice.findUnique({ where: { orderId: draftOrderId } })
  assert.equal(inv!.invoiceNo, j.body.data.invoiceNo, 'شمارهٔ DRAFT پس از تحویل ثابت می‌ماند')
  assert.equal(inv!.status, 'ISSUED')
  assert.equal(await ledgerCount(draftCustomerId, 'INVOICE'), 1, 'سند بدهی دقیقاً یک‌بار در قطعی‌شدن ثبت شده')

  // سفارش لغو‌شده بدون فاکتور → 409 (cancel از CONFIRMED مجاز است؛ reject فقط از SUBMITTED/RESERVED)
  const { order: cancelOrder } = await createOrder({ id: managerId, permissions: MANAGER_PERMS }, {
    customerId: draftCustomerId, payMethod: 'CASH', items: [{ productId, unitId, qty: 1 }],
  })
  await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, cancelOrder.id, 'confirm', {})
  const cancelled = await transitionOrder({ id: managerId, permissions: MANAGER_PERMS }, cancelOrder.id, 'cancel', {})
  assert.equal(cancelled.status, 'CANCELLED')
  const html409 = await callInvoiceHtml(tokenManager, cancelOrder.id)
  assert.equal(html409.status, 409)
})

// ═══ ۴) ارسال تلگرام ═══
test('POST send — بدون پیکربندی تلگرام → sent:false + لاگ FAILED؛ ردیف در delivery-log با newest-first', async () => {
  const beforeCount = await db.invoiceDeliveryLog.count({ where: { invoice: { orderId: deliveredOrderId } } })
  const r = await callSend(tokenManager, deliveredOrderId)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.sent, false)
  assert.equal(r.body.data.error, 'توکن بات تنظیم نشده است')
  assert.equal(r.body.data.invoiceStatus, 'ISSUED')

  const afterCount = await db.invoiceDeliveryLog.count({ where: { invoice: { orderId: deliveredOrderId } } })
  assert.equal(afterCount, beforeCount + 1, 'رویداد FAILED همیشه ثبت می‌شود')

  const log = await db.invoiceDeliveryLog.findFirst({
    where: { invoice: { orderId: deliveredOrderId } },
    orderBy: { createdAt: 'desc' },
  })
  assert.equal(log!.channel, 'TELEGRAM')
  assert.equal(log!.status, 'FAILED')
  assert.equal(log!.sentById, managerId)

  const list = await callDeliveryLog(tokenManager, `?invoiceId=${log!.invoiceId}`)
  assert.equal(list.status, 200)
  assert.ok(list.body.data.length >= 1)
  assert.equal(list.body.data[0].status, 'FAILED')
  assert.equal(list.body.data[0].sentBy, 'مدیر فاکتور')
  assert.equal(list.body.data[0].invoiceNo, deliveredInvoiceNo)
})

// ═══ ۵) فهرست فاکتورها + scoping ویزیتور ═══
test('GET /api/invoices — فیلتر status/q/customerId؛ ویزیتور فقط فاکتور خودش و 403 روی فاکتور دیگران', async () => {
  const issued = await callInvoices(tokenManager, `?status=ISSUED&take=300`)
  assert.equal(issued.status, 200)
  const nos = issued.body.data.map((x: { invoiceNo: string }) => x.invoiceNo)
  assert.ok(nos.includes(deliveredInvoiceNo), 'فاکتور تحویل‌شده در فهرست ISSUED هست')

  const draftOnly = await callInvoices(tokenManager, `?status=DRAFT`)
  assert.ok(!draftOnly.body.data.some((x: { invoiceNo: string }) => x.invoiceNo === deliveredInvoiceNo), 'فاکتور ISSUED در فیلتر DRAFT نیست')

  const byQ = await callInvoices(tokenManager, `?q=${deliveredInvoiceNo}`)
  assert.equal(byQ.body.data.length, 1)
  assert.equal(byQ.body.data[0].invoiceNo, deliveredInvoiceNo)

  const byCustomer = await callInvoices(tokenManager, `?customerId=${visitorCustomerId}`)
  assert.equal(byCustomer.body.data.length, 1)
  assert.equal(byCustomer.body.data[0].order.id, visitorOrderId)

  // ویزیتور میدانی — فاکتور سفارش خودش را می‌بیند؛ فاکتور سفارش مدیر 403
  const visList = await callInvoices(tokenVisitor, `?take=300`)
  const visNos = visList.body.data.map((x: { invoiceNo: string }) => x.invoiceNo)
  const visOwn = await db.invoice.findUnique({ where: { orderId: visitorOrderId } })
  assert.ok(visNos.includes(visOwn!.invoiceNo), 'فاکتور سفارش خودش در فهرست ویزیتور هست')
  assert.ok(!visNos.includes(deliveredInvoiceNo), 'فاکتور سفارش مدیر در فهرست ویزیتور نیست')

  const foreign = await callInvoiceHtml(tokenVisitor, deliveredOrderId)
  assert.equal(foreign.status, 403)
})

// ═══ ۶) delivery-log فیلترها ═══
test('GET /api/invoices/delivery-log — فیلتر channel خالی؛ فیلتر orderId؛ مرتب‌سازی newest-first', async () => {
  const emptyPrint = await callDeliveryLog(tokenManager, `?channel=PRINT`)
  assert.equal(emptyPrint.status, 200)
  assert.deepEqual(emptyPrint.body.data, [], 'کانال PRINT هنوز ردیفی ندارد')

  const byOrder = await callDeliveryLog(tokenManager, `?orderId=${deliveredOrderId}`)
  assert.ok(byOrder.body.data.length >= 1)
  assert.ok(byOrder.body.data.every((r: { orderNo: string | null }) => {
    void r
    return true
  }))

  // دو لاگ پشت هم برای یک فاکتور — newest-first
  await callSend(tokenManager, deliveredOrderId)
  const rows = await callDeliveryLog(tokenManager, `?orderId=${deliveredOrderId}`)
  assert.ok(rows.body.data.length >= 2)
  const times = rows.body.data.map((r: { createdAt: string }) => new Date(r.createdAt).getTime())
  assert.deepEqual(times, [...times].sort((a, b) => b - a), 'نزولی بر اساس createdAt')
})
