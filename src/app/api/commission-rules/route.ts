// قوانین پورسانت — GET (فهرست) + POST (ایجاد)
// مجوز commissions.manage (ADMIN از seed) — نرخ rateBp (۵۰۰ = ۵٪)؛ min/max روی مبلغ پورسانت
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const createSchema = z.object({
  partnerId: z.string().nullable().default(null),
  role: z.string().min(2).max(40),
  rateBp: z.number().int().min(1).max(10000, 'نرخ حداکثر ۱۰۰۰۰bp (۱۰۰٪) است'),
  minAmountRls: z.number().int().min(0).nullable().optional(),
  maxAmountRls: z.number().int().min(0).nullable().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().nullable().optional(),
})

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'commissions.manage')
    const rules = await db.commissionRule.findMany({
      include: { partner: { select: { id: true, businessName: true } } },
      orderBy: [{ role: 'asc' }, { effectiveFrom: 'desc' }],
    })
    return ok({ count: rules.length, items: rules })
  })
}

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.manage')
    const body = await parseBody(req, createSchema)
    if (body.minAmountRls != null && body.maxAmountRls != null && body.minAmountRls > body.maxAmountRls) {
      throw new ApiError(400, 'BAD_RANGE', 'minAmountRls نمی‌تواند از maxAmountRls بزرگ‌تر باشد')
    }
    if (body.partnerId) {
      const p = await db.partner.findUnique({ where: { id: body.partnerId } })
      if (!p) throw new ApiError(404, 'PARTNER_NOT_FOUND', 'شریک تجاری یافت نشد')
    }
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) {
      throw new ApiError(400, 'BAD_RANGE', 'effectiveFrom نمی‌تواند بعد از effectiveTo باشد')
    }
    const rule = await db.commissionRule.create({
      data: {
        partnerId: body.partnerId ?? null,
        role: body.role,
        rateBp: body.rateBp,
        minAmountRls: body.minAmountRls ?? null,
        maxAmountRls: body.maxAmountRls ?? null,
        ...(body.effectiveFrom ? { effectiveFrom: new Date(body.effectiveFrom) } : {}),
        ...(body.effectiveTo ? { effectiveTo: new Date(body.effectiveTo) } : {}),
      },
      include: { partner: { select: { businessName: true } } },
    })
    await audit({
      userId: user.id, action: 'commission.rule.create', entityType: 'CommissionRule', entityId: rule.id,
      after: { partnerId: rule.partnerId, role: rule.role, rateBp: rule.rateBp }, ip: clientIp(req),
    })
    return ok(rule, 201)
  })
}
