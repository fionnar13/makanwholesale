// محاسبهٔ مجدد پورسانت بازه — POST /api/commissions/recalculate?from=&to=
// مجوز commissions.manage (ADMIN از seed) — فقط PENDING بازسازی می‌شود؛ PAID/CANCELLED دست‌نخورده
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { recalculateCommissions } from '@/lib/commissions'

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.manage')
    const url = new URL(req.url)
    const fromRaw = url.searchParams.get('from')
    const toRaw = url.searchParams.get('to')
    if (!fromRaw || !toRaw) {
      throw new ApiError(400, 'RANGE_REQUIRED', 'پارامترهای from و to الزامی‌اند (ISO date)')
    }
    const from = new Date(fromRaw)
    const to = new Date(toRaw)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw new ApiError(400, 'BAD_RANGE', 'بازهٔ from/to نامعتبر است')
    }
    const res = await recalculateCommissions(db, from, to)
    await audit({
      userId: user.id, action: 'commission.recalculate', entityType: 'Commission',
      after: { from, to, orders: res.orders, created: res.created }, ip: clientIp(req),
    })
    return ok(res)
  })
}
