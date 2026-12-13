// گزارش عملکرد ویزیتورها — فاز ۲ — بازهٔ زمانی + نرخ تبدیل + تفکیک ویزیتور کنار شریک تجاری
// ورودی: ?from=&to= (ISO میلادی — قرارداد API؛ نمایش در UI شمسی است)
// خروجی: خلاصهٔ بازدیدها، ردیف هر ویزیتور، تفکیک ویزیتور×شریک از پورسانت‌های سفارش‌ها
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import {
  summarizeVisits, aggregateVisitorPerformance, aggregateVisitorPartner,
} from '@/lib/visitor-performance'

export async function GET(req: NextRequest) {
  return handler(async () => {
    // گزارش مدیریتی — شریک تجاری (reports.view.own) این گزارش را نمی‌بیند
    await requirePerm(req, 'reports.view')
    const url = new URL(req.url)
    const now = new Date()
    const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return ok({ summary: { totalVisits: 0, orderedVisits: 0, noOrderVisits: 0, notPresentVisits: 0, paymentVisits: 0, conversionPct: 0 }, visitors: [], partnerBreakdown: [] })
    }
    const range = { gte: from, lte: to }

    const [visits, orders, commissions] = await Promise.all([
      db.visit.findMany({ where: { startedAt: range }, select: { visitorId: true, result: true } }),
      db.order.findMany({
        where: { createdAt: range, visitorId: { not: null }, status: { notIn: ['CANCELLED', 'REJECTED'] } },
        select: { visitorId: true, totalRls: true },
      }),
      db.commission.findMany({
        where: { createdAt: range },
        select: { visitorId: true, partnerId: true, baseAmountRls: true, orderId: true },
      }),
    ])

    const summary = summarizeVisits(visits)
    const perf = aggregateVisitorPerformance(visits, orders)
    const breakdown = aggregateVisitorPartner(commissions)

    // نام‌ها — ویزیتورها از User و شرکا از Partner.businessName
    const visitorIds = [...new Set([...perf.keys(), ...breakdown.map(b => b.visitorId)])]
    const partnerIds = [...new Set(breakdown.map(b => b.partnerId).filter((p): p is string => !!p))]
    const [users, partners] = await Promise.all([
      visitorIds.length ? db.user.findMany({ where: { id: { in: visitorIds } }, select: { id: true, name: true } }) : Promise.resolve([]),
      partnerIds.length ? db.partner.findMany({ where: { id: { in: partnerIds } }, select: { id: true, businessName: true } }) : Promise.resolve([]),
    ])
    const userName = new Map(users.map(u => [u.id, u.name] as const))
    const partnerName = new Map(partners.map(p => [p.id, p.businessName] as const))

    const visitors = [...perf.values()]
      .map(r => ({ ...r, name: userName.get(r.visitorId) ?? '—' }))
      .sort((a, b) => b.visits - a.visits || b.orderedAmountRls - a.orderedAmountRls)

    const partnerBreakdown = breakdown.map(b => ({
      key: b.key,
      visitorId: b.visitorId,
      visitorName: userName.get(b.visitorId) ?? '—',
      partnerId: b.partnerId,
      partnerName: b.partnerId ? partnerName.get(b.partnerId) ?? '—' : 'کالاهای بی‌شریک',
      ordersCount: b.ordersCount,
      amountRls: b.amountRls,
    }))

    return ok({ summary, visitors, partnerBreakdown })
  })
}
