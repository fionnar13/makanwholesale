// تست یکپارچه گزارش‌های مالی — فاز ۲ پرامپت کارفرما — فراخوانی مستقیم Route Handler
// پوشش:
//   ۱) دسترسی — 401 بدون نشست؛ 403 بی‌مجوز؛ مجوز finance.view یا commissions.view.all برای تسویه شرکا
//   ۲) P&L در «پنجرهٔ تاریخی ایزوله» (۲۰۲۰-۰۶) — درآمد − COGS − هزینه = سود خالص؛
//      فاکتور CANCELLED حذف؛ خروج بدون لات هزینه‌دار در cogsUnavailable؛ سری روزانه جمع‌سنجی‌شده
//   ۳) سنین بدهی — فاکتورهای پرداخت‌نشده با مهلت‌های مختلف در سطل‌های دقیق
//   ۴) تسویه شرکا — پورسانت PENDING/PAID → ماندهٔ قابل پرداخت؛ سهم سهام‌داران ۵۰/۵۰ از فروش
// اجرا روی PostgreSQL موقت (npm run test:integration)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { createOrder, transitionOrder } = await import('../../src/lib/orders.ts')
const { receiveStock } = await import('../../src/lib/inventory.ts')
const pnlRoute = await import('../../src/app/api/finance/pnl/route.ts')
const agingRoute = await import('../../src/app/api/finance/aging/route.ts')
const partnerLedgerRoute = await import('../../src/app/api/finance/partner-ledger/route.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
let managerId = '', plainId = '', partnerUserId = '', sh1Id = '', sh2Id = ''
let tokenManager = '', tokenPlain = ''
const createdUserIds: string[] = []

let productId = '', partnerId = '', orderId1 = '', orderId2 = '', whId = ''
const customerIds: string[] = []
const agingCustomerIds: string[] = []

function apiGet(path: string, token: string | null) {
  const headers: Record<string, string> = {}
  if (token) headers['cookie'] = `bwh_session=${token}`
  const req = new NextRequest(new Request(`http://localhost:3000${path}`, { headers }))
  return req
}
async function callPnl(qs: string, token: string | null) {
  const res = await pnlRoute.GET(apiGet(`/api/finance/pnl?${qs}`, token))
  return { status: res.status, body: await res.json() }
}
async function callAging(qs = '', token: string | null) {
  const res = await agingRoute.GET(apiGet(`/api/finance/aging${qs}`, token))
  return { status: res.status, body: await res.json() }
}
async function callPartnerLedger(qs: string, token: string | null) {
  const res = await partnerLedgerRoute.GET(apiGet(`/api/finance/partner-ledger?${qs}`, token))
  return { status: res.status, body: await res.json() }
}

before(async () => {
  // مجوزها + نقش‌ها
  for (const code of ['finance.view']) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  const role = await db.role.upsert({
    where: { name: `MGR_FIN_${SFX}` }, update: {},
    create: { name: `MGR_FIN_${SFX}`, label: 'مدیر مالی تست', isSystem: false },
  })
  const fp = await db.permission.findUnique({ where: { code: 'finance.view' } })
  await db.rolePermission.upsert({
    where: { roleId_permissionId: { roleId: role.id, permissionId: fp!.id } },
    update: {}, create: { roleId: role.id, permissionId: fp!.id },
  })

  const mkUser = async (phone: string, name: string, roleId: string | null) => {
    const u = await db.user.create({ data: { phone, name, passwordHash: 'test', phoneVerified: true } })
    if (roleId) await db.userRole.create({ data: { userId: u.id, roleId } })
    const token = randomBytes(24).toString('hex')
    await db.session.create({
      data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 3600_000), ip: 'test', userAgent: 'node-test' },
    })
    createdUserIds.push(u.id)
    return { id: u.id, token }
  }
  const m = await mkUser(`0953${SFX.slice(-8)}`, 'مدیر گزارش مالی', role.id)
  managerId = m.id; tokenManager = m.token
  const pl = await mkUser(`0954${SFX.slice(-8)}`, 'کاربر بی‌مجوز مالی', null)
  plainId = pl.id; tokenPlain = pl.token

  // ─── P&L در پنجرهٔ تاریخی ایزوله (۲۰۲۰-۰۶) — مستقل از دادهٔ امروز ───
  const W = (day: number, hour = 10) => new Date(2020, 5, day, hour, 0, 0)
  const cust = await db.customer.create({
    data: { code: `CUS-FIN${SFX}`, shopName: 'مشتری گزارش مالی تست', phone: `0961${SFX.slice(-8)}`, createdById: managerId },
  })
  customerIds.push(cust.id)

  await db.invoice.createMany({
    data: [
      { invoiceNo: `FIN-${SFX}-1`, customerId: cust.id, totalRls: 10_000_000, status: 'ISSUED', issuedAt: W(3) },
      { invoiceNo: `FIN-${SFX}-2`, customerId: cust.id, totalRls: 5_000_000, status: 'ISSUED', issuedAt: W(10) },
      { invoiceNo: `FIN-${SFX}-3`, customerId: cust.id, totalRls: 2_000_000, status: 'PAID', issuedAt: W(12) },
      { invoiceNo: `FIN-${SFX}-X`, customerId: cust.id, totalRls: 999_000_000, status: 'CANCELLED', issuedAt: W(14) },
    ],
  })

  // لات هزینه‌دار + خروج‌های واقعی انبار در پنجره
  const prod = await db.product.create({ data: { sku: `FIN-${SFX}`, name: 'کالای گزارش مالی', isActive: true } })
  productId = prod.id
  let wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) wh = await db.warehouse.create({ data: { code: `WH-FIN-${SFX}`, name: 'انبار گزارش مالی', isDefault: true } })
  whId = wh.id
  const lot = await db.$transaction(tx => receiveStock(tx, {
    productId: prod.id, warehouseId: wh.id, qtyBase: 5000, lotNo: `LOT-FIN-${SFX}`,
  }, { refType: 'RECEIVE', refId: null, userId: managerId }))
  await db.inventoryLot.update({ where: { id: lot.id }, data: { costRls: 1000 } })
  await db.inventoryLedger.createMany({
    data: [
      { productId: prod.id, warehouseId: wh.id, lotId: lot.id, movement: 'OUT', physDelta: -2000, refType: 'ORDER', createdAt: W(5, 12) },
      { productId: prod.id, warehouseId: wh.id, lotId: lot.id, movement: 'OUT', physDelta: -1000, refType: 'ORDER', createdAt: W(15, 12) },
      // خروج بدون لات هزینه‌دار — وارد COGS نمی‌شود؛ فقط شفافیت گزارش
      { productId: prod.id, warehouseId: wh.id, movement: 'OUT', physDelta: -500, refType: 'ORDER', createdAt: W(16, 12) },
    ],
  })

  await db.expense.createMany({
    data: [
      { category: 'حمل و نقل', amountRls: 1_500_000, userId: managerId, createdAt: W(6, 9) },
      { category: 'اجاره', amountRls: 1_000_000, userId: managerId, createdAt: W(20, 9) },
    ],
  })

  // ─── سنین بدهی — چهار مشتری با سررسیدهای متفاوت ───
  // روزهای «ago» همیشه > ۳۱ انتخاب شده‌اند تا فاکتورها هرگز به ماه جاری (بازهٔ پیش‌فرض P&L) نیفتند
  const now = new Date()
  const agingSpecs: Array<{ days: number; creditDays: number; amount: number }> = [
    { days: 40, creditDays: 70, amount: 5_000_000 }, // سررسید ۳۰ روز آینده → NOT_DUE
    { days: 45, creditDays: 0, amount: 8_000_000 }, // ۴۵ روز → B31_60
    { days: 100, creditDays: 0, amount: 12_000_000 }, // ۱۰۰ روز → B90P
    { days: 15, creditDays: 0, amount: 3_000_000 }, // ۱۵ روز → B0_30
  ]
  for (let i = 0; i < agingSpecs.length; i++) {
    const spec = agingSpecs[i]
    const c = await db.customer.create({
      data: { code: `CUS-AGE${SFX}${i}`, shopName: `مشتری سن بدهی ${i}`, phone: `0962${SFX.slice(-8)}${i}`, creditDays: spec.creditDays },
    })
    agingCustomerIds.push(c.id)
    const issuedAt = new Date(now.getTime() - spec.days * 86_400_000)
    await db.invoice.create({
      data: { invoiceNo: `AGE-${SFX}-${i}`, customerId: c.id, totalRls: spec.amount, status: 'ISSUED', issuedAt },
    })
  }

  // ─── تسویه شرکا — شریک + دو سفارش COMPLETED + پورسانت PENDING/PAID + دو سهام‌دار ───
  const owner = await mkUser(`0955${SFX.slice(-8)}`, 'صاحب کار مالی', null)
  partnerUserId = owner.id
  const sh1 = await mkUser(`0956${SFX.slice(-8)}`, 'سهام‌دار مالی یک', null)
  sh1Id = sh1.id
  const sh2 = await mkUser(`0957${SFX.slice(-8)}`, 'سهام‌دار مالی دو', null)
  sh2Id = sh2.id
  const partner = await db.partner.create({ data: { userId: owner.id, businessName: 'بازرگانی تسویه تست' } })
  partnerId = partner.id
  await db.product.update({ where: { id: prod.id }, data: { partnerId: partner.id } })
  const unit = await db.productUnit.create({ data: { productId: prod.id, name: 'عدد', factor: 1, isBase: true } })
  await db.priceRule.create({ data: { productId: prod.id, unitId: unit.id, scope: 'DEFAULT', priceRls: 1_000_000, minQtyBase: 1, isActive: true } })
  await db.$transaction(tx => receiveStock(tx, { productId: prod.id, warehouseId: wh.id, qtyBase: 100, lotNo: `LOT-PL-${SFX}` }, { refType: 'RECEIVE', refId: null, userId: managerId }))

  const perms = ['orders.create', 'orders.confirm', 'finance.receipts']
  const actor = { id: managerId, permissions: [...perms, 'orders.creditApprove'], roles: ['ADMIN'] }
  const r1 = await createOrder(actor, { customerId: cust.id, payMethod: 'CASH', items: [{ productId: prod.id, unitId: unit.id, qty: 5 }] })
  orderId1 = r1.order.id
  await transitionOrder(actor, orderId1, 'confirm', {})
  await transitionOrder(actor, orderId1, 'markPaid', {})
  await transitionOrder(actor, orderId1, 'complete', {})
  const r2 = await createOrder(actor, { customerId: cust.id, payMethod: 'CASH', items: [{ productId: prod.id, unitId: unit.id, qty: 2 }] })
  orderId2 = r2.order.id
  await transitionOrder(actor, orderId2, 'confirm', {})
  await transitionOrder(actor, orderId2, 'markPaid', {})
  await transitionOrder(actor, orderId2, 'complete', {})

  await db.commission.create({
    data: { orderId: orderId1, visitorId: managerId, partnerId: partner.id, baseAmountRls: 5_000_000, rateBp: 500, amountRls: 250_000, role: 'VISITOR', status: 'PENDING' },
  })
  await db.commission.create({
    data: { orderId: orderId2, visitorId: managerId, partnerId: partner.id, baseAmountRls: 2_000_000, rateBp: 500, amountRls: 100_000, role: 'VISITOR', status: 'PAID', paidAt: new Date(), paidById: managerId },
  })
  await db.partnerShare.createMany({
    data: [
      { partnerId: partner.id, userId: sh1.id, shareBp: 5000 },
      { partnerId: partner.id, userId: sh2.id, shareBp: 5000 },
    ],
  })
})

after(async () => {
  // پاکسازی بهترین‌کوشش — ترتیب وابستگی‌های FK رعایت می‌شود
  await db.commission.deleteMany({ where: { orderId: { in: [orderId1, orderId2] } } }).catch(() => {})
  await db.order.deleteMany({ where: { id: { in: [orderId1, orderId2] } } }).catch(() => {})
  await db.partnerShare.deleteMany({ where: { partnerId } }).catch(() => {})
  await db.partner.delete({ where: { id: partnerId } }).catch(() => {})
  await db.invoice.deleteMany({ where: { invoiceNo: { contains: SFX } } }).catch(() => {})
  const allCust = [...customerIds, ...agingCustomerIds]
  await db.customerLedger.deleteMany({ where: { customerId: { in: allCust } } }).catch(() => {})
  await db.receipt.deleteMany({ where: { customerId: { in: allCust } } }).catch(() => {})
  await db.inventoryLedger.deleteMany({ where: { productId } }).catch(() => {})
  await db.inventoryLot.deleteMany({ where: { productId } }).catch(() => {})
  await db.inventoryBalance.deleteMany({ where: { productId } }).catch(() => {})
  await db.expense.deleteMany({ where: { userId: managerId } }).catch(() => {})
  await db.customer.deleteMany({ where: { id: { in: allCust } } }).catch(() => {})
  await db.product.delete({ where: { id: productId } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {})
  await db.role.deleteMany({ where: { name: `MGR_FIN_${SFX}` } }).catch(() => {})
  await db.auditLog.deleteMany({ where: { userId: managerId } }).catch(() => {})
  await db.$disconnect()
})

// ═══ ۱) دسترسی ═══

test('بدون نشست → 401 روی هر سه مسیر؛ کاربر بی‌مجوز → 403', async () => {
  assert.equal((await callPnl('', null)).status, 401)
  assert.equal((await callAging('', null)).status, 401)
  assert.equal((await callPartnerLedger('', null)).status, 401)
  assert.equal((await callPnl('', tokenPlain)).status, 403)
  assert.equal((await callAging('', tokenPlain)).status, 403)
  const pl = await callPartnerLedger('', tokenPlain)
  assert.equal(pl.status, 403)
  assert.equal(pl.body.error.details.need, 'commissions.view.all | finance.view')
})

test('پارامتر نامعتبر — قالب تاریخ و بازهٔ معکوس → 400', async () => {
  assert.equal((await callPnl('from=2025/06/01', tokenManager)).status, 400)
  assert.equal((await callPnl('from=2025-06-10&to=2025-06-01', tokenManager)).status, 400)
})

// ═══ ۲) سود و زیان ═══

test('P&L — درآمد − COGS − هزینه = سود خالص در پنجرهٔ ایزوله؛ CANCELLED حذف؛ شفافیت COGS ناقص', async () => {
  const r = await callPnl('from=2020-06-01&to=2020-06-30', tokenManager)
  assert.equal(r.status, 200)
  const d = r.body.data
  // درآمد: ۱۰م + ۵م + ۲م = ۱۷م (فاکتور PAID هم درآمد است؛ CANCELLED حذف)
  assert.equal(d.totals.revenueRls, 17_000_000)
  // COGS: (۲۰۰۰ × ۱۰۰۰) + (۱۰۰۰ × ۱۰۰۰) = ۳م؛ خروج ۵۰۰ بدون لات هزینه‌دار حساب نمی‌شود
  assert.equal(d.totals.cogsRls, 3_000_000)
  assert.equal(d.cogsUnavailableQtyBase, 500)
  assert.equal(d.totals.expensesRls, 2_500_000)
  assert.equal(d.totals.grossProfitRls, 14_000_000)
  assert.equal(d.totals.netProfitRls, 11_500_000)
  assert.equal(d.totals.grossMarginPct, 82.4)
  assert.equal(d.totals.netMarginPct, 67.6)
  assert.equal(d.invoiceCount, 3)
  // سری روزانه — جمع سری با جمع کل برابر است (هیچ ریالی گم نمی‌شود)
  assert.equal(d.granularity, 'day')
  assert.equal(d.series.length, 30, 'پنجرهٔ ۳۰ روزهٔ ژوئن → ۳۰ سطل روزانه')
  const sumRevenue = d.series.reduce((s: number, p: { revenueRls: number }) => s + p.revenueRls, 0)
  assert.equal(sumRevenue, 17_000_000)
  const sumProfit = d.series.reduce((s: number, p: { profitRls: number }) => s + p.profitRls, 0)
  assert.equal(sumProfit, 11_500_000)
  // تفکیک هزینه‌ها
  const catRent = d.expensesByCategory.find((c: { label: string }) => c.label === 'اجاره')
  assert.ok(catRent && catRent.amountRls === 1_000_000)
})

test('P&L — بازهٔ بدون هیچ داده: ارقام صفر و حاشیه null (نه صفرِ گمراه‌کننده)', async () => {
  // پنجرهٔ آیندهٔ خالی ۲۰۳۰ — مستقل از هر دادهٔ ممکن (قرارداد lesson: pct undefined)
  const r = await callPnl('from=2030-01-01&to=2030-01-31', tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.totals.revenueRls, 0)
  assert.equal(r.body.data.totals.netProfitRls, 0)
  assert.equal(r.body.data.totals.grossMarginPct, null)
  assert.equal(r.body.data.totals.netMarginPct, null)
  // پیش‌فرض (بدون پارامتر) هم ساختار کامل دارد
  const def = await callPnl('', tokenManager)
  assert.equal(def.status, 200)
  assert.equal(typeof def.body.data.totals.netProfitRls, 'number')
  assert.equal(def.body.data.granularity, 'day')
})

// ═══ ۳) سنین بدهی ═══

test('Aging — سطل‌های دقیق ۰-۳۰/۳۱-۶۰/+۹۰ و سررسید نشده با مهلت اعتبار مشتری', async () => {
  const r = await callAging('', tokenManager)
  assert.equal(r.status, 200)
  const d = r.body.data
  // چهار مشتری فیکسچر + احتمالاً مشتری P&L (فاکتورهای ISSUED سال ۲۰۲۰) — حداقل ۴ ردیف
  assert.ok(d.rows.length >= 4, 'حداقل ۴ مشتری بدهکار')

  const rowNotDue = d.rows.find((x: { shopName: string }) => x.shopName === 'مشتری سن بدهی 0')
  assert.ok(rowNotDue, 'ردیف NOT_DUE هست')
  assert.equal(rowNotDue.buckets.NOT_DUE, 5_000_000, '۴۰ روز قبل با مهلت ۷۰ روز → ۳۰ روز مانده')
  assert.equal(rowNotDue.maxDaysPastDue <= 0, true, 'هنوز از سررسید نگذشته')

  const row45 = d.rows.find((x: { shopName: string }) => x.shopName === 'مشتری سن بدهی 1')
  assert.ok(row45)
  assert.equal(row45.buckets.B31_60, 8_000_000)

  const row100 = d.rows.find((x: { shopName: string }) => x.shopName === 'مشتری سن بدهی 2')
  assert.ok(row100)
  assert.equal(row100.buckets.B90P, 12_000_000)
  assert.ok(row100.maxDaysPastDue > 90, 'مشتری بالای ۹۰ روز برای رنگ قرمز UI')

  const row15 = d.rows.find((x: { shopName: string }) => x.shopName === 'مشتری سن بدهی 3')
  assert.ok(row15, 'ردیف ۱۵ روزه هست')
  assert.equal(row15.buckets.B0_30, 3_000_000)
  assert.ok(row15.maxDaysPastDue >= 14 && row15.maxDaysPastDue <= 16, '۱۵ روز با تلورانس اجرای تست')

  // مشتری P&L با دو فاکتور ISSUED سال ۲۰۲۰ — باید در B90P باشد (به‌عنوان دادهٔ اضافه)
  const rowFin = d.rows.find((x: { shopName: string }) => x.shopName === 'مشتری گزارش مالی تست')
  if (rowFin) {
    assert.ok(rowFin.buckets.B90P >= 15_000_000, 'فاکتورهای ISSUED ۲۰۲۵ در بیش از ۹۰ روز')
  }

  // جمع‌سنجی درونی — جمع سطل هر ردیف = ماندهٔ کل ردیف؛ جمع totals = کل جاری
  for (const row of d.rows as Array<{ buckets: Record<string, number>; totalRls: number }>) {
    const sum = Object.values(row.buckets).reduce((s, v) => s + v, 0)
    assert.equal(sum, row.totalRls)
  }
  const totalsSum = Object.values(d.totals).reduce((s: number, v) => s + Number(v), 0)
  assert.equal(totalsSum, d.totalOutstandingRls)
  assert.ok(d.totals.B0_30 >= 3_000_000)
  assert.ok(d.totals.B31_60 >= 8_000_000)
  assert.ok(d.totals.B90P >= 12_000_000)
  assert.ok(d.totals.NOT_DUE >= 5_000_000)
})

test('Aging — فاکتور PAID وارد سطل‌ها نمی‌شود', async () => {
  const r = await callAging('', tokenManager)
  const rowFin = (r.body.data.rows as Array<{ shopName: string; buckets: Record<string, number>; totalRls: number }>)
    .find(x => x.shopName === 'مشتری گزارش مالی تست')
  assert.ok(rowFin, 'مشتری فاکتور ISSUED دارد')
  // دو فاکتور ISSUED (۱۰م + ۵م) در B90P — فاکتور PAID ۲می و CANCELLED ۹۹۹می در ردیف نیستند
  assert.equal(rowFin.totalRls, 15_000_000)
  assert.equal(rowFin.buckets.B90P, 15_000_000)
})

// ═══ ۴) تسویه شرکا ═══

test('Partner Ledger — پورسانت محاسبه‌شده/واریزشده/مانده + سهم ۵۰/۵۰ سهام‌داران از فروش', async () => {
  const from = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10)
  const to = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  const r = await callPartnerLedger(`from=${from}&to=${to}`, tokenManager)
  assert.equal(r.status, 200)
  const d = r.body.data

  const row = d.rows.find((x: { partnerId: string | null }) => x.partnerId === partnerId)
  assert.ok(row, 'ردیف شریک هست')
  assert.equal(row.partnerName, 'بازرگانی تسویه تست')
  // فروش پایه = جمع baseAmountRls پورسانت‌ها (۵م + ۲م)
  assert.equal(row.salesRls, 7_000_000)
  assert.equal(row.commissionRls, 350_000)
  assert.equal(row.paidRls, 100_000)
  assert.equal(row.payableRls, 250_000, 'ماندهٔ قابل پرداخت = کل − واریزشده')
  assert.equal(row.visitors.length, 1)
  assert.equal(row.visitors[0].payableRls, 250_000)

  // سهام‌داران — فروش COMPLETED سفارش‌ها ۷م → هر سهام‌دار ۳.۵م
  assert.equal(row.shareholders.length, 2)
  for (const s of row.shareholders) {
    assert.equal(s.percent, 50)
    assert.equal(s.salesShareRls, 3_500_000)
  }
  const sumShareSales = row.shareholders.reduce((s: number, x: { salesShareRls: number }) => s + x.salesShareRls, 0)
  assert.ok(sumShareSales <= row.salesRls + 1, 'سهم سهام‌داران از فروش گزارش‌پایه حفظ می‌شود')

  // جمع کل
  assert.ok(d.totals.commissionRls >= 350_000)
  assert.equal(d.totals.commissionRls - d.totals.paidRls, d.totals.payableRls)
})

test('Partner Ledger — فیلتر بازه روی پورسانت‌ها واقعاً عمل می‌کند؛ شریک دارای سهام‌دار با صفر دیده می‌شود', async () => {
  // بازهٔ ۲۰۲۰-۰۶: پورسانت‌ها امروز ساخته شده‌اند → نباید در ردیف بیایند
  const r = await callPartnerLedger('from=2020-06-01&to=2020-06-30', tokenManager)
  assert.equal(r.status, 200)
  const row = (r.body.data.rows as Array<{ partnerId: string | null; salesRls: number; commissionRls: number; payableRls: number }>)
    .find(x => x.partnerId === partnerId)
  // شریک دارای سهام‌دار حتی بدون پورسانتِ بازه هم می‌آید (دید کامل مدیر) اما با ارقام صفر
  assert.ok(row, 'شریک دارای سهام‌دار در خروجی هست')
  assert.equal(row.commissionRls, 0, 'پورسانت خارج از بازه فیلتر می‌شود')
  assert.equal(row.salesRls, 0)
  assert.equal(row.payableRls, 0)
  assert.equal(r.body.data.totals.commissionRls, 0)
  assert.equal(r.body.data.totals.payableRls, 0)
})
