// دسته‌بندی هزینه‌ها — GET + POST /api/expenses/categories
// مجوز: finance.expenses.view / finance.expenses.manage
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const createSchema = z.object({
  name: z.string().min(2).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
})

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'finance.expenses.view')
    const includeInactive = new URL(req.url).searchParams.get('all') === '1'
    const categories = await db.expenseCategory.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { _count: { select: { expenses: true } } },
      orderBy: { name: 'asc' },
    })
    return ok({ count: categories.length, items: categories })
  })
}

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.expenses.manage')
    const body = await parseBody(req, createSchema)
    const dup = await db.expenseCategory.findUnique({ where: { name: body.name } })
    if (dup) throw new ApiError(409, 'DUPLICATE_NAME', 'دسته‌ای با همین نام وجود دارد')
    const category = await db.expenseCategory.create({
      data: { name: body.name, color: body.color ?? null },
    })
    await audit({
      userId: user.id, action: 'expense.category.create', entityType: 'ExpenseCategory', entityId: category.id,
      after: { name: category.name }, ip: clientIp(req),
    })
    return ok(category, 201)
  })
}
