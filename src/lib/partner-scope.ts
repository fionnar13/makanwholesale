// Scoping شریک تجاری — فاز ۳ بخش B
// قلب امنیت Partner: هر APIای که دادهٔ وابسته به کالاست، برای نقش PARTNER باید
// فقط «کالاهای خودش» را برگرداند (تصمیم‌های فاز ۰: partnerId روی Product؛
// شریک به همهٔ انبارها سرریز می‌شود — بدون اتصالی Partner به انبار).
//
// الگو: requireScopedPerm(req, adminPerm, ownPerm)
//   - ADMIN یا هر نقش *_MANAGER → بدون فیلتر (رفتار فعلی تیم داخلی دست‌نخورده)
//   - نقش PARTNER با پروفایل فعال → partnerId برای فیلتر کوئری‌ها
//   - نقش PARTNER بدون پروفایل / غیرفعال → خطای 403 صریح (نه دادهٔ خالی — تشخیص‌پذیر)
import { NextRequest } from 'next/server'
import { ApiError } from '@/lib/api'
import { requireAnyPerm, type SessionUser } from '@/lib/auth'
import { db } from '@/lib/db'

export type ScopingError = 'NO_PARTNER_PROFILE' | 'PARTNER_INACTIVE'

export type ScopingFilter = {
  // شناسهٔ Partner کاربر — فقط برای نقش PARTNER با پروفایل معتبر تنظیم می‌شود
  partnerId?: string
  isPartner: boolean
  error?: ScopingError
}

// منطق خالص شاخه‌بندی — hermetic و تست‌پذیر بدون دیتابیس
// partner: پروفایل Partner کاربر (null = پروفایل ندارد)
export function resolveScoping(
  user: Pick<SessionUser, 'roles'>,
  partner: { id: string; isActive: boolean } | null,
): ScopingFilter {
  // اولویت با نقش مدیریتی — کاربر هم‌زمان ADMIN/MANAGER و PARTNER دید کامل دارد
  const isStaff = user.roles.some(r => r === 'ADMIN' || r.endsWith('_MANAGER'))
  if (isStaff) return { isPartner: false }
  if (!user.roles.includes('PARTNER')) return { isPartner: false }
  if (!partner) return { isPartner: true, error: 'NO_PARTNER_PROFILE' }
  if (!partner.isActive) return { isPartner: true, error: 'PARTNER_INACTIVE' }
  return { isPartner: true, partnerId: partner.id }
}

// نسخهٔ API — نقش‌ها از نشست، پروفایل Partner از دیتابیس (جست‌وجو فقط برای نقش PARTNER)
export async function getScopingFilter(user: SessionUser): Promise<ScopingFilter> {
  const isStaff = user.roles.some(r => r === 'ADMIN' || r.endsWith('_MANAGER'))
  if (isStaff || !user.roles.includes('PARTNER')) return { isPartner: false }
  const partner = await db.partner.findUnique({
    where: { userId: user.id },
    select: { id: true, isActive: true },
  })
  return resolveScoping(user, partner)
}

// گام یک‌جای مسیر: مجوز (کامل یا own) + scoping — برای APIهای محصولات/انبار/سفارش/گزارش
// خطای صریح برای شریک بدون پروفایل یا غیرفعال؛ خروجی: کاربر + دامنهٔ دسترسی
export async function requireScopedPerm(
  req: NextRequest,
  adminPerm: string,
  ownPerm: string,
): Promise<{ user: SessionUser; scope: ScopingFilter }> {
  const user = await requireAnyPerm(req, adminPerm, ownPerm)
  const scope = await getScopingFilter(user)
  if (scope.error === 'NO_PARTNER_PROFILE') {
    throw new ApiError(403, 'NO_PARTNER_PROFILE', 'پروفایل شریک تجاری برای حساب شما ثبت نشده است؛ با مدیر سامانه تماس بگیرید')
  }
  if (scope.error === 'PARTNER_INACTIVE') {
    throw new ApiError(403, 'PARTNER_INACTIVE', 'حساب شریک تجاری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید')
  }
  return { user, scope }
}

// فیلتر استاندارد «کالای شریک» برای کوئری‌های Prisma روی مدل‌های دارای رابطهٔ product
// (InventoryBalance / InventoryLot / InventoryLedger) — خروجی خالی = بدون فیلتر (تیم داخلی)
export function partnerProductFilter(scope: ScopingFilter): { product?: { partnerId?: string } } {
  return scope.partnerId ? { product: { partnerId: scope.partnerId } } : {}
}
