// ویرایش/حذف هزینه — PUT و DELETE /api/expenses/[id]
// مجوز: finance.expenses.manage — Audit روی هر دو
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const updateSchema = z.object({
  amountRls: z.number().int().min(1).optional(),
  description: z.string().max(500).optional().nullable(),
  categoryId: z.string().nullable().optional(),
  category: z.string().min(2).max(40).optional(),
})

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.expenses.manage')
    const { id } = await ctx.params
    const body = await parseBody(req, updateSchema)
    const existing = await db.expense.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'هزینه یافت نشد')
    if (body.categoryId) {
      const cat = await db.expenseCategory.findUnique({ where: { id: body.categoryId } })
      if (!cat) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'دستهٔ هزینه یافت نشد')
    }
    const updated = await db.expense.update({
      where: { id },
      data: {
        ...(body.amountRls !== undefined ? { amountRls: body.amountRls } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
      },
    })
    await audit({
      userId: user.id, action: 'expense.update', entityType: 'Expense', entityId: id,
      before: { amountRls: existing.amountRls, categoryId: existing.categoryId },
      after: { amountRls: updated.amountRls, categoryId: updated.categoryId }, ip: clientIp(req),
    })
    return ok(updated)
  })
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.expenses.manage')
    const { id } = await ctx.params
    const existing = await db.expense.findUnique({ where: { id } })
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'هزینه یافت نشد')
    await db.expense.delete({ where: { id } })
    await audit({
      userId: user.id, action: 'expense.delete', entityType: 'Expense', entityId: id,
      before: { amountRls: existing.amountRls, category: existing.category }, ip: clientIp(req),
    })
    return ok({ deleted: true })
  })
}
