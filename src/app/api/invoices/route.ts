// فهرست فاکتورها — با فیلتر وضعیت/مشتری/سفارش/جست‌وجوی شماره و سقف صفحه (فاز ۲ — بخش B)
// GET /api/invoices?status=ISSUED&customerId=…&orderId=…&q=MK-26&take=100
// ویزیتور میدانی فقط فاکتور سفارش‌های خودش را می‌بیند (همان گارد مسیر سفارش‌ها)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'

const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PAID', 'CANCELLED'] as const

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'orders.view')
    const url = new URL(req.url)
    const status = url.searchParams.get('status')
    const customerId = url.searchParams.get('customerId')
    const orderId = url.searchParams.get('orderId')
    const q = url.searchParams.get('q')?.trim()
    const take = Math.min(Math.max(parseInt(url.searchParams.get('take') ?? '100', 10) || 100, 1), 300)

    if (status && !(INVOICE_STATUSES as readonly string[]).includes(status)) {
      return ok([])
    }

    const isFieldSeller = user.permissions.includes('orders.create') && !user.permissions.includes('orders.confirm')

    // مدل Invoice رابطهٔ مستقیم customer ندارد (فقط customerId) — نام مشتری جداگانه خوانده می‌شود
    const rows = await db.invoice.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(customerId ? { customerId } : {}),
        ...(orderId ? { orderId } : {}),
        ...(q ? { invoiceNo: { contains: q } } : {}),
        // scoping ویزیتور میدانی — از طریق سفارشِ فاکتور
        ...(isFieldSeller ? { order: { OR: [{ visitorId: user.id }, { createdById: user.id }] } } : {}),
      },
      include: {
        order: { select: { id: true, orderNo: true, status: true, deliveredAt: true, customer: { select: { id: true, code: true, shopName: true, phone: true } } } },
      },
      orderBy: { issuedAt: 'desc' },
      take,
    })

    // مشتری فاکتور — ترجیحاً از سفارش؛ سفارش‌های بدون مشتریِ مرتبط از خواندن مستقیم
    const customerIds = [...new Set(rows.map(r => r.customerId))]
    const customers = customerIds.length
      ? await db.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, code: true, shopName: true, phone: true } })
      : []
    const customerMap = new Map(customers.map(c => [c.id, c]))

    return ok(rows.map(inv => ({
      id: inv.id,
      invoiceNo: inv.invoiceNo,
      status: inv.status,
      totalRls: inv.totalRls,
      issuedAt: inv.issuedAt,
      note: inv.note,
      customer: customerMap.get(inv.customerId) ?? inv.order?.customer ?? null,
      order: inv.order,
    })))
  })
}
