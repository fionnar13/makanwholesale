// تست یکپارچه گزارش‌های شریک — فاز ۳ بخش D (d3) — فراخوانی مستقیم Route Handlerها
// با NextRequest واقعی و نشست واقعی در دیتابیس (همان الگوی partb-scope-api.test.mts)
//
// پوشش (دستور کارفرما برای d3):
//   ۱) بدون پارامتر — پاسخ دقیقاً همان شکل پیشین (گیت سازگاری؛ بدون pl/expiry/byReason)
//   ۲) reasons=1 → returns.byReason (+ byProduct[].reasons + dispositions)
//   ۳) pl=1 → pl و alias profitLoss با فرمول D3 (اعداد کنترل‌شدهٔ دستی)
//   ۴) expiry=1&horizon=30/90 → نزدیک‌انقضا/منقضی
//   ۵) format=csv → فایل CSV با BOM و دادهٔ خود شریک (نه شریک دیگر)
//   ۶) format=xlsx → فایل باینری zip
//   ۷) /api/partners/[id]/reports (D6) — ADMIN/SALES_MANAGER مجاز؛ PARTNER → 403؛
//      بی‌مجوز → 403؛ شریک ناموجود → 404 PARTNER_NOT_FOUND
//   ۸) [id]/reports با format=csv برای تیم داخلی
//   ۹) پارامترهای نامعتبر → 400 با کد تشخیص‌پذیر
// در CI با PostgreSQL موقت اجرا می‌شود (npm run test:integration — قبل از seed)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const meReportsRoute = await import('../../src/app/api/partners/me/reports/route.ts')
const idReportsRoute = await import('../../src/app/api/partners/[id]/reports/route.ts')

const PARTNER_PERMS = ['products.view.own', 'inventory.view.own', 'reports.view.own', 'orders.view.own']
const D3_PERMS = ['partners.manage']

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const userIds: string[] = []
const productIds: string[] = []
const orderIds: string[] = []
const customerIds: string[] = []
const partnerProfileIds: string[] = []

let tokenA = '', tokenB = '', tokenAdmin = '', tokenMgr = '', tokenVis = ''
let partnerAId = '', partnerBId = ''
let productAId = '', productBId = '', skuA = '', skuB = ''
let orderAId = ''
let lotAId = '', lotMidId = '', lotFarId = '', lotExpId = '', lotRetId = ''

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

type JsonRes = { status: number; body: { ok: boolean; data?: any; error?: { code: string; message: string } } }
async function callMeReports(token: string | null, query = ''): Promise<JsonRes> {
  const res = await meReportsRoute.GET(apiReq(`/api/partners/me/reports${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callIdReports(token: string | null, id: string, query = ''): Promise<JsonRes> {
  const res = await idReportsRoute.GET(apiReq(`/api/partners/${id}/reports${query}`, { token }), idCtx(id))
  return { status: res.status, body: await res.json() }
}
async function callMeFile(token: string, query: string): Promise<{ status: number; contentType: string | null; text: string; bytes: Buffer }> {
  const res = await meReportsRoute.GET(apiReq(`/api/partners/me/reports${query}`, { token }))
  return { status: res.status, contentType: res.headers.get('content-type'), text: await res.text(), bytes: Buffer.from(await res.arrayBuffer()) }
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
  // مجوزها — مستقل از seed
  for (const code of [...new Set([...PARTNER_PERMS, ...D3_PERMS])]) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  const partnerRole = await db.role.upsert({
    where: { name: 'PARTNER' }, update: {},
    create: { name: 'PARTNER', label: 'شریک تجاری (تست d3)', isSystem: false },
  })
  for (const code of PARTNER_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: partnerRole.id, permissionId: p!.id } },
      update: {}, create: { roleId: partnerRole.id, permissionId: p!.id },
    })
  }
  const adminRole = await db.role.upsert({
    where: { name: 'ADMIN' }, update: {},
    create: { name: 'ADMIN', label: 'مدیر کل (تست d3)', isSystem: false },
  })
  for (const code of D3_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: p!.id } },
      update: {}, create: { roleId: adminRole.id, permissionId: p!.id },
    })
  }
  // نقش‌های یکتای تست — در after حذف می‌شوند
  const mgrRole = await db.role.create({ data: { name: `MGR_D3_${SFX}`, label: 'مدیر فروش تست d3', isSystem: false } })
  for (const code of D3_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.create({ data: { roleId: mgrRole.id, permissionId: p!.id } })
  }
  const visRole = await db.role.create({ data: { name: `VIS_D3_${SFX}`, label: 'بی‌مجوز تست d3', isSystem: false } })

  // کاربران + نشست‌ها
  const ua = await mkUser('A', 'شریک d3 تست A', partnerRole.id)
  tokenA = ua.token
  const ub = await mkUser('B', 'شریک d3 تست B', partnerRole.id)
  tokenB = ub.token
  const uadmin = await mkUser('S', 'مدیر کل d3', adminRole.id)
  tokenAdmin = uadmin.token
  const umgr = await mkUser('M', 'مدیر فروش d3', mgrRole.id)
  tokenMgr = umgr.token
  const uvis = await mkUser('V', 'بی‌مجوز d3', visRole.id)
  tokenVis = uvis.token
  const mgrId = umgr.id

  // پروفایل شرکا
  const pa = await db.partner.create({ data: { userId: ua.id, businessName: 'بازرگانی d3 شریک A', contactPhone: `0912${SFX.slice(-7)}` } })
  partnerAId = pa.id; partnerProfileIds.push(pa.id)
  const pb = await db.partner.create({ data: { userId: ub.id, businessName: 'بازرگانی d3 شریک B', contactPhone: `0913${SFX.slice(-7)}` } })
  partnerBId = pb.id; partnerProfileIds.push(pb.id)

  // انبار پیش‌فرض
  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-D3-${SFX}`, name: 'انبار تست d3', isDefault: true } })
  const whId = wh.id

  // کالاها — A1 برای شریک A، B1 برای شریک B
  const prodA = await db.product.create({ data: { sku: `D3-A-${SFX}`, name: 'کالای d3 شریک A', isActive: true, partnerId: partnerAId } })
  productAId = prodA.id; productIds.push(productAId); skuA = prodA.sku
  const prodB = await db.product.create({ data: { sku: `D3-B-${SFX}`, name: 'کالای d3 شریک B', isActive: true, partnerId: partnerBId } })
  productBId = prodB.id; productIds.push(productBId); skuB = prodB.sku

  // موجودی — مستقیم (فیزیکی ۱۰۰ / رزرو ۲۰)
  await db.inventoryBalance.create({ data: { productId: productAId, warehouseId: whId, physicalQtyBase: 100, reservedQtyBase: 20 } })
  await db.inventoryBalance.create({ data: { productId: productBId, warehouseId: whId, physicalQtyBase: 50, reservedQtyBase: 0 } })

  // لات‌ها — انقضای نسبت به اکنون: +۱۰ روز نزدیک؛ +۴۵ فقط در افق ۹۰؛ +۲۰۰ خارج؛ −۵ منقضی؛ لات RESTOCK بدون انقضا
  const now = new Date()
  const d = (days: number) => new Date(now.getTime() + days * 86400000)
  const lotA = await db.inventoryLot.create({ data: { productId: productAId, warehouseId: whId, lotNo: `LOT-D3-A-${SFX}`, initialQtyBase: 100, remainingQtyBase: 100, expiresAt: d(10), costRls: 60_000 } })
  lotAId = lotA.id
  const lotMid = await db.inventoryLot.create({ data: { productId: productAId, warehouseId: whId, lotNo: `LOT-D3-M-${SFX}`, initialQtyBase: 30, remainingQtyBase: 30, expiresAt: d(45), costRls: 61_000 } })
  lotMidId = lotMid.id
  const lotFar = await db.inventoryLot.create({ data: { productId: productAId, warehouseId: whId, lotNo: `LOT-D3-F-${SFX}`, initialQtyBase: 25, remainingQtyBase: 25, expiresAt: d(200), costRls: 62_000 } })
  lotFarId = lotFar.id
  const lotExp = await db.inventoryLot.create({ data: { productId: productAId, warehouseId: whId, lotNo: `LOT-D3-E-${SFX}`, initialQtyBase: 10, remainingQtyBase: 10, expiresAt: d(-5), costRls: null } })
  lotExpId = lotExp.id

  // سفارش‌های تحویل‌شده — مستقیم (دو خط A1 در یک سفارش: ۱۰+۵ واحد)
  const custA = await db.customer.create({ data: { code: `CUS-D3${SFX}A`, shopName: 'مشتری d3 A', phone: `071${SFX.slice(-7)}` } })
  customerIds.push(custA.id)
  const custB = await db.customer.create({ data: { code: `CUS-D3${SFX}B`, shopName: 'مشتری d3 B', phone: `072${SFX.slice(-7)}` } })
  customerIds.push(custB.id)
  const ordA = await db.order.create({ data: { orderNo: `ORD-D3-${SFX}-A`, customerId: custA.id, createdById: mgrId, status: 'DELIVERED', payMethod: 'CASH', totalRls: 1_480_000, itemsCountBase: 15 } })
  orderAId = ordA.id; orderIds.push(ordA.id)
  await db.orderItem.create({ data: { orderId: ordA.id, productId: productAId, unitId: productAId, qtyBase: 10, unitName: 'عدد', unitPriceRls: 100_000, lineTotalRls: 1_000_000, priceSnapshotJson: '{}' } })
  await db.orderItem.create({ data: { orderId: ordA.id, productId: productAId, unitId: productAId, qtyBase: 5, unitName: 'عدد', unitPriceRls: 96_000, lineTotalRls: 480_000, priceSnapshotJson: '{}' } })
  const ordB = await db.order.create({ data: { orderNo: `ORD-D3-${SFX}-B`, customerId: custB.id, createdById: mgrId, status: 'DELIVERED', payMethod: 'CASH', totalRls: 800_000, itemsCountBase: 4 } })
  orderIds.push(ordB.id)
  await db.orderItem.create({ data: { orderId: ordB.id, productId: productBId, unitId: productBId, qtyBase: 4, unitName: 'عدد', unitPriceRls: 200_000, lineTotalRls: 800_000, priceSnapshotJson: '{}' } })

  // COGS — خروج واقعی: ۸ واحد لات ۶۰٬۰۰۰ (۴۸۰٬۰۰۰) + ۳ واحد لات بی‌costRls (شفاف)
  await db.inventoryLedger.create({ data: { productId: productAId, warehouseId: whId, lotId: lotA.id, movement: 'OUT', physDelta: -8, refType: 'ORDER', refId: ordA.id } })
  await db.inventoryLedger.create({ data: { productId: productAId, warehouseId: whId, lotId: lotExp.id, movement: 'OUT', physDelta: -3, refType: 'ADJUST', refId: null } })

  // مرجوعی‌ها — ret1 (RESTOCK با لات RETURN بهای ۵۵٬۰۰۰، reason خالی) و ret2 (SCRAP، reason درخواست)
  const ret1 = await db.returnRequest.create({ data: { returnNo: `RET-D3-${SFX}-1`, orderId: ordA.id, customerId: custA.id, reason: null } })
  await db.returnItem.create({ data: { returnRequestId: ret1.id, productId: productAId, unitId: productAId, qtyBase: 2, reason: null, disposition: 'RESTOCK' } })
  const lotRet = await db.inventoryLot.create({ data: { productId: productAId, warehouseId: whId, lotNo: `RET-D3-${SFX}-A`, initialQtyBase: 2, remainingQtyBase: 2, costRls: 55_000, refType: 'RETURN', refId: ret1.id } })
  lotRetId = lotRet.id
  const ret2 = await db.returnRequest.create({ data: { returnNo: `RET-D3-${SFX}-2`, orderId: ordA.id, customerId: custA.id, reason: 'آسیب در حمل' } })
  await db.returnItem.create({ data: { returnRequestId: ret2.id, productId: productAId, unitId: productAId, qtyBase: 1, reason: null, disposition: 'SCRAP' } })
})

after(async () => {
  // پاکسازی بهترین‌کوشش — به ترتیب وابستگی FK
  await db.inventoryLedger.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryLot.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryBalance.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.returnItem.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.returnRequest.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {})
  await db.orderItem.deleteMany({ where: { orderId: { in: orderIds } } }).catch(() => {})
  await db.order.deleteMany({ where: { id: { in: orderIds } } }).catch(() => {})
  await db.customer.deleteMany({ where: { id: { in: customerIds } } }).catch(() => {})
  await db.auditLog.deleteMany({ where: { entityId: { in: [partnerAId, partnerBId, 'NO-PARTNER-D3'] } } }).catch(() => {})
  await db.product.deleteMany({ where: { id: { in: productIds } } }).catch(() => {})
  await db.partner.deleteMany({ where: { id: { in: partnerProfileIds } } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {})
  for (const prefix of ['MGR_D3_', 'VIS_D3_']) {
    await db.rolePermission.deleteMany({ where: { role: { name: { startsWith: prefix } } } }).catch(() => {})
    await db.role.deleteMany({ where: { name: { startsWith: prefix } } }).catch(() => {})
  }
  // نقش‌های PARTNER و ADMIN مشترک با seed هستند — عمداً حذف نمی‌شوند (قاعدهٔ additive)
  await db.$disconnect()
})

// اعداد انتظاری — همه دستی از دادهٔ setup محاسبه شده‌اند:
//   فروش A: ۱۰×۱۰۰٬۰۰۰ + ۵×۹۶٬۰۰۰ = ۱٬۴۸۰٬۰۰۰ / ۱۵ واحد
//   COGS: ۸×۶۰٬۰۰۰ = ۴۸۰٬۰۰۰؛ لات بی‌هزینه: ۳ واحد
//   مرجوعی: r1 = ۲ واحد RESTOCK، r2 = ۱ واحد SCRAP → ۳ واحد / ۲ ردیف
//   ارزش مرجوعی: قیمت مرجع اولین خط سفارش = ۱۰۰٬۰۰۰ → ۲×۱۰۰٬۰۰۰ + ۱×۱۰۰٬۰۰۰ = ۳۰۰٬۰۰۰
//   اعتبار RESTOCK: ۲×۵۵٬۰۰۰ = ۱۱۰٬۰۰۰
//   سود تخمینی: (۱٬۴۸۰٬۰۰۰ − ۳۰۰٬۰۰۰) − (۴۸۰٬۰۰۰ − ۱۱۰٬۰۰۰) = ۸۱۰٬۰۰۰

test('۱) me/reports بدون پارامتر — دقیقاً همان شکل پیشین (گیت سازگاری)', async () => {
  const r = await callMeReports(tokenA)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  const d = r.body.data
  assert.deepEqual(Object.keys(d).sort(), ['inventory', 'partner', 'range', 'returns', 'sales'])
  assert.equal(d.pl, undefined)
  assert.equal(d.profitLoss, undefined)
  assert.equal(d.expiry, undefined)
  assert.equal('dispositions' in d.returns, false)
  assert.equal('byReason' in d.returns, false)
  assert.equal(d.partner.id, partnerAId)
  const invSkus = d.inventory.map((i: any) => i.sku)
  assert.ok(invSkus.includes(skuA))
  assert.ok(!invSkus.includes(skuB), 'موجودی شریک B نباید دیده شود — نشت اطلاعات!')
  assert.equal(d.sales.totalRls, 1_480_000)
  assert.equal(d.sales.totalQtyBase, 15)
  assert.ok(!d.sales.byProduct.some((p: any) => p.productId === productBId), 'فروش شریک B نباید دیده شود — نشت اطلاعات!')
  assert.equal(d.returns.totalQtyBase, 3)
  assert.equal(d.returns.count, 2)
  // شریک B هم گزارش خودش را دارد — بدون دادهٔ A
  const rb = await callMeReports(tokenB)
  assert.equal(rb.status, 200)
  assert.equal(rb.body.data.partner.id, partnerBId)
  assert.ok(rb.body.data.inventory.some((i: any) => i.productId === productBId))
  assert.ok(!rb.body.data.inventory.some((i: any) => i.productId === productAId), 'موجودی شریک A نباید برای B دیده شود — نشت اطلاعات!')
})

test('۲) reasons=1 → byReason + byProduct[].reasons + dispositions', async () => {
  const r = await callMeReports(tokenA, '?reasons=1')
  assert.equal(r.status, 200)
  const d = r.body.data
  // تجمیع کل: نامشخص (r1 با reason خالی در آیتم و درخواست) ۲ واحد؛ آسیب در حمل (از درخواست ret2) ۱ واحد
  assert.deepEqual(d.returns.byReason, [
    { reason: 'نامشخص', qtyBase: 2, count: 1 },
    { reason: 'آسیب در حمل', qtyBase: 1, count: 1 },
  ])
  assert.deepEqual(d.returns.dispositions, [
    { disposition: 'RESTOCK', qtyBase: 2, count: 1 },
    { disposition: 'SCRAP', qtyBase: 1, count: 1 },
  ])
  const a1 = d.returns.byProduct.find((p: any) => p.productId === productAId)
  assert.ok(a1.reasons.length === 2, 'دو گروه دلیل برای کالای A')
})

test('۳) pl=1 → pl و profitLoss با فرمول D3 (اعداد کنترل‌شده)', async () => {
  const r = await callMeReports(tokenA, '?pl=1')
  assert.equal(r.status, 200)
  const d = r.body.data
  assert.deepEqual(d.pl, {
    revenueRls: 1_480_000,
    cogsRls: 480_000,
    returnsValueRls: 300_000,
    returnsCogsRls: 110_000,
    grossEstimatedRls: 810_000,
    byProduct: [{
      productId: productAId,
      name: 'کالای d3 شریک A',
      sku: skuA,
      baseUnitName: 'عدد',
      revenueRls: 1_480_000,
      cogsRls: 480_000,
      returnsValueRls: 300_000,
      returnsCogsRls: 110_000,
      grossEstimatedRls: 810_000,
    }],
    cogsUnavailableQtyBase: 3,
  })
  assert.deepEqual(d.profitLoss, d.pl, 'alias profitLoss همان شیء pl است')
  // بدون پارامترهای دیگر — بخش‌های additive دیگر نباشند
  assert.equal(d.expiry, undefined)
  assert.equal('dispositions' in d.returns, false)
})

test('۴) expiry=1 با horizon=30/90 — نزدیک‌انقضا و منقضی (D5)', async () => {
  const r30 = await callMeReports(tokenA, '?expiry=1&horizon=30')
  assert.equal(r30.status, 200)
  const e30 = r30.body.data.expiry
  assert.equal(e30.horizonDays, 30)
  assert.deepEqual(e30.near.map((l: any) => l.lotNo), [`LOT-D3-A-${SFX}`], 'با افق ۳۰ فقط لات +۱۰ روز')
  assert.deepEqual(e30.expired.map((l: any) => l.lotNo), [`LOT-D3-E-${SFX}`], 'لات منقضی جدا')

  const r90 = await callMeReports(tokenA, '?expiry=1')
  const e90 = r90.body.data.expiry
  assert.equal(e90.horizonDays, 90)
  assert.deepEqual(e90.near.map((l: any) => l.lotNo), [`LOT-D3-A-${SFX}`, `LOT-D3-M-${SFX}`], 'با افق ۹۰ لات +۴۵ هم می‌آید')
  // لات +۲۰۰ روز و لات RESTOCK (بی‌انقضا) در هیچ فهرستی نیستند
  const all = JSON.stringify(e90)
  assert.ok(!all.includes(`LOT-D3-F-${SFX}`))
  assert.ok(!all.includes(`RET-D3-${SFX}-A`))
})

test('۵) format=csv&dataset=sales → فایل CSV با BOM و فقط دادهٔ خود شریک', async () => {
  const f = await callMeFile(tokenA, '?format=csv&dataset=sales')
  assert.equal(f.status, 200)
  assert.ok((f.contentType ?? '').startsWith('text/csv'), 'content-type درست')
  assert.ok(f.text.startsWith('\uFEFF'), 'BOM برای اکسل فارسی')
  assert.ok(f.text.includes('کد کالا'), 'هدر فارسی')
  assert.ok(f.text.includes(skuA), 'کالای خودش')
  assert.ok(!f.text.includes(skuB), 'کالای شریک B نباید در فایل باشد — نشت اطلاعات!')
})

test('۶) format=xlsx → فایل باینری zip با content-type درست', async () => {
  const f = await callMeFile(tokenA, '?pl=1&format=xlsx')
  assert.equal(f.status, 200)
  assert.equal(f.contentType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.equal(f.bytes.subarray(0, 2).toString('latin1'), 'PK')
  assert.ok(f.bytes.length > 1000, 'فایل واقعی چندشیت (۳ شیت پایه + سود-زیان)')
})

test('۷) /api/partners/[id]/reports (D6) — مجوزها و scoping', async () => {
  // ADMIN با partners.manage → گزارش شریک A
  const ra = await callIdReports(tokenAdmin, partnerAId)
  assert.equal(ra.status, 200)
  assert.equal(ra.body.data.partner.id, partnerAId)
  assert.ok(ra.body.data.inventory.some((i: any) => i.productId === productAId))
  // SALES_MANAGER (نقش تست با partners.manage) → 200
  const rm = await callIdReports(tokenMgr, partnerAId, '?pl=1')
  assert.equal(rm.status, 200)
  assert.equal(rm.body.data.pl.grossEstimatedRls, 810_000)
  // PARTNER با توکن خودش روی شریک دیگر → 403 (partners.manage ندارد)
  const rAA = await callIdReports(tokenA, partnerAId)
  assert.equal(rAA.status, 403)
  const rAB = await callIdReports(tokenA, partnerBId)
  assert.equal(rAB.status, 403, 'شریک نمی‌تواند گزارش شریک دیگر را ببیند')
  // بی‌مجوز → 403
  const rv = await callIdReports(tokenVis, partnerAId)
  assert.equal(rv.status, 403)
  // شریک ناموجود → 404 PARTNER_NOT_FOUND
  const rx = await callIdReports(tokenAdmin, 'NO-PARTNER-D3')
  assert.equal(rx.status, 404)
  assert.equal(rx.body.error?.code, 'PARTNER_NOT_FOUND')
})

test('۸) [id]/reports با format=csv → خروجی فایل برای تیم داخلی', async () => {
  const res = await idReportsRoute.GET(
    apiReq(`/api/partners/${partnerAId}/reports?format=csv&dataset=inventory`, { token: tokenAdmin }),
    idCtx(partnerAId),
  )
  assert.equal(res.status, 200)
  assert.ok((res.headers.get('content-type') ?? '').startsWith('text/csv'))
  const text = await res.text()
  assert.ok(text.includes(skuA))
  assert.ok(!text.includes(skuB))
})

test('۹) پارامترهای نامعتبر → 400 با کد تشخیص‌پذیر', async () => {
  const badFormat = await callMeReports(tokenA, '?format=pdf')
  assert.equal(badFormat.status, 400)
  assert.equal(badFormat.body.error?.code, 'BAD_FORMAT')

  const badHorizon = await callMeReports(tokenA, '?expiry=1&horizon=45')
  assert.equal(badHorizon.status, 400)
  assert.equal(badHorizon.body.error?.code, 'BAD_HORIZON')

  const badDataset = await callMeReports(tokenA, '?dataset=pl')
  assert.equal(badDataset.status, 400)
  assert.equal(badDataset.body.error?.code, 'DATASET_NOT_REQUESTED')

  const badId = await callIdReports(tokenAdmin, partnerAId, '?dataset=stocks')
  assert.equal(badId.status, 400)
  assert.equal(badId.body.error?.code, 'BAD_DATASET')
})
