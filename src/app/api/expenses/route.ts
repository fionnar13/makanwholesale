// هزینه‌های کسب‌وکار — GET (فهرست + جمع) و POST (ثبت)
// مجوز: finance.expenses.view / finance.expenses.manage
// دسته‌بندی جدید (ExpenseCategory) additive است؛ رکوردهای قدیمی (مسیر payments) بدون دسته می‌مانند
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

const createSchema = z.object({
  category: z.string().min(2).max(40).default('EXPENSE'), // برچسب قدیمی — EXPENSE | SALARY | ...
  amountRls: z.number().int().min(1, 'مبلغ باید عدد صحیح مثبت ریال باشد'),
  description: z.string().max(500).optional().nullable(),
  categoryId: z.string().optional().nullable(),
})

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'finance.expenses.view')
    const url = new URL(req.url)
    const now = new Date()
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : new Date(now.getFullYear(), now.getMonth(), 1)
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
    const categoryId = url.searchParams.get('categoryId') || undefined
    const rows = await db.expense.findMany({
      where: { createdAt: { gte: from, lte: to }, ...(categoryId ? { categoryId } : {}) },
      include: {
        categoryRef: { select: { id: true, name: true, color: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    return ok({
      totals: { count: rows.length, amountRls: rows.reduce((s, r) => s + r.amountRls, 0) },
      items: rows,
    })
  })
}

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.expenses.manage')
    const body = await parseBody(req, createSchema)
    if (body.categoryId) {
      const cat = await db.expenseCategory.findUnique({ where: { id: body.categoryId } })
      if (!cat) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'دستهٔ هزینه یافت نشد')
    }
    const expense = await db.expense.create({
      data: {
        category: body.category,
        amountRls: body.amountRls,
        description: body.description ?? null,
        categoryId: body.categoryId ?? null,
        userId: user.id,
      },
      include: { categoryRef: { select: { name: true } } },
    })
    await audit({
      userId: user.id, action: 'expense.create', entityType: 'Expense', entityId: expense.id,
      after: { amountRls: expense.amountRls, category: expense.category, categoryId: expense.categoryId },
      ip: clientIp(req),
    })
    return ok(expense, 201)
  })
}
