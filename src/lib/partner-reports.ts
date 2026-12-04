// موتور گزارش شریک تجاری — فاز ۳ بخش D (d2 + d3)
//
// سازندهٔ گزارش مشترک بین دو مسیر API (سند فاز ۰ بخش ۴):
//   GET /api/partners/me/reports    — نقش PARTNER (scoping در partner-scope.ts)
//   GET /api/partners/[id]/reports  — تیم داخلی با partners.manage (تصمیم D6)
//
// d3 — لایهٔ کوئری/خروجی: parsePartnerReportQuery + partnerReportRows/File برای format=csv|xlsx
//
// تصمیم‌های تأییدشدهٔ کارفرما (docs/PHASE3_PARTD_PHASE0.md بخش ۸):
//   D2 — موجودی تجمیعِ همهٔ انبارها (شریک به انبار گره نمی‌خورد)؛ per-warehouse رزروشده و در MVP نادیده
//   D3 — سود-زیان «تخمینی»: grossEstimatedRls = (revenueRls − returnsValueRls) − (cogsRls − returnsCogsRls)
//        • returnsValueRls = Σ qtyBase × قیمت واحد سفارش مرجع — قیمت مؤثر خط (lineTotalRls/qtyBase) که
//          بدون تخفیف خط همان unitPriceRls است و با قرارداد «سند اعتبار» مرجوعی‌ها (returns/[id]/route.ts)
//          یک قرارداد دارد؛
//        • returnsCogsRls فقط برای عودت RESTOCK (کالا برگشته — لات RETURN با costRls ثبت‌شده)؛
//          SCRAP کامل در زیان می‌ماند و QUARANTINE/PENDING هنوز کالا برنگشته‌اند — بدون اعتبار هزینه.
//   D5 — horizon انقضا ۳۰/۶۰/۹۰ (پیش‌فرض ۹۰) + منقضی‌ها؛ بازهٔ پیش‌فرض «اول ماه تا امروز» مسئول مسیر است
//
// الگوی COGS از /api/dashboard: Σ|physDelta| × lot.costRls روی حرکت‌های OUT؛ لات‌های بدون costRls
// به‌جای صفرِ بی‌صدا در cogsUnavailableQtyBase شماره می‌شوند (شفافیت سود تخمینی).
//
// گیت سازگاری (بخش ۴ سند): فراخوانی بدون options → خروجی دقیقاً همان شکل فعلی مسیر me/reports
// (همان کلیدها، همان مرتب‌سازی‌ها) — پارامترهای جدید فقط کلیدهای additive اضافه می‌کنند.
import type { Prisma, PrismaClient } from '@prisma/client'
import { ApiError } from '@/lib/api'
import { toCSV, toXLSX, exportFileName } from '@/lib/integrations/exporters'
import type { ColumnType, Dataset, DatasetColumn, DatasetRow } from '@/lib/integrations/datasets'

type Tx = Prisma.TransactionClient | PrismaClient

/** نوع عودت پس از کنترل کیفیت — همان چهار مقدار ReturnItem.disposition در schema */
export type ReturnDisposition = 'PENDING' | 'RESTOCK' | 'SCRAP' | 'QUARANTINE'

/** یک ردیف عودت برای محاسبهٔ سود-زیان — ورودی خالص، بدون وابستگی به DB */
export type ReturnLineInput = {
  /** مقدار مرجوعی به واحد پایه */
  qtyBase: number
  /** قیمت واحد سفارش مرجع (مؤثر پس از تخفیف خط) — مبنای ارزش مرجوعی */
  unitPriceRls: number
  /** وضعیت کنترل کیفیت — فقط RESTOCK اعتبار هزینه می‌گیرد (D3) */
  disposition?: ReturnDisposition | string
  /** بهای هر واحد پایه از لات RETURN ثبت‌شده — null یعنی هزینهٔ معتبر نداریم (اعتبار صفر) */
  unitCostRls?: number | null
}

export type ProfitLossResult = {
  revenueRls: number
  cogsRls: number
  returnsValueRls: number
  returnsCogsRls: number
  /** سود ناخالص تخمینی — همیشه با برچسب «تخمینی» نمایش داده می‌شود (D3) */
  grossEstimatedRls: number
}

/**
 * محاسبهٔ خالص سود-زیان شریک (D3) — hermetic و تست‌پذیر بدون DB.
 * فرمول مصوب: (درآمد − ارزش مرجوعی) − (بهای تمام‌شده − اعتبار هزینهٔ مرجوعیِ RESTOCK)
 */
export function calcProfitLoss(
  revenueRls: number,
  cogsRls: number,
  returns: ReturnLineInput[],
): ProfitLossResult {
  let returnsValueRls = 0
  let returnsCogsRls = 0
  for (const r of returns) {
    returnsValueRls += r.qtyBase * r.unitPriceRls
    // فقط RESTOCK: کالا به موجودی برگشته و بهای آن از زیان خارج می‌شود؛
    // SCRAP (ضایعات) و QUARANTINE/PENDING (هنوز برگشته نشده) بدون اعتبار — کامل در زیان
    if (r.disposition === 'RESTOCK') returnsCogsRls += r.qtyBase * (r.unitCostRls ?? 0)
  }
  return {
    revenueRls,
    cogsRls,
    returnsValueRls,
    returnsCogsRls,
    grossEstimatedRls: revenueRls - returnsValueRls - (cogsRls - returnsCogsRls),
  }
}

/** برچسب گروه دلایل نامشخص — reason خالی در آیتم و درخواست هر دو */
export const UNKNOWN_REASON_LABEL = 'نامشخص'

/** یک ردیف عودت برای تجمیع دلایل — reason آیتم با fallback به reason درخواست */
export type ReturnReasonInput = {
  qtyBase: number
  /** ReturnItem.reason */
  reason?: string | null
  /** ReturnRequest.reason — فقط وقتی آیتم reason ندارد */
  requestReason?: string | null
}

export type ReasonAggregate = { reason: string; qtyBase: number; count: number }

/**
 * تجمیع خالص ردیف‌های عودت به تفکیک دلیل — hermetic.
 * • reason خالی/فقط فاصله → fallback به requestReason → در نهایت «نامشخص»
 * • خروجی مرتب نزولی بر qtyBase (تساوی → نزولی بر تعداد) — قابل پیش‌بینی برای UI و CSV
 */
export function aggregateReturnsByReason(returns: ReturnReasonInput[]): ReasonAggregate[] {
  const map = new Map<string, ReasonAggregate>()
  for (const r of returns) {
    const reason = r.reason?.trim() || r.requestReason?.trim() || UNKNOWN_REASON_LABEL
    const e = map.get(reason) ?? { reason, qtyBase: 0, count: 0 }
    e.qtyBase += r.qtyBase
    e.count += 1
    map.set(reason, e)
  }
  return [...map.values()].sort((a, b) => b.qtyBase - a.qtyBase || b.count - a.count)
}

/** گزینه‌های سازندهٔ گزارش — همه additive؛ بدون options خروجی همان شکل فعلی مسیر me/reports است */
export type PartnerReportOptions = {
  /** تفکیک دلایل عودت per product + توزیع dispositions (پارامتر reasons=1 در d3) */
  reasons?: boolean
  /** سود-زیان تخمینی با فرمول D3 (پارامتر pl=1 در d3) */
  pl?: boolean
  /** لات‌های نزدیک‌انقضا + منقضی (پارامتر expiry=1 در d3) */
  expiry?: boolean
  /** افق «نزدیک‌انقضا» به روز — D5: ۳۰/۶۰/۹۰؛ پیش‌فرض ۹۰ (مطابق expiringDays مسیر inventory) */
  horizonDays?: number
  /** رزروشده در MVP — نادیده گرفته می‌شود (D2: فقط تجمیع؛ فاز بعد: perWarehouse) */
  warehouse?: boolean
  /** سقف هر فهرست لات انقضا (مهار حجم ریسپانس — ردیف ریسک‌های سند) — پیش‌فرض ۲۰۰ */
  lotTake?: number
  /** نقطهٔ «امروز» برای تفکیک انقضا — فقط برای تست؛ پیش‌فرض لحظهٔ اجرا */
  now?: Date
}

export type PartnerReportParams = {
  partnerId: string
  from: Date
  to: Date
  options?: PartnerReportOptions
}

const DEFAULT_LOT_TAKE = 200
const DEFAULT_HORIZON_DAYS = 90

type ProductMeta = { name: string; sku: string; baseUnitName: string }

/**
 * سازندهٔ گزارش شریک — منبع واحد دو مسیر API.
 * tx: PrismaClient یا تراکنش (الگوی invoices.ts) — routes پاس می‌دهند؛ تست با fake مشابه می‌خواند.
 * partnerId ناموجود → ApiError(404, 'PARTNER_NOT_FOUND') — مسیرها تصمیم HTTP نهایی را دارند.
 */
export async function buildPartnerReport(tx: Tx, params: PartnerReportParams) {
  const { partnerId, from, to } = params
  const o = params.options ?? {}

  const partner = await tx.partner.findUnique({
    where: { id: partnerId },
    select: { id: true, businessName: true },
  })
  if (!partner) throw new ApiError(404, 'PARTNER_NOT_FOUND', 'شریک تجاری یافت نشد')

  // ۱) موجودی فعلی — تجمیع روی همهٔ انبارها به تفکیک کالا (D2) — همان منطق مسیر فعلی
  const balances = await tx.inventoryBalance.findMany({
    where: { product: { partnerId } },
    include: { product: { select: { name: true, sku: true, baseUnitName: true } } },
  })
  const inventoryMap = new Map<string, {
    productId: string; name: string; sku: string; baseUnitName: string
    physicalBase: number; reservedBase: number; availableBase: number
  }>()
  for (const b of balances) {
    const e = inventoryMap.get(b.productId) ?? {
      productId: b.productId, name: b.product.name, sku: b.product.sku, baseUnitName: b.product.baseUnitName,
      physicalBase: 0, reservedBase: 0, availableBase: 0,
    }
    e.physicalBase += b.physicalQtyBase
    e.reservedBase += b.reservedQtyBase
    e.availableBase += b.physicalQtyBase - b.reservedQtyBase
    inventoryMap.set(b.productId, e)
  }

  // ۲) فروش بازه — سفارش‌های تحویل‌شده/تکمیل‌شده (همان منطق مسیر فعلی)
  const items = await tx.orderItem.findMany({
    where: {
      product: { partnerId },
      order: { status: { in: ['DELIVERED', 'COMPLETED'] }, createdAt: { gte: from, lte: to } },
    },
    include: { product: { select: { name: true, sku: true, baseUnitName: true } } },
  })
  const salesMap = new Map<string, { productId: string; name: string; sku: string; qtyBase: number; revenueRls: number }>()
  let salesTotalRls = 0
  let salesTotalQtyBase = 0
  for (const i of items) {
    const e = salesMap.get(i.productId) ?? {
      productId: i.productId, name: i.product.name, sku: i.product.sku, qtyBase: 0, revenueRls: 0,
    }
    e.qtyBase += i.qtyBase
    e.revenueRls += i.lineTotalRls
    salesMap.set(i.productId, e)
    salesTotalRls += i.lineTotalRls
    salesTotalQtyBase += i.qtyBase
  }

  // ۳) عودت بازه — به‌همراه reason درخواست (fallback دلایل) و orderId (قیمت مرجع سود-زیان)
  //    includeهای اضافه در خروجی بدون options اثری ندارند (گیت سازگاری فقط روی پاسخ است)
  const returnItems = await tx.returnItem.findMany({
    where: {
      product: { partnerId },
      request: { createdAt: { gte: from, lte: to } },
    },
    include: {
      product: { select: { name: true, sku: true, baseUnitName: true } },
      request: { select: { id: true, orderId: true, reason: true } },
    },
  })
  const returnsMap = new Map<string, { productId: string; name: string; sku: string; qtyBase: number; count: number }>()
  let returnsTotalQtyBase = 0
  let returnsCount = 0
  for (const r of returnItems) {
    const e = returnsMap.get(r.productId) ?? {
      productId: r.productId, name: r.product.name, sku: r.product.sku, qtyBase: 0, count: 0,
    }
    e.qtyBase += r.qtyBase
    e.count += 1
    returnsMap.set(r.productId, e)
    returnsTotalQtyBase += r.qtyBase
    returnsCount += 1
  }

  // ۴) دلایل عودت (additive — options.reasons): per product + تجمیع کل + توزیع dispositions
  let dispositions: Array<{ disposition: string; qtyBase: number; count: number }> | undefined
  let byReason: ReasonAggregate[] | undefined
  const reasonsFor = (productId: string): ReasonAggregate[] =>
    aggregateReturnsByReason(
      returnItems
        .filter(r => r.productId === productId)
        .map(r => ({ qtyBase: r.qtyBase, reason: r.reason, requestReason: r.request.reason })),
    )
  if (o.reasons) {
    // byReason — تجمیع کل شریک مستقل از کالا (قرارداد d3 کارفرما: returns.byReason)
    byReason = aggregateReturnsByReason(
      returnItems.map(r => ({ qtyBase: r.qtyBase, reason: r.reason, requestReason: r.request.reason })),
    )
    const dispMap = new Map<string, { disposition: string; qtyBase: number; count: number }>()
    for (const r of returnItems) {
      const e = dispMap.get(r.disposition) ?? { disposition: r.disposition, qtyBase: 0, count: 0 }
      e.qtyBase += r.qtyBase
      e.count += 1
      dispMap.set(r.disposition, e)
    }
    dispositions = [...dispMap.values()].sort((a, b) => b.qtyBase - a.qtyBase)
  }

  // ۵) سود-زیان تخمینی (additive — options.pl، فرمول D3)
  let pl: ProfitLossResult & {
    byProduct: Array<{ productId: string; name: string; sku: string } & ProfitLossResult>
    cogsUnavailableQtyBase: number
  } | undefined
  if (o.pl) {
    // بهای تمام‌شده خروج‌های واقعی بازه — الگوی /api/dashboard با شمارش شفاف لات‌های بی‌هزینه
    const outLedger = await tx.inventoryLedger.findMany({
      where: {
        movement: 'OUT',
        lotId: { not: null },
        createdAt: { gte: from, lte: to },
        product: { partnerId },
      },
      select: { productId: true, physDelta: true, lot: { select: { costRls: true } } },
    })
    let cogsRls = 0
    let cogsUnavailableQtyBase = 0
    const cogsByProduct = new Map<string, number>()
    for (const l of outLedger) {
      const cost = l.lot?.costRls ?? null
      if (cost == null) {
        cogsUnavailableQtyBase += Math.abs(l.physDelta)
        continue
      }
      const v = Math.abs(l.physDelta) * cost
      cogsRls += v
      cogsByProduct.set(l.productId, (cogsByProduct.get(l.productId) ?? 0) + v)
    }

    // قیمت واحد سفارش مرجع برای هر (orderId, productId) — اولین خط، همان قرارداد returns/[id]
    const orderIds = [...new Set(returnItems.map(r => r.request.orderId))]
    const refItems = orderIds.length
      ? await tx.orderItem.findMany({
          where: { orderId: { in: orderIds }, product: { partnerId } },
          select: { orderId: true, productId: true, qtyBase: true, lineTotalRls: true, unitPriceRls: true },
        })
      : []
    const refMap = new Map<string, { qtyBase: number; lineTotalRls: number; unitPriceRls: number }>()
    for (const it of refItems) {
      const k = `${it.orderId}:${it.productId}`
      if (!refMap.has(k)) refMap.set(k, it)
    }

    // بهای لات RESTOCK — لات RETURN ثبت‌شده توسط returns/[id]/route.ts برای همان درخواست
    const restockReqIds = [...new Set(
      returnItems.filter(r => r.disposition === 'RESTOCK').map(r => r.returnRequestId),
    )]
    const restockLots = restockReqIds.length
      ? await tx.inventoryLot.findMany({
          where: { refType: 'RETURN', refId: { in: restockReqIds }, product: { partnerId } },
          select: { refId: true, productId: true, costRls: true },
        })
      : []
    const restockCostMap = new Map<string, number | null>()
    for (const l of restockLots) {
      const k = `${l.refId}:${l.productId}`
      if (!restockCostMap.has(k)) restockCostMap.set(k, l.costRls)
    }

    const plLines: Array<ReturnLineInput & { productId: string }> = returnItems.map(r => {
      const ref = refMap.get(`${r.request.orderId}:${r.productId}`)
      // قیمت مؤثر خط سفارش مرجع — بدون تخفیف خط = unitPriceRls (D3)؛ مبنای سند اعتبار مرجوعی‌ها
      const unitPriceRls = ref && ref.qtyBase > 0 ? Math.round(ref.lineTotalRls / ref.qtyBase) : 0
      const unitCostRls = r.disposition === 'RESTOCK'
        ? (restockCostMap.get(`${r.returnRequestId}:${r.productId}`) ?? null)
        : null
      return { productId: r.productId, qtyBase: r.qtyBase, unitPriceRls, disposition: r.disposition, unitCostRls }
    })

    // متادیتای کالاها — از سه نقشهٔ بالا؛ اولویت با inventory (تنها دارندهٔ baseUnitName)؛
    // کالای فاقد فروش/عودت/موجودی (فقط COGS) از DB خوانده می‌شود
    const metaMap = new Map<string, ProductMeta>()
    const seedMeta = (pid: string, name: string, sku: string, baseUnitName?: string) => {
      if (!metaMap.has(pid)) metaMap.set(pid, { name, sku, baseUnitName: baseUnitName ?? '-' })
    }
    for (const [pid, e] of inventoryMap) seedMeta(pid, e.name, e.sku, e.baseUnitName)
    for (const [pid, e] of salesMap) seedMeta(pid, e.name, e.sku)
    for (const [pid, e] of returnsMap) seedMeta(pid, e.name, e.sku)
    const plProductIds = new Set<string>([...plLines.map(l => l.productId), ...cogsByProduct.keys(), ...salesMap.keys()])
    const missingMeta = [...plProductIds].filter(pid => !metaMap.has(pid))
    if (missingMeta.length) {
      const metas = await tx.product.findMany({
        where: { id: { in: missingMeta } },
        select: { id: true, name: true, sku: true, baseUnitName: true },
      })
      for (const m of metas) metaMap.set(m.id, { name: m.name, sku: m.sku, baseUnitName: m.baseUnitName })
    }
    const metaOf = (pid: string): ProductMeta => metaMap.get(pid) ?? { name: pid, sku: pid, baseUnitName: '-' }

    pl = {
      ...calcProfitLoss(salesTotalRls, cogsRls, plLines),
      byProduct: [...plProductIds].map(pid => ({
        productId: pid,
        ...metaOf(pid),
        ...calcProfitLoss(
          salesMap.get(pid)?.revenueRls ?? 0,
          cogsByProduct.get(pid) ?? 0,
          plLines.filter(l => l.productId === pid),
        ),
      })).sort((a, b) => b.revenueRls - a.revenueRls),
      cogsUnavailableQtyBase,
    }
  }

  // ۶) انقضا (additive — options.expiry، D5): نزدیک‌انقضا/منقضی — همان state مسیر inventory?type=lots
  let expiry: {
    horizonDays: number
    near: Array<{ id: string; lotNo: string; productId: string; name: string; sku: string; baseUnitName: string; warehouse: string; remainingBase: number; expiresAt: Date | null; costRls: number | null; state: 'EXPIRED' | 'NEAR_EXPIRY' | 'OK' }>
    expired: Array<{ id: string; lotNo: string; productId: string; name: string; sku: string; baseUnitName: string; warehouse: string; remainingBase: number; expiresAt: Date | null; costRls: number | null; state: 'EXPIRED' | 'NEAR_EXPIRY' | 'OK' }>
  } | undefined
  if (o.expiry) {
    const now = o.now ?? new Date()
    const horizonDays = o.horizonDays ?? DEFAULT_HORIZON_DAYS
    const horizon = new Date(now.getTime() + horizonDays * 86400000)
    const lots = await tx.inventoryLot.findMany({
      where: { product: { partnerId }, remainingQtyBase: { gt: 0 }, expiresAt: { not: null } },
      include: {
        product: { select: { name: true, sku: true, baseUnitName: true } },
        warehouse: { select: { name: true } },
      },
      orderBy: { expiresAt: 'asc' },
    })
    const take = o.lotTake ?? DEFAULT_LOT_TAKE
    const rows = lots.map(l => ({
      id: l.id, lotNo: l.lotNo, productId: l.productId,
      name: l.product.name, sku: l.product.sku, baseUnitName: l.product.baseUnitName,
      warehouse: l.warehouse.name, remainingBase: l.remainingQtyBase,
      expiresAt: l.expiresAt, costRls: l.costRls,
      state: (l.expiresAt && l.expiresAt < now ? 'EXPIRED' : l.expiresAt && l.expiresAt < horizon ? 'NEAR_EXPIRY' : 'OK') as 'EXPIRED' | 'NEAR_EXPIRY' | 'OK',
    }))
    expiry = {
      horizonDays,
      near: rows.filter(r => r.state === 'NEAR_EXPIRY').slice(0, take),
      expired: rows.filter(r => r.state === 'EXPIRED').slice(0, take),
    }
  }

  return {
    partner,
    range: { from, to },
    inventory: [...inventoryMap.values()].sort((a, b) => b.availableBase - a.availableBase),
    sales: {
      totalRls: salesTotalRls,
      totalQtyBase: salesTotalQtyBase,
      byProduct: [...salesMap.values()].sort((a, b) => b.revenueRls - a.revenueRls),
    },
    returns: {
      totalQtyBase: returnsTotalQtyBase,
      count: returnsCount,
      byProduct: [...returnsMap.values()].sort((a, b) => b.qtyBase - a.qtyBase)
        .map(e => (o.reasons ? { ...e, reasons: reasonsFor(e.productId) } : e)),
      ...(o.reasons ? { dispositions, byReason } : {}),
    },
    ...(o.pl ? { pl } : {}),
    ...(o.expiry ? { expiry } : {}),
  }
}

export type PartnerReport = Awaited<ReturnType<typeof buildPartnerReport>>

// ─── d3 — لایهٔ کوئری HTTP و خروجی فایل (مشترک بین دو مسیر API) ───
// قرارداد کارفرما: format=csv|xlsx فقط برای خروجی؛ dataset برای CSV تک‌جدولی؛
// XLSX چندشیت (همهٔ بخش‌های درخواست‌شده). JSON = رفتار پیش‌فرض بدون format.

export type PartnerReportFormat = 'JSON' | 'CSV' | 'XLSX'

export type PartnerReportDataset =
  | 'inventory' | 'sales' | 'returns' | 'reasons' | 'dispositions' | 'pl' | 'expiry'

export const PARTNER_REPORT_DATASETS: readonly PartnerReportDataset[] = [
  'inventory', 'sales', 'returns', 'reasons', 'dispositions', 'pl', 'expiry',
]

const EXPIRY_HORIZONS = [30, 60, 90] // D5

export type PartnerReportQuery = {
  options: PartnerReportOptions
  format: PartnerReportFormat
  dataset: PartnerReportDataset
}

/**
 * تجزیهٔ پارامترهای کوئری دو مسیر گزارش — additive و سخت‌گیر روی مقادیر نامعتبر (400 صریح).
 *   reasons=1 | pl=1 | expiry=1 | warehouse=1 (رزروشده — D2، در MVP نادیده)
 *   horizon=30|60|90 (پیش‌فرض ۹۰) | format=csv|xlsx|json | dataset (پیش‌فرض inventory)
 */
export function parsePartnerReportQuery(url: URL): PartnerReportQuery {
  const flag = (k: string) => url.searchParams.get(k) === '1'
  const options: PartnerReportOptions = {
    reasons: flag('reasons'),
    pl: flag('pl'),
    expiry: flag('expiry'),
    warehouse: flag('warehouse'), // D2: رزروشده — در MVP نادیده گرفته می‌شود
  }
  const horizonRaw = url.searchParams.get('horizon')?.trim()
  if (horizonRaw) {
    const h = Number(horizonRaw)
    if (!EXPIRY_HORIZONS.includes(h)) {
      throw new ApiError(400, 'BAD_HORIZON', 'افق انقضا فقط ۳۰ یا ۶۰ یا ۹۰ روز است (D5)')
    }
    options.horizonDays = h
  }
  const formatRaw = (url.searchParams.get('format') ?? '').trim().toUpperCase()
  if (formatRaw && !['JSON', 'CSV', 'XLSX'].includes(formatRaw)) {
    throw new ApiError(400, 'BAD_FORMAT', 'فرمت خروجی فقط csv یا xlsx است (بدون format = JSON)')
  }
  const format = (formatRaw || 'JSON') as PartnerReportFormat
  const datasetRaw = (url.searchParams.get('dataset') ?? '').trim().toLowerCase()
  const dataset = (datasetRaw || 'inventory') as PartnerReportDataset
  if (!PARTNER_REPORT_DATASETS.includes(dataset)) {
    throw new ApiError(400, 'BAD_DATASET', `dataset باید یکی از باشد: ${PARTNER_REPORT_DATASETS.join('، ')}`)
  }
  return { options, format, dataset }
}

const pc = (label: string, field: string, type: ColumnType = 'string'): DatasetColumn => ({ label, field, type })

/** ستون‌های فارسی CSV/XLSX — هم‌قرارداد با دیتاست‌های سامانه (datasets.ts) */
export const PARTNER_REPORT_COLUMNS: Record<PartnerReportDataset, DatasetColumn[]> = {
  inventory: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'), pc('واحد پایه', 'baseUnitName'),
    pc('موجودی فیزیکی', 'physicalBase', 'number'),
    pc('رزرو', 'reservedBase', 'number'),
    pc('قابل فروش', 'availableBase', 'number'),
  ],
  sales: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'),
    pc('مقدار (واحد پایه)', 'qtyBase', 'number'),
    pc('درآمد (ریال)', 'revenueRls', 'number'),
  ],
  returns: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'),
    pc('مقدار مرجوعی', 'qtyBase', 'number'),
    pc('تعداد ردیف', 'count', 'number'),
  ],
  reasons: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'), pc('دلیل', 'reason'),
    pc('مقدار', 'qtyBase', 'number'), pc('تعداد', 'count', 'number'),
  ],
  dispositions: [
    pc('وضعیت کنترل کیفیت', 'disposition'),
    pc('مقدار', 'qtyBase', 'number'), pc('تعداد', 'count', 'number'),
  ],
  pl: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'),
    pc('درآمد (ریال)', 'revenueRls', 'number'),
    pc('بهای تمام‌شده (ریال)', 'cogsRls', 'number'),
    pc('ارزش مرجوعی (ریال)', 'returnsValueRls', 'number'),
    pc('اعتبار مرجوعی RESTOCK (ریال)', 'returnsCogsRls', 'number'),
    pc('سود ناخالص تخمینی (ریال)', 'grossEstimatedRls', 'number'),
  ],
  expiry: [
    pc('کالا', 'name'), pc('کد کالا', 'sku'), pc('انبار', 'warehouse'), pc('لات', 'lotNo'),
    pc('مانده', 'remainingBase', 'number'), pc('انقضا', 'expiresAt'),
    pc('وضعیت', 'state'), pc('بهای واحد (ریال)', 'costRls', 'number'),
  ],
}

/**
 * تخت‌کردن گزارش به سطرهای DatasetRow برای CSV.
 * datasetهای بخش‌های additive فقط با پارامتر متناظر مجازند — وگرنه 400 صریح (نه جدول خالی بی‌صدا).
 */
export function partnerReportRows(report: PartnerReport, dataset: PartnerReportDataset): DatasetRow[] {
  if ((dataset === 'reasons' || dataset === 'dispositions') && !('dispositions' in report.returns)) {
    throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'برای dataset=reasons یا dispositions پارامتر reasons=1 لازم است')
  }
  if (dataset === 'pl' && !('pl' in report)) {
    throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'برای dataset=pl پارامتر pl=1 لازم است')
  }
  if (dataset === 'expiry' && !('expiry' in report)) {
    throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'برای dataset=expiry پارامتر expiry=1 لازم است')
  }
  switch (dataset) {
    case 'inventory':
      return report.inventory.map(e => ({
        name: e.name, sku: e.sku, baseUnitName: e.baseUnitName,
        physicalBase: e.physicalBase, reservedBase: e.reservedBase, availableBase: e.availableBase,
      }))
    case 'sales':
      return report.sales.byProduct.map(e => ({
        name: e.name, sku: e.sku, qtyBase: e.qtyBase, revenueRls: e.revenueRls,
      }))
    case 'returns':
      return report.returns.byProduct.map(e => ({
        name: e.name, sku: e.sku, qtyBase: e.qtyBase, count: e.count,
      }))
    case 'reasons':
      return report.returns.byProduct.flatMap(e =>
        (('reasons' in e ? e.reasons : []) as ReasonAggregate[]).map(r => ({
          name: e.name, sku: e.sku, reason: r.reason, qtyBase: r.qtyBase, count: r.count,
        })),
      )
    case 'dispositions':
      return (report.returns.dispositions ?? []).map(d => ({
        disposition: d.disposition, qtyBase: d.qtyBase, count: d.count,
      }))
    case 'pl':
      return (report.pl?.byProduct ?? []).map(e => ({
        name: e.name, sku: e.sku,
        revenueRls: e.revenueRls, cogsRls: e.cogsRls,
        returnsValueRls: e.returnsValueRls, returnsCogsRls: e.returnsCogsRls,
        grossEstimatedRls: e.grossEstimatedRls,
      }))
    case 'expiry':
      return [...(report.expiry?.near ?? []), ...(report.expiry?.expired ?? [])].map(l => ({
        name: l.name, sku: l.sku, warehouse: l.warehouse, lotNo: l.lotNo,
        remainingBase: l.remainingBase, expiresAt: l.expiresAt ? l.expiresAt.toISOString() : '',
        state: l.state, costRls: l.costRls,
      }))
  }
}

/** شیت‌های XLSX — سه بخش پایه همیشه + بخش‌های additive فقط وقتی درخواست شده‌اند */
export function partnerReportWorkbook(report: PartnerReport): Array<{ dataset: Dataset; rows: DatasetRow[] }> {
  const mk = (key: PartnerReportDataset, label: string): { dataset: Dataset; rows: DatasetRow[] } => ({
    // toXLSX فقط label و columns را می‌خواند — بقیهٔ اعضای Dataset متد exportRows/jsonExport اند که اینجا کاربرد ندارند
    dataset: { key: `partner-${key}`, label, columns: PARTNER_REPORT_COLUMNS[key] } as unknown as Dataset,
    rows: partnerReportRows(report, key),
  })
  const sheets = [mk('inventory', 'موجودی شریک'), mk('sales', 'فروش شریک'), mk('returns', 'عودت شریک')]
  if ('dispositions' in report.returns) sheets.push(mk('reasons', 'دلایل عودت'), mk('dispositions', 'وضعیت QC عودت'))
  if ('pl' in report) sheets.push(mk('pl', 'سود-زیان تخمینی'))
  if ('expiry' in report) sheets.push(mk('expiry', 'انقضا'))
  return sheets
}

/** ساخت فایل خروجی (CSV تک‌جدولی یا XLSX چندشیت) — مسیرها فقط NextResponse می‌سازند */
export async function partnerReportFile(
  report: PartnerReport,
  q: PartnerReportQuery,
  partnerId: string,
): Promise<{ name: string; contentType: string; body: Buffer | string }> {
  if (q.format === 'CSV') {
    return {
      name: exportFileName([`partner-${partnerId}-${q.dataset}`], 'CSV'),
      contentType: 'text/csv; charset=utf-8',
      body: toCSV(partnerReportRows(report, q.dataset), PARTNER_REPORT_COLUMNS[q.dataset]),
    }
  }
  const buf = await toXLSX(partnerReportWorkbook(report))
  return {
    name: exportFileName([`partner-${partnerId}-report`], 'XLSX'),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    body: buf,
  }
}
