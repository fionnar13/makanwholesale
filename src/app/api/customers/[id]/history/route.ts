// تاریخچه خرید مشتری — فاز تکمیل مشتریان — تمام سفارش‌ها با اقلام و فاکتور
// یک endpoint، یک مجوز (customers.view) — همان کنترل مالکیت پروندهٔ مسیر detail
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'

type Ctx = { params: Promise<{ id: string }> }

const HISTORY_TAKE = 100

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'customers.view')
    const { id } = await ctx.params
    const c = await db.customer.findUnique({ where: { id }, select: { id: true, salesRepId: true, createdById: true } })
    if (!c) throw new ApiError(404, 'NOT_FOUND', 'مشتری یافت نشد')

    // ویزیتور میدانی فقط تاریخچهٔ مشتریان مرتبط به خودش را می‌بیند (هم‌قرارداد با پرونده)
    const isManager = user.permissions.includes('customers.manage')
    if (!isManager && c.salesRepId !== user.id && c.createdById !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', 'این پروندهٔ مشتری متعلق به شما نیست')
    }

    const orders = await db.order.findMany({
      where: { customerId: id },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_TAKE,
      select: {
        id: true, orderNo: true, status: true, totalRls: true, discountTotalRls: true,
        payMethod: true, createdAt: true, deliveredAt: true,
        items: {
          select: {
            id: true,
            unitName: true, qtyBase: true, unitPriceRls: true, lineTotalRls: true,
            product: { select: { name: true, sku: true, baseUnitName: true } },
          },
        },
        invoice: { select: { invoiceNo: true, status: true, issuedAt: true, totalRls: true } },
      },
    })

    const delivered = orders.filter(o => o.status === 'DELIVERED' || o.status === 'COMPLETED')
    const lastPurchaseAt = delivered.reduce<Date | null>((latest, o) => {
      const d = o.deliveredAt ?? o.createdAt
      return !latest || d > latest ? d : latest
    }, null)

    return ok({
      summary: {
        ordersCount: orders.length,
        deliveredCount: delivered.length,
        totalRls: delivered.reduce((s, o) => s + o.totalRls, 0),
        firstPurchaseAt: delivered.length ? delivered[delivered.length - 1].createdAt : null,
        lastPurchaseAt,
      },
      // قدیمی‌ترین اول برای خوانایی روند؛ UI خودش نزولی نمایش می‌دهد
      orders: orders.map(o => ({
        id: o.id, orderNo: o.orderNo, status: o.status, totalRls: o.totalRls,
        discountTotalRls: o.discountTotalRls, payMethod: o.payMethod,
        createdAt: o.createdAt, deliveredAt: o.deliveredAt,
        itemsCount: o.items.length,
        items: o.items.map(i => ({
          id: i.id, productName: i.product.name, sku: i.product.sku,
          unitName: i.unitName, baseUnitName: i.product.baseUnitName,
          qtyBase: i.qtyBase, unitPriceRls: i.unitPriceRls, lineTotalRls: i.lineTotalRls,
        })),
        invoice: o.invoice,
      })).reverse(),
    })
  })
}
