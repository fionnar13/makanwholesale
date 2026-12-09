// سهام‌داری شرکای تجاری — فاز سهام‌داری (additive)
// سناریو: یک صاحب کار با دو شریک سهام‌دار — سهم هر سهام‌دار از فروش/سود شریک.
// دو لایه (الگوی commissions.ts):
//   ۱) توابع خالص (قابل تست بدون دیتابیس): validateShareBp / splitAmountByShares / sumShareBp
//   ۲) جریان‌های DB (Tx-based): listPartnerShares / createPartnerShare / updatePartnerShare /
//      deletePartnerShare / buildPartnerShareReport
// قواعد کلیدی:
//   • shareBp بر نقطهٔ پایهٔ ۱۰۰۰۰ — ۵۰۰۰ = ۵۰٪ (هم‌قرارداد با rateBp پورسانت)
//   • جمع shareBp شرکای هر شریک ≤ ۱۰۰۰۰ — باقیمانده سهم صاحب کار (تخصیص‌نیافته)
//   • تخصیص پول Int ریال: هر سهم round(base * bp / 10000)؛ باقیمانده = base − Σ(سهم‌ها)
//     تا گرد شدن ردیف‌ها هیچ ریالی گم یا دوباره نشمارد
//   • سود = همان فرمول D3 گزارش شریک (calcProfitLoss) — گزارش سهم فقط توزیع می‌کند، فرمول جدیدی نمی‌سازد
import type { Prisma } from '@prisma/client'
import { ApiError } from './api'
import { buildPartnerReport } from './partner-reports'

export const SHARE_BASE_BP = 10000 // ۱۰۰٪

export type Tx = Prisma.TransactionClient

/** گارد سهم — عدد صحیح بین ۱ و ۱۰۰۰۰ نقطهٔ پایه (۰.۰۱٪ تا ۱۰۰٪) */
export function validateShareBp(shareBp: number): void {
  if (!Number.isInteger(shareBp)) {
    throw new ApiError(400, 'BAD_SHARE_BP', 'سهم باید عدد صحیح برحسب نقطهٔ پایهٔ ۱۰۰۰۰ باشد (۵۰۰۰ = ۵۰٪)')
  }
  if (shareBp < 1 || shareBp > SHARE_BASE_BP) {
    throw new ApiError(400, 'BAD_SHARE_BP', 'سهم باید بین ۰.۰۱٪ و ۱۰۰٪ باشد')
  }
}

/** جمع سهم‌های فعلی + گارد سقف — پیام خطا باقیماندهٔ قابل تخصیص را می‌گوید */
export function assertSumWithinBase(existingBp: number, newBp: number, excludeBp = 0): number {
  const total = existingBp - excludeBp + newBp
  if (total > SHARE_BASE_BP) {
    throw new ApiError(409, 'SUM_EXCEEDS',
      `جمع سهم‌های سهام‌داران از ۱۰۰٪ بیشتر می‌شود — سهم باقیماندهٔ قابل تخصیص: ${(SHARE_BASE_BP - existingBp + excludeBp) / 100}٪`,
      { remainingBp: Math.max(SHARE_BASE_BP - existingBp + excludeBp, 0) })
  }
  return total
}

export type ShareSplit = { amountsRls: number[]; allocatedRls: number; unallocatedRls: number }

/**
 * توزیع مبلغ پایه بین سهم‌ها به‌ترتیب ورودی — هر سهم مستقل گرد می‌شود؛
 * باقیمانده = پایه − جمع تخصیص‌ها (ریالِ گرد کردن در «صاحب کار» می‌ماند — جمع کل دقیقاً حفظ می‌شود).
 * پایهٔ منفی (زیان) هم مجاز است — سهم‌ها به‌طور متناسب کاهش و باقیمانده متناظر ثبت می‌شود.
 */
export function splitAmountByShares(baseRls: number, shareBps: number[]): ShareSplit {
  if (!Number.isInteger(baseRls)) {
    throw new Error('BAD_BASE_AMOUNT: مبلغ پایه باید عدد صحیح باشد')
  }
  const amountsRls = shareBps.map(bp => Math.round((baseRls * bp) / SHARE_BASE_BP))
  const allocatedRls = amountsRls.reduce((s, a) => s + a, 0)
  return { amountsRls, allocatedRls, unallocatedRls: baseRls - allocatedRls }
}

// ─────────────────────────── جریان‌های DB ───────────────────────────

const shareInclude = {
  user: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.PartnerShareInclude

export type ShareRow = {
  id: string
  userId: string
  userName: string
  userPhone: string | null
  shareBp: number
  percent: number
  note: string | null
  createdAt: Date
}

/** فهرست سهام‌داران یک شریک + جمع تخصیص‌شده و باقیمانده (٪ و bp هر دو) */
export async function listPartnerShares(tx: Tx, partnerId: string): Promise<{
  shares: ShareRow[]
  allocatedBp: number
  remainingBp: number
}> {
  const rows = await tx.partnerShare.findMany({
    where: { partnerId },
    include: shareInclude,
    orderBy: { createdAt: 'asc' },
  })
  const shares: ShareRow[] = rows.map(r => ({
    id: r.id, userId: r.userId, userName: r.user.name, userPhone: r.user.phone,
    shareBp: r.shareBp, percent: r.shareBp / 100, note: r.note, createdAt: r.createdAt,
  }))
  const allocatedBp = sumShareBp(rows.map(r => r.shareBp))
  return { shares, allocatedBp, remainingBp: SHARE_BASE_BP - allocatedBp }
}

/** جمع امن سهم‌ها — ورودی‌های غیر صحیح صفر فرض می‌شوند (گارد دفاعی برای داده‌های قدیمی) */
export function sumShareBp(bps: number[]): number {
  return bps.reduce((s, bp) => s + (Number.isInteger(bp) ? bp : 0), 0)
}

/** ساخت سهم — همهٔ گاردها داخل ترنزکشن فراخوان اجرا می‌شوند */
export async function createPartnerShare(
  tx: Tx,
  partnerId: string,
  input: { userId: string; shareBp: number; note?: string | null },
): Promise<ShareRow> {
  validateShareBp(input.shareBp)
  const partner = await tx.partner.findUnique({ where: { id: partnerId }, select: { id: true } })
  if (!partner) throw new ApiError(404, 'PARTNER_NOT_FOUND', 'شریک تجاری یافت نشد')
  const user = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true } })
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'کاربر سهام‌دار یافت نشد')
  const dup = await tx.partnerShare.findUnique({
    where: { partnerId_userId: { partnerId, userId: input.userId } },
    select: { id: true },
  })
  if (dup) throw new ApiError(409, 'SHARE_EXISTS', 'این کاربر از قبل برای این شریک سهم ثبت کرده است')
  const existing = await tx.partnerShare.findMany({ where: { partnerId }, select: { shareBp: true } })
  assertSumWithinBase(sumShareBp(existing.map(r => r.shareBp)), input.shareBp)
  const created = await tx.partnerShare.create({
    data: { partnerId, userId: input.userId, shareBp: input.shareBp, note: input.note ?? null },
    include: shareInclude,
  })
  return {
    id: created.id, userId: created.userId, userName: created.user.name, userPhone: created.user.phone,
    shareBp: created.shareBp, percent: created.shareBp / 100, note: created.note, createdAt: created.createdAt,
  }
}

/** ویرایش سهم — فقط shareBp و note؛ تغییر کاربر = حذف و ساخت جدید (قید یکتا با کلید کاربر است) */
export async function updatePartnerShare(
  tx: Tx,
  partnerId: string,
  shareId: string,
  patch: { shareBp?: number; note?: string | null },
): Promise<ShareRow> {
  const current = await tx.partnerShare.findFirst({
    where: { id: shareId, partnerId },
    include: shareInclude,
  })
  if (!current) throw new ApiError(404, 'SHARE_NOT_FOUND', 'سهم یافت نشد')
  const newBp = patch.shareBp ?? current.shareBp
  validateShareBp(newBp)
  if (newBp !== current.shareBp) {
    const existing = await tx.partnerShare.findMany({
      where: { partnerId, id: { not: shareId } },
      select: { shareBp: true },
    })
    assertSumWithinBase(sumShareBp(existing.map(r => r.shareBp)), newBp)
  }
  const updated = await tx.partnerShare.update({
    where: { id: shareId },
    data: { shareBp: newBp, note: patch.note === undefined ? current.note : patch.note },
    include: shareInclude,
  })
  return {
    id: updated.id, userId: updated.userId, userName: updated.user.name, userPhone: updated.user.phone,
    shareBp: updated.shareBp, percent: updated.shareBp / 100, note: updated.note, createdAt: updated.createdAt,
  }
}

export async function deletePartnerShare(tx: Tx, partnerId: string, shareId: string): Promise<void> {
  const deleted = await tx.partnerShare.deleteMany({ where: { id: shareId, partnerId } })
  if (deleted.count === 0) throw new ApiError(404, 'SHARE_NOT_FOUND', 'سهم یافت نشد')
}

// ─────────────────────────── گزارش سهم سهام‌داران ───────────────────────────

export type ShareReportShareRow = {
  userId: string
  userName: string
  shareBp: number
  percent: number
  salesShareRls: number
  profitShareRls: number
}

export type ShareReportPartnerRow = {
  partnerId: string
  businessName: string
  salesTotalRls: number
  grossEstimatedRls: number
  cogsUnavailableQtyBase: number
  shares: ShareReportShareRow[]
  allocatedSalesRls: number
  allocatedProfitRls: number
  unallocated: { percent: number; salesRls: number; profitRls: number } // سهم صاحب کار
}

export type ShareReport = {
  from: Date
  to: Date
  partners: ShareReportPartnerRow[]
  totals: { salesRls: number; grossEstimatedRls: number }
}

/**
 * گزارش سهم هر سهام‌دار از فروش/سود — مبنا همان گزارش شریک (فاز d3):
 *   فروش = سفارش‌های DELIVERED/COMPLETED بازه (قرارداد sales.totalRls)
 *   سود = فرمول D3 (calcProfitLoss داخل buildPartnerReport با options.pl) — برچسب «تخمینی» حفظ می‌شود
 * سهم هر سهام‌دار: round(مبلغ × shareBp / ۱۰۰۰۰)؛ باقیمانده = مبلغ − Σ سهم‌ها.
 * partnerId مشخص → فقط همان شریک؛ خالی → همهٔ شرکای دارای سهام‌دار.
 */
export async function buildPartnerShareReport(
  db: Tx,
  params: { partnerId?: string | null; from: Date; to: Date },
): Promise<ShareReport> {
  const targets = await db.partner.findMany({
    where: { ...(params.partnerId ? { id: params.partnerId } : {}), shares: { some: {} } },
    select: { id: true, businessName: true },
    orderBy: { businessName: 'asc' },
  })
  if (params.partnerId && targets.length === 0) {
    throw new ApiError(404, 'PARTNER_NOT_FOUND', 'شریک تجاری یافت نشد یا سهام‌داری ندارد')
  }

  const partners: ShareReportPartnerRow[] = []
  for (const p of targets) {
    const report = await buildPartnerReport(db, {
      partnerId: p.id, from: params.from, to: params.to, options: { pl: true },
    })
    const { shares, remainingBp } = await listPartnerShares(db, p.id)
    const sales = report.sales.totalRls
    const profit = report.pl?.grossEstimatedRls ?? 0
    const splitSales = splitAmountByShares(sales, shares.map(s => s.shareBp))
    const splitProfit = splitAmountByShares(profit, shares.map(s => s.shareBp))
    partners.push({
      partnerId: p.id,
      businessName: p.businessName,
      salesTotalRls: sales,
      grossEstimatedRls: profit,
      cogsUnavailableQtyBase: report.pl?.cogsUnavailableQtyBase ?? 0,
      shares: shares.map((s, i) => ({
        userId: s.userId, userName: s.userName, shareBp: s.shareBp, percent: s.percent,
        salesShareRls: splitSales.amountsRls[i], profitShareRls: splitProfit.amountsRls[i],
      })),
      allocatedSalesRls: splitSales.allocatedRls,
      allocatedProfitRls: splitProfit.allocatedRls,
      unallocated: {
        percent: remainingBp / 100,
        salesRls: splitSales.unallocatedRls,
        profitRls: splitProfit.unallocatedRls,
      },
    })
  }
  return {
    from: params.from,
    to: params.to,
    partners,
    totals: {
      salesRls: partners.reduce((s, p) => s + p.salesTotalRls, 0),
      grossEstimatedRls: partners.reduce((s, p) => s + p.grossEstimatedRls, 0),
    },
  }
}
