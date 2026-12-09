// تحلیل بهای تمام‌شده — GET /api/pricing/cost-analysis?productId=&targetMargin=25
// مجوز products.view — خروجی مطابق پرامپت کارفرما (بخش ۳.۴)؛ بدون لات هزینه‌دار → بدون پیشنهاد
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { loadCostAnalysis } from '@/lib/cost-analysis'

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'products.view')
    const url = new URL(req.url)
    const productId = url.searchParams.get('productId')
    if (!productId) {
      throw new ApiError(400, 'PRODUCT_REQUIRED', 'پارامتر productId الزامی است')
    }
    const targetMargin = url.searchParams.get('targetMargin') ? Number(url.searchParams.get('targetMargin')) : 25
    const analysis = await loadCostAnalysis(db, productId, targetMargin)
    return ok(analysis)
  })
}
