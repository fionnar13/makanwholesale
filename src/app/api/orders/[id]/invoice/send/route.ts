// ارسال فاکتور به تلگرام (فاز ۲ — بخش B)
// POST /api/orders/[id]/invoice/send — متن فاکتور از مدل واحد ساخته و به مقصدِ
// تنظیم‌شدهٔ یکپارچه‌سازی تلگرام ارسال می‌شود؛ نتیجه (SENT/FAILED) همیشه در
// InvoiceDeliveryLog با کانال TELEGRAM ثبت می‌شود — حتی وقتی بات تنظیم نشده است.
// پاسخ 200 با sent:false یعنی خود اقدام انجام شده ولی کانال ارسال نکرده (خطای کانال، نه خطای API).
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { ensureInvoice } from '@/lib/invoices'
import { buildInvoiceModel, renderInvoiceTelegramText } from '@/lib/invoice-document'
import { telegramSendMessage } from '@/lib/integrations/telegram'
import { getConfig } from '@/lib/integrations/config'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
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
    const text = renderInvoiceTelegramText(model)

    const cfg = await getConfig('telegram')
    let sent = false
    let error: string | null = null

    if (!cfg.botToken?.trim()) {
      error = 'توکن بات تنظیم نشده است'
    } else if (!cfg.chatId.trim()) {
      error = 'Chat ID مقصد تنظیم نشده است'
    } else {
      const res = await telegramSendMessage(text)
      if (res.ok) sent = true
      else error = res.error
    }

    // تاریخچهٔ ارسال — SENT/FAILED هر دو ثبت می‌شوند (مصوب فاز ۲ بخش A: مدل InvoiceDeliveryLog)
    const log = await db.invoiceDeliveryLog.create({
      data: {
        invoiceId: invoice.id,
        channel: 'TELEGRAM',
        status: sent ? 'SENT' : 'FAILED',
        error,
        chatId: cfg.chatId.trim() || null,
        sentById: user.id,
      },
    })

    return ok({
      sent,
      error,
      invoiceNo: invoice.invoiceNo,
      invoiceStatus: invoice.status,
      logId: log.id,
      chatId: cfg.chatId.trim() || null,
    })
  })
}
