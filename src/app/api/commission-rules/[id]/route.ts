// قانون پورسانت — GET / PUT / DELETE با id
// مجوز commissions.manage — DELETE با سابقهٔ پورسانت = غیرفعال‌سازی منطقی (حفظ Snapshot)؛ بدون سابقه = حذف واقعی
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const updateSchema = z.object({
  role: z.string().min(2).max(40).optional(),
  rateBp: z.number().int().min(1).max(10000).optional(),
  minAmountRls: z.number().int().min(0).nullable().optional(),
  maxAmountRls: z.number().int().min(0).nullable().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional(),
})

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    await requirePerm(req, 'commissions.manage')
    const { id } = await ctx.params
    const rule = await db.commissionRule.findUnique({
      where: { id },
      include: { partner: { select: { id: true, businessName: true } }, _count: { select: { commissions: true } } },
    })
    if (!rule) throw new ApiError(404, 'NOT_FOUND', 'قانون پورسانت یافت نشد')
    return ok(rule)
  })
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.manage')
    const { id } = await ctx.params
    const body = await parseBody(req, updateSchema)
    const existing = await db.commissionRule.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'قانون پورسانت یافت نشد')
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) {
      throw new ApiError(400, 'BAD_RANGE', 'effectiveFrom نمی‌تواند بعد از effectiveTo باشد')
    }
    const rule = await db.commissionRule.update({
      where: { id },
      data: {
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.rateBp !== undefined ? { rateBp: body.rateBp } : {}),
        ...(body.minAmountRls !== undefined ? { minAmountRls: body.minAmountRls } : {}),
        ...(body.maxAmountRls !== undefined ? { maxAmountRls: body.maxAmountRls } : {}),
        ...(body.effectiveFrom !== undefined ? { effectiveFrom: new Date(body.effectiveFrom) } : {}),
        ...(body.effectiveTo !== undefined ? { effectiveTo: body.effectiveTo === null ? null : new Date(body.effectiveTo) } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    })
    await audit({
      userId: user.id, action: 'commission.rule.update', entityType: 'CommissionRule', entityId: id,
      before: { rateBp: existing.rateBp, isActive: existing.isActive },
      after: { rateBp: rule.rateBp, isActive: rule.isActive }, ip: clientIp(req),
    })
    return ok(rule)
  })
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'commissions.manage')
    const { id } = await ctx.params
    const existing = await db.commissionRule.findUnique({
      where: { id },
      include: { _count: { select: { commissions: true } } },
    })
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'قانون پورسانت یافت نشد')
    if (existing._count.commissions > 0) {
      // حفظ Snapshot پورسانت‌های گذشته — غیرفعال‌سازی منطقی به‌جای حذف
      const rule = await db.commissionRule.update({ where: { id }, data: { isActive: false } })
      await audit({
        userId: user.id, action: 'commission.rule.deactivate', entityType: 'CommissionRule', entityId: id,
        after: { isActive: false, commissionsKept: existing._count.commissions }, ip: clientIp(req),
      })
      return ok({ deactivated: true, keptCommissions: existing._count.commissions, rule })
    }
    await db.commissionRule.delete({ where: { id } })
    await audit({
      userId: user.id, action: 'commission.rule.delete', entityType: 'CommissionRule', entityId: id,
      before: { role: existing.role, rateBp: existing.rateBp }, ip: clientIp(req),
    })
    return ok({ deleted: true })
  })
}
