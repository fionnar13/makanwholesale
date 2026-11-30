// تست یکپارچه scoping شریک تجاری — فاز ۳ بخش B — فراخوانی مستقیم Route Handlerها
// با NextRequest واقعی و نشست واقعی در دیتابیس (همان الگوی invoice-api.test.mts)
//
// ⚠️ این تست «قلب امنیت Partner» را ثابت می‌کند:
//    شریک A نباید کالا/موجودی/سفارش/گزارش شریک B را ببیند — نه در لیست، نه در جزئیات.
//
// پوشش:
//   ۱) GET /api/products — شریک A فقط کالای خودش (نه B، نه کالای بی‌شریک)
//   ۲) GET /api/products/[id] — کالای شریک دیگر و کالای بی‌شریک → 404 (بدون افشای وجود)
//   ۳) GET /api/inventory — balances و lots فقط کالاهای خودش
//   ۴) GET /api/orders + [id] — فقط سفارش‌های حاوی کالای خودش؛ سفارش شریک دیگر → 403
//   ۵) GET /api/reports — sales فقط کالای خودش؛ receivables و groupBy=customer → 403
//   ۶) GET /api/partners/me/reports — موجودی/فروش/عودت فقط کالاهای خودش
//   ۷) شریک بدون پروفایل → 403 NO_PARTNER_PROFILE
//   ۸) شریک غیرفعال → 403 PARTNER_INACTIVE
//   ۹) کاربر داخلی (بدون نقش PARTNER) — بدون فیلتر (رفتار فعلی دست‌نخورده)
//  ۱۰) CRUD شرکا — ایجاد (با نقش PARTNER)، فهرست، ویرایش، حذف (فقط ADMIN)،
//      جلوگیری از حذف شریک دارای کالا، جلوگیری از پروفایل تکراری، رد دسترسی شریک به CRUD
// در CI با PostgreSQL موقت اجرا می‌شود (npm run test:integration — قبل از seed؛
// نقش PARTNER و مجوزها مستقل از seed در همین تست upsert می‌شوند)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const productsRoute = await import('../../src/app/api/products/route.ts')
const productsIdRoute = await import('../../src/app/api/products/[id]/route.ts')
const inventoryRoute = await import('../../src/app/api/inventory/route.ts')
const ordersRoute = await import('../../src/app/api/orders/route.ts')
const ordersIdRoute = await import('../../src/app/api/orders/[id]/route.ts')
const reportsRoute = await import('../../src/app/api/reports/route.ts')
const partnersRoute = await import('../../src/app/api/partners/route.ts')
const partnersIdRoute = await import('../../src/app/api/partners/[id]/route.ts')
const partnerMeReportsRoute = await import('../../src/app/api/partners/me/reports/route.ts')

const PARTNER_PERMS = ['products.view.own', 'inventory.view.own', 'reports.view.own', 'orders.view.own']
const MANAGER_PERMS = ['orders.view', 'orders.create', 'orders.confirm', 'orders.creditApprove', 'inventory.issue', 'deliveries.manage', 'orders.cancel', 'customers.manage', 'partners.manage']
const STAFF_PERMS = ['products.view']
const ADMIN_PERMS = ['partners.manage']

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

const userIds: string[] = []
const productIds: string[] = []
const orderIds: string[] = []
const customerIds: string[] = []
const partnerProfileIds: string[] = []

let tokenA = '', tokenB = '', tokenC = '', tokenD = '', tokenMgr = '', tokenAdmin = '', tokenStaff = ''
let partnerAId = '', partnerBId = ''
let productAId = '', productBId = '', productNId = '', unitAId = '', unitBId = ''
let skuA = '', skuB = ''
let orderAId = '', orderBId = ''
let whId = ''
let crudUserId = '', crudPartnerId = ''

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

type JsonRes = { status: number; body: { ok: boolean; data?: unknown; error?: { code: string; message: string } } }
async function callProducts(token: string | null, query = ''): Promise<JsonRes> {
  const res = await productsRoute.GET(apiReq(`/api/products${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callProduct(token: string | null, id: string): Promise<JsonRes> {
  const res = await productsIdRoute.GET(apiReq(`/api/products/${id}`, { token }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callInventory(token: string | null, query = ''): Promise<JsonRes> {
  const res = await inventoryRoute.GET(apiReq(`/api/inventory${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callOrders(token: string | null, query = ''): Promise<JsonRes> {
  const res = await ordersRoute.GET(apiReq(`/api/orders${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callOrder(token: string | null, id: string): Promise<JsonRes> {
  const res = await ordersIdRoute.GET(apiReq(`/api/orders/${id}`, { token }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callReports(token: string | null, query = ''): Promise<JsonRes> {
  const res = await reportsRoute.GET(apiReq(`/api/reports${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callPartners(token: string | null, query = ''): Promise<JsonRes> {
  const res = await partnersRoute.GET(apiReq(`/api/partners${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callPartnerCreate(token: string | null, body: unknown): Promise<JsonRes> {
  const res = await partnersRoute.POST(apiReq('/api/partners', { method: 'POST', token, body }))
  return { status: res.status, body: await res.json() }
}
async function callPartnerDetail(token: string | null, id: string, method = 'GET', body?: unknown): Promise<JsonRes> {
  const fn = method === 'PUT' ? partnersIdRoute.PUT : method === 'DELETE' ? partnersIdRoute.DELETE : partnersIdRoute.GET
  const res = await fn(apiReq(`/api/partners/${id}`, { method, token, body }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callPartnerMeReports(token: string | null, query = ''): Promise<JsonRes> {
  const res = await partnerMeReportsRoute.GET(apiReq(`/api/partners/me/reports${query}`, { token }))
  return { status: res.status, body: await res.json() }
}

async function mkUser(tag: string, name: string, roleId?: string) {
  const u = await db.user.create({
    data: { phone: `09${SFX.slice(-8)}${tag}`.slice(0, 15), name, passwordHash: 'test', phoneVerified: true },
  })
  userIds.push(u.id)
  if (roleId) await db.userRole.create({ data: { userId: u.id, roleId } })
  const token = randomBytes(24).toString('hex')
  await db.session.create({
    data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 3600_000), ip: 'test', userAgent: 'node-test' },
  })
  return { id: u.id, token }
}

before(async () => {
  // مجوزها — مستقل از seed (CI: test:integration قبل از seed اجرا می‌شود)
  for (const code of [...new Set([...PARTNER_PERMS, ...MANAGER_PERMS, ...STAFF_PERMS, ...ADMIN_PERMS])]) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  // نقش PARTNER — نام دقیقاً 'PARTNER' (resolveScoping بر اساس نام نقش است)
  const partnerRole = await db.role.upsert({
    where: { name: 'PARTNER' }, update: {},
    create: { name: 'PARTNER', label: 'شریک تجاری (تست)', isSystem: false },
  })
  for (const code of PARTNER_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: partnerRole.id, permissionId: p!.id } },
      update: {}, create: { roleId: partnerRole.id, permissionId: p!.id },
    })
  }
  // نقش‌های تست — نام یکتا با SFX (در after حذف می‌شوند؛ نقش‌های PARTNER/ADMIN حذف نمی‌شوند)
  const mgrRole = await db.role.create({ data: { name: `MGR_PB_${SFX}`, label: 'مدیر تست scoping', isSystem: false } })
  for (const code of MANAGER_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.create({ data: { roleId: mgrRole.id, permissionId: p!.id } })
  }
  const staffRole = await db.role.create({ data: { name: `PST_PB_${SFX}`, label: 'کاربر داخلی تست', isSystem: false } })
  for (const code of STAFF_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.create({ data: { roleId: staffRole.id, permissionId: p!.id } })
  }
  // نقش ADMIN — اگر seed اجرا شده همان است؛ وگرنه ساخته می‌شود (در after حذف نمی‌شود)
  const adminRole = await db.role.upsert({
    where: { name: 'ADMIN' }, update: {},
    create: { name: 'ADMIN', label: 'مدیر کل (تست scoping)', isSystem: false },
  })
  for (const code of ADMIN_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: p!.id } },
      update: {}, create: { roleId: adminRole.id, permissionId: p!.id },
    })
  }

  // کاربران + نشست‌ها
  const ua = await mkUser('A', 'شریک تست A', partnerRole.id)
  tokenA = ua.token
  const ub = await mkUser('B', 'شریک تست B', partnerRole.id)
  tokenB = ub.token
  const uc = await mkUser('C', 'شریک غیرفعال', partnerRole.id)
  tokenC = uc.token
  const ud = await mkUser('D', 'شریک بی‌پروفایل', partnerRole.id)
  tokenD = ud.token
  const um = await mkUser('M', 'مدیر تست scoping', mgrRole.id)
  tokenMgr = um.token
  const uadmin = await mkUser('S', 'مدیر کل تست scoping', adminRole.id)
  tokenAdmin = uadmin.token
  const ust = await mkUser('T', 'کاربر داخلی تست', staffRole.id)
  tokenStaff = ust.token

  // پروفایل شرکا
  const pa = await db.partner.create({ data: { userId: ua.id, businessName: 'بازرگانی شریک A', contactPhone: `0912${SFX.slice(-7)}` } })
  partnerAId = pa.id; partnerProfileIds.push(pa.id)
  const pb = await db.partner.create({ data: { userId: ub.id, businessName: 'بازرگانی شریک B', contactPhone: `0913${SFX.slice(-7)}` } })
  partnerBId = pb.id; partnerProfileIds.push(pb.id)
  const pc = await db.partner.create({ data: { userId: uc.id, businessName: 'بازرگانی غیرفعال', isActive: false } })
  partnerProfileIds.push(pc.id)
  // ud — عمداً بدون پروفایل

  // انبار پیش‌فرض
  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-PB-${SFX}`, name: 'انبار تست scoping', isDefault: true } })
  whId = wh.id

  // کالاها — A برای شریک A، B برای شریک B، N بدون شریک
  const prodA = await db.product.create({ data: { sku: `PB-A-${SFX}`, name: 'کالای شریک A', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: partnerAId } })
  productAId = prodA.id; productIds.push(productAId); skuA = prodA.sku
  const prodB = await db.product.create({ data: { sku: `PB-B-${SFX}`, name: 'کالای شریک B', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true, partnerId: partnerBId } })
  productBId = prodB.id; productIds.push(productBId); skuB = prodB.sku
  const prodN = await db.product.create({ data: { sku: `PB-N-${SFX}`, name: 'کالای بی‌شریک', minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true } })
  productNId = prodN.id; productIds.push(productNId)
  const unitA = await db.productUnit.create({ data: { productId: productAId, name: 'عدد', factor: 1, isBase: true } })
  unitAId = unitA.id
  const unitB = await db.productUnit.create({ data: { productId: productBId, name: 'عدد', factor: 1, isBase: true } })
  unitBId = unitB.id
  await db.priceRule.create({ data: { productId: productAId, unitId: unitAId, scope: 'DEFAULT', priceRls: 1_500_000, minQtyBase: 1, isActive: true } })
  await db.priceRule.create({ data: { productId: productBId, unitId: unitBId, scope: 'DEFAULT', priceRls: 2_500_000, minQtyBase: 1, isActive: true } })

  // موجودی هر دو کالا — receiveStock لات + Balance + Ledger می‌سازد
  await db.$transaction(tx => receiveStock(tx, { productId: productAId, warehouseId: whId, qtyBase: 240, lotNo: `LOT-PB-A-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: productBId, warehouseId: whId, qtyBase: 240, lotNo: `LOT-PB-B-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: um.id }))

  // مشتری‌ها + سفارش‌ها — O_A (کالای A، تحویل‌شده) و O_B (کالای B، رزرو)
  const custA = await db.customer.create({ data: { code: `CUS-PB${SFX}A`, shopName: 'مشتری سفارش A', phone: `071${SFX.slice(-7)}` } })
  customerIds.push(custA.id)
  const custB = await db.customer.create({ data: { code: `CUS-PB${SFX}B`, shopName: 'مشتری سفارش B', phone: `072${SFX.slice(-7)}` } })
  customerIds.push(custB.id)
  const { order: ordA } = await createOrder({ id: um.id, permissions: MANAGER_PERMS }, { customerId: custA.id, payMethod: 'CREDIT', items: [{ productId: productAId, unitId: unitAId, qty: 1 }] })
  orderAId = ordA.id; orderIds.push(orderAId)
  const { order: ordB } = await createOrder({ id: um.id, permissions: MANAGER_PERMS }, { customerId: custB.id, payMethod: 'CREDIT', items: [{ productId: productBId, unitId: unitBId, qty: 1 }] })
  orderBId = ordB.id; orderIds.push(orderBId)

  // تحویل O_A برای گزارش فروش شریک A (فروش فقط سفارش DELIVERED/COMPLETED را می‌شمارد)
  const driver = await mkUser('V', 'راننده تست scoping')
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'confirm', {})
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'creditApprove', {})
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'startPicking', {})
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'readyForDispatch', {})
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'dispatch', { driverId: driver.id })
  await transitionOrder({ id: um.id, permissions: MANAGER_PERMS }, orderAId, 'deliver', {})

  // یک مرجوعی برای کالای شریک A (گزارش عودت)
  const ret = await db.returnRequest.create({ data: { returnNo: `RET-PB-${SFX}`, orderId: orderAId, customerId: custA.id, reason: 'تست scoping' } })
  await db.returnItem.create({ data: { returnRequestId: ret.id, productId: productAId, unitId: unitAId, qtyBase: 2, disposition: 'RESTOCK' } })
})

after(async () => {
  // پاکسازی بهترین‌کوشش — به ترتیب وابستگی FK
  await db.inventoryLedger.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryLot.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryBalance.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.invoice.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {})
  await db.returnRequest.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {})
  await db.order.deleteMany({ where: { id: { in: orderIds } } }).catch(() => {})
  await db.customerLedger.deleteMany({ where: { customerId: { in: customerIds } } }).catch(() => {})
  await db.customer.deleteMany({ where: { id: { in: customerIds } } }).catch(() => {})
  await db.product.deleteMany({ where: { id: { in: productIds } } }).catch(() => {})
  await db.partner.deleteMany({ where: { id: { in: [...partnerProfileIds, crudPartnerId].filter(Boolean) } } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: [...userIds, crudUserId].filter(Boolean) } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: [...userIds, crudUserId].filter(Boolean) } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: [...userIds, crudUserId].filter(Boolean) } } }).catch(() => {})
  await db.rolePermission.deleteMany({ where: { role: { name: { startsWith: 'MGR_PB_' } } } }).catch(() => {})
  await db.rolePermission.deleteMany({ where: { role: { name: { startsWith: 'PST_PB_' } } } }).catch(() => {})
  await db.role.deleteMany({ where: { name: { startsWith: 'MGR_PB_' } } }).catch(() => {})
  await db.role.deleteMany({ where: { name: { startsWith: 'PST_PB_' } } }).catch(() => {})
  // نقش‌های PARTNER و ADMIN مشترک با seed هستند — عمداً حذف نمی‌شوند (قاعدهٔ additive)
  await db.$disconnect()
})

test('۱) لیست محصولات — شریک A فقط کالای خودش را می‌بیند (نه B، نه بی‌شریک)', async () => {
  const { status, body } = await callProducts(tokenA)
  assert.equal(status, 200)
  assert.equal(body.ok, true)
  const data = body.data as Array<{ id: string }>
  const ids = data.map(p => p.id)
  assert.ok(ids.includes(productAId), 'کالای خودش باید دیده شود')
  assert.ok(!ids.includes(productBId), 'کالای شریک B نباید دیده شود — نشت اطلاعات!')
  assert.ok(!ids.includes(productNId), 'کالای بی‌شریک نباید دیده شود')
})

test('۲) جزئیات محصول — کالای شریک دیگر و کالای بی‌شریک → 404 (بدون افشای وجود)', async () => {
  const own = await callProduct(tokenA, productAId)
  assert.equal(own.status, 200)
  const other = await callProduct(tokenA, productBId)
  assert.equal(other.status, 404, 'کالای شریک B باید 404 بدهد نه 403/200')
  const neutral = await callProduct(tokenA, productNId)
  assert.equal(neutral.status, 404, 'کالای بی‌شریک باید 404 بدهد')
})

test('۳) انبار — شریک A فقط موجودی و لات کالای خودش را می‌بیند', async () => {
  // توجه: پاسخ انبار «id کالا» را برنمی‌گرداند — تطبیق با sku (خود پاسخ API قرارداد است)
  const bal = await callInventory(tokenA)
  assert.equal(bal.status, 200)
  const balances = bal.body.data as { balances: Array<{ product: { sku: string } }> }
  const balSkus = balances.balances.map(b => b.product.sku)
  assert.ok(balSkus.includes(skuA), 'موجودی کالای خودش باید دیده شود')
  assert.ok(!balSkus.includes(skuB), 'موجودی کالای شریک B نباید دیده شود — نشت اطلاعات!')

  const lots = await callInventory(tokenA, '?type=lots')
  assert.equal(lots.status, 200)
  const lotRows = lots.body.data as { lots: Array<{ product: { sku: string } }> }
  const lotSkus = lotRows.lots.map(l => l.product.sku)
  assert.ok(lotSkus.includes(skuA))
  assert.ok(!lotSkus.includes(skuB), 'لات کالای شریک B نباید دیده شود — نشت اطلاعات!')
})

test('۴) سفارش‌ها — شریک A فقط سفارش حاوی کالای خودش را می‌بیند؛ سفارش شریک B → 403', async () => {
  const list = await callOrders(tokenA)
  assert.equal(list.status, 200)
  const rows = list.body.data as Array<{ id: string }>
  const ids = rows.map(o => o.id)
  assert.ok(ids.includes(orderAId), 'سفارش حاوی کالای خودش باید دیده شود')
  assert.ok(!ids.includes(orderBId), 'سفارش شریک B نباید دیده شود — نشت اطلاعات!')

  const detailOther = await callOrder(tokenA, orderBId)
  assert.equal(detailOther.status, 403, 'جزئیات سفارش شریک B باید 403 بدهد')
  const detailOwn = await callOrder(tokenA, orderAId)
  assert.equal(detailOwn.status, 200, 'جزئیات سفارش خودش باید 200 بدهد')
  const items = (detailOwn.body.data as { items: Array<{ productId: string }> }).items
  assert.ok(items.some(i => i.productId === productAId))
})

test('۵) گزارش‌ها — فروش فقط کالای خودش؛ receivables و groupBy=customer مسدود', async () => {
  const sales = await callReports(tokenA, '?type=sales&groupBy=product')
  assert.equal(sales.status, 200)
  const rows = sales.body.data as Array<{ id: string; qtyBase: number; revenueRls: number }>
  assert.deepEqual(rows.map(r => r.id), [productAId], 'فروش شریک A فقط کالای خودش — فقط سفارش تحویل‌شده شمرده می‌شود')
  assert.ok(rows[0].qtyBase >= 1)
  assert.ok(rows[0].revenueRls > 0)

  const receivables = await callReports(tokenA, '?type=receivables')
  assert.equal(receivables.status, 403)
  assert.equal(receivables.body.error?.code, 'FORBIDDEN_REPORT_TYPE', 'مطالبات مشتریان برای شریک مسدود است')

  const byCustomer = await callReports(tokenA, '?type=sales&groupBy=customer')
  assert.equal(byCustomer.status, 403, 'گروه‌بندی بر اساس مشتری برای شریک مسدود است')

  const inv = await callReports(tokenA, '?type=inventory')
  assert.equal(inv.status, 200)
  const invRows = inv.body.data as { balances: Array<{ product: { sku: string } }> }
  const invSkus = invRows.balances.map(b => b.product.sku)
  assert.ok(invSkus.includes(skuA))
  assert.ok(!invSkus.includes(skuB), 'گزارش موجودی شریک B نباید دیده شود — نشت اطلاعات!')
})

test('۶) /api/partners/me/reports — موجودی/فروش/عودت فقط کالاهای خودش', async () => {
  const r = await callPartnerMeReports(tokenA)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  const data = r.body.data as {
    partner: { id: string; businessName: string }
    inventory: Array<{ productId: string }>
    sales: { totalRls: number; totalQtyBase: number; byProduct: Array<{ productId: string; qtyBase: number }> }
    returns: { totalQtyBase: number; count: number; byProduct: Array<{ productId: string; qtyBase: number }> }
  }
  assert.equal(data.partner.id, partnerAId)
  assert.ok(data.inventory.some(i => i.productId === productAId), 'موجودی کالای خودش')
  assert.ok(!data.inventory.some(i => i.productId === productBId), 'موجودی شریک B نباید دیده شود — نشت اطلاعات!')
  assert.ok(data.sales.totalRls > 0, 'فروش سفارش تحویل‌شده باید شمرده شود')
  assert.ok(data.sales.byProduct.some(p => p.productId === productAId && p.qtyBase >= 1))
  assert.ok(!data.sales.byProduct.some(p => p.productId === productBId), 'فروش شریک B نباید دیده شود — نشت اطلاعات!')
  assert.ok(data.returns.count >= 1, 'مرجوعی ثبت‌شده باید شمرده شود')
  assert.ok(data.returns.byProduct.some(p => p.productId === productAId && p.qtyBase === 2))
  // شریک B هم می‌تواند گزارش خودش را بگیرد — بدون دادهٔ A
  const rb = await callPartnerMeReports(tokenB)
  assert.equal(rb.status, 200)
  const db1 = rb.body.data as { partner: { id: string }; inventory: Array<{ productId: string }> }
  assert.equal(db1.partner.id, partnerBId)
  assert.ok(db1.inventory.some(i => i.productId === productBId))
  assert.ok(!db1.inventory.some(i => i.productId === productAId), 'موجودی شریک A نباید برای B دیده شود — نشت اطلاعات!')
})

test('۷) شریک بدون پروفایل → 403 NO_PARTNER_PROFILE (تشخیص‌پذیر، نه دادهٔ خالی)', async () => {
  const r = await callProducts(tokenD)
  assert.equal(r.status, 403)
  assert.equal(r.body.error?.code, 'NO_PARTNER_PROFILE')
})

test('۸) شریک غیرفعال → 403 PARTNER_INACTIVE', async () => {
  const r = await callProducts(tokenC)
  assert.equal(r.status, 403)
  assert.equal(r.body.error?.code, 'PARTNER_INACTIVE')
})

test('۹) کاربر داخلی بدون نقش PARTNER — بدون فیلتر (رفتار فعلی دست‌نخورده)', async () => {
  const r = await callProducts(tokenStaff)
  assert.equal(r.status, 200)
  const ids = (r.body.data as Array<{ id: string }>).map(p => p.id)
  assert.ok(ids.includes(productAId), 'کالای شریک A برای تیم داخلی قابل مشاهده است')
  assert.ok(ids.includes(productBId), 'کالای شریک B برای تیم داخلی قابل مشاهده است')
  assert.ok(ids.includes(productNId), 'کالای بی‌شریک برای تیم داخلی قابل مشاهده است')
})

test('۱۰) CRUD شرکا — ایجاد/فهرست/ویرایش/حذف + گاردهای امنیتی', async () => {
  // ایجاد با مدیر فروش (partners.manage) — نقش PARTNER هم به کاربر داده می‌شود
  const newUser = await db.user.create({ data: { phone: `09${SFX.slice(-8)}Z`.slice(0, 15), name: 'کاربر شریک جدید', passwordHash: 'test', phoneVerified: true } })
  crudUserId = newUser.id
  const created = await callPartnerCreate(tokenMgr, { userId: newUser.id, businessName: 'بازرگانی تست CRUD', contactPhone: '09120000000' })
  assert.equal(created.status, 201, `ایجاد شریک باید 201 بدهد — خطا: ${JSON.stringify(created.body)}`)
  crudPartnerId = (created.body.data as { id: string }).id
  const withRole = await db.userRole.findUnique({
    where: { userId_roleId: { userId: newUser.id, roleId: (await db.role.findUnique({ where: { name: 'PARTNER' } }))!.id } },
  })
  assert.ok(withRole, 'نقش PARTNER باید هنگام ایجاد به کاربر اختصاص یابد')
  const createdPartner = await db.partner.findUnique({ where: { id: crudPartnerId } })
  assert.ok(createdPartner, 'پروفایل Partner باید ساخته شده باشد')

  // پروفایل تکراری → 409
  const dup = await callPartnerCreate(tokenMgr, { userId: newUser.id, businessName: 'پروفایل تکراری' })
  assert.equal(dup.status, 409)
  assert.equal(dup.body.error?.code, 'PARTNER_EXISTS')

  // فهرست با مدیر فروش
  const list = await callPartners(tokenMgr, '?q=CRUD')
  assert.equal(list.status, 200)
  const rows = list.body.data as Array<{ id: string; businessName: string; user: { id: string } }>
  assert.ok(rows.some(p => p.id === crudPartnerId && p.user.id === newUser.id))

  // شریک تجاری نباید به CRUD شرکا دسترسی داشته باشد
  const forbidden = await callPartners(tokenA)
  assert.equal(forbidden.status, 403)

  // ویرایش — غیرفعال‌سازی
  const updated = await callPartnerDetail(tokenMgr, crudPartnerId, 'PUT', { isActive: false, notes: 'غیرفعال برای تست' })
  assert.equal(updated.status, 200)
  assert.equal((updated.body.data as { isActive: boolean }).isActive, false)

  // حذف توسط مدیر فروش (بدون نقش ADMIN) → 403 ADMIN_ONLY
  const delByMgr = await callPartnerDetail(tokenMgr, crudPartnerId, 'DELETE')
  assert.equal(delByMgr.status, 403)
  assert.equal(delByMgr.body.error?.code, 'ADMIN_ONLY')

  // حذف توسط مدیر کل — شریک بدون کالا → موفق
  const del = await callPartnerDetail(tokenAdmin, crudPartnerId, 'DELETE')
  assert.equal(del.status, 200, `حذف شریک بی‌کالا باید موفق شود — خطا: ${JSON.stringify(del.body)}`)
  crudPartnerId = '' // حذف شد — از لیست پاکسازی خارج شود

  // حذف شریک دارای کالا → 409 PARTNER_HAS_PRODUCTS
  const delWithProducts = await callPartnerDetail(tokenAdmin, partnerAId, 'DELETE')
  assert.equal(delWithProducts.status, 409)
  assert.equal(delWithProducts.body.error?.code, 'PARTNER_HAS_PRODUCTS')
  const stillThere = await db.partner.findUnique({ where: { id: partnerAId } })
  assert.ok(stillThere, 'شریک دارای کالا نباید حذف شود')
})
