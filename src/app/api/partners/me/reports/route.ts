// گزارش شریک تجاری — موجودی / فروش / عودت کالاهای خودش (فاز ۳ بخش B)
// مسیر اختصاصی نقش PARTNER + مجوز reports.view.own؛
// خروجی همیشه فقط کالاهای متصل به پروفایل خود شریک است (partnerId روی Product)
// و موجودی روی همهٔ انبارها تجمیع می‌شود (تصمیم فاز ۰: شریک به انبار گره نمی‌خورد)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requireAnyPerm } from '@/lib/auth'
import { getScopingFilter } from '@/lib/partner-scope'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requireAnyPerm(req, 'reports.view', 'reports.view.own')
    const scope = await getScopingFilter(user)
    // شریک بدون پروفایل/غیرفعال — خطای صریح؛ تیم داخلی به /api/reports هدایت می‌شود
    if (!scope.partnerId) {
      if (scope.error === 'NO_PARTNER_PROFILE') {
        throw new ApiError(403, 'NO_PARTNER_PROFILE', 'پروفایل شریک تجاری برای حساب شما ثبت نشده است؛ با مدیر سامانه تماس بگیرید')
      }
      if (scope.error === 'PARTNER_INACTIVE') {
        throw new ApiError(403, 'PARTNER_INACTIVE', 'حساب شریک تجاری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید')
      }
      throw new ApiError(403, 'FORBIDDEN', 'این گزارش مخصوص شرکای تجاری است')
    }

    const partner = await db.partner.findUnique({
      where: { id: scope.partnerId },
      select: { id: true, businessName: true },
    })
    if (!partner) throw new ApiError(403, 'NO_PARTNER_PROFILE', 'پروفایل شریک تجاری یافت نشد')

    const url = new URL(req.url)
    const now = new Date()
    const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now

    // ۱) موجودی فعلی — تجمیع روی همهٔ انبارها به تفکیک کالا
    const balances = await db.inventoryBalance.findMany({
      where: { product: { partnerId: scope.partnerId } },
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

    // ۲) فروش بازهٔ زمانی — سفارش‌های تحویل‌شده/تکمیل‌شده به تفکیک کالا
    const items = await db.orderItem.findMany({
      where: {
        product: { partnerId: scope.partnerId },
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

    // ۳) عودت بازهٔ زمانی — ردیف‌های مرجوعی مرتبط با کالاهای شریک
    const returnItems = await db.returnItem.findMany({
      where: {
        product: { partnerId: scope.partnerId },
        request: { createdAt: { gte: from, lte: to } },
      },
      include: { product: { select: { name: true, sku: true, baseUnitName: true } } },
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

    return ok({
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
        byProduct: [...returnsMap.values()].sort((a, b) => b.qtyBase - a.qtyBase),
      },
    })
  })
}
