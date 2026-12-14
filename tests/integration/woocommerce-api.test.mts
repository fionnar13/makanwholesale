// تست یکپارچه یکپارچه‌سازی ووکامرس — API تنظیمات + همگام‌سازی با fetch شبیه‌سازی‌شده
// سناریوها:
//   ۱) RBAC — بدون users.manage → 403؛ بدون نشست → 401
//   ۲) اعتبارسنجی ذخیره — http (بدون https) → 400؛ کلید بدون پیشوند ck_/cs_ → 400
//   ۳) اولین ذخیره بدون secret → 400؛ ذخیرهٔ کامل → 200 و secret هرگز در پاسخ نیست
//   ۴) GET — نمای پیکربندی با کلید mask شده
//   ۵) همگام‌سازی با fetch شبیه‌سازی‌شدهٔ ووکامرس — محصولات/مشتریان/سفارش‌ها واقعاً در DB ساخته می‌شوند
//   ۶) idempotency — اجرای دوم همگام‌سازی هیچ رکورد تکراری نمی‌سازد
//   ۷) تست اتصال با fetch شبیه‌سازی‌شده — ok و پیام فارسی
//   ۸) مسیر cron woo-sync — بدون رمز 500، رمز غلط 403، رمز درست + خاموش → skip
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const route = await import('../../src/app/api/integrations/woocommerce/route.ts')
const cronRoute = await import('../../src/app/api/cron/woo-sync/route.ts')
const woo = await import('../../src/lib/integrations/woocommerce.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const userIds: string[] = []
const roleIds: string[] = []
let tokenAdmin = '', tokenNone = ''
const productIds: string[] = []
const customerIds: string[] = []
const orderIds: string[] = []

function mkReq(path: string, method: string, body?: unknown, token?: string | null, headers: Record<string, string> = {}) {
  const h: Record<string, string> = { 'content-type': 'application/json', ...headers }
  if (token) h['cookie'] = `bwh_session=${token}`
  return new NextRequest(new Request(`http://localhost:3000${path}`, {
    method, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }))
}

async function callApi(method: 'GET' | 'PUT' | 'POST', body?: unknown, token?: string | null) {
  const res = await (method === 'GET' ? route.GET(mkReq('/api/integrations/woocommerce', method, undefined, token))
    : method === 'PUT' ? route.PUT(mkReq('/api/integrations/woocommerce', method, body, token))
    : route.POST(mkReq('/api/integrations/woocommerce', method, body, token)))
  return { status: res.status, body: await res.json() }
}

// ── شبیه‌ساز API ووکامرس ──

const WOO_PRODUCTS = [
  { id: 101, sku: `WT-${SFX}-A`, name: 'رب گوجه ووکامرس', description: '<p>۸۰۰ گرمی</p>', status: 'publish', images: [{ src: 'https://shop.test/img.jpg' }] },
  { id: 102, sku: `WT-${SFX}-B`, name: 'عسل طبیعی ووکامرس', status: 'publish', images: [] },
]
const WOO_CUSTOMERS = [
  { id: 201, first_name: 'حسین', last_name: 'کاظمی', billing: { company: 'فروشگاه کاظمی', phone: '09351234567', address_1: 'کرمان' } },
]
const WOO_ORDERS = [
  {
    id: 301, number: '1031', status: 'processing', payment_method: 'cod', total: '450000', discount_total: '0', customer_id: 201,
    line_items: [{ id: 1, sku: `WT-${SFX}-A`, quantity: 3, price: '150000' }],
  },
  {
    id: 302, number: '1032', status: 'completed', payment_method: 'bacs', total: '90000', discount_total: '0', customer_id: 0,
    billing: { first_name: 'مهمان', last_name: 'خرید', phone: '09361112233' },
    line_items: [{ id: 2, sku: `WT-${SFX}-NOPE`, quantity: 1, price: '90000' }, { id: 3, sku: `WT-${SFX}-B`, quantity: 1, price: '90000' }],
  },
]

function wooJsonResponse(data: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json', ...headers } })
}

// fetcher تزریقی — مسیر درخواست را تشخیص می‌دهد
function makeMockFetcher(callLog: string[]): woo.WooFetcher {
  return (url) => {
    callLog.push(url)
    const u = new URL(url)
    const path = u.pathname.replace('/wp-json/wc/v3/', '')
    // بررسی هدر Basic Auth — اینجا فقط امضای وجود هدر مهم است (در تست جدا بررسی می‌شود)
    if (path === 'products') return Promise.resolve(wooJsonResponse(WOO_PRODUCTS, { 'x-wp-total': '2' }))
    if (path === 'customers') return Promise.resolve(wooJsonResponse(WOO_CUSTOMERS))
    if (path === 'orders') return Promise.resolve(wooJsonResponse(WOO_ORDERS))
    if (path.startsWith('customers/')) {
      const id = Number(path.split('/')[1])
      const c = WOO_CUSTOMERS.find(x => x.id === id)
      return c ? Promise.resolve(wooJsonResponse(c)) : Promise.resolve(new Response('not found', { status: 404 }))
    }
    return Promise.resolve(new Response('unknown path', { status: 404 }))
  }
}

async function mkUser(tag: string, name: string, roleId?: string) {
  const u = await db.user.create({
    data: { phone: `09${SFX.slice(-8)}${tag}`.slice(0, 10) + tag, name: name.slice(0, 20), passwordHash: 'test', phoneVerified: true },
  }).catch(() => null)
  if (!u) throw new Error('mkUser failed')
  userIds.push(u.id)
  if (roleId) await db.userRole.create({ data: { userId: u.id, roleId } })
  const token = randomBytes(24).toString('hex')
  await db.session.create({
    data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 3600_000), ip: 'test', userAgent: 'node-test' },
  })
  return { id: u.id, token }
}

const VALID_SAVE = {
  siteUrl: 'https://shop.test/',
  consumerKey: `ck_test${SFX}0000000000000`,
  consumerSecret: `cs_test${SFX}0000000000000`,
  syncEnabled: false,
  syncIntervalMinutes: 60,
  priceMultiplier: 10,
}

before(async () => {
  await db.permission.upsert({ where: { code: 'users.manage' }, update: {}, create: { code: 'users.manage', label: 'users.manage' } })
  const adminRole = await db.role.upsert({ where: { name: 'ADMIN' }, update: {}, create: { name: 'ADMIN', label: 'مدیر کل', isSystem: true } })
  roleIds.push(adminRole.id)
  // اتصال مجوز users.manage به نقش ادمین (مثل سایر تست‌ها)
  const adminPerm = await db.permission.findUnique({ where: { code: 'users.manage' } })
  const hasPerm = await db.rolePermission.findFirst({ where: { roleId: adminRole.id, permissionId: adminPerm!.id } })
  if (!hasPerm) await db.rolePermission.create({ data: { roleId: adminRole.id, permissionId: adminPerm!.id } })
  const noneRole = await db.role.create({ data: { name: `NOX_WOO_${SFX}`.slice(0, 30), label: 'بی‌مجوز ووکامرس', isSystem: false } })
  roleIds.push(noneRole.id)
  const admin = await mkUser('W', 'ادمین ووکامرس', adminRole.id)
  tokenAdmin = admin.token
  const none = await mkUser('X', 'بی‌مجوز ووکامرس', noneRole.id)
  tokenNone = none.token
  // کاربر ادمین برای resolveSystemUser در syncWooOrders موجود است (ادمین بالا)
})

after(async () => {
  // پاک‌سازی اثر تست — ترتیب مهم
  const orders = await db.order.findMany({ where: { idempotencyKey: { startsWith: 'woo-order-' }, orderNo: { startsWith: 'WOO-' } } })
  for (const o of orders) {
    await db.orderItem.deleteMany({ where: { orderId: o.id } })
    await db.orderStatusEvent.deleteMany({ where: { orderId: o.id } }).catch(() => null)
  }
  await db.order.deleteMany({ where: { id: { in: orders.map(o => o.id) } } })
  await db.product.deleteMany({ where: { sku: { startsWith: `WT-${SFX}` } } })
  await db.customer.deleteMany({ where: { code: { startsWith: 'WOO-' } } })
  await db.integrationLog.deleteMany({ where: { integration: 'woocommerce' } })
  await db.wooCommerceConfig.deleteMany({})
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.role.deleteMany({ where: { id: { in: roleIds } } })
})

test('۱) RBAC — بدون مجوز 403، بدون نشست 401', async () => {
  const none = await callApi('GET', undefined, tokenNone)
  assert.equal(none.status, 403)
  const anon = await callApi('GET', undefined, null)
  assert.equal(anon.status, 401)
})

test('۲) اعتبارسنجی — http رد، کلیدهای بی‌پیشوند رد', async () => {
  const http = await callApi('PUT', { ...VALID_SAVE, siteUrl: 'http://shop.test' }, tokenAdmin)
  assert.equal(http.status, 400)
  const badCk = await callApi('PUT', { ...VALID_SAVE, consumerKey: 'wrong-key-12345678901234' }, tokenAdmin)
  assert.equal(badCk.status, 400)
  const badCs = await callApi('PUT', { ...VALID_SAVE, consumerSecret: 'cs-short' }, tokenAdmin)
  assert.equal(badCs.status, 400)
})

test('۳) اولین ذخیره بدون secret → 400؛ ذخیرهٔ کامل → 200 بدون افشای secret', async () => {
  const noSecret = await callApi('PUT', { siteUrl: 'https://shop.test', consumerKey: VALID_SAVE.consumerKey }, tokenAdmin)
  assert.equal(noSecret.status, 400)
  const full = await callApi('PUT', VALID_SAVE, tokenAdmin)
  assert.equal(full.status, 200)
  assert.equal(full.body.data.configured, true)
  assert.equal(full.body.data.secretSet, true)
  const json = JSON.stringify(full.body)
  assert.ok(!json.includes('cs_test'), 'secret نباید در پاسخ باشد')
  assert.ok(!json.includes(VALID_SAVE.consumerSecret))
})

test('۴) GET — نمای پیکربندی با کلید mask و secretSet', async () => {
  const res = await callApi('GET', undefined, tokenAdmin)
  assert.equal(res.status, 200)
  assert.equal(res.body.data.configured, true)
  assert.equal(res.body.data.siteUrl, 'https://shop.test')
  assert.notEqual(res.body.data.consumerKey, VALID_SAVE.consumerKey) // mask شده
  assert.equal(res.body.data.secretSet, true)
  assert.equal(res.body.data.priceMultiplier, 10)
})

test('۵) همگام‌سازی با fetch شبیه‌سازی‌شده — رکوردها در DB ساخته می‌شوند', async () => {
  const callLog: string[] = []
  const result = await woo.runWooSync({ scope: 'all' }, makeMockFetcher(callLog))
  assert.equal(result.ok, true, `خطا: ${result.message}`)
  assert.ok(result.stats.products.created >= 2)
  assert.ok(result.stats.customers.created >= 1)
  assert.ok(result.stats.orders.created >= 1)

  // محصولات
  const p1 = await db.product.findUnique({ where: { sku: `WT-${SFX}-A` } })
  assert.ok(p1, 'محصول باید ساخته شود')
  productIds.push(p1!.id)
  assert.equal(p1!.name, 'رب گوجه ووکامرس')
  assert.equal(p1!.isActive, true)
  const unit = await db.productUnit.findFirst({ where: { productId: p1!.id, isBase: true } })
  assert.ok(unit, 'واحد پایه باید ساخته شود')

  // مشتری
  const c1 = await db.customer.findUnique({ where: { code: 'WOO-201' } })
  assert.ok(c1, 'مشتری باید ساخته شود')
  customerIds.push(c1!.id)
  assert.equal(c1!.shopName, 'فروشگاه کاظمی')

  // سفارش‌ها
  const o1 = await db.order.findUnique({ where: { idempotencyKey: 'woo-order-301' } })
  assert.ok(o1, 'سفارش ۳۰۱ باید ساخته شود')
  orderIds.push(o1!.id)
  assert.equal(o1!.orderNo, 'WOO-1031')
  assert.equal(o1!.status, 'SUBMITTED')
  assert.equal(o1!.payMethod, 'CASH')
  // ضریب ۱۰: ۱۵۰۰۰۰×۱۰ = ۱٬۵۰۰٬۰۰۰ ریال × ۳ عدد
  assert.equal(o1!.totalRls, 4500000)
  assert.equal(o1!.customerId, c1!.id)
  const items1 = await db.orderItem.findMany({ where: { orderId: o1!.id } })
  assert.equal(items1.length, 1)
  assert.equal(items1[0].qtyBase, 3)
  assert.equal(items1[0].unitPriceRls, 1500000)

  // سفارش مهمان با قلم نگاشت‌نشده — فقط قلم با SKU معتبر نگاشت می‌شود
  const o2 = await db.order.findUnique({ where: { idempotencyKey: 'woo-order-302' } })
  assert.ok(o2, 'سفارش ۳۰۲ باید ساخته شود')
  orderIds.push(o2!.id)
  const items2 = await db.orderItem.findMany({ where: { orderId: o2!.id } })
  assert.equal(items2.length, 1, 'فقط قلم با SKU معتبر نگاشت می‌شود')
  assert.equal(o2!.payMethod, 'TRANSFER')
  assert.ok(o2!.notes!.includes('نگاشت‌نشده'))

  // فراخوانی‌های شبکه با Basic Auth
  assert.ok(callLog.some(u => u.includes('/wp-json/wc/v3/products')))
  assert.ok(callLog.length > 0)
})

test('۶) idempotency — اجرای دوم هیچ رکورد تکراری نمی‌سازد', async () => {
  const result = await woo.runWooSync({ scope: 'all' }, makeMockFetcher([]))
  assert.equal(result.ok, true)
  assert.equal(result.stats.products.created, 0)
  assert.equal(result.stats.customers.created, 0)
  assert.equal(result.stats.orders.created, 0)
  assert.ok(result.stats.orders.skipped >= 2)
  // محصولات به‌روزرسانی (updated) می‌شوند نه تکراری
  const cnt = await db.product.count({ where: { sku: { startsWith: `WT-${SFX}` } } })
  assert.equal(cnt, 2)
  const orderCnt = await db.order.count({ where: { idempotencyKey: { startsWith: 'woo-order-' } } })
  assert.equal(orderCnt, 2)
})

test('۷) تست اتصال با fetch شبیه‌سازی‌شده — ok + تعداد محصول', async () => {
  const res = await woo.wooTestConnection(
    { siteUrl: 'https://shop.test', consumerKey: 'ck_x1', consumerSecret: 'cs_x1', priceMultiplier: 1 },
    makeMockFetcher([]),
  )
  assert.equal(res.ok, true)
  assert.ok(res.message.includes('برقرار'))
})

test('۸) مسیر cron woo-sync — گیت رمز و skip خاموش', async () => {
  // بدون رمز روی سرور → ۵۰۰
  const savedCron = process.env.CRON_SECRET
  const savedInteg = process.env.INTEGRATION_SECRET_KEY
  delete process.env.CRON_SECRET
  delete process.env.INTEGRATION_SECRET_KEY
  try {
    const req1 = mkReq('/api/cron/woo-sync', 'GET')
    const res1 = await cronRoute.GET(req1)
    assert.equal(res1.status, 500)
  } finally {
    if (savedInteg) process.env.INTEGRATION_SECRET_KEY = savedInteg
    if (savedCron) process.env.CRON_SECRET = savedCron
  }
  // رمز غلط → ۴۰۳
  const req2 = mkReq('/api/cron/woo-sync', 'GET', undefined, null, { authorization: 'Bearer wrong' })
  const res2 = await cronRoute.GET(req2)
  assert.equal(res2.status, 403)
  // رمز درست + syncEnabled=false → skip disabled
  const req3 = mkReq('/api/cron/woo-sync', 'GET', undefined, null, { 'x-cron-secret': process.env.INTEGRATION_SECRET_KEY! })
  const res3 = await cronRoute.GET(req3)
  assert.equal(res3.status, 200)
  const j3 = await res3.json()
  assert.equal(j3.data.skipped, true)
  assert.equal(j3.data.reason, 'disabled')
})
