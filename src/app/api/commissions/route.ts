// فهرست همهٔ پورسانت‌ها — GET /api/commissions
// مجوز commissions.view.all (ADMIN + SALES_MANAGER از seed) — فیلتر: visitorId/partnerId/from/to/status
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { commissionWhere, parseCommissionFilters } from '@/lib/commissions'

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'commissions.view.all')
    const url = new URL(req.url)
    const filters = parseCommissionFilters(url)
    const rows = await db.commission.findMany({
      where: commissionWhere(filters),
      include: {
        visitor: { select: { id: true, name: true } },
        partner: { select: { id: true, businessName: true } },
        order: { select: { orderNo: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    return ok({ count: rows.length, items: rows })
  })
}
