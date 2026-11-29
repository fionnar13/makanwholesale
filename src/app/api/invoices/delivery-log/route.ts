// تاریخچهٔ ارسال فاکتورها — InvoiceDeliveryLog مرتب بر اساس newest-first (فاز ۲ — بخش B)
// GET /api/invoices/delivery-log?invoiceId=…&orderId=…&channel=TELEGRAM&take=100
// شامل نام فاکتور/سفارش/مشتری/ارسال‌کننده برای نمایش مستقیم در UI؛ scoping همان فهرست فاکتورها
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'

const CHANNELS = ['TELEGRAM', 'PRINT', 'PDF', 'RUBIKA', 'GMAIL'] as const

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'orders.view')
    const url = new URL(req.url)
    const invoiceId = url.searchParams.get('invoiceId')
    const orderId = url.searchParams.get('orderId')
    const channel = url.searchParams.get('channel')
    const take = Math.min(Math.max(parseInt(url.searchParams.get('take') ?? '100', 10) || 100, 1), 300)

    if (channel && !(CHANNELS as readonly string[]).includes(channel)) {
      return ok([])
    }

    const isFieldSeller = user.permissions.includes('orders.create') && !user.permissions.includes('orders.confirm')

    const rows = await db.invoiceDeliveryLog.findMany({
      where: {
        ...(invoiceId ? { invoiceId } : {}),
        ...(orderId ? { invoice: { orderId } } : {}),
        ...(channel ? { channel } : {}),
        ...(isFieldSeller ? { invoice: { order: { OR: [{ visitorId: user.id }, { createdById: user.id }] } } } : {}),
      },
      include: {
        invoice: {
          select: {
            id: true, invoiceNo: true, status: true, totalRls: true,
            order: { select: { id: true, orderNo: true, customer: { select: { code: true, shopName: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    })

    const senderIds = [...new Set(rows.map(r => r.sentById).filter((v): v is string => !!v))]
    const senders = senderIds.length ? await db.user.findMany({ where: { id: { in: senderIds } }, select: { id: true, name: true } }) : []
    const senderMap = new Map(senders.map(s => [s.id, s.name]))

    return ok(rows.map(r => ({
      id: r.id,
      invoiceId: r.invoiceId,
      invoiceNo: r.invoice.invoiceNo,
      invoiceStatus: r.invoice.status,
      orderNo: r.invoice.order?.orderNo ?? null,
      orderId: r.invoice.order?.id ?? null,
      customer: r.invoice.order?.customer ?? null,
      channel: r.channel,
      status: r.status,
      error: r.error,
      chatId: r.chatId,
      sentBy: r.sentById ? senderMap.get(r.sentById) ?? null : null,
      createdAt: r.createdAt,
    })))
  })
}
