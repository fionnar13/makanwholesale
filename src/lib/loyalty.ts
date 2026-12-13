// ─────────────────────────────────────────────────────────────────────────
// باشگاه مشتریان — منطق خالص امتیاز و سطح (فاز تکمیل مشتریان)
// قرارداد تأییدشده: هر ۱۰۰٬۰۰۰ تومان خرید = ۱ امتیاز
// مبالغ سیستم به ریال ذخیره می‌شوند → هر امتیاز = ۱٬۰۰۰٬۰۰۰ ریال
// ارتقای سطح فقط تابع امتیاز انباشته است (بدون سقوط سطح — امتیاز هرگز کم نمی‌شود)
// ─────────────────────────────────────────────────────────────────────────

export const TOMAN_PER_POINT = 100_000
export const RLS_PER_POINT = TOMAN_PER_POINT * 10 // 1_000_000 ریال به‌ازای هر امتیاز

export type ClubTier = 'BRONZE' | 'SILVER' | 'GOLD'

/** آستانهٔ ارتقای سطح بر حسب امتیاز — BRONZE نقطهٔ شروع همه است */
export const TIER_THRESHOLDS: Record<ClubTier, number> = {
  BRONZE: 0,
  SILVER: 12,
  GOLD: 30,
}

export const CLUB_TIER_ORDER: readonly ClubTier[] = ['BRONZE', 'SILVER', 'GOLD']

/** امتیاز حاصل از مبلغ خرید (ریال) — کف: ۰؛ ورودی منفی/نامعتبر ۰ امتیاز */
export function pointsForAmountRls(amountRls: number): number {
  if (!Number.isFinite(amountRls) || amountRls <= 0) return 0
  return Math.floor(amountRls / RLS_PER_POINT)
}

/** سطح باشگاه بر اساس امتیاز انباشته — قطعی و بدون ابهام */
export function tierForPoints(points: number): ClubTier {
  const p = Number.isFinite(points) && points > 0 ? Math.floor(points) : 0
  if (p >= TIER_THRESHOLDS.GOLD) return 'GOLD'
  if (p >= TIER_THRESHOLDS.SILVER) return 'SILVER'
  return 'BRONZE'
}

export type LoyaltyResult = {
  /** امتیاز جدید پس از خرید */
  points: number
  /** سطح جدید (پس از افزایش امتیاز — هرگز سقوط نمی‌کند) */
  tier: ClubTier
  /** امتیاز کسب‌شده از همین خرید */
  earned: number
}

/**
 * اعمال خرید روی وضعیت باشگاه — تابع خالص واحدِ شارژ امتیاز؛
 * در ensureInvoice داخل همان تراکنش فاکتور صدا زده می‌شود.
 */
export function applyLoyalty(currentPoints: number, purchaseRls: number): LoyaltyResult {
  const base = Number.isFinite(currentPoints) && currentPoints > 0 ? Math.floor(currentPoints) : 0
  const earned = pointsForAmountRls(purchaseRls)
  const points = base + earned
  return { points, tier: tierForPoints(points), earned }
}

/** اطلاعات رسیدن به سطح بعدی — برای نوار پیشرفت کارت شیشه‌ای مشتری */
export function nextTierInfo(points: number): { nextTier: ClubTier | null; pointsRemaining: number; progressPct: number } {
  const p = Number.isFinite(points) && points > 0 ? Math.floor(points) : 0
  const current = tierForPoints(p)
  const idx = CLUB_TIER_ORDER.indexOf(current)
  const next = idx < CLUB_TIER_ORDER.length - 1 ? CLUB_TIER_ORDER[idx + 1] : null
  if (!next) return { nextTier: null, pointsRemaining: 0, progressPct: 100 }
  const from = TIER_THRESHOLDS[current]
  const to = TIER_THRESHOLDS[next]
  const pointsRemaining = Math.max(0, to - p)
  const progressPct = to > from ? Math.min(100, Math.round(((p - from) / (to - from)) * 100)) : 100
  return { nextTier: next, pointsRemaining, progressPct }
}
