// پورسانت خودِ کاربر — GET /api/commissions/me
// مجوز commissions.view.own (VISITOR از seed؛ ADMIN خودکار) — خروجی همیشه visitorId = کاربر جاری
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { commissionWhere, parseCommissionFilters } from '@/lib/commissions'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.view.own')
    const filters = parseCommissionFilters(new URL(req.url))
    const rows = await db.commission.findMany({
      where: { ...commissionWhere(filters), visitorId: user.id },
      include: {
        order: { select: { orderNo: true, createdAt: true } },
        partner: { select: { id: true, businessName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    const paidRls = rows.filter(r => r.status === 'PAID').reduce((s, r) => s + r.amountRls, 0)
    const pendingRls = rows.filter(r => r.status === 'PENDING').reduce((s, r) => s + r.amountRls, 0)
    return ok({
      totals: {
        count: rows.length,
        baseAmountRls: rows.reduce((s, r) => s + r.baseAmountRls, 0),
        amountRls: rows.reduce((s, r) => s + r.amountRls, 0),
        paidRls,
        pendingRls,
      },
      items: rows,
    })
  })
}
