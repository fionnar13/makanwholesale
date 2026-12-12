// تست یکپارچهٔ ورود (بازطراحی «Makan × Tunely» — گیت پذیرش) — فراخوانی مستقیم Route Handler با NextRequest واقعی
// سناریوها:
//   ۱) ورود موفق با کاربر دمو (09120000000 / Admin#1404) — ۲۰۰ + کوکی نشست
//   ۲) نشست ساخته‌شده واقعاً کار می‌کند — GET /api/auth/me با همان کوکی
//   ۳) رمز اشتباه — ۴۰۱ BAD_CREDENTIALS + AuditLog با result=DENIED
//   ۴) شمارهٔ نامعتبر — ۴۰۰ (اعتبارسنجی Zod سرور: ^09\d{9}$)
//   ۵) کاربر غیرفعال — ۴۰۳ USER_INACTIVE
// در CI با PostgreSQL موقت اجرا می‌شود (npm run test:integration)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const { hashPassword } = await import('../../src/lib/auth.ts')
const loginRoute = await import('../../src/app/api/auth/login/route.ts')
const meRoute = await import('../../src/app/api/auth/me/route.ts')

const DEMO_PHONE = '09120000000'
const DEMO_PASSWORD = 'Admin#1404'

function loginReq(body: unknown) {
  return new NextRequest(new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

let userId = ''

before(async () => {
  // کاربر دمو با همان رمز محیط نمایشی — isActive روشن
  const user = await db.user.upsert({
    where: { phone: DEMO_PHONE },
    update: { passwordHash: hashPassword(DEMO_PASSWORD), isActive: true },
    create: { phone: DEMO_PHONE, name: 'مدیر تست ورود', passwordHash: hashPassword(DEMO_PASSWORD), phoneVerified: true, isActive: true },
  })
  userId = user.id
})

after(async () => {
  await db.session.deleteMany({ where: { userId } })
  await db.user.delete({ where: { id: userId } }).catch(() => {})
  await db.$disconnect()
})

test('ورود موفق با 09120000000 / Admin#1404 — ۲۰۰ + کوکی نشست', async () => {
  const res = await loginRoute.POST(loginReq({ phone: DEMO_PHONE, password: DEMO_PASSWORD }))
  assert.equal(res.status, 200)
  const json = res.json ? await res.json() : await new Promise<any>(r => r({}))
  assert.equal(json.ok, true)
  assert.equal(json.data.phone, DEMO_PHONE)
  assert.ok(json.data.name)
  const setCookie = res.headers.get('set-cookie') ?? ''
  assert.ok(setCookie.includes('bwh_session='), 'کوکی نشست باید ست شود')
})

test('نشست ساخته‌شده روی /api/auth/me کار می‌کند', async () => {
  const login = await loginRoute.POST(loginReq({ phone: DEMO_PHONE, password: DEMO_PASSWORD }))
  const token = login.headers.get('set-cookie')?.match(/bwh_session=([^;]+)/)?.[1] ?? ''
  assert.ok(token, 'توکن نشست باید استخراج شود')
  const req = new NextRequest(new Request('http://localhost:3000/api/auth/me', {
    headers: { cookie: `bwh_session=${token}` },
  }))
  const me = await meRoute.GET(req)
  assert.equal(me.status, 200)
  const json = await me.json()
  assert.equal(json.ok, true)
  assert.equal(json.data.id, userId)
})

test('رمز اشتباه — ۴۰۱ BAD_CREDENTIALS و ثبت DENIED در AuditLog', async () => {
  const res = await loginRoute.POST(loginReq({ phone: DEMO_PHONE, password: 'Wrong#999' }))
  assert.equal(res.status, 401)
  const json = await res.json()
  assert.equal(json.ok, false)
  assert.equal(json.error.code, 'BAD_CREDENTIALS')
  const denied = await db.auditLog.findFirst({
    where: { action: 'auth.login', result: 'DENIED', entityId: DEMO_PHONE },
    orderBy: { createdAt: 'desc' },
  })
  assert.ok(denied, 'رکورد DENIED باید در AuditLog ثبت شده باشد')
})

test('شمارهٔ نامعتبر (نه ۱۱ رقم با ۰۹) — ۴۰۰ از اعتبارسنجی سرور', async () => {
  const res = await loginRoute.POST(loginReq({ phone: '08120000000', password: DEMO_PASSWORD }))
  assert.equal(res.status, 400)
  const res2 = await loginRoute.POST(loginReq({ phone: '0912', password: DEMO_PASSWORD }))
  assert.equal(res2.status, 400)
})

test('کاربر غیرفعال — ۴۰۳ USER_INACTIVE', async () => {
  await db.user.update({ where: { id: userId }, data: { isActive: false } })
  try {
    const res = await loginRoute.POST(loginReq({ phone: DEMO_PHONE, password: DEMO_PASSWORD }))
    assert.equal(res.status, 403)
    const json = await res.json()
    assert.equal(json.error.code, 'USER_INACTIVE')
  } finally {
    await db.user.update({ where: { id: userId }, data: { isActive: true } })
  }
})
