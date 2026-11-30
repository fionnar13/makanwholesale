// تست واحد قرارداد اسکیمای Partner — فاز ۳ بخش A — بدون دیتابیس (hermetic)
// این تست «تصمیم‌های تأییدشدهٔ فاز ۰» را قفل می‌کند تا هیچ تغییری بی‌اجازه بشکند:
//  ۱) مدل Partner — userId یکتا، حذف کاربر → حذف شریک (Cascade)، رابطهٔ products
//  ۲) Product.partnerId — اختیاری (تصمیم MVP: NOT NULL نیست) + SetNull + ایندکس
//  ۳) Migration ۱ — کاملاً additive، بدون NOT NULL روی partnerId
//  ۴) Migration ۲ — backfill با Partner پیش‌فرض، idempotent (ON CONFLICT DO NOTHING)
//  ۵) Seed — ۴ مجوز جدید فقط به نقش PARTNER داده می‌شود (بدون تغییر نقش‌های موجود)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const schema = readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8')

function modelBlock(name: string): string {
  const m = schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`))
  assert.ok(m, `مدل ${name} باید در schema.prisma وجود داشته باشد`)
  return m[0]
}

const PARTNER_PERMS = ['products.view.own', 'inventory.view.own', 'reports.view.own', 'orders.view.own']

test('مدل Partner — userId یکتا، Cascade از User و رابطهٔ products', () => {
  const partner = modelBlock('Partner')
  // رابطهٔ یک‌به‌یک با User — userId یکتا
  assert.match(partner, /userId\s+String\s+@unique/, 'userId باید @unique باشد (یک User = یک Partner)')
  assert.match(partner, /user\s+User\s+@relation\([^)]*onDelete:\s*Cascade/, 'حذف User باید Partner را هم حذف کند (Cascade)')
  assert.match(partner, /businessName\s+String/, 'businessName الزامی است')
  assert.match(partner, /contactPhone\s+String\?/, 'contactPhone اختیاری است')
  assert.match(partner, /isActive\s+Boolean\s+@default\(true\)/, 'isActive پیش‌فرض true')
  assert.match(partner, /notes\s+String\?/, 'notes اختیاری است')
  assert.match(partner, /products\s+Product\[\]/, 'رابطهٔ معکوس به کالاها')
  // سمت User — رابطهٔ یک‌به‌یک باید هر دو طرفش تعریف شده باشد
  const user = modelBlock('User')
  assert.match(user, /partner\s+Partner\?/, 'مدل User باید رابطهٔ معکوس partner Partner? داشته باشد')
})

test('Product.partnerId — اختیاری (تصمیم MVP: نه NOT NULL) + SetNull + ایندکس', () => {
  const product = modelBlock('Product')
  // ستون اختیاری — سخت‌گیری NOT NULL عمداً به فاز بعد موکول شده است
  assert.match(product, /partnerId\s+String\?/, 'partnerId باید nullable بماند (تصمیم MVP)')
  assert.doesNotMatch(product, /partnerId\s+String\s+@/, 'partnerId نباید کلید یا required باشد')
  assert.match(
    product,
    /partner\s+Partner\?\s+@relation\([^)]*onDelete:\s*SetNull/,
    'حذف Partner فقط partnerId کالا را null می‌کند — کالا از دست نمی‌رود',
  )
  assert.match(product, /@@index\(\[partnerId\]\)/, 'ایندکس پرس‌وجوی «کالاهای یک شریک»')
})

test('Migration ۱ (partner_model) — کاملاً additive، بدون NOT NULL روی partnerId', () => {
  const sql = readFileSync(
    join(ROOT, 'prisma', 'migrations', '20261130090000_phase3_partner_model', 'migration.sql'),
    'utf8',
  )
  assert.match(sql, /CREATE TABLE "Partner"/)
  assert.match(sql, /CREATE UNIQUE INDEX "Partner_userId_key"/)
  // ستون اختیاری — خط ALTER TABLE نباید NOT NULL داشته باشد
  const alter = sql.match(/ALTER TABLE "Product" ADD COLUMN "partnerId"[^;]*;/)?.[0] ?? ''
  assert.ok(alter, 'ALTER TABLE برای partnerId باید وجود داشته باشد')
  assert.match(alter, /ADD COLUMN "partnerId" TEXT/, 'ستون partnerId از نوع TEXT')
  assert.doesNotMatch(alter, /NOT NULL/, 'partnerId در migration هم NOT NULL نمی‌شود (تصمیم MVP)')
  // رفتار حذف‌ها مطابق schema: SetNull برای کالا، Cascade برای پروفایل شریک
  assert.match(sql, /"Product_partnerId_fkey"[^;]*ON DELETE SET NULL/)
  assert.match(sql, /"Partner_userId_fkey"[^;]*ON DELETE CASCADE/)
})

test('Migration ۲ (partner_backfill) — Partner پیش‌فرض + اتصال همهٔ کالاهای بی‌شریک، idempotent', () => {
  const sql = readFileSync(
    join(ROOT, 'prisma', 'migrations', '20261130091000_phase3_partner_backfill', 'migration.sql'),
    'utf8',
  )
  assert.match(sql, /PRT-DEFAULT-0001/, 'id ثابت Partner پیش‌فرض — مشترک بین migration و seed')
  assert.match(sql, /ON CONFLICT DO NOTHING/, 'اجرای مکرر نباید خطا بدهد (idempotent)')
  assert.match(sql, /WHERE "partnerId" IS NULL/, 'فقط کالاهای بی‌شریک وصل می‌شوند — دادهٔ موجود بازنویسی نمی‌شود')
  assert.match(sql, /r\."name" = 'ADMIN'/, 'Partner پیش‌فرض به کاربر ADMIN وصل می‌شود')
  // migration دوم هم نباید NOT NULL کند
  assert.doesNotMatch(sql, /SET NOT NULL/, 'NOT NULL کردن partnerId در MVP ممنوع (تصمیم کارفرما)')
})

test('Seed — ۴ مجوز جدید فقط به نقش PARTNER؛ نقش‌های موجود دست‌نخورده', () => {
  const seed = readFileSync(join(ROOT, 'scripts', 'seed.ts'), 'utf8')
  for (const code of PARTNER_PERMS) {
    assert.ok(seed.includes(`'${code}'`), `مجوز ${code} باید در seed تعریف شده باشد`)
  }
  const rolePerms = seed.match(/const ROLE_PERMS: Record<string, string\[\]> = \{([\s\S]*?)\n\}/)?.[1]
  assert.ok(rolePerms, 'بلوک ROLE_PERMS باید موجود باشد')
  // نقش PARTNER دقیقاً همین ۴ مجوز را دارد
  const partnerEntry = rolePerms.match(/PARTNER: \[([^\]]*)\]/)?.[1] ?? ''
  const partnerCodes = partnerEntry.match(/'[^']+'/g)?.map(s => s.slice(1, -1)) ?? []
  assert.deepEqual(partnerCodes.sort(), [...PARTNER_PERMS].sort(), 'نقش PARTNER دقیقاً ۴ مجوز own دارد')
  // هیچ نقش دیگری (جز DRIVER با deliveries.view.ownِ پیشینی) مجوز جدیدی نگرفته — additive
  for (const m of rolePerms.matchAll(/(\w+): \[([^\]]*)\]/g)) {
    const role = m[1]
    if (role === 'PARTNER') continue
    const codes = m[2].match(/'[^']+'/g)?.map(s => s.slice(1, -1)) ?? []
    for (const code of PARTNER_PERMS) {
      assert.ok(!codes.includes(code), `نقش ${role} نباید مجوز جدید ${code} را داشته باشد (فقط اضافه‌کردن)`)
    }
  }
  // نقش PARTNER در فهرست ROLES با برچسب فارسی
  assert.match(seed, /\['PARTNER', '[^']+'\]/, 'نقش PARTNER باید در ROLES تعریف شده باشد')
})
