// خلاصهٔ پورسانت Visitor × Partner — GET /api/commissions/summary
// مجوز commissions.view.all — تجمیع: فروش پایه، پورسانت، پرداخت‌شده، در انتظار + جمع کل
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { aggregateByVisitorPartner, commissionWhere, parseCommissionFilters } from '@/lib/commissions'

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'commissions.view.all')
    const url = new URL(req.url)
    const filters = parseCommissionFilters(url)
    if (url.searchParams.get('status') && !filters.status) {
      throw new ApiError(400, 'INVALID_STATUS', 'وضعیت پورسانت نامعتبر است')
    }
    const rows = await db.commission.findMany({
      where: commissionWhere(filters),
      include: {
        visitor: { select: { name: true } },
        partner: { select: { businessName: true } },
      },
    })
    return ok(aggregateByVisitorPartner(rows))
  })
}
