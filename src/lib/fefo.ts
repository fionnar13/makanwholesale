// ─────────────────────────────────────────────────────────────────────────
// ماژول خالص FEFO (First Expired, First Out) — فاز انبارداری پیشرفته
// بدون I/O و بدون Prisma — ورودی/خروجی فقط داده؛ در sales و transfer و UI هشدارها
// مشترک است. تک‌منبع حقیقتِ «کدام لات، به چه ترتیب، چه مقدار».
//
// قرارداد ترتیب FEFO (هم‌قرارداد با issueStockFEFO پیشین):
//   ۱) انقضای نزدیک‌تر اول
//   ۲) لات بی‌انقضا (expiresAt = null) همیشه در انتها (NULLS LAST — رفتار Postgres)
//   ۳) هم‌انقضا: لات قدیمی‌ترِ createdAt اول
// سیاست لات منقضی با caller است:
//   • فروش (issueStockFEFO): excludeExpired = false — رفتار تاریخی فروش حفظ می‌شود
//   • انتقال بین انبارها (splitFefo): excludeExpired = true — تصمیم تأییدشدهٔ کارفرما
// ─────────────────────────────────────────────────────────────────────────

export const MS_PER_DAY = 86_400_000

/** آستانه‌های هشدار انقضا — بر حسب روز */
export const EXPIRY_CRITICAL_DAYS = 7
export const EXPIRY_WARNING_DAYS = 30

/** ورودی خالص لات — سازگار با ردیف InventoryLot پرisma (فقط فیلدهای لازم) */
export type FefoLot = {
  id: string
  lotNo: string
  remainingQtyBase: number
  expiresAt: Date | null
  createdAt: Date
  producedAt?: Date | null
  costRls?: number | null
  supplierId?: string | null
}

export type FefoPolicy = {
  /** لات منقضی (expiresAt < now) از تخصیص حذف می‌شود — پیش‌فرض: false */
  excludeExpired?: boolean
}

export type FefoAllocation = { lot: FefoLot; takeQtyBase: number }

export type FefoResult = {
  allocations: FefoAllocation[]
  /** مقدار تأمین‌نشده — >0 یعنی کمبود (مبنای خطای INSUFFICIENT_STOCK در caller) */
  shortfallBase: number
  /** مجموع باقی‌ماندهٔ لات‌های منقضی — اگر کمبود را پوشش دهد، خطا EXPIRED_LOT است */
  expiredRemainingBase: number
}

/** تعداد کامل روز تا انقضا — منفی یعنی منقضی؛ بدون تاریخ انقضا: null */
export function daysUntilExpiry(expiresAt: Date | null | undefined, now: Date): number | null {
  if (!expiresAt) return null
  return Math.floor((expiresAt.getTime() - now.getTime()) / MS_PER_DAY)
}

/** شدت هشدار انقضای یک لات — برای رنگ‌بندی داشبورد (قرمز/نارنجی) */
export type ExpiryUrgency = 'NONE' | 'EXPIRED' | 'CRITICAL' | 'WARNING' | 'OK'

export function expiryUrgency(expiresAt: Date | null | undefined, now: Date): ExpiryUrgency {
  if (!expiresAt) return 'NONE'
  const days = daysUntilExpiry(expiresAt, now)
  if (days === null) return 'NONE'
  if (days < 0) return 'EXPIRED'
  if (days <= EXPIRY_CRITICAL_DAYS) return 'CRITICAL'
  if (days <= EXPIRY_WARNING_DAYS) return 'WARNING'
  return 'OK'
}

/** مرتب‌سازی FEFO — تابع مقایسه خالص؛ آرایه ورودی تغییر نمی‌کند */
export function sortFefo<T extends FefoLot>(lots: readonly T[]): T[] {
  return [...lots].sort((a, b) => {
    const ae = a.expiresAt ? a.expiresAt.getTime() : Infinity
    const be = b.expiresAt ? b.expiresAt.getTime() : Infinity
    if (ae !== be) return ae - be
    return a.createdAt.getTime() - b.createdAt.getTime()
  })
}

/**
 * تخصیص FEFO مقدار درخواستی روی لات‌ها — تابع خالص اصلی این ماژول.
 * فقط لات‌های با remainingQtyBase > 0 کاندیدند؛ سیاست لات منقضی با policy.
 * هرگز بیش از remaining لات برنمی‌دارد؛ هیچ ورودی را جهش نمی‌دهد.
 */
export function allocateFefo(
  lots: readonly FefoLot[],
  qtyBase: number,
  now: Date,
  policy: FefoPolicy = {},
): FefoResult {
  const qty = Math.max(0, Math.trunc(qtyBase))

  const eligible = sortFefo(
    lots.filter(l => {
      if (l.remainingQtyBase <= 0) return false
      if (policy.excludeExpired && l.expiresAt && l.expiresAt.getTime() < now.getTime()) return false
      return true
    }),
  )

  const allocations: FefoAllocation[] = []
  let remaining = qty
  for (const lot of eligible) {
    if (remaining <= 0) break
    const take = Math.min(lot.remainingQtyBase, remaining)
    if (take <= 0) continue
    allocations.push({ lot, takeQtyBase: take })
    remaining -= take
  }

  // باقی‌ماندهٔ لات‌های منقضی «پس از» تخصیص — در سیاست انتقال (excludeExpired) لات منقضی
  // هرگز برداشته نمی‌شود پس همان موجودی اولیه است؛ در سیاست فروش، لات منقضیِ مصرف‌شده دیگر شمرده نمی‌شود
  const takenByLot = new Map(allocations.map(a => [a.lot.id, a.takeQtyBase]))
  const expiredRemainingBase = lots
    .filter(l => l.remainingQtyBase > 0 && l.expiresAt && l.expiresAt.getTime() < now.getTime())
    .reduce((s, l) => s + Math.max(0, l.remainingQtyBase - (takenByLot.get(l.id) ?? 0)), 0)

  return { allocations, shortfallBase: Math.max(remaining, 0), expiredRemainingBase }
}

/** خلاصهٔ شمارش/مقدار لات‌ها بر حسب شدت هشدار — ورودی مستقیم داشبورد */
export type UrgencyBucket = { lots: number; qtyBase: number }

export function summarizeByUrgency(
  lots: readonly FefoLot[],
  now: Date,
): Record<ExpiryUrgency, UrgencyBucket> {
  const out: Record<ExpiryUrgency, UrgencyBucket> = {
    NONE: { lots: 0, qtyBase: 0 },
    EXPIRED: { lots: 0, qtyBase: 0 },
    CRITICAL: { lots: 0, qtyBase: 0 },
    WARNING: { lots: 0, qtyBase: 0 },
    OK: { lots: 0, qtyBase: 0 },
  }
  for (const l of lots) {
    if (l.remainingQtyBase <= 0) continue
    const u = expiryUrgency(l.expiresAt, now)
    out[u].lots += 1
    out[u].qtyBase += l.remainingQtyBase
  }
  return out
}
