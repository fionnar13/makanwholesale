// تست یکپارچه مدل Partner — فاز ۳ بخش A — روی PostgreSQL واقعی
// ۷ سناریو:
//  ۱) ساخت Partner متصل به User + خواندن کالاهایش از رابطهٔ معکوس
//  ۲) قید یکتای userId — Partner دوم برای همان کاربر رد می‌شود (P2002)
//  ۳) اختیاری بودن partnerId — کالای بی‌شریک مجاز است و null می‌ماند (تصمیم MVP)
//  ۴) SetNull — حذف Partner فقط partnerId کالا را null می‌کند؛ کالا حذف نمی‌شود
//  ۵) Cascade — حذف User ردیف Partner را نیز حذف می‌کند
//  ۶) مجوزهای نقش PARTNER — دقیقاً ۴ مجوز own (منطق گره‌گشایی همان getSessionUser)
//  ۷) سازگاری با seed — اگر نقش PARTNER حاصل از seed موجود باشد، همان ۴ مجوز را دارد
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const PARTNER_PERMS = ['products.view.own', 'inventory.view.own', 'reports.view.own', 'orders.view.own']

const userIds: string[] = []
const productIds: string[] = []
let testRoleId = ''

function mkUser(tag: string, name: string) {
  return db.user.create({
    data: { phone: `09${SFX}${tag}`, name, passwordHash: 'test', phoneVerified: true },
  })
}

function mkProduct(skuTag: string, partnerId?: string) {
  return db.product.create({
    data: {
      sku: `PRT-T${SFX}-${skuTag}`,
      name: `کالای تست Partner ${skuTag}`,
      minOrderQtyBase: 1,
      orderMultipleBase: 1,
      isActive: true,
      ...(partnerId ? { partnerId } : {}),
    },
  })
}

/** همان منطق گره‌گشایی مجوز در src/lib/auth.ts (getSessionUser) */
async function resolvePermissions(roleId: string): Promise<string[]> {
  const rows = await db.rolePermission.findMany({
    where: { roleId },
    include: { permission: true },
  })
  return [...new Set(rows.map(rp => rp.permission.code))]
}

before(async () => {
  // مجوزهای واقعی سیستم — اگر seed اجرا شده باشد از قبل موجودند (upsert بی‌ضرر)
  for (const code of PARTNER_PERMS) {
    await db.permission.upsert({
      where: { code },
      update: {},
      create: { code, label: `تست ${code}` },
    })
  }
})

after(async () => {
  if (testRoleId) {
    await db.rolePermission.deleteMany({ where: { roleId: testRoleId } })
    await db.role.deleteMany({ where: { id: testRoleId } })
  }
  await db.product.deleteMany({ where: { id: { in: productIds } } })
  // حذف کاربر، Partner وابسته را هم کاسکادی پاک می‌کند (سناریوی ۵ همین را ثابت می‌کند)
  await db.user.deleteMany({ where: { id: { in: userIds } } })
})

test('۱) ساخت Partner + خواندن کالاهایش از رابطهٔ معکوس', async () => {
  const user = await mkUser('A', 'کاربر شریک تست A')
  userIds.push(user.id)
  const partner = await db.partner.create({
    data: {
      userId: user.id,
      businessName: 'بازرگانی تست A',
      contactPhone: `09${SFX}A`,
      notes: 'تست فاز ۳ بخش A',
    },
  })
  const product = await mkProduct('P1', partner.id)
  productIds.push(product.id)
  const loaded = await db.partner.findUnique({
    where: { id: partner.id },
    include: { products: true, user: true },
  })
  assert.ok(loaded)
  assert.equal(loaded.businessName, 'بازرگانی تست A')
  assert.equal(loaded.user.id, user.id)
  assert.equal(loaded.products.length, 1)
  assert.equal(loaded.products[0].sku, `PRT-T${SFX}-P1`)
  assert.equal(loaded.isActive, true)
})

test('۲) قید یکتای userId — Partner دوم برای همان کاربر رد می‌شود', async () => {
  const user = await mkUser('B', 'کاربر شریک تست B')
  userIds.push(user.id)
  await db.partner.create({ data: { userId: user.id, businessName: 'شریک اول B' } })
  await assert.rejects(
    db.partner.create({ data: { userId: user.id, businessName: 'شریک تکراری B' } }),
    (err: unknown) => {
      const e = err as { code?: string; message?: string }
      assert.equal(e.code, 'P2002', 'باید خطای یکتایی Prisma (P2002) باشد')
      assert.match(e.message ?? '', /Unique constraint failed/, 'نقض قید یکتای userId')
      assert.match(e.message ?? '', /userId/, 'فیلد نقض‌شده باید userId باشد')
      return true
    },
  )
})

test('۳) partnerId اختیاری است — کالای بی‌شریک مجاز است و null می‌ماند', async () => {
  const product = await mkProduct('P2')
  productIds.push(product.id)
  assert.equal(product.partnerId, null, 'در MVP partnerId باید nullable بماند')
  const reloaded = await db.product.findUnique({ where: { id: product.id } })
  assert.equal(reloaded?.partnerId ?? null, null)
})

test('۴) SetNull — حذف Partner فقط partnerId کالا را null می‌کند؛ کالا می‌ماند', async () => {
  const user = await mkUser('C', 'کاربر شریک تست C')
  userIds.push(user.id)
  const partner = await db.partner.create({ data: { userId: user.id, businessName: 'شریک تست C' } })
  const product = await mkProduct('P3', partner.id)
  productIds.push(product.id)
  await db.partner.delete({ where: { id: partner.id } })
  const afterDelete = await db.product.findUnique({ where: { id: product.id } })
  assert.ok(afterDelete, 'کالا باید باقی بماند')
  assert.equal(afterDelete.partnerId, null, 'حذف Partner باید partnerId را null کند (ON DELETE SET NULL)')
})

test('۵) Cascade — حذف User ردیف Partner را نیز حذف می‌کند', async () => {
  const user = await mkUser('D', 'کاربر شریک تست D')
  userIds.push(user.id)
  const partner = await db.partner.create({ data: { userId: user.id, businessName: 'شریک تست D' } })
  await db.user.delete({ where: { id: user.id } })
  const gone = await db.partner.findUnique({ where: { id: partner.id } })
  assert.equal(gone, null, 'حذف User باید Partner را کاسکادی حذف کند (ON DELETE CASCADE)')
  // از فهرست پاک‌سازی حذفش کنیم — دیگر وجود ندارد
  userIds.splice(userIds.indexOf(user.id), 1)
})

test('۶) مجوزهای نقش PARTNER — دقیقاً ۴ مجوز own', async () => {
  const role = await db.role.create({
    data: { name: `PARTNER_T${SFX}`, label: 'شریک تجاری (تست)', isSystem: false },
  })
  testRoleId = role.id
  for (const code of PARTNER_PERMS) {
    const perm = await db.permission.findUnique({ where: { code } })
    assert.ok(perm, `مجوز ${code} باید موجود باشد`)
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: perm.id } })
  }
  const user = await mkUser('E', 'کاربر شریک تست E')
  userIds.push(user.id)
  await db.userRole.create({ data: { userId: user.id, roleId: role.id } })
  const perms = await resolvePermissions(role.id)
  assert.deepEqual(perms.sort(), [...PARTNER_PERMS].sort(), 'نقش PARTNER دقیقاً ۴ مجوز own دارد — نه بیشتر، نه کمتر')
})

test('۷) سازگاری با seed — نقش PARTNER حاصل از seed همان ۴ مجوز را دارد', async () => {
  const seededRole = await db.role.findUnique({ where: { name: 'PARTNER' } })
  if (!seededRole) {
    // روی CI قبل از seed این نقش وجود ندارد — این سناریو بعد از seed معنا دارد
    assert.ok(true, 'نقش PARTNER از seed موجود نیست (اجرا پس از seed تکمیل می‌شود)')
    return
  }
  const perms = await resolvePermissions(seededRole.id)
  assert.deepEqual(perms.sort(), [...PARTNER_PERMS].sort(), 'نقش PARTNER حاصل از seed باید دقیقاً ۴ مجوز own داشته باشد')
})
