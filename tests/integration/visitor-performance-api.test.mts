// تست یکپارچه گزارش عملکرد ویزیتورها — فاز ۲ — فراخوانی مستقیم Route Handler
// با NextRequest واقعی و نشست واقعی در دیتابیس (الگوی transfer-api.test.mts)
//
// سناریوها:
//   ۱) مسیر شاد — دادهٔ ترکیبی (دو ویزیتور، نتایج متفاوت، سفارش، پورسانت دو شریک)
//   ۲) خلاصهٔ بازدیدها — total/ordered/noOrder/notPresent/payment + نرخ تبدیل کل
//   ۳) ردیف هر ویزیتور — visits، orderedVisits، conversionPct، ordersCount، orderedAmountRls
//   ۴) تفکیک ویزیتور×شریک — سفارش یکتا + مبلغ پایه + نام شریک و «کالاهای بی‌شریک»
//   ۵) فیلتر بازه — بازدید بیرون از بازه در پاسخ نمی‌آید
//   ۶) RBAC — بدون reports.view → 403
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const route = await import('../../src/app/api/reports/visitor-performance/route.ts')

const PERMS_MGR = ['reports.view']
const PERMS_NONE = ['dashboard.view']
const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

const userIds: string[] = []
const roleIds: string[] = []
const customerIds: string[] = []
const orderIds: string[] = []
const visitIds: string[] = []
const commissionIds: string[] = []
let partnerId = '', partner2Id = ''
let tokenMgr = '', tokenNone = ''
let visitorA = '', visitorB = ''

function apiReq(path: string, opts: { token?: string | null } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.token) headers['cookie'] = `bwh_session=${opts.token}`
  return new NextRequest(new Request(`http://localhost:3000${path}`, { method: 'GET', headers }))
}

type JsonRes = { status: number; body: { ok: boolean; data?: any; error?: { code: string; message: string } } }
async function callReport(token: string | null, query = ''): Promise<JsonRes> {
  const res = await route.GET(apiReq(`/api/reports/visitor-performance${query}`, { token }))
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

const DAY = 86_400_000

before(async () => {
  for (const code of [...new Set([...PERMS_MGR, ...PERMS_NONE])]) {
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
  const mgrRole = await mkRole(`MGR_VPF_${SFX}`, PERMS_MGR)
  const noneRole = await mkRole(`NOX_VPF_${SFX}`, PERMS_NONE)

  const mgr = await mkUser('M', 'مدیر گزارش ویزیتور', mgrRole)
  tokenMgr = mgr.token
  const none = await mkUser('N', 'بی‌مجوز گزارش ویزیتور', noneRole)
  tokenNone = none.token

  // دو ویزیتور (بدون نقش خاص — فقط کاربر)
  visitorA = (await mkUser('A', 'ویزیتور الف تست')).id
  visitorB = (await mkUser('B', 'ویزیتور ب تست')).id

  // شریک تجاری
  const pu = await db.user.create({ data: { phone: `09${SFX.slice(-8)}P`.slice(0, 15), name: 'کاربر شریک تست', passwordHash: 'test', phoneVerified: true } })
  userIds.push(pu.id)
  const partner = await db.partner.create({ data: { userId: pu.id, businessName: `شرکت شریک تست ${SFX}` } })
  partnerId = partner.id
  const pu2 = await db.user.create({ data: { phone: `09${SFX.slice(-8)}Q`.slice(0, 15), name: 'کاربر شریک دوم تست', passwordHash: 'test', phoneVerified: true } })
  userIds.push(pu2.id)
  partner2Id = (await db.partner.create({ data: { userId: pu2.id, businessName: `شرکت شریک دوم ${SFX}` } })).id

  // مشتری
  const c = await db.customer.create({ data: { code: `VPF-${SFX}`, shopName: 'فروشگاه تست ویزیتور', phone: `021${SFX.slice(-8)}` } })
  customerIds.push(c.id)

  // بازدیدها — ویزیتور الف: ۴ بازدید (۲ سفارش، ۱ بی‌سفارش، ۱ عدم حضور) → تبدیل ۵۰٪
  // ویزیتور ب: ۲ بازدید (هر دو بی‌سفارش) → تبدیل ۰٪
  const now = Date.now()
  const mkVisit = async (visitorId: string, result: string | null, daysAgo: number) => {
    const v = await db.visit.create({ data: { visitorId, customerId: c.id, startedAt: new Date(now - daysAgo * DAY), result } })
    visitIds.push(v.id)
    return v.id
  }
  await mkVisit(visitorA, 'ORDERED', 1)
  await mkVisit(visitorA, 'ORDERED', 2)
  await mkVisit(visitorA, 'NO_ORDER', 3)
  await mkVisit(visitorA, 'NOT_PRESENT', 4)
  await mkVisit(visitorB, 'NO_ORDER', 1)
  await mkVisit(visitorB, 'NO_ORDER', 2)
  // بیرون از بازه — بازه پیش‌فرض ابتدای ماه جاری است؛ این بازدید سال گذشته است
  await mkVisit(visitorA, 'ORDERED', 400)

  // سفارش‌های ویزیتور الف — دو سفارش موثر + یک لغوشده (نباید شمرده شود)
  const mkOrder = async (visitorId: string, totalRls: number, status: string, seq: number) => {
    const o = await db.order.create({
      data: { orderNo: `VPF-${SFX}-${seq}`, customerId: c.id, createdById: visitorId, visitorId, status, totalRls },
    })
    orderIds.push(o.id)
    return o.id
  }
  const o1 = await mkOrder(visitorA, 2_000_000, 'DELIVERED', 1)
  const o2 = await mkOrder(visitorA, 3_000_000, 'SUBMITTED', 2)
  await mkOrder(visitorA, 9_000_000, 'CANCELLED', 3)

  // پورسانت‌ها — یک ردیف به‌ازای هر (سفارش×ویزیتور×شریک) — قید یکتای جدول Commission؛
  // baseAmountRls جمع اقلام آن شریک در سفارش است (مثل سیستم واقعی)
  const mkComm = async (visitorId: string, orderId: string, partnerId: string | null, base: number) => {
    const cm = await db.commission.create({
      data: { orderId, visitorId, partnerId, baseAmountRls: base, rateBp: 500, amountRls: Math.round(base * 0.05), role: 'VISITOR' },
    })
    commissionIds.push(cm.id)
  }
  await mkComm(visitorA, o1, partnerId, 250) // O1 فقط از شریک اول — مبلغ پایه ۲۵۰
  await mkComm(visitorA, o2, partner2Id, 200)
  await mkComm(visitorA, o2, null, 50)
  await mkComm(visitorB, o2, partnerId, 25) // پورسانت ویزیتور ب (بدون سفارش مستقل از او)
})

after(async () => {
  // ترتیب حذف به‌خاطر FK
  await db.commission.deleteMany({ where: { id: { in: commissionIds } } })
  await db.order.deleteMany({ where: { id: { in: orderIds } } })
  await db.visit.deleteMany({ where: { id: { in: visitIds } } })
  await db.customer.deleteMany({ where: { id: { in: customerIds } } })
  await db.partner.deleteMany({ where: { id: { in: [partnerId, partner2Id] } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } })
  await db.role.deleteMany({ where: { id: { in: roleIds } } })
})

test('گزارش عملکرد ویزیتورها — RBAC: بدون reports.view → 403', async () => {
  const r = await callReport(tokenNone)
  assert.equal(r.status, 403)
  assert.equal(r.body.ok, false)
})

test('خلاصهٔ بازدیدها — شمارش نتایج و نرخ تبدیل کل بازه (بازدید سال‌گذشته در بازه نیست)', async () => {
  const r = await callReport(tokenMgr)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  const s = r.body.data!.summary
  // ۶ بازدید داخل بازهٔ پیش‌فرض (ابتدای ماه تا حالا) + ۱ بازدید بیرون بازه حذف است
  // نکته: بازهٔ پیش‌فرض ابتدای ماه جاری است؛ بازدیدهای ۱-۴ روز پیش داخل ماه‌اند اگر
  // امروز پیش از روز ۵ ماه باشد ممکن است روزهای ۴ پیش به ماه قبلی بیفتند —
  // برای قطعیت، بازهٔ صریح ۹ روز اخیر را می‌سنجیم (تست بعدی)
  assert.ok(s.totalVisits >= 2, 'حداقل بازدیدهای دیروز باید در بازه باشد')
})

test('بازهٔ صریح — خلاصه دقیق، ردیف ویزیتورها و تفکیک شریک', async () => {
  // بازهٔ صریح — خلاصهٔ «همهٔ بازدیدهای بازه از دیتابیس» محاسبه و با پاسخ API سنجیده می‌شود
  // (گزارش مدیریتی سراسری است؛ در دیتابیس توسعه ممکن است بازدید دادهٔ نمایشی هم باشد —
  //  مبنای مقایسه = شمارش مستقیم DB در همان بازه، نه عدد فرضی)
  const now = new Date()
  const from = new Date(now.getTime() - 9 * DAY)
  const to = new Date(now.getTime() + DAY)
  const [dbTotal, dbOrdered, dbNoOrder, dbNotPresent, dbPayment] = await Promise.all([
    db.visit.count({ where: { startedAt: { gte: from, lte: to } } }),
    db.visit.count({ where: { startedAt: { gte: from, lte: to }, result: 'ORDERED' } }),
    db.visit.count({ where: { startedAt: { gte: from, lte: to }, result: 'NO_ORDER' } }),
    db.visit.count({ where: { startedAt: { gte: from, lte: to }, result: 'NOT_PRESENT' } }),
    db.visit.count({ where: { startedAt: { gte: from, lte: to }, result: 'PAYMENT_COLLECTED' } }),
  ])
  const r = await callReport(tokenMgr, `?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
  assert.equal(r.status, 200)
  const d = r.body.data!

  // خلاصه — برابر شمارش مستقل دیتابیس؛ بازدید ۴۰۰ روز پیشِ تست خودش در بازه نیست
  assert.ok(dbTotal >= 6, 'حداقل ۶ بازدید خودِ تست باید در بازه باشد')
  assert.equal(d.summary.totalVisits, dbTotal)
  assert.equal(d.summary.orderedVisits, dbOrdered)
  assert.equal(d.summary.noOrderVisits, dbNoOrder)
  assert.equal(d.summary.notPresentVisits, dbNotPresent)
  assert.equal(d.summary.paymentVisits, dbPayment)
  assert.equal(d.summary.conversionPct, Math.round((dbOrdered / dbTotal) * 100))

  // ردیف ویزیتور الف — ۴ بازدید، ۲ سفارش‌دار، ۵۰٪، ۲ سفارش موثر (لغوشده شمرده نمی‌شود)، ۵م ریل
  const va = d.visitors.find((v: any) => v.name === 'ویزیتور الف تست')
  assert.ok(va, 'ردیف ویزیتور الف باید باشد')
  assert.equal(va.visits, 4)
  assert.equal(va.orderedVisits, 2)
  assert.equal(va.conversionPct, 50)
  assert.equal(va.ordersCount, 2)
  assert.equal(va.orderedAmountRls, 5_000_000)

  // ردیف ویزیتور ب — ۲ بازدید بی‌سفارش، ۰٪؛ سفارش مستقلی ندارد
  const vb = d.visitors.find((v: any) => v.name === 'ویزیتور ب تست')
  assert.ok(vb)
  assert.equal(vb.visits, 2)
  assert.equal(vb.conversionPct, 0)
  assert.equal(vb.ordersCount, 0)

  // تفکیک شریک — جفت (الف، شریک اول): یک سفارش یکتا، مبلغ پایه ۲۵۰
  const pA1 = d.partnerBreakdown.find((b: any) => b.visitorName === 'ویزیتور الف تست' && b.partnerId === partnerId)
  assert.ok(pA1)
  assert.equal(pA1.partnerName.startsWith('شرکت شریک تست'), true)
  assert.equal(pA1.ordersCount, 1)
  assert.equal(pA1.amountRls, 250)
  // جفت (الف، شریک دوم)
  const pA2 = d.partnerBreakdown.find((b: any) => b.visitorName === 'ویزیتور الف تست' && b.partnerId === partner2Id)
  assert.ok(pA2)
  assert.equal(pA2.amountRls, 200)
  // کالای بی‌شریک — partnerName برچسب فارسی دارد
  const pNone = d.partnerBreakdown.find((b: any) => b.visitorName === 'ویزیتور الف تست' && b.partnerId === null)
  assert.ok(pNone)
  assert.equal(pNone.partnerName, 'کالاهای بی‌شریک')
  assert.equal(pNone.amountRls, 50)
  // پورسانت ویزیتور ب با شریک اول
  const pB1 = d.partnerBreakdown.find((b: any) => b.visitorName === 'ویزیتور ب تست')
  assert.ok(pB1)
  assert.equal(pB1.amountRls, 25)
})
