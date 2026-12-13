// تست یکپارچه باشگاه مشتریان + تاریخچه خرید + فیلتر سطح + گزارش RFM — فاز تکمیل مشتریان
// الگوی transfer-api.test.mts — فراخوانی مستقیم Route Handler با NextRequest و نشست واقعی
//
// سناریوها:
//   ۱) شارژ امتیاز از صدور فاکتور قطعی (ensureInvoice DELIVERY) — ۲۵٬۰۰۰٬۰۰۰ ریال = ۲۵ امتیاز = نقره‌ای
//   ۲) عدم شارژ دوگانه — فراخوانی مجدد ensureInvoice (مسیر keep) امتیاز را تغییر نمی‌دهد
//   ۳) فیلتر سطح در لیست مشتریان (?tier=SILVER) — مشتری نقره‌ای می‌آید، برنزی نمی‌آید
//   ۴) تاریخچه خرید — همهٔ سفارش‌ها با اقلام و فاکتور + خلاصهٔ صحیح
//   ۵) RFM در پروندهٔ مشتری + گزارش customer-rfm — گروه قطعی با now واقعی (خرید امروز → تازه‌وارد/وفادار)
//   ۶) RBAC — گزارش RFM بدون reports.view → 403؛ تاریخچه با مشتری بیرون از دامنهٔ ویزیتور → 403
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { ensureInvoice } = await import('../../src/lib/invoices.ts')
const customersRoute = await import('../../src/app/api/customers/route.ts')
const customerDetailRoute = await import('../../src/app/api/customers/[id]/route.ts')
const historyRoute = await import('../../src/app/api/customers/[id]/history/route.ts')
const rfmRoute = await import('../../src/app/api/reports/customer-rfm/route.ts')

const PERMS_MGR = ['reports.view', 'customers.view', 'customers.manage', 'orders.view']
const PERMS_FIELD = ['customers.view', 'orders.create']
const PERMS_NONE = ['dashboard.view']
const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

const userIds: string[] = []
const roleIds: string[] = []
const customerIds: string[] = []
const orderIds: string[] = []
let tokenMgr = '', tokenNone = '', tokenForeign = ''
let customerId = '', otherCustomerId = ''
let orderId1 = '', orderId2 = ''

function apiReq(path: string, opts: { method?: string; token?: string | null; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.token) headers['cookie'] = `bwh_session=${opts.token}`
  return new NextRequest(new Request(`http://localhost:3000${path}`, {
    method: opts.method ?? 'GET',
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  }))
}

type JsonRes = { status: number; body: { ok: boolean; data?: any; error?: { code: string; message: string } } }
async function get(path: string, token: string): Promise<JsonRes> {
  const res = await importRoute(path, { token })
  return { status: res.status, body: await res.json() }
}

// مسیریابی دستی به Handler مناسب بر اساس الگوی مسیر
async function importRoute(path: string, opts: { token?: string | null; method?: string; body?: unknown }): Promise<Response> {
  if (path.startsWith('/api/reports/customer-rfm')) return rfmRoute.GET(apiReq(path, opts) as NextRequest)
  if (path.startsWith('/api/customers?') || path === '/api/customers') return customersRoute.GET(apiReq(path, opts) as NextRequest)
  const m = path.match(/^\/api\/customers\/([^/]+)\/history$/)
  if (m) return historyRoute.GET(apiReq(path, opts) as NextRequest, { params: Promise.resolve({ id: m[1] }) })
  const m2 = path.match(/^\/api\/customers\/([^/]+)$/)
  if (m2) return customerDetailRoute.GET(apiReq(path, opts) as NextRequest, { params: Promise.resolve({ id: m2[1] }) })
  throw new Error('unknown path ' + path)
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
  for (const code of [...new Set([...PERMS_MGR, ...PERMS_FIELD, ...PERMS_NONE])]) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  const mkRole = async (name: string, perms: string[]) => {
    const role = await db.role.create({ data: { name, label: `نقش تست ${name}`, isSystem: false } })
    roleIds.push(role.id)
    for (const code of perms) {
      const p = await db.permission.findUnique({ where: { code } })
      await db.rolePermission.create({ data: { roleId: role.id, permissionId: p!.id } })
    }
    return role.id
  }
  const mgrRole = await mkRole(`MGR_LYT_${SFX}`, PERMS_MGR)
  const fieldRole = await mkRole(`FLD_LYT_${SFX}`, PERMS_FIELD)
  const noneRole = await mkRole(`NOX_LYT_${SFX}`, PERMS_NONE)
  tokenMgr = (await mkUser('M', 'مدیر باشگاه تست', mgrRole)).token
  tokenNone = (await mkUser('N', 'بی‌مجوز باشگاه تست', noneRole)).token
  const field = await mkUser('F', 'ویزیتور میدانی باشگاه', fieldRole)
  // ویزیتور خارج از دامنه — مجوز customers.view دارد ولی مسئول این مشتری نیست
  tokenForeign = (await mkUser('X', 'ویزیتور خارج از دامنه', fieldRole)).token

  const c = await db.customer.create({ data: { code: `LYT-${SFX}`, shopName: 'فروشگاه باشگاه تست', phone: `021${SFX.slice(-8)}1`, salesRepId: field.id, createdById: field.id } })
  customerId = c.id
  customerIds.push(c.id)
  const c2 = await db.customer.create({ data: { code: `LYX-${SFX}`, shopName: 'فروشگاه دیگر تست', phone: `021${SFX.slice(-8)}2` } })
  otherCustomerId = c2.id
  customerIds.push(c2.id)

  // سفارش تحویل‌شدهٔ ۲۵٬۰۰۰٬۰۰۰ ریال (۲٫۵ میلیون تومان = ۲۵ امتیاز → نقره‌ای)
  const o1 = await db.order.create({
    data: { orderNo: `LYT-${SFX}-1`, customerId, createdById: field.id, status: 'DELIVERED', totalRls: 25_000_000, deliveredAt: new Date() },
  })
  orderId1 = o1.id
  orderIds.push(o1.id)
  // سفارش ۶٬۰۰۰٬۰۰۰ ریال — بدون فاکتور (باید در تاریخچه بیاید ولی امتیاز ندارد)
  const o2 = await db.order.create({
    data: { orderNo: `LYT-${SFX}-2`, customerId, createdById: field.id, status: 'DELIVERED', totalRls: 6_000_000, deliveredAt: new Date() },
  })
  orderId2 = o2.id
  orderIds.push(o2.id)
})

after(async () => {
  await db.invoice.deleteMany({ where: { orderId: { in: orderIds } } })
  // سند بدهی INVOICE که ensureInvoice در دفتر مشتری ثبت کرده — پیش از حذف مشتری پاک شود
  await db.customerLedger.deleteMany({ where: { customerId: { in: customerIds } } })
  await db.order.deleteMany({ where: { id: { in: orderIds } } })
  await db.customer.deleteMany({ where: { id: { in: customerIds } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } })
  await db.role.deleteMany({ where: { id: { in: roleIds } } })
})

test('شارژ امتیاز از صدور فاکتور قطعی — ۲۵ امتیاز و سطح نقره‌ای، درون یک تراکنش', async () => {
  const beforeCustomer = await db.customer.findUnique({ where: { id: customerId } })
  assert.equal(beforeCustomer!.loyaltyPoints, 0)
  assert.equal(beforeCustomer!.clubTier, 'BRONZE')

  const res = await db.$transaction(tx => ensureInvoice(tx, orderId1, 'DELIVERY'))
  assert.equal(res.plan.ledger, true)

  const afterCustomer = await db.customer.findUnique({ where: { id: customerId } })
  assert.equal(afterCustomer!.loyaltyPoints, 25) // ۲٬۵۰۰٬۰۰۰ تومان ÷ ۱۰۰ هزار
  assert.equal(afterCustomer!.clubTier, 'SILVER') // آستانهٔ ۱۲
})

test('فراخوانی مجدد ensureInvoice (مسیر keep) — بدون شارژ دوگانه', async () => {
  const res = await db.$transaction(tx => ensureInvoice(tx, orderId1, 'DELIVERY'))
  assert.equal(res.created, false)
  const c = await db.customer.findUnique({ where: { id: customerId } })
  assert.equal(c!.loyaltyPoints, 25) // دست‌نخورده
  assert.equal(c!.clubTier, 'SILVER')
})

test('فیلتر سطح باشگاه در لیست مشتریان — ?tier=SILVER', async () => {
  const silver = await get(`/api/customers?tier=SILVER`, tokenMgr)
  assert.equal(silver.status, 200)
  const ids: string[] = silver.body.data.map((r: { id: string }) => r.id)
  assert.ok(ids.includes(customerId), 'مشتری نقره‌ای باید در فیلتر باشد')
  assert.ok(!ids.includes(otherCustomerId), 'مشتری برنزی نباید باشد')
  // ردیف شامل امتیاز و سطح است
  const row = silver.body.data.find((r: { id: string }) => r.id === customerId)
  assert.equal(row.loyaltyPoints, 25)
  assert.equal(row.clubTier, 'SILVER')
  // فیلتر طلایی — خالی از این مشتریان تست
  const gold = await get(`/api/customers?tier=GOLD`, tokenMgr)
  const goldIds: string[] = gold.body.data.map((r: { id: string }) => r.id)
  assert.ok(!goldIds.includes(customerId))
})

test('تاریخچه خرید — همهٔ سفارش‌ها با اقلام و فاکتور + خلاصه', async () => {
  const h = await get(`/api/customers/${customerId}/history`, tokenMgr)
  assert.equal(h.status, 200)
  const d = h.body.data
  assert.equal(d.summary.ordersCount, 2)
  assert.equal(d.summary.deliveredCount, 2)
  // فقط سفارش فاکتوردار ۲۵م شارژ شده؛ جمع خلاصه از سفارش‌های تحویل‌شده است (۳۱م ریال)
  assert.equal(d.summary.totalRls, 31_000_000)
  assert.ok(d.summary.lastPurchaseAt)
  // سفارش فاکتوردار: invoice و items داخل ردیف
  const withInvoice = d.orders.find((o: { orderNo: string }) => o.orderNo === `LYT-${SFX}-1`)
  assert.ok(withInvoice)
  assert.equal(withInvoice.itemsCount, 0) // سفارش تست بدون قلم — صفر معتبر
  assert.ok(withInvoice.invoice)
  assert.equal(withInvoice.invoice.totalRls, 25_000_000)
  const noInvoice = d.orders.find((o: { orderNo: string }) => o.orderNo === `LYT-${SFX}-2`)
  assert.ok(noInvoice)
  assert.equal(noInvoice.invoice, null)
})

test('پروندهٔ مشتری — RFM و باشگاه در پاسخ detail', async () => {
  const d = await get(`/api/customers/${customerId}`, tokenMgr)
  assert.equal(d.status, 200)
  assert.equal(d.body.data.loyaltyPoints, 25)
  assert.equal(d.body.data.clubTier, 'SILVER')
  assert.equal(d.body.data.rfm.frequency, 2)
  assert.equal(d.body.data.rfm.monetaryRls, 31_000_000)
  // خرید امروز → تازگی ۰ → اگر ≤۲ خرید: تازه‌وارد
  assert.equal(d.body.data.rfm.segment, 'NEW')
  assert.equal(d.body.data.rfm.segmentLabel, 'تازه‌وارد')
})

test('گزارش customer-rfm — مشتری در خلاصهٔ گروه و ردیف‌ها؛ RBAC ۴۰۳ برای بی‌مجوز', async () => {
  const none = await get(`/api/reports/customer-rfm`, tokenNone)
  assert.equal(none.status, 403)

  const r = await get(`/api/reports/customer-rfm`, tokenMgr)
  assert.equal(r.status, 200)
  const row = r.body.data.customers.find((c: { customerId: string }) => c.customerId === customerId)
  assert.ok(row, 'مشتری تست باید در گزارش باشد')
  assert.equal(row.frequency, 2)
  assert.equal(row.monetaryRls, 31_000_000)
  assert.equal(row.clubTier, 'SILVER')
  assert.equal(row.loyaltyPoints, 25)
  assert.ok(r.body.data.summary.NEW >= 1)
  // فیلتر گروه — AT_RISK احتمالاً خالی است ولی ساختار پاسخ باید درست باشد
  const filtered = await get(`/api/reports/customer-rfm?segment=LOST`, tokenMgr)
  assert.equal(filtered.status, 200)
  const lostIds: string[] = filtered.body.data.customers.map((c: { customerId: string }) => c.customerId)
  assert.ok(!lostIds.includes(customerId))
})

test('کنترل مالکیت — ویزیتور بی‌ربط (با customers.view) تاریخچهٔ مشتری دیگر را نمی‌بیند', async () => {
  const res = await historyRoute.GET(
    apiReq(`/api/customers/${otherCustomerId}/history`, { token: tokenForeign }),
    { params: Promise.resolve({ id: otherCustomerId }) },
  )
  assert.equal(res.status, 403)
  const body = await res.json()
  assert.equal(body.error.code, 'FORBIDDEN')
})
