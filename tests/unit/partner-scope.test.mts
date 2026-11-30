// تست واحد scoping شریک تجاری — فاز ۳ بخش B — بدون دیتابیس (hermetic)
// قفل قراردادهای تأییدشدهٔ فاز ۰ و بخش B:
//  ۱) منطق شاخه‌بندی resolveScoping — هفت شاخه (ADMIN، *_MANAGER، بدون نقش partner،
//     بدون پروفایل، غیرفعال، فعال، هم‌زمانی staff و PARTNER)
//  ۲) قرارداد سورس auth.ts — requireAnyPerm (حداقل یکی از مجوزها)
//  ۳) قرارداد سورس APIها — scoping در products / inventory / orders / reports + گاردهای مسیر جزئیات
//  ۴) قرارداد سورس CRUD شرکا — partners.manage، حذف فقط ADMIN، مسدودسازی حذف شریک دارای کالا
//  ۵) قرارداد seed — مجوز partners.manage فقط به ADMIN (خودکار) و SALES_MANAGER اضافه می‌شود؛
//     نقش PARTNER دقیقاً همان ۴ مجوز own می‌ماند (بدون تغییر نقش‌های موجود — قاعدهٔ additive)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// ورود ماژول scoping — در سطح ماژول به دیتابیس وصل نمی‌شود (فقط تعریف تابع)
const scopeMod = await import(join(ROOT, 'src/lib/partner-scope.ts'))
const { resolveScoping, partnerProductFilter } = scopeMod as {
  resolveScoping: (user: { roles: string[] }, partner: { id: string; isActive: boolean } | null) => { partnerId?: string; isPartner: boolean; error?: string }
  partnerProductFilter: (scope: { partnerId?: string }) => Record<string, unknown>
}

function src(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

const PARTNER_PERMS = ['products.view.own', 'inventory.view.own', 'reports.view.own', 'orders.view.own']

test('۱) resolveScoping — ADMIN بدون فیلتر (دید کامل)', () => {
  const r = resolveScoping({ roles: ['ADMIN'] }, null)
  assert.equal(r.isPartner, false)
  assert.equal(r.partnerId, undefined)
  assert.equal(r.error, undefined)
})

test('۲) resolveScoping — نقش‌های مدیریتی (*_MANAGER) بدون فیلتر', () => {
  for (const role of ['SALES_MANAGER', 'WAREHOUSE_MANAGER', 'FINANCE_MANAGER']) {
    const r = resolveScoping({ roles: [role] }, null)
    assert.equal(r.isPartner, false, `نقش ${role} باید دید کامل داشته باشد`)
  }
})

test('۳) resolveScoping — نقش بی‌ربط (مثل VISITOR) بدون فیلتر — رفتار فعلی دست‌نخورده', () => {
  const r = resolveScoping({ roles: ['VISITOR'] }, null)
  assert.equal(r.isPartner, false)
  assert.equal(r.error, undefined)
})

test('۴) resolveScoping — PARTNER بدون پروفایل → NO_PARTNER_PROFILE', () => {
  const r = resolveScoping({ roles: ['PARTNER'] }, null)
  assert.equal(r.isPartner, true)
  assert.equal(r.error, 'NO_PARTNER_PROFILE')
  assert.equal(r.partnerId, undefined)
})

test('۵) resolveScoping — PARTNER غیرفعال → PARTNER_INACTIVE', () => {
  const r = resolveScoping({ roles: ['PARTNER'] }, { id: 'P-X', isActive: false })
  assert.equal(r.isPartner, true)
  assert.equal(r.error, 'PARTNER_INACTIVE')
  assert.equal(r.partnerId, undefined)
})

test('۶) resolveScoping — PARTNER فعال → partnerId برای فیلتر', () => {
  const r = resolveScoping({ roles: ['PARTNER'] }, { id: 'P-TEST', isActive: true })
  assert.equal(r.isPartner, true)
  assert.equal(r.error, undefined)
  assert.equal(r.partnerId, 'P-TEST', 'partnerId باید شناسهٔ پروفایل شریک باشد')
})

test('۷) resolveScoping — هم‌زمانی ADMIN و PARTNER → اولویت با staff (دید کامل)', () => {
  const r = resolveScoping({ roles: ['ADMIN', 'PARTNER'] }, { id: 'P-TEST', isActive: true })
  assert.equal(r.isPartner, false)
  assert.equal(r.partnerId, undefined)
})

test('۸) partnerProductFilter — برای شریک فیلتر product.partnerId؛ برای تیم داخلی خالی', () => {
  const partnerScope = { isPartner: true, partnerId: 'P123' }
  assert.deepEqual(partnerProductFilter(partnerScope), { product: { partnerId: 'P123' } })
  const adminScope = { isPartner: false }
  assert.deepEqual(partnerProductFilter(adminScope), {})
})

test('۹) قرارداد auth.ts — requireAnyPerm با منطق «حداقل یکی» صادر شده باشد', () => {
  const auth = src('src/lib/auth.ts')
  assert.match(auth, /export async function requireAnyPerm\(/, 'requireAnyPerm باید صادر شده باشد')
  assert.match(auth, /codes\.some\(c => user\.permissions\.includes\(c\)\)/, 'منطق requireAnyPerm باید «حداقل یکی» باشد')
})

test('۱۰) قرارداد APIها — scoping روی هر چهار مسیر اصلی اعمال شده باشد', () => {
  const products = src('src/app/api/products/route.ts')
  assert.match(products, /requireScopedPerm\(req, 'products\.view', 'products\.view\.own'\)/)
  assert.match(products, /scope\.partnerId \? \{ partnerId: scope\.partnerId \}/, 'فیلتر partnerId در لیست محصولات')

  const productsId = src('src/app/api/products/[id]/route.ts')
  assert.match(productsId, /requireScopedPerm\(req, 'products\.view', 'products\.view\.own'\)/)
  assert.match(productsId, /p\.partnerId !== scope\.partnerId/, 'گارد کالای شریک دیگر در جزئیات محصول')

  const inventory = src('src/app/api/inventory/route.ts')
  assert.match(inventory, /requireScopedPerm\(req, 'inventory\.view', 'inventory\.view\.own'\)/)
  assert.match(inventory, /partnerProductFilter\(scope\)/, 'فیلتر product.partnerId در انبار')

  const orders = src('src/app/api/orders/route.ts')
  assert.match(orders, /requireScopedPerm\(req, 'orders\.view', 'orders\.view\.own'\)/)
  assert.match(orders, /items: \{ some: \{ product: \{ partnerId: scope\.partnerId \} \} \}/, 'فیلتر سفارش‌های حاوی کالای شریک')

  const ordersId = src('src/app/api/orders/[id]/route.ts')
  assert.match(ordersId, /requireScopedPerm\(req, 'orders\.view', 'orders\.view\.own'\)/)
  assert.match(ordersId, /partnerId: true/, 'partnerId باید در select اقلام سفارش باشد')
  assert.match(ordersId, /i\.product\.partnerId === scope\.partnerId/, 'گارد دسترسی به جزئیات سفارش')

  const reports = src('src/app/api/reports/route.ts')
  assert.match(reports, /requireScopedPerm\(req, 'reports\.view', 'reports\.view\.own'\)/)
  assert.match(reports, /FORBIDDEN_REPORT_TYPE/, 'مسدودسازی انواع گزارش خارج از دامنهٔ شریک')
})

test('۱۱) قرارداد CRUD شرکا — مجوز partners.manage، حذف فقط ADMIN، مسدودسازی حذف شریک دارای کالا', () => {
  const list = src('src/app/api/partners/route.ts')
  assert.match(list, /requirePerm\(req, 'partners\.manage'\)/)
  assert.match(list, /PARTNER_EXISTS/, 'جلوگیری از پروفایل تکراری برای یک کاربر')
  assert.match(list, /userRole\.upsert/, 'اختصاص نقش PARTNER هنگام ایجاد — فقط افزودن')

  const detail = src('src/app/api/partners/[id]/route.ts')
  assert.match(detail, /requirePerm\(req, 'partners\.manage'\)/)
  assert.match(detail, /ADMIN_ONLY/, 'حذف فقط مدیر کل')
  assert.match(detail, /PARTNER_HAS_PRODUCTS/, 'حذف شریک دارای کالا مسدود است')
  assert.match(detail, /roles\.includes\('ADMIN'\)/)

  const meReports = src('src/app/api/partners/me/reports/route.ts')
  assert.match(meReports, /requireAnyPerm\(req, 'reports\.view', 'reports\.view\.own'\)/)
  assert.match(meReports, /getScopingFilter/, 'گزارش اختصاصی شریک از helper مشترک استفاده می‌کند')
})

test('۱۲) قرارداد seed — partners.manage به ADMIN (خودکار) و SALES_MANAGER؛ نقش PARTNER همان ۴ مجوز', () => {
  const seed = src('scripts/seed.ts')
  assert.match(seed, /\['partners\.manage', 'مدیریت شرکای تجاری'\]/, 'مجوز جدید باید تعریف شده باشد')
  assert.match(seed, /ADMIN: PERMISSIONS\.map\(p => p\[0\]\)/, 'ADMIN خودکار همهٔ مجوزها از جمله partners.manage را دارد')
  assert.match(seed, /SALES_MANAGER: \[[^\]]*'partners\.manage'\]/, 'SALES_MANAGER مجوز partners.manage را می‌گیرد')
  // قاعدهٔ additive — نقش PARTNER دست‌نخورده
  const partnerLine = seed.match(/PARTNER: \[[^\]]*\]/)
  assert.ok(partnerLine, 'نقش PARTNER باید در seed باشد')
  const codes = (partnerLine![0].match(/'[^']+'/g) ?? []).map(s => s.slice(1, -1))
  assert.deepEqual(codes.sort(), [...PARTNER_PERMS].sort(), 'نقش PARTNER باید دقیقاً ۴ مجوز own داشته باشد')
  // هیچ نقش دیگری مجوز partners.manage نگرفته باشد (غیر از ADMIN و SALES_MANAGER)
  for (const m of seed.matchAll(/^  ([A-Z_]+): \[([^\]]*)\],?$/gm)) {
    const roleName = m[1]
    const perms = (m[2].match(/'[^']+'/g) ?? []).map(s => s.slice(1, -1))
    if (roleName === 'ADMIN' || roleName === 'SALES_MANAGER') continue
    assert.ok(!perms.includes('partners.manage'), `نقش ${roleName} نباید partners.manage بگیرد`)
  }
})

test('۱۳) قرارداد helper — exportهای partner-scope.ts کامل باشد', () => {
  const helper = src('src/lib/partner-scope.ts')
  assert.match(helper, /export type ScopingFilter/, 'نوع ScopingFilter صادر شود')
  assert.match(helper, /NO_PARTNER_PROFILE/, 'کد خطای پروفایل ناموجود')
  assert.match(helper, /PARTNER_INACTIVE/, 'کد خطای شریک غیرفعال')
  assert.match(helper, /export async function getScopingFilter\(/)
  assert.match(helper, /export async function requireScopedPerm\(/)
  assert.match(helper, /export function partnerProductFilter\(/)
})
