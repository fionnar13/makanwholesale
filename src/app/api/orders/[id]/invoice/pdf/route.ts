// فاکتور سفارش — نسخهٔ PDF (فاز ۲ — بخش B)
// GET /api/orders/[id]/invoice/pdf — @react-pdf/renderer با فونت Vazirmatn و RTL؛
// مدل دادهٔ واحد (buildInvoiceModel) — همان اعداد سند HTML و متن تلگرام.
// اگر فاکتور نیست ensureInvoice آن را می‌سازد (DRAFT در جریان / بازسازی تحویل‌شدهٔ قدیمی).
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { ensureInvoice } from '@/lib/invoices'
import { buildInvoiceModel } from '@/lib/invoice-document'
import { renderInvoicePdfBuffer } from '@/lib/invoice-pdf'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'orders.view')
    const { id } = await ctx.params

    const order = await db.order.findUnique({
      where: { id },
      include: {
        customer: { select: { code: true, shopName: true, phone: true, address: true } },
        items: { include: { product: { select: { name: true } } } },
      },
    })
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد')

    const isFieldSeller = user.permissions.includes('orders.create') && !user.permissions.includes('orders.confirm')
    if (isFieldSeller && order.visitorId !== user.id && order.createdById !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', 'این سفارش متعلق به شما نیست')
    }

    const { invoice } = await db.$transaction(async tx => ensureInvoice(tx, id, 'VIEW'))
    const siteNameRow = await db.setting.findUnique({ where: { key: 'site.name' } })
    const model = buildInvoiceModel(order, invoice, siteNameRow?.value || 'بنکداری هوشمند')

    const pdf = await renderInvoicePdfBuffer(model)
    const filename = `${invoice.invoiceNo}.pdf`
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'cache-control': 'no-store',
      },
    })
  })
}
