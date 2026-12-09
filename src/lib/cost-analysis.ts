// تحلیل بهای تمام‌شده — کمک به قیمت‌گذاری (فاز پورسانت — بخش ۴ پرامپت کارفرما)
// آمار از InventoryLot.costRls (میانگین موزون با initialQtyBase = حافظهٔ خرید)؛
// قیمت مبنای واحد پایه از کمینهٔ PriceRule فعال DEFAULT؛ «بدون لاتِ هزینه‌دار → averageCost=null
// و پیشنهاد قیمت صادر نمی‌شود» — بدون حدس (قرارداد گزارش‌های پروژه)
import type { PrismaClient } from '@prisma/client'
import { ApiError } from '@/lib/api'

export type LotCostLike = {
  lotNo: string
  costRls: number | null
  initialQtyBase: number
  remainingQtyBase: number
  createdAt: Date
}

export type CostStats = {
  lotCount: number
  costedLots: number
  averageCostRls: number | null
  lastCostRls: number | null
  minCostRls: number | null
  maxCostRls: number | null
  lots: Array<{ lotNo: string; costRls: number; qtyBase: number }>
}

/** آمار هزینهٔ لات‌ها — میانگین موزون بر initialQtyBase؛ last بر createdAt */
export function computeCostStats(lots: LotCostLike[]): CostStats {
  const costed = lots.filter(l => l.costRls != null && l.costRls > 0)
  const detail = costed
    .map(l => ({ lotNo: l.lotNo, costRls: l.costRls as number, qtyBase: l.remainingQtyBase }))
    .sort((a, b) => a.lotNo < b.lotNo ? -1 : 1)
  if (costed.length === 0) {
    return { lotCount: lots.length, costedLots: 0, averageCostRls: null, lastCostRls: null, minCostRls: null, maxCostRls: null, lots: detail }
  }
  const weightSum = costed.reduce((s, l) => s + Math.max(1, l.initialQtyBase), 0)
  const averageCostRls = Math.round(costed.reduce((s, l) => s + (l.costRls as number) * Math.max(1, l.initialQtyBase), 0) / weightSum)
  const costs = costed.map(l => l.costRls as number)
  const last = [...costed].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
  return {
    lotCount: lots.length,
    costedLots: costed.length,
    averageCostRls,
    lastCostRls: last.costRls as number,
    minCostRls: Math.min(...costs),
    maxCostRls: Math.max(...costs),
    lots: detail,
  }
}

/** حاشیهٔ سود درصدی و قیمت پیشنهادی — حاشیه = (قیمت − هزینه)/قیمت؛ پیشنهاد = هزینه/(۱ − حاشیهٔ هدف) */
export function marginAndSuggestion(
  averageCostRls: number | null,
  currentPriceRls: number | null,
  targetMarginPct: number,
): { currentMarginPct: number | null; suggestedPriceRls: number | null; marginAnalysis: { low: number; target: number; high: number } } {
  const marginAnalysis = {
    low: Math.round((targetMarginPct - 5) * 10) / 10,
    target: targetMarginPct,
    high: Math.round((targetMarginPct + 5) * 10) / 10,
  }
  const currentMarginPct = averageCostRls != null && currentPriceRls != null && currentPriceRls > 0
    ? Math.round(((currentPriceRls - averageCostRls) / currentPriceRls) * 1000) / 10
    : null
  const suggestedPriceRls = averageCostRls != null && targetMarginPct > 0 && targetMarginPct < 100
    ? Math.round(averageCostRls / (1 - targetMarginPct / 100))
    : null
  return { currentMarginPct, suggestedPriceRls, marginAnalysis }
}

/** بارگذاری کامل تحلیل یک محصول — قیمت مبنای واحد پایه از PriceRule DEFAULT (کمینهٔ فعال) */
export async function loadCostAnalysis(
  db: PrismaClient,
  productId: string,
  targetMarginPct = 25,
) {
  if (targetMarginPct <= 0 || targetMarginPct >= 100 || !Number.isFinite(targetMarginPct)) {
    throw new ApiError(400, 'BAD_TARGET_MARGIN', 'حاشیهٔ هدف باید عددی بین ۱ تا ۹۹ درصد باشد')
  }
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, sku: true, name: true, baseUnitName: true },
  })
  if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'کالا یافت نشد')
  const lots = await db.inventoryLot.findMany({
    where: { productId },
    select: { lotNo: true, costRls: true, initialQtyBase: true, remainingQtyBase: true, createdAt: true },
  })
  const baseUnit = await db.productUnit.findFirst({ where: { productId, isBase: true }, select: { id: true } })
  const priceRules = baseUnit
    ? await db.priceRule.findMany({
        where: { productId, unitId: baseUnit.id, scope: 'DEFAULT', isActive: true },
        select: { priceRls: true, minQtyBase: true },
      })
    : []
  const currentPriceRls = priceRules.length > 0 ? Math.min(...priceRules.map(p => p.priceRls)) : null
  const stats = computeCostStats(lots)
  const { currentMarginPct, suggestedPriceRls, marginAnalysis } = marginAndSuggestion(stats.averageCostRls, currentPriceRls, targetMarginPct)
  return {
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    baseUnitName: product.baseUnitName,
    averageCostRls: stats.averageCostRls,
    lastCostRls: stats.lastCostRls,
    minCostRls: stats.minCostRls,
    maxCostRls: stats.maxCostRls,
    currentPriceRls,
    currentMarginPct,
    targetMarginPct,
    suggestedPriceRls,
    marginAnalysis,
    lots: stats.lots,
  }
}
