// پورسانت چندشریکی — فاز پورسانت | طراحی: docs/COMMISSION_DESIGN.md
// دو لایه:
//   ۱) توابع خالص (قابل تست بدون دیتابیس): resolveRule / calcCommissionAmount /
//      aggregateItemsByPartner / pickRecipient / pickRecipientRole
//   ۲) جریان‌های DB (Tx-based): accrueCommissionsForOrder / cancelCommissionsForOrder /
//      recalculateCommissions
//   ۳) هلپر مسیرها: parseCommissionFilters / commissionWhere / aggregateByVisitorPartner
// قواعد کلیدی:
//   • پول Int ریال؛ نرخ rateBp (۵۰۰ = ۵٪)؛ amountRls = round(base * rateBp / 10000)
//   • تجمیع اقلام per Partner — دقیقاً یک ردیف per (سفارش، گیرنده، شریک) — سازگار با
//     قید یکتای @@unique([orderId, visitorId, partnerId])
//   • تحریک فقط از PAID/COMPLETED؛ idempotent (سفارشِ دارای پورسانتِ جاری دوباره شارژ نمی‌شود)
//   • لغو سفارش → پورسانت‌های PENDING همان سفارش CANCELLED می‌شوند (REJECTED نیازی به معکوس
//     ندارد — پورسانت فقط از PAID/COMPLETED ساخته می‌شود و reject فقط از SUBMITTED/RESERVED است)
import type { Prisma, PrismaClient } from '@prisma/client'

export type Tx = Prisma.TransactionClient

export const COMMISSION_BASE_STATUSES = ['PAID', 'COMPLETED'] as const
export const COMMISSION_STATUSES = ['PENDING', 'PAID', 'CANCELLED'] as const

export type RuleLike = {
  partnerId?: string | null
  role: string
  isActive: boolean
  effectiveFrom: Date
  effectiveTo?: Date | null
}

/** گیرندهٔ پورسانت — سفارش ویزیتور: خود ویزیتور؛ سفارش دفتری: سازندهٔ سفارش */
export function pickRecipient(order: { visitorId: string | null; createdById: string }): string {
  return order.visitorId ?? order.createdById
}

/**
 * نقشِ گیرنده برای جست‌وجوی قانون — قطعی و قابل تکرار:
 * اگر VISITOR باشد همان (اصل طراحی: پورسانت فروش ویزیتور)؛ در غیر این‌صورت SALES_MANAGER
 * اگر داشت؛ وگرنه اولین نقش به‌ترتیب الفبایی. اگر هیچ نقشی نبود null (بدون قانون → بدون پورسانت).
 */
export function pickRecipientRole(roles: string[]): string | null {
  if (roles.includes('VISITOR')) return 'VISITOR'
  if (roles.includes('SALES_MANAGER')) return 'SALES_MANAGER'
  const sorted = [...roles].sort()
  return sorted.length > 0 ? sorted[0] : null
}

/**
 * انتخاب قانون: اول Partner-specific (اگر partnerId مشخص باشد)، بعد پیش‌فرض (partnerId=null).
 * فقط قوانین فعال و داخل پنجرهٔ اعتبار؛ تقدم با effectiveFrom جدیدتر؛ تساوی کامل → id بزرگ‌تر (قطعی).
 */
export function resolveRule<T extends RuleLike>(
  rules: T[],
  partnerId: string | null,
  role: string,
  date: Date,
): T | null {
  const inWindow = (r: RuleLike) =>
    r.isActive && r.effectiveFrom.getTime() <= date.getTime() &&
    (!r.effectiveTo || r.effectiveTo.getTime() >= date.getTime())
  const newer = (a: T, b: T) => {
    const d = b.effectiveFrom.getTime() - a.effectiveFrom.getTime()
    if (d !== 0) return d
    const aid = (a as unknown as { id?: string }).id ?? ''
    const bid = (b as unknown as { id?: string }).id ?? ''
    return bid < aid ? -1 : bid > aid ? 1 : 0
  }
  if (partnerId !== null && partnerId !== undefined) {
    const specific = rules
      .filter(r => r.partnerId === partnerId && r.role === role && inWindow(r))
      .sort(newer)[0]
    if (specific) return specific
  }
  return rules
    .filter(r => (r.partnerId === null || r.partnerId === undefined) && r.role === role && inWindow(r))
    .sort(newer)[0] ?? null
}

/**
 * مبلغ پورسانت نهایی — گرد کردن + گاردهای min/max روی «مبلغ پورسانت» (قرارداد پرامپت):
 * کمتر از minAmountRls → null (رد)؛ بیشتر از maxAmountRls → سقف؛ نرخ منفی/پایهٔ منفی → خطا.
 */
export function calcCommissionAmount(
  baseRls: number,
  rateBp: number,
  minRls?: number | null,
  maxRls?: number | null,
): number | null {
  if (!Number.isInteger(baseRls) || !Number.isInteger(rateBp)) {
    throw new Error('BAD_COMMISSION_INPUT: پایه و نرخ پورسانت باید عدد صحیح باشند')
  }
  if (baseRls < 0 || rateBp < 0) {
    throw new Error('BAD_COMMISSION_INPUT: پایه یا نرخ منفی پذیرفته نیست')
  }
  if (minRls != null && !Number.isInteger(minRls)) throw new Error('BAD_COMMISSION_INPUT: minAmountRls باید عدد صحیح باشد')
  if (maxRls != null && !Number.isInteger(maxRls)) throw new Error('BAD_COMMISSION_INPUT: maxAmountRls باید عدد صحیح باشد')
  let amount = Math.round((baseRls * rateBp) / 10000)
  if (minRls != null && amount < minRls) return null
  if (maxRls != null && amount > maxRls) amount = maxRls
  return amount
}

export type ItemLike = { lineTotalRls: number; product?: { partnerId?: string | null } | null }

/** تجمیع اقلام به‌ازای هر شریک — مرتب بر اساس مبلغ نزولی؛ partnerId null = کالای بی‌شریک */
export function aggregateItemsByPartner(
  items: ItemLike[],
): Array<{ partnerId: string | null; baseAmountRls: number }> {
  const map = new Map<string, number>()
  for (const it of items) {
    const pid = it.product?.partnerId ?? null
    const key = pid ?? ''
    map.set(key, (map.get(key) ?? 0) + it.lineTotalRls)
  }
  return [...map.entries()]
    .map(([key, base]) => ({ partnerId: key === '' ? null : key, baseAmountRls: base }))
    .sort((a, b) => b.baseAmountRls - a.baseAmountRls)
}

// ─────────────────────────── جریان‌های DB ───────────────────────────

type OrderWithItems = {
  id: string
  status: string
  visitorId: string | null
  createdById: string
  items: Array<{ lineTotalRls: number; product: { partnerId: string | null } | null }>
}

export type AccrueOptions = {
  /** برای recalc — گارد idempotency نادیده گرفته می‌شود (حذف PENDING توسط فراخوان انجام شده) */
  ignoreExisting?: boolean
  /** کلیدهای شریکِ تسویه‌شده (PAID) — این گروه‌ها بازسازی نمی‌شوند تا Snapshot حفظ بماند؛ کلید = partnerId ?? '' */
  settledKeys?: Set<string>
}

/**
 * ساخت پورسانت‌های یک سفارش (داخل همان ترنزکشن تغییر وضعیت).
 * Idempotent: اگر پورسانتِ غیر CANCELLED برای سفارش موجود باشد، کاری نمی‌کند (مگر با opts).
 * خروجی: تعداد ردیف ساخته‌شده و تعداد قلم ردشده (بدون قانون یا زیر min).
 */
export async function accrueCommissionsForOrder(
  tx: Tx,
  orderId: string,
  opts?: AccrueOptions,
): Promise<{ created: number; rejected: number; skipped: boolean }> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: { include: { product: { select: { partnerId: true } } } } },
  }) as OrderWithItems | null
  if (!order) return { created: 0, rejected: 0, skipped: true }
  if (!(COMMISSION_BASE_STATUSES as readonly string[]).includes(order.status)) {
    return { created: 0, rejected: 0, skipped: true }
  }
  // گارد idempotency + کلیدهای اشغال‌شده — ردیف CANCELLED هم کلید یکتای
  // (سفارش، گیرنده، شریک) را اشغال می‌کند؛ گروه معکوس‌شدهٔ مرجوعی نباید دوباره ساخته شود
  // (فاز پورسانت-مرجوعی: مرجوعیِ تأییدشده با هر تحریک دوباره پورسانت نمی‌سازد)
  const existingRows = await tx.commission.findMany({
    where: { orderId },
    select: { partnerId: true, status: true },
  })
  const existingKeys = new Set(existingRows.map(c => c.partnerId ?? ''))
  if (existingRows.length > 0 && !opts?.ignoreExisting) return { created: 0, rejected: 0, skipped: true }

  const recipientId = pickRecipient(order)
  const user = await tx.user.findUnique({
    where: { id: recipientId },
    include: { roles: { include: { role: { select: { name: true } } } } },
  })
  const role = pickRecipientRole((user?.roles ?? []).map(r => r.role.name))
  if (!role) return { created: 0, rejected: 0, skipped: true }

  const now = new Date()
  const candidateRules = await tx.commissionRule.findMany({
    where: {
      role,
      isActive: true,
      effectiveFrom: { lte: now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
    },
  })

  let created = 0
  let rejected = 0
  for (const group of aggregateItemsByPartner(order.items)) {
    // گروه‌های تسویه‌شده (PAID) و معکوس‌شده (CANCELLED با مرجوعی/لغو) دست‌نخورده می‌مانند —
    // Snapshot حفظ است و ساخت مجدد به قید یکتا هم نمی‌خورد
    if (opts?.settledKeys?.has(group.partnerId ?? '')) { continue }
    if (existingKeys.has(group.partnerId ?? '')) { continue }
    const rule = resolveRule(candidateRules, group.partnerId, role, now)
    if (!rule) { rejected++; continue }
    const amount = calcCommissionAmount(group.baseAmountRls, rule.rateBp, rule.minAmountRls, rule.maxAmountRls)
    if (amount === null) { rejected++; continue }
    await tx.commission.create({
      data: {
        orderId: order.id,
        visitorId: recipientId,
        partnerId: group.partnerId,
        ruleId: rule.id,
        baseAmountRls: group.baseAmountRls,
        rateBp: rule.rateBp,
        amountRls: amount,
        role,
        status: 'PENDING',
      },
    })
    created++
  }
  return { created, rejected, skipped: false }
}

/** لغو سفارش → همهٔ پورسانت‌های PENDING همان سفارش CANCELLED می‌شوند (PAID دست‌نخورده). */
export async function cancelCommissionsForOrder(
  tx: Tx,
  orderId: string,
  note?: string | null,
): Promise<number> {
  const res = await tx.commission.updateMany({
    where: { orderId, status: 'PENDING' },
    data: { status: 'CANCELLED', notes: note ?? 'CANCELLED_WITH_ORDER' },
  })
  return res.count
}

// ───────────────── معکوس پورسانت هنگام مرجوعی (فاز پورسانت-مرجوعی) ─────────────────
// قرارداد: مرجوعیِ تأییدشده → پورسانت PENDING معکوس یا تعدیل می‌شود؛ PAID دست‌نخورده می‌ماند
// (بازخواست پورسانت پرداخت‌شده فرایند جداگانهٔ مالی است — خارج از این فاز).

export type ReturnImpactItem = {
  productId: string
  qtyBase: number
  lineTotalRls: number
  partnerId: string | null
}

export type ReturnImpact = {
  valueByPartner: Map<string, number> // کلید = partnerId ?? '' — ارزش ریالی مرجوعی هر گروه شریک
  isFullReturn: boolean // همهٔ اقلام سفارش به‌طور کامل مرجوع شده‌اند
}

/**
 * اثر ریالی مرجوعی per شریک + تشخیص مرجوعی کامل — خالص و تست‌پذیر بدون DB.
 * ارزش هر قلم = round(lineTotalRls / qtyBase × مقدار مرجوعی) — دقیقاً همان فرمول
 * سند اعتبار مسیر returns/[id] تا مالی و پورسانت هم‌مبنا باشند.
 * مقدار مرجوعی از qtyBase سفارش بیشتر فرض نمی‌شود (گارد دفاعی).
 */
export function computeReturnImpact(
  orderItems: ReturnImpactItem[],
  returnedQtyByProduct: Map<string, number>,
): ReturnImpact {
  const valueByPartner = new Map<string, number>()
  let isFullReturn = orderItems.length > 0
  for (const oi of orderItems) {
    const raw = returnedQtyByProduct.get(oi.productId) ?? 0
    const returned = Math.min(raw, oi.qtyBase)
    if (returned > 0 && oi.qtyBase > 0) {
      const value = Math.round((oi.lineTotalRls / oi.qtyBase) * returned)
      const key = oi.partnerId ?? ''
      valueByPartner.set(key, (valueByPartner.get(key) ?? 0) + value)
    }
    if (returned < oi.qtyBase) isFullReturn = false
  }
  return { valueByPartner, isFullReturn }
}

/**
 * اعمال اثر مرجوعی روی پورسانت‌های یک سفارش (داخل ترنزکشن فراخوان):
 * • مرجوعی کامل → همهٔ PENDING همان سفارش CANCELLED (همان قرارداد لغو سفارش)
 * • مرجوعی جزئی → فقط گروه‌های شریکِ دارای مرجوعی:
 *     باقیماندهٔ پایه ≤ ۰ → CANCELLED؛ وگرنه کاهش پایه + بازمحاسبهٔ amountRls با
 *     همان Snapshot نرخ (rateBp). گاردهای min/max قانون فقط در لحظهٔ ساخت اعمال
 *     شده‌اند و در تعدیل بازاعمال نمی‌شوند (Snapshot حفظ است).
 * گروه‌های شریکِ بدون مرجوعی و همهٔ PAID دست‌نخورده می‌مانند.
 */
export async function reverseCommissionsForReturn(
  tx: Tx,
  orderId: string,
  impact: ReturnImpact,
  note?: string,
): Promise<{ cancelled: number; adjusted: number }> {
  if (impact.isFullReturn) {
    const cancelled = await cancelCommissionsForOrder(tx, orderId, note ?? 'CANCELLED_WITH_RETURN')
    return { cancelled, adjusted: 0 }
  }
  if (impact.valueByPartner.size === 0) return { cancelled: 0, adjusted: 0 }
  const pendings = await tx.commission.findMany({ where: { orderId, status: 'PENDING' } })
  let cancelled = 0
  let adjusted = 0
  for (const c of pendings) {
    const value = impact.valueByPartner.get(c.partnerId ?? '')
    if (value == null) continue // شریک بدون مرجوعی — دست‌نخورده
    const remaining = c.baseAmountRls - value
    if (remaining <= 0) {
      await tx.commission.update({
        where: { id: c.id },
        data: { status: 'CANCELLED', notes: note ?? 'CANCELLED_WITH_RETURN' },
      })
      cancelled++
    } else {
      await tx.commission.update({
        where: { id: c.id },
        data: {
          baseAmountRls: remaining,
          amountRls: Math.round((remaining * c.rateBp) / 10000),
          notes: note ?? 'ADJUSTED_WITH_RETURN',
        },
      })
      adjusted++
    }
  }
  return { cancelled, adjusted }
}

/**
 * معکوس پورسانت بر اساس همهٔ درخواست‌های مرجوعیِ بسته‌شدهٔ سفارش — نقطهٔ هوک یکتا
 * برای مسیر بررسی مرجوعی (returns/[id]) و محاسبهٔ مجدد (recalculateCommissions).
 * فقط اقلامِ دارای disposition غیر PENDING شمرده می‌شوند (هم‌مبنا با سند اعتبار).
 * ترتیب فراخوانی در مسیر بررسی: پس از بستن درخواست (status=CLOSED) داخل همان ترنزکشن.
 */
export async function applyReturnReversal(
  tx: Tx,
  orderId: string,
  note?: string,
): Promise<{ cancelled: number; adjusted: number; fullReturn: boolean }> {
  const closedItems = await tx.returnItem.findMany({
    where: { request: { orderId, status: 'CLOSED' }, disposition: { not: 'PENDING' } },
    select: { productId: true, qtyBase: true },
  })
  const qtyMap = new Map<string, number>()
  for (const r of closedItems) {
    qtyMap.set(r.productId, (qtyMap.get(r.productId) ?? 0) + r.qtyBase)
  }
  const orderItems = await tx.orderItem.findMany({
    where: { orderId },
    select: { productId: true, qtyBase: true, lineTotalRls: true, product: { select: { partnerId: true } } },
  })
  const impact = computeReturnImpact(
    orderItems.map(i => ({
      productId: i.productId, qtyBase: i.qtyBase, lineTotalRls: i.lineTotalRls,
      partnerId: i.product?.partnerId ?? null,
    })),
    qtyMap,
  )
  const res = await reverseCommissionsForReturn(tx, orderId, impact, note)
  return { ...res, fullReturn: impact.isFullReturn }
}

/**
 * محاسبهٔ مجدد بازه — فقط سفارش‌های PAID/COMPLETED؛ داخل ترنزکشن per سفارش:
 * حذف PENDINGهای همان سفارش و بازسازی فقط گروه‌های تسویه‌نشده؛ PAID/CANCELLED دست‌نخورده می‌مانند.
 * پس از بازسازی، معکوس مرجوعی همان سفارش دوباره اعمال می‌شود (فاز پورسانت-مرجوعی) —
 * تا بازسازی هرگز پورسانتِ مرجوع‌شده را دوباره زنده نکند (کامل → CANCELLED؛ جزئی → تعدیل).
 */
export async function recalculateCommissions(
  db: PrismaClient,
  from: Date,
  to: Date,
): Promise<{ orders: number; created: number }> {
  const orders = await db.order.findMany({
    where: { status: { in: [...COMMISSION_BASE_STATUSES] }, createdAt: { gte: from, lte: to } },
    select: { id: true },
  })
  let totalCreated = 0
  for (const o of orders) {
    const res = await db.$transaction(async tx => {
      const existing = await tx.commission.findMany({
        where: { orderId: o.id, status: { in: ['PENDING', 'PAID'] } },
        select: { partnerId: true, status: true },
      })
      const settledKeys = new Set(existing.filter(c => c.status === 'PAID').map(c => c.partnerId ?? ''))
      await tx.commission.deleteMany({ where: { orderId: o.id, status: 'PENDING' } })
      const accrual = await accrueCommissionsForOrder(tx, o.id, { ignoreExisting: true, settledKeys })
      // معکوس مرجوعی دوباره اعمال می‌شود تا پورسانت مرجوع‌شده با بازسازی زنده نشود
      const reversal = await applyReturnReversal(tx, o.id, 'RECALC_PRESERVE_RETURN')
      return { ...accrual, reversal }
    })
    totalCreated += res.created
  }
  return { orders: orders.length, created: totalCreated }
}

// ─────────────────────────── هلپر فیلتر مسیرها ───────────────────────────

export type CommissionFilters = {
  visitorId?: string
  partnerId?: string
  from: Date
  to: Date
  status?: string
}

/** تجزیهٔ فیلترهای استاندارد مسیرهای پورسانت — پیش‌فرض: اول ماه جاری تا اکنون */
export function parseCommissionFilters(url: URL): CommissionFilters {
  const now = new Date()
  const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
  const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
  const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
  const f: CommissionFilters = { from, to }
  const visitorId = url.searchParams.get('visitorId')
  const partnerId = url.searchParams.get('partnerId')
  const status = url.searchParams.get('status')
  if (visitorId) f.visitorId = visitorId
  if (partnerId) f.partnerId = partnerId
  if (status) {
    if (!(COMMISSION_STATUSES as readonly string[]).includes(status)) {
      throw new Error(`INVALID_STATUS: ${status}`)
    }
    f.status = status
  }
  return f
}

export function commissionWhere(f: CommissionFilters): Prisma.CommissionWhereInput {
  return {
    createdAt: { gte: f.from, lte: f.to },
    ...(f.visitorId ? { visitorId: f.visitorId } : {}),
    ...(f.partnerId !== undefined ? { partnerId: f.partnerId } : {}),
    ...(f.status ? { status: f.status } : {}),
  }
}

export type SummaryRow = {
  visitorId: string; visitorName: string; partnerId: string | null; partnerName: string | null
  count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number
}

export type SummaryResult = { rows: SummaryRow[]; totals: { count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number } }

/** تجمیع ردیف‌های پورسانت به Visitor × Partner — مشترک میان summary و report */
export function aggregateByVisitorPartner(rows: Array<{
  visitorId: string; visitor?: { name?: string } | null
  partnerId?: string | null; partner?: { businessName?: string } | null
  baseAmountRls: number; amountRls: number; status: string
}>): SummaryResult {
  const map = new Map<string, SummaryRow>()
  for (const r of rows) {
    const key = `${r.visitorId}|${r.partnerId ?? ''}`
    const e = map.get(key) ?? {
      visitorId: r.visitorId, visitorName: r.visitor?.name ?? '—',
      partnerId: r.partnerId ?? null, partnerName: r.partner?.businessName ?? null,
      count: 0, baseAmountRls: 0, amountRls: 0, paidRls: 0, pendingRls: 0,
    }
    e.count++
    e.baseAmountRls += r.baseAmountRls
    e.amountRls += r.amountRls
    if (r.status === 'PAID') e.paidRls += r.amountRls
    if (r.status === 'PENDING') e.pendingRls += r.amountRls
    map.set(key, e)
  }
  const list = [...map.values()].sort((a, b) => b.amountRls - a.amountRls)
  return {
    rows: list,
    totals: {
      count: rows.length,
      baseAmountRls: rows.reduce((s, r) => s + r.baseAmountRls, 0),
      amountRls: rows.reduce((s, r) => s + r.amountRls, 0),
      paidRls: rows.filter(r => r.status === 'PAID').reduce((s, r) => s + r.amountRls, 0),
      pendingRls: rows.filter(r => r.status === 'PENDING').reduce((s, r) => s + r.amountRls, 0),
    },
  }
}
