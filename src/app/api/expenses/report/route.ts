// گزارش هزینه‌ها — GET /api/expenses/report?from=&to=
// مجوز: finance.expenses.view — تجمیع ماهانه per دسته (+ «بدون دسته» برای رکوردهای قدیمی payments)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'

const faMonth = new Intl.DateTimeFormat('fa-IR', { calendar: 'persian', year: 'numeric', month: 'long' })
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'finance.expenses.view')
    const url = new URL(req.url)
    const now = new Date()
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : new Date(now.getFullYear(), now.getMonth(), 1)
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
    const rows = await db.expense.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: { amountRls: true, createdAt: true, category: true, categoryRef: { select: { name: true, color: true } } },
      orderBy: { createdAt: 'asc' },
    })
    // کلید ماه → دسته (نام دستهٔ جدید یا برچسب قدیمی «بدون دسته»)
    const map = new Map<string, { month: string; monthLabel: string; categoryName: string; categoryColor: string | null; amountRls: number; count: number }>()
    for (const r of rows) {
      const key = `${monthKey(r.createdAt)}|${r.categoryRef?.name ?? 'بدون دسته'}`
      const e = map.get(key) ?? {
        month: monthKey(r.createdAt),
        monthLabel: faMonth.format(r.createdAt),
        categoryName: r.categoryRef?.name ?? 'بدون دسته',
        categoryColor: r.categoryRef?.color ?? null,
        amountRls: 0,
        count: 0,
      }
      e.amountRls += r.amountRls
      e.count++
      map.set(key, e)
    }
    const items = [...map.values()]
    return ok({
      totals: { count: rows.length, amountRls: rows.reduce((s, r) => s + r.amountRls, 0) },
      byMonthCategory: items.sort((a, b) => a.month < b.month ? -1 : a.month > b.month ? 1 : b.amountRls - a.amountRls),
    })
  })
}
