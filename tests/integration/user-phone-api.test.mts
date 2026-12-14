// تست یکپارچه ویرایش شماره موبایل کاربر — PATCH /api/users/[id]/phone
// فراخوانی مستقیم Route Handler با NextRequest واقعی و نشست واقعی در دیتابیس
//
// سناریوها:
//   ۱) مسیر شاد — ادمین شماره کاربر را تغییر می‌دهد → 200 و به‌روزرسانی DB
//   ۲) فرمت نامعتبر (بدون ۰۹ / کوتاه) → 400
//   ۳) شماره تکراری متعلق به کاربر دیگر → 409 PHONE_TAKEN
//   ۴) ثبت همان شمارهٔ فعلی خود کاربر → 200 (بدون تعارض)
//   ۵) کاربر گوگل بدون شماره — شماره‌دار شدن و phoneVerified=true
//   ۶) RBAC — کاربر بدون users.manage یا بدون نقش ADMIN → 403
//   ۷) بدون نشست → 401
//   ۸) کاربر ناموجود → 404
//   ۹) ثبت ردیف Audit — action=user.phone.update
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const route = await import('../../src/app/api/users/[id]/phone/route.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`

const userIds: string[] = []
const roleIds: string[] = []
let tokenAdmin = '', tokenMgrNoAdminRole = '', tokenNone = ''
let targetId = '', googleUserId = ''
let otherPhone = ''

function mkReq(id: string, body: unknown, token?: string | null) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token) headers['cookie'] = `bwh_session=${token}`
  const req = new NextRequest(new Request(`http://localhost:3000/api/users/${id}/phone`, {
    method: 'PATCH', headers, body: JSON.stringify(body),
  }))
  return { req, ctx: { params: Promise.resolve({ id }) } }
}

async function call(id: string, body: unknown, token?: string | null) {
  const { req, ctx } = mkReq(id, body, token)
  const res = await route.PATCH(req, ctx)
  return { status: res.status, body: await res.json() }
}

async function mkUser(tag: string, name: string, roleId?: string, phone?: string | null) {
  const u = await db.user.create({
    data: {
      phone: phone ?? `09${SFX.slice(-8)}${tag}`.slice(0, 11),
      name, passwordHash: 'test', phoneVerified: true,
    },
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
  await db.permission.upsert({ where: { code: 'users.manage' }, update: {}, create: { code: 'users.manage', label: 'users.manage' } })

  // نقش ادمین واقعی (name=ADMIN) با مجوز users.manage
  const adminRole = await db.role.upsert({
    where: { name: 'ADMIN' }, update: {}, create: { name: 'ADMIN', label: 'مدیر کل', isSystem: true },
  })
  roleIds.push(adminRole.id)
  const adminPerm = await db.permission.findUnique({ where: { code: 'users.manage' } })
  const hasPerm = await db.rolePermission.findFirst({ where: { roleId: adminRole.id, permissionId: adminPerm!.id } })
  if (!hasPerm) await db.rolePermission.create({ data: { roleId: adminRole.id, permissionId: adminPerm!.id } })

  // نقش غیرادمین با همان مجوز users.manage — برای تست سخت‌گیری نقش ADMIN
  const mgrRole = await db.role.create({ data: { name: `MGR_NO_ADMIN_${SFX}`, label: 'مدیر بدون نقش ادمین', isSystem: false } })
  roleIds.push(mgrRole.id)
  await db.rolePermission.create({ data: { roleId: mgrRole.id, permissionId: adminPerm!.id } })

  const noneRole = await db.role.create({ data: { name: `NOX_UPH_${SFX}`, label: 'بی‌مجوز', isSystem: false } })
  roleIds.push(noneRole.id)

  const admin = await mkUser('A', 'ادمین تست شماره', adminRole.id)
  tokenAdmin = admin.token
  const mgr = await mkUser('M', 'مدیر بی‌نقش ادمین', mgrRole.id)
  tokenMgrNoAdminRole = mgr.token
  const none = await mkUser('N', 'بی‌مجوز شماره', noneRole.id)
  tokenNone = none.token

  const target = await mkUser('T', 'کاربر هدف ویرایش شماره')
  targetId = target.id
  const other = await mkUser('O', 'کاربر دیگر برای تعارض')
  // شمارهٔ عددیِ یکتا برای کاربر «دیگر» — با پیشوند ۰۹۵ تا با شماره‌های سایر تست‌ها تداخل نکند
  otherPhone = `095${SFX.slice(-8)}`.slice(0, 11)
  await db.user.update({ where: { id: other.id }, data: { phone: otherPhone } })
  // کاربر گوگل بدون شماره
  const gUser = await db.user.create({
    data: { email: `woo-gphone-${SFX}@test.local`, googleId: `gid-${SFX}`, name: 'کاربر گوگل', passwordHash: 'x' },
  })
  userIds.push(gUser.id)
  googleUserId = gUser.id
})

after(async () => {
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.role.deleteMany({ where: { id: { in: roleIds } } })
})

test('۱) مسیر شاد — ادمین شماره را تغییر می‌دهد', async () => {
  const newPhone = `0912${SFX.slice(-7)}`.slice(0, 11)
  const res = await call(targetId, { phone: newPhone }, tokenAdmin)
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.data.phone, newPhone)
  const u = await db.user.findUnique({ where: { id: targetId } })
  assert.equal(u!.phone, newPhone)
  assert.equal(u!.phoneVerified, true)
})

test('۲) فرمت نامعتبر → 400', async () => {
  for (const bad of ['09123', '09abc12345', '1291234567', '091234567890']) {
    const res = await call(targetId, { phone: bad }, tokenAdmin)
    assert.equal(res.status, 400, `فرمت «${bad}» باید رد شود`)
    assert.equal(res.body.error.code, 'VALIDATION')
  }
})

test('۳) شماره تکراری کاربر دیگر → 409 PHONE_TAKEN', async () => {
  const res = await call(targetId, { phone: otherPhone }, tokenAdmin)
  assert.equal(res.status, 409)
  assert.equal(res.body.error.code, 'PHONE_TAKEN')
})

test('۴) ثبت همان شمارهٔ فعلی کاربر → 200 بدون تعارض', async () => {
  const u = await db.user.findUnique({ where: { id: targetId } })
  const res = await call(targetId, { phone: u!.phone! }, tokenAdmin)
  assert.equal(res.status, 200)
})

test('۵) کاربر گوگل بدون شماره — شماره‌دار و verified می‌شود', async () => {
  const newPhone = `0935${SFX.slice(-7)}`.slice(0, 11)
  const res = await call(googleUserId, { phone: newPhone }, tokenAdmin)
  assert.equal(res.status, 200)
  const u = await db.user.findUnique({ where: { id: googleUserId } })
  assert.equal(u!.phone, newPhone)
  assert.equal(u!.phoneVerified, true)
})

test('۶) RBAC — بدون users.manage یا بدون نقش ADMIN → 403', async () => {
  const body = { phone: '09121112233' }
  const none = await call(targetId, body, tokenNone)
  assert.equal(none.status, 403)
  const mgr = await call(targetId, body, tokenMgrNoAdminRole)
  assert.equal(mgr.status, 403, 'دارندهٔ users.manage بدون نقش ADMIN باید رد شود')
})

test('۷) بدون نشست → 401', async () => {
  const res = await call(targetId, { phone: '09121112233' }, null)
  assert.equal(res.status, 401)
})

test('۸) کاربر ناموجود → 404', async () => {
  const res = await call('nonexistent-id-xyz', { phone: '09121112233' }, tokenAdmin)
  assert.equal(res.status, 404)
  assert.equal(res.body.error.code, 'NOT_FOUND')
})

test('۹) ردیف Audit ثبت می‌شود', async () => {
  const log = await db.auditLog.findFirst({
    where: { action: 'user.phone.update', entityType: 'User', entityId: targetId },
    orderBy: { createdAt: 'desc' },
  })
  assert.ok(log, 'ردیف Audit باید ثبت شود')
})
