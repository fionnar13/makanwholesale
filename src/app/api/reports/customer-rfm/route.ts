// گزارش تحلیل RFM مشتریان — فاز تکمیل مشتریان — گروه رفتاری + باشگاه برای همهٔ مشتریان
// ورودی: بدون پارامتر اجباری؛ ?segment= برای فیلتر گروه (اختیاری)
// خروجی: ردیف RFM هر مشتری + خلاصهٔ شمارش گروه‌ها — مبنای نمودار Scatter/حباب و جدول
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { computeRfm, summarizeSegments } from '@/lib/rfm'

export async function GET(req: NextRequest) {
  return handler(async () => {
    // گزارش مدیریتی — شریک تجاری (reports.view.own) این گزارش را نمی‌بیند
    await requirePerm(req, 'reports.view')

    // خریدهای تحویل‌شدهٔ همهٔ مشتریان در یک کوئری — مبنا فقط سفارش قطعی تحویل‌شده
    const orders = await db.order.findMany({
      where: { status: { in: ['DELIVERED', 'COMPLETED'] } },
      select: { customerId: true, totalRls: true, deliveredAt: true, createdAt: true },
    })

    // تجمیع در حافظه — تعداد مشتریان در مقیاس بنکداری به این اندازه سنگین نیست
    const agg = new Map<string, { count: number; totalRls: number; last: Date | null }>()
    for (const o of orders) {
      const e = agg.get(o.customerId) ?? { count: 0, totalRls: 0, last: null }
      e.count++
      e.totalRls += o.totalRls
      const d = o.deliveredAt ?? o.createdAt
      if (!e.last || d > e.last) e.last = d
      agg.set(o.customerId, e)
    }

    const now = new Date()
    const customers = await db.customer.findMany({
      select: { id: true, code: true, shopName: true, groupKey: true, status: true, loyaltyPoints: true, clubTier: true },
      orderBy: { code: 'asc' },
    })

    const results = customers.map(c => {
      const a = agg.get(c.id)
      const rfm = computeRfm(
        { customerId: c.id, lastPurchaseAt: a?.last ?? null, purchaseCount: a?.count ?? 0, totalAmountRls: a?.totalRls ?? 0 },
        now,
      )
      return {
        customerId: c.id, code: c.code, shopName: c.shopName,
        groupKey: c.groupKey, status: c.status,
        loyaltyPoints: c.loyaltyPoints, clubTier: c.clubTier,
        recencyDays: rfm.recencyDays, frequency: rfm.frequency, monetaryRls: rfm.monetaryRls,
        scores: rfm.scores, segment: rfm.segment, segmentLabel: rfm.segmentLabel,
      }
    })

    const url = new URL(req.url)
    const segment = url.searchParams.get('segment')?.trim()
    const filtered = segment ? results.filter(r => r.segment === segment) : results

    return ok({
      summary: summarizeSegments(results),
      generatedAt: now.toISOString(),
      customers: filtered,
    })
  })
}
