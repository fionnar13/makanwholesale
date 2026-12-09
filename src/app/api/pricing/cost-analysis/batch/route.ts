// تحلیل بهای تمام‌شدهٔ دسته‌ای — GET /api/pricing/cost-analysis/batch?productIds=a,b,c
// مجوز products.view — همان محاسبهٔ تک‌کالا؛ کالاهای ناموجود در خروجی نمی‌آیند (با پرچم missing)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { loadCostAnalysis } from '@/lib/cost-analysis'

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'products.view')
    const url = new URL(req.url)
    const raw = url.searchParams.get('productIds') ?? ''
    const ids = [...new Set(raw.split(',').map(s => s.trim()).filter(Boolean))].slice(0, 100)
    if (ids.length === 0) {
      throw new ApiError(400, 'PRODUCTS_REQUIRED', 'پارامتر productIds (با کاما) الزامی است')
    }
    const targetMargin = url.searchParams.get('targetMargin') ? Number(url.searchParams.get('targetMargin')) : 25
    const items: Awaited<ReturnType<typeof loadCostAnalysis>>[] = []
    const missing: string[] = []
    for (const id of ids) {
      try {
        items.push(await loadCostAnalysis(db, id, targetMargin))
      } catch (e) {
        if (e instanceof ApiError && e.code === 'PRODUCT_NOT_FOUND') missing.push(id)
        else throw e
      }
    }
    return ok({ count: items.length, missing, items })
  })
}
