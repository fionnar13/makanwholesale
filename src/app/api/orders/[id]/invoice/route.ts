// فاکتور سفارش — HTML قابل چاپ (پیش‌فرض) یا JSON مدل فاکتور با ?format=json (فاز ۲ — بخش B)
// GET /api/orders/[id]/invoice            → سند HTML خودکفا با @media print
// GET /api/orders/[id]/invoice?format=json → مدل دادهٔ فاکتور برای صفحهٔ /orders/[id]/invoice
// اگر فاکتور برای سفارش نیست، ensureInvoice آن را می‌سازد:
//   سفارش در جریان → DRAFT با شمارهٔ MK (بدون سند بدهی) | تحویل‌شدهٔ قدیمی → ISSUED/PAID + سند بدهی
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { ensureInvoice } from '@/lib/invoices'
import { buildInvoiceModel, renderInvoiceHtml } from '@/lib/invoice-document'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'orders.view')
    const { id } = await ctx.params
    const wantJson = new URL(req.url).searchParams.get('format') === 'json'

    const order = await db.order.findUnique({
      where: { id },
      include: {
        customer: { select: { code: true, shopName: true, phone: true, address: true } },
        items: { include: { product: { select: { name: true } } } },
      },
    })
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد')

    // ویزیتور میدانی فقط فاکتور سفارش‌های خودش — همان گارد مسیر جزئیات سفارش
    const isFieldSeller = user.permissions.includes('orders.create') && !user.permissions.includes('orders.confirm')
    if (isFieldSeller && order.visitorId !== user.id && order.createdById !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', 'این سفارش متعلق به شما نیست')
    }

    // نقطهٔ واحد ensureInvoice — ساخت در تراکنش کوتاه؛ فاکتور موجود هرگز دست نخورده می‌ماند
    const { invoice, plan } = await db.$transaction(async tx => ensureInvoice(tx, id, 'VIEW'))

    const siteNameRow = await db.setting.findUnique({ where: { key: 'site.name' } })
    const model = buildInvoiceModel(order, invoice, siteNameRow?.value || 'بنکداری هوشمند')

    if (wantJson) {
      return ok({ ...model, invoiceAction: plan.action, ledgerWritten: plan.ledger })
    }
    return new NextResponse(renderInvoiceHtml(model), {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    })
  })
}
