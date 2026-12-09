// ثبت پرداخت پورسانت — POST /api/commissions/[id]/pay
// مجوز commissions.pay (ADMIN + FINANCE_MANAGER از seed) — فقط PENDING → PAID؛ Audit اجباری
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const paySchema = z.object({ notes: z.string().max(500).optional().nullable() })

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.pay')
    const { id } = await ctx.params
    const body = await parseBody(req, paySchema)
    const commission = await db.commission.findUnique({
      where: { id },
      include: { visitor: { select: { name: true } }, partner: { select: { businessName: true } } },
    })
    if (!commission) throw new ApiError(404, 'NOT_FOUND', 'پورسانت یافت نشد')
    if (commission.status !== 'PENDING') {
      throw new ApiError(409, 'ALREADY_SETTLED', `این پورسانت در وضعیت ${commission.status} است و پرداخت مجدد ممکن نیست`)
    }
    const updated = await db.commission.update({
      where: { id },
      data: { status: 'PAID', paidAt: new Date(), paidById: user.id, notes: body.notes ?? commission.notes },
    })
    await audit({
      userId: user.id, action: 'commission.pay', entityType: 'Commission', entityId: id,
      before: { status: 'PENDING', amountRls: commission.amountRls },
      after: { status: 'PAID', visitor: commission.visitor.name, partner: commission.partner?.businessName ?? null },
      ip: clientIp(req),
    })
    return ok(updated)
  })
}
