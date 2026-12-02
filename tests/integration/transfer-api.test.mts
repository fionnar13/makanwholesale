// تست یکپارچه انتقال بین انبارها — فاز ۳ بخش C (c2) — فراخوانی مستقیم Route Handlerها
// با NextRequest واقعی و نشست واقعی در دیتابیس (همان الگوی partb-scope-api.test.mts)
//
// ۱۳ سناریو (۱۲ سناریوی تأییدشدهٔ فاز ۰ + ۱ سناریوی تکمیلی EXPIRED_LOT):
//   ۱) مسیر شاد — POST انتقال تک‌قلمی → 201 + کد TRF + Balance دو طرف
//   ۲) تقسیم FEFO روی دو لات — لات نزدیک‌انقضا اول؛ لات آینه در مقصد
//   ۳) رزروشده → 409 INSUFFICIENT_STOCK + Rollback کامل (بدون سند/لات/Ledger)
//   ۴) مبدأ=مقصد → 400 SAME_WAREHOUSE
//   ۵) zod نامعتبر → 400 VALIDATION (آرایه خالی، qty=0، کالای تکراری)
//   ۶) کالا/انبار ناموجود → 404 NOT_FOUND
//   ۷) RBAC — بدون inventory.transfer → 403؛ GET بدون inventory.view → 403
//   ۸) انبار غیرفعال → 409 WAREHOUSE_INACTIVE (مبدأ/مقصد) + گارد receive
//   ۹) فیلترهای فهرست — warehouseId / productId / take + دسترسی view-only
//  ۱۰) انبار مقصد از صفر — upsert Balance مقصد که هیچ رکوردی نداشته
//  ۱۱) ردیابی refId — جفت TRANSFER_OUT/TRANSFER_IN با refType=TRANSFER + لات آینه
//  ۱۲) اتمیک‌بودن چندقلمی — شکست قلم دوم، همهٔ حرکات قلم اول Rollback می‌شود
//  ۱۳) لات منقضی → 409 EXPIRED_LOT؛ انتقال از لات سالم کماکان ممکن است
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { receiveStock, reserveStockAtomic } = await import('../../src/lib/inventory.ts')
const transfersRoute = await import('../../src/app/api/stock-transfers/route.ts')
const inventoryRoute = await import('../../src/app/api/inventory/route.ts')
const receiveRoute = await import('../../src/app/api/inventory/receive/route.ts')

const PERMS_TRANSFER = ['inventory.transfer', 'inventory.view', 'inventory.receive']
const PERMS_VIEW = ['inventory.view']
const PERMS_NONE = ['dashboard.view']

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

const userIds: string[] = []
const productIds: string[] = []
const warehouseIds: string[] = []
const transferIds: string[] = []

let tokenMgr = '', tokenView = '', tokenNone = ''
let whA = '', whB = '', whC = '', whD = '' // مبدأ / مقصد / غیرفعال / مقصد-از-صفر
let p1 = '', p2 = '', p3 = '', p4 = ''
let nearLotNo = '', farLotNo = '', okLotNo = '', expLotNo = ''
let trf1 = '', trf2 = '', trf3 = '', trf4 = ''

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

type JsonRes = { status: number; body: { ok: boolean; data?: unknown; error?: { code: string; message: string; details?: unknown } } }
async function postTransfer(token: string | null, body: unknown): Promise<JsonRes> {
  const res = await transfersRoute.POST(apiReq('/api/stock-transfers', { method: 'POST', token, body }))
  return { status: res.status, body: await res.json() }
}
async function getTransfers(token: string | null, query = ''): Promise<JsonRes> {
  const res = await transfersRoute.GET(apiReq(`/api/stock-transfers${query}`, { token }))
  return { status: res.status, body: await res.json() }
}
async function callReceive(token: string | null, body: unknown): Promise<JsonRes> {
  const res = await receiveRoute.POST(apiReq('/api/inventory/receive', { method: 'POST', token, body }))
  return { status: res.status, body: await res.json() }
}
async function balOf(productId: string, warehouseId: string) {
  return db.inventoryBalance.findUnique({
    where: { productId_warehouseId: { productId, warehouseId } },
  })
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
  for (const code of [...new Set([...PERMS_TRANSFER, ...PERMS_VIEW, ...PERMS_NONE])]) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  // نقش‌های تست با نام یکتا (در after حذف می‌شوند؛ مجوزهای مشترک حذف نمی‌شوند)
  const mkRole = async (name: string, perms: string[]) => {
    const role = await db.role.create({ data: { name, label: `نقش تست ${name}`, isSystem: false } })
    for (const code of perms) {
      const p = await db.permission.findUnique({ where: { code } })
      await db.rolePermission.create({ data: { roleId: role.id, permissionId: p!.id } })
    }
    return role.id
  }
  const mgrRole = await mkRole(`MGR_TRF_${SFX}`, PERMS_TRANSFER)
  const viewRole = await mkRole(`VWR_TRF_${SFX}`, PERMS_VIEW)
  const noneRole = await mkRole(`NOX_TRF_${SFX}`, PERMS_NONE)

  const um = await mkUser('M', 'مدیر انبار تست انتقال', mgrRole)
  tokenMgr = um.token
  const uv = await mkUser('V', 'کاربر دید-only تست انتقال', viewRole)
  tokenView = uv.token
  const un = await mkUser('N', 'کاربر بی‌مجوز تست انتقال', noneRole)
  tokenNone = un.token

  // انبارها — WHC عمداً غیرفعال (تصمیم فاز ۰: انبار غیرفعال = بستهٔ نرم)
  const mkWh = async (tag: string, name: string, isActive = true) => {
    const w = await db.warehouse.create({ data: { code: `${tag}-${SFX}`, name, isDefault: false, isActive } })
    warehouseIds.push(w.id)
    return w.id
  }
  whA = await mkWh('WHA', 'انبار مبدأ تست')
  whB = await mkWh('WHB', 'انبار مقصد تست')
  whD = await mkWh('WHD', 'انبار مقصد از صفر')
  whC = await mkWh('WHC', 'انبار غیرفعال تست', false)

  // کالاها
  const mkProduct = async (tag: string, name: string) => {
    const p = await db.product.create({
      data: { sku: `TRF-${tag}-${SFX}`, name, minOrderQtyBase: 1, orderMultipleBase: 1, isActive: true },
    })
    productIds.push(p.id)
    return p.id
  }
  p1 = await mkProduct('P1', 'کالای انتقال ۱')
  p2 = await mkProduct('P2', 'کالای انتقال ۲')
  p3 = await mkProduct('P3', 'کالای رزروشده')
  p4 = await mkProduct('P4', 'کالای با لات منقضی')

  // موجودی مبدأ — لات‌ها با انقضای کنترل‌شده نسبت به همین لحظه
  const day = 86400000
  nearLotNo = `LOT-NEAR-${SFX}`
  farLotNo = `LOT-FAR-${SFX}`
  okLotNo = `LOT-OK-${SFX}`
  expLotNo = `LOT-EXP-${SFX}`
  await db.$transaction(tx => receiveStock(tx, { productId: p1, warehouseId: whA, qtyBase: 40, lotNo: `LOT-P1-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: p2, warehouseId: whA, qtyBase: 30, lotNo: nearLotNo, expiresAt: new Date(Date.now() + 30 * day) }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: p2, warehouseId: whA, qtyBase: 50, lotNo: farLotNo, expiresAt: new Date(Date.now() + 300 * day) }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: p3, warehouseId: whA, qtyBase: 10, lotNo: `LOT-P3-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: p4, warehouseId: whA, qtyBase: 20, lotNo: expLotNo, expiresAt: new Date(Date.now() - 30 * day) }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  await db.$transaction(tx => receiveStock(tx, { productId: p4, warehouseId: whA, qtyBase: 5, lotNo: okLotNo, expiresAt: new Date(Date.now() + 200 * day) }, { refType: 'RECEIVE', refId: null, userId: um.id }))
  // رزرو ۵ واحد از P3 — برای سناریوی «رزروشده قابل انتقال نیست»
  await db.$transaction(tx => reserveStockAtomic(tx, [{ productId: p3, warehouseId: whA, qtyBase: 5 }], { refType: 'TEST', refId: `resv-${SFX}` }))
})

after(async () => {
  // پاکسازی Scoped — فقط داده‌های همین تست با SFX/آیدی‌های جمع‌شده
  const transferIdsAll = transferIds.filter(Boolean)
  await db.auditLog.deleteMany({ where: { entityType: 'StockTransfer', entityId: { in: transferIdsAll } } }).catch(() => {})
  await db.stockTransferItem.deleteMany({ where: { transfer: { OR: [{ id: { in: transferIdsAll } }, { fromWarehouseId: { in: warehouseIds } }, { toWarehouseId: { in: warehouseIds } }] } } }).catch(() => {})
  await db.stockTransfer.deleteMany({ where: { OR: [{ id: { in: transferIdsAll } }, { fromWarehouseId: { in: warehouseIds } }, { toWarehouseId: { in: warehouseIds } }] } }).catch(() => {})
  await db.inventoryLedger.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryLot.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.inventoryBalance.deleteMany({ where: { productId: { in: productIds } } }).catch(() => {})
  await db.product.deleteMany({ where: { id: { in: productIds } } }).catch(() => {})
  await db.warehouse.deleteMany({ where: { id: { in: warehouseIds } } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {})
  await db.rolePermission.deleteMany({ where: { OR: [
    { role: { name: { startsWith: 'MGR_TRF_' } } },
    { role: { name: { startsWith: 'VWR_TRF_' } } },
    { role: { name: { startsWith: 'NOX_TRF_' } } },
  ] } }).catch(() => {})
  await db.role.deleteMany({ where: { OR: [
    { name: { startsWith: 'MGR_TRF_' } },
    { name: { startsWith: 'VWR_TRF_' } },
    { name: { startsWith: 'NOX_TRF_' } },
  ] } }).catch(() => {})
  await db.$disconnect()
})

// ─── ۱) مسیر شاد ───
test('۱) مسیر شاد — انتقال تک‌قلمی → 201 + کد TRF + Balance دو طرف', async () => {
  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p1, qtyBase: 10 }] })
  assert.equal(res.status, 201, `باید 201 بدهد — خطا: ${JSON.stringify(res.body)}`)
  assert.equal(res.body.ok, true)
  const data = res.body.data as { transferId: string; code: string }
  assert.match(data.code, /^TRF-\d{8}-\d{4}$/, 'کد سند باید الگوی TRF-YYYYMMDD-NNNN داشته باشد')
  trf1 = data.transferId
  transferIds.push(trf1)

  const src = await balOf(p1, whA)
  const dst = await balOf(p1, whB)
  assert.equal(src!.physicalQtyBase, 30, 'مبدأ باید ۱۰ واحد کم شود')
  assert.equal(src!.reservedQtyBase, 0)
  assert.equal(dst!.physicalQtyBase, 10, 'مقصد باید ۱۰ واحد زیاد شود')
  assert.equal(dst!.reservedQtyBase, 0)

  const doc = await db.stockTransfer.findUnique({ where: { id: trf1 } })
  assert.ok(doc)
  assert.equal(doc!.status, 'POSTED', 'MVP فقط POSTED اتمیک است')
  assert.equal(doc!.createdById !== null, true, 'createdById باید ثبت شود')
})

// ─── ۲) تقسیم FEFO روی دو لات ───
test('۲) تقسیم FEFO — لات نزدیک‌انقضا اول؛ لات آینه با همان بچ/انقضا در مقصد', async () => {
  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p2, qtyBase: 60 }] })
  assert.equal(res.status, 201, `باید 201 بدهد — خطا: ${JSON.stringify(res.body)}`)
  trf2 = (res.body.data as { transferId: string }).transferId
  transferIds.push(trf2)

  // مبدأ — نزدیک‌انقضا صفر، دورانقضا ۲۰ مانده
  const srcNear = await db.inventoryLot.findFirst({ where: { productId: p2, warehouseId: whA, lotNo: nearLotNo } })
  const srcFar = await db.inventoryLot.findFirst({ where: { productId: p2, warehouseId: whA, lotNo: farLotNo } })
  assert.equal(srcNear!.remainingQtyBase, 0, 'لات نزدیک‌انقضا کامل برداشته می‌شود (FEFO)')
  assert.equal(srcFar!.remainingQtyBase, 20, 'لات دورانقضا فقط ۳۰ واحد می‌دهد')

  // مقصد — دو لات آینه به همان ترتیب FEFO
  const mirrors = await db.inventoryLot.findMany({
    where: { productId: p2, warehouseId: whB },
    orderBy: { createdAt: 'asc' },
  })
  assert.equal(mirrors.length, 2)
  assert.equal(mirrors[0].lotNo, nearLotNo, 'اولین لات مقصد باید نزدیک‌انقضا باشد')
  assert.equal(mirrors[0].initialQtyBase, 30)
  assert.equal(mirrors[0].remainingQtyBase, 30)
  assert.equal(mirrors[0].expiresAt!.getTime(), srcNear!.expiresAt!.getTime(), 'انقضای لات آینه باید حفظ شود')
  assert.equal(mirrors[1].lotNo, farLotNo)
  assert.equal(mirrors[1].initialQtyBase, 30)
  assert.equal(mirrors[1].refType, 'TRANSFER', 'لات آینه باید ردیابی TRANSFER داشته باشد')

  const bal = await balOf(p2, whA)
  assert.equal(bal!.physicalQtyBase, 20, 'موجودی فیزیکی مبدأ باید ۸۰−۶۰=۲۰ شود')
})

// ─── ۳) رزروشده → 409 + Rollback کامل ───
test('۳) رزروشده → 409 INSUFFICIENT_STOCK + Rollback کامل (بدون سند/لات/Ledger)', async () => {
  const tBefore = await db.stockTransfer.count()
  const ledBefore = await db.inventoryLedger.count({ where: { productId: p3 } })
  const srcBefore = await balOf(p3, whA)
  const lotBefore = await db.inventoryLot.findFirst({ where: { productId: p3, warehouseId: whA } })

  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p3, qtyBase: 10 }] })
  assert.equal(res.status, 409)
  assert.equal(res.body.error?.code, 'INSUFFICIENT_STOCK', 'موجودی قابل انتقال = ۱۰−۵ = ۵ < ۱۰')

  const tAfter = await db.stockTransfer.count()
  const ledAfter = await db.inventoryLedger.count({ where: { productId: p3 } })
  const srcAfter = await balOf(p3, whA)
  const lotAfter = await db.inventoryLot.findFirst({ where: { productId: p3, warehouseId: whA } })
  assert.equal(tAfter, tBefore, 'سند انتقال باید Rollback شده باشد')
  assert.equal(ledAfter, ledBefore, 'Ledger باید Rollback شده باشد')
  assert.equal(srcAfter!.physicalQtyBase, srcBefore!.physicalQtyBase, 'Balance مبدأ باید دست‌نخورده باشد')
  assert.equal(srcAfter!.reservedQtyBase, 5, 'رزرو باید حفظ شود')
  assert.equal(lotAfter!.remainingQtyBase, lotBefore!.remainingQtyBase, 'لات مبدأ باید دست‌نخورده باشد')
})

// ─── ۴) SAME_WAREHOUSE ───
test('۴) مبدأ=مقصد → 400 SAME_WAREHOUSE', async () => {
  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whA, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(res.status, 400)
  assert.equal(res.body.error?.code, 'SAME_WAREHOUSE')
})

// ─── ۵) zod ───
test('۵) ورودی نامعتبر → 400 VALIDATION (آرایه خالی، qty=۰، کالای تکراری)', async () => {
  const empty = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [] })
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error?.code, 'VALIDATION')

  const zero = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p1, qtyBase: 0 }] })
  assert.equal(zero.status, 400)
  assert.equal(zero.body.error?.code, 'VALIDATION')

  const dup = await postTransfer(tokenMgr, {
    fromWarehouseId: whA, toWarehouseId: whB,
    items: [{ productId: p1, qtyBase: 2 }, { productId: p1, qtyBase: 3 }],
  })
  assert.equal(dup.status, 400, 'هر کالا فقط یک‌بار در اقلام مجاز است')
  assert.equal(dup.body.error?.code, 'VALIDATION')
})

// ─── ۶) 404 ───
test('۶) کالا یا انبار ناموجود → 404 NOT_FOUND', async () => {
  const noProduct = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: 'nonexistent-product-id', qtyBase: 1 }] })
  assert.equal(noProduct.status, 404)
  assert.equal(noProduct.body.error?.code, 'NOT_FOUND')

  const noWarehouse = await postTransfer(tokenMgr, { fromWarehouseId: 'nonexistent-warehouse-id', toWarehouseId: whB, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(noWarehouse.status, 404)
  assert.equal(noWarehouse.body.error?.code, 'NOT_FOUND')
})

// ─── ۷) RBAC ───
test('۷) RBAC — بدون inventory.transfer → 403؛ GET بدون inventory.view → 403', async () => {
  const postView = await postTransfer(tokenView, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(postView.status, 403, 'کاربر فقط-دید نباید بتواند انتقال ثبت کند')
  assert.equal(postView.body.error?.code, 'FORBIDDEN')

  const postNone = await postTransfer(tokenNone, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(postNone.status, 403)
  assert.equal(postNone.body.error?.code, 'FORBIDDEN')

  const getNone = await getTransfers(tokenNone)
  assert.equal(getNone.status, 403, 'کاربر بی‌مجوز نباید فهرست انتقال‌ها را ببیند')
  assert.equal(getNone.body.error?.code, 'FORBIDDEN')
})

// ─── ۸) انبار غیرفعال ───
test('۸) انبار غیرفعال → 409 WAREHOUSE_INACTIVE (مبدأ/مقصد) + گارد receive', async () => {
  const toInactive = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whC, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(toInactive.status, 409, 'مقصد غیرفعال مجاز نیست')
  assert.equal(toInactive.body.error?.code, 'WAREHOUSE_INACTIVE')

  const fromInactive = await postTransfer(tokenMgr, { fromWarehouseId: whC, toWarehouseId: whA, items: [{ productId: p1, qtyBase: 1 }] })
  assert.equal(fromInactive.status, 409, 'مبدأ غیرفعال مجاز نیست')
  assert.equal(fromInactive.body.error?.code, 'WAREHOUSE_INACTIVE')

  // گارد سه‌خطی receive — ورود کالا به انبار غیرفعال بسته است
  const rec = await callReceive(tokenMgr, { productId: p1, warehouseId: whC, qtyBase: 5, lotNo: `LOT-REJ-${SFX}` })
  assert.equal(rec.status, 409, 'receive به انبار غیرفعال باید 409 بدهد')
  assert.equal(rec.body.error?.code, 'WAREHOUSE_INACTIVE')
})

// ─── ۹) فیلترهای فهرست ───
test('۹) فیلترهای فهرست — warehouseId / productId / take + دسترسی view-only', async () => {
  const all = await getTransfers(tokenMgr)
  assert.equal(all.status, 200)
  let codes = (all.body.data as { transfers: Array<{ code: string }> }).transfers.map(t => t.code)
  assert.ok(codes.length >= 2, `حداقل دو انتقال ثبت شده — الان: ${codes.length}`)
  const code1 = (await db.stockTransfer.findUnique({ where: { id: trf1 } }))!.code
  const code2 = (await db.stockTransfer.findUnique({ where: { id: trf2 } }))!.code
  assert.ok(codes.includes(code1))
  assert.ok(codes.includes(code2))

  const byWh = await getTransfers(tokenMgr, `?warehouseId=${whB}`)
  codes = (byWh.body.data as { transfers: Array<{ code: string }> }).transfers.map(t => t.code)
  assert.ok(codes.includes(code1) && codes.includes(code2), 'هر دو انتقال مقصدشان WHB است')

  const byInactive = await getTransfers(tokenMgr, `?warehouseId=${whC}`)
  assert.equal(byInactive.status, 200)
  assert.equal((byInactive.body.data as { transfers: unknown[] }).transfers.length, 0, 'انتقال موفقِ ثبت‌شده‌ای با WHC وجود ندارد (rollback شده‌ها نمی‌مانند)')

  const byProduct = await getTransfers(tokenMgr, `?productId=${p1}`)
  const rowsP1 = (byProduct.body.data as { transfers: Array<{ id: string }> }).transfers
  assert.deepEqual(rowsP1.map(r => r.id), [trf1], 'فقط انتقال P1 باید برگردد')

  const limited = await getTransfers(tokenMgr, '?take=1')
  assert.equal((limited.body.data as { transfers: unknown[] }).transfers.length, 1, 'take=1 باید یک سند برگرداند')

  const viewer = await getTransfers(tokenView)
  assert.equal(viewer.status, 200, 'inventory.view برای GET کافی است')
  assert.equal(viewer.body.ok, true)
})

// ─── ۱۰) مقصد از صفر ───
test('۱۰) انبار مقصد از صفر — upsert Balance جدید', async () => {
  const before = await balOf(p1, whD)
  assert.equal(before, null, 'WHD هیچ رکورد Balance برای P1 ندارد')

  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whD, items: [{ productId: p1, qtyBase: 5 }] })
  assert.equal(res.status, 201, `باید 201 بدهد — خطا: ${JSON.stringify(res.body)}`)
  trf3 = (res.body.data as { transferId: string }).transferId
  transferIds.push(trf3)

  const after = await balOf(p1, whD)
  assert.ok(after, 'Balance مقصد باید از صفر ساخته شود')
  assert.equal(after!.physicalQtyBase, 5)
  assert.equal(after!.reservedQtyBase, 0)
  assert.equal((await balOf(p1, whA))!.physicalQtyBase, 25, 'مبدأ ۳۰−۵=۲۵')
})

// ─── ۱۱) ردیابی refId ───
test('۱۱) ردیابی refId — جفت TRANSFER_OUT/TRANSFER_IN + لات آینه با refType=TRANSFER', async () => {
  const led = await db.inventoryLedger.findMany({ where: { refType: 'TRANSFER', refId: trf3 } })
  assert.equal(led.length, 2, 'دقیقاً دو ردیف Ledger برای یک انتقال تک‌لاتی')
  const out = led.find(r => r.movement === 'TRANSFER_OUT')
  const inn = led.find(r => r.movement === 'TRANSFER_IN')
  assert.ok(out && inn)
  assert.equal(out!.physDelta, -5)
  assert.equal(out!.warehouseId, whA)
  assert.ok(out!.lotId, 'ردیف OUT باید lotId لات مبدأ داشته باشد')
  assert.equal(inn!.physDelta, 5)
  assert.equal(inn!.warehouseId, whD)
  assert.ok(inn!.lotId, 'ردیف IN باید lotId لات آینه داشته باشد')
  assert.notEqual(out!.lotId, inn!.lotId, 'لات مبدأ و آینه یکی نیستند')

  const mirror = await db.inventoryLot.findFirst({ where: { productId: p1, warehouseId: whD } })
  assert.ok(mirror)
  assert.equal(mirror!.refType, 'TRANSFER')
  assert.equal(mirror!.refId, trf3, 'لات آینه باید به سند انتقال ردیابی داشته باشد')

  const items = await db.stockTransferItem.findMany({ where: { transferId: trf3 } })
  assert.equal(items.length, 1)
  assert.equal(items[0]!.qtyBase, 5)
  assert.equal(items[0]!.productId, p1)
})

// ─── ۱۲) اتمیک‌بودن چندقلمی ───
test('۱۲) اتمیک‌بودن چندقلمی — شکست قلم دوم، همهٔ حرکات قلم اول Rollback می‌شود', async () => {
  const tBefore = await db.stockTransfer.count()
  const ledP1Before = await db.inventoryLedger.count({ where: { productId: p1 } })
  const lotsWBBefore = await db.inventoryLot.count({ where: { productId: p1, warehouseId: whB } })
  const srcBefore = await balOf(p1, whA)
  const itemsBefore = await db.stockTransferItem.count()

  // قلم دوم (P3 با موجودی قابل انتقال ۵) عمداً ناممکن است — کل سند باید Rollback شود
  const res = await postTransfer(tokenMgr, {
    fromWarehouseId: whA, toWarehouseId: whB,
    items: [{ productId: p1, qtyBase: 2 }, { productId: p3, qtyBase: 999 }],
  })
  assert.equal(res.status, 409)
  assert.equal(res.body.error?.code, 'INSUFFICIENT_STOCK')

  const tAfter = await db.stockTransfer.count()
  const ledP1After = await db.inventoryLedger.count({ where: { productId: p1 } })
  const lotsWBAfter = await db.inventoryLot.count({ where: { productId: p1, warehouseId: whB } })
  const srcAfter = await balOf(p1, whA)
  const itemsAfter = await db.stockTransferItem.count()
  assert.equal(tAfter, tBefore, 'سند چندقلمی شکست‌خورده باید کاملاً Rollback شود')
  assert.equal(ledP1After, ledP1Before, 'Ledger قلم اول باید Rollback شود')
  assert.equal(lotsWBAfter, lotsWBBefore, 'لات آینه قلم اول نباید باقی بماند')
  assert.equal(srcAfter!.physicalQtyBase, srcBefore!.physicalQtyBase, 'Balance قلم اول باید دست‌نخورده باشد')
  assert.equal(itemsAfter, itemsBefore, 'اقلام سند باید Rollback شوند')
})

// ─── ۱۳) EXPIRED_LOT (سناریوی تکمیلی) ───
test('۱۳) لات منقضی → 409 EXPIRED_LOT؛ انتقال از لات سالم کماکان ممکن است', async () => {
  // ۱۵ واحد درخواست؛ فقط ۵ واحد لات سالم + ۲۰ واحد لات منقضی → کمبود ۱۰ پوشش‌پذیر با منقضی
  const res = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p4, qtyBase: 15 }] })
  assert.equal(res.status, 409)
  assert.equal(res.body.error?.code, 'EXPIRED_LOT', 'کمبود فقط به‌خاطر لات منقضی است')
  const details = res.body.error?.details as { shortfallBase: number; expiredRemainingBase: number }
  assert.equal(details.shortfallBase, 10)
  assert.equal(details.expiredRemainingBase, 20)

  // انتقال کوچک‌تر از لات سالم — موفق و فقط از لات سالم (لات منقضی دست‌نخورده)
  const ok = await postTransfer(tokenMgr, { fromWarehouseId: whA, toWarehouseId: whB, items: [{ productId: p4, qtyBase: 3 }] })
  assert.equal(ok.status, 201, `انتقال ۳ واحد از لات سالم باید موفق شود — خطا: ${JSON.stringify(ok.body)}`)
  trf4 = (ok.body.data as { transferId: string }).transferId
  transferIds.push(trf4)

  const expLot = await db.inventoryLot.findFirst({ where: { productId: p4, warehouseId: whA, lotNo: expLotNo } })
  assert.equal(expLot!.remainingQtyBase, 20, 'لات منقضی هرگز کاندید انتقال نیست')
  const mirror = await db.inventoryLot.findFirst({ where: { productId: p4, warehouseId: whB } })
  assert.ok(mirror)
  assert.equal(mirror!.lotNo, okLotNo, 'لات آینه فقط از لات سالم است')
  assert.equal(mirror!.remainingQtyBase, 3)
  assert.equal(mirror!.expiresAt!.getTime(), (await db.inventoryLot.findFirst({ where: { productId: p4, warehouseId: whA, lotNo: okLotNo } }))!.expiresAt!.getTime())
})
