// گزارش «چه کسی به چه کسی چقدر بدهکار است» — GET /api/commissions/report
// تیم داخلی: commissions.view.all (ADMIN + SALES_MANAGER) — شریک تجاری: reports.view.own
// (نقش PARTNER طبق قرارداد تست ۱۲ partner-scope دست‌نخورده؛ دامنهٔ شریک روی سرور اجباری است)
// خروجی: byPartner[] هر شریک با visitorCommissions[] + جمع per شریک + جمع کل
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requireScopedPerm } from '@/lib/partner-scope'
import { audit } from '@/lib/audit'
import { aggregateByVisitorPartner, commissionWhere, parseCommissionFilters } from '@/lib/commissions'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const { user, scope } = await requireScopedPerm(req, 'commissions.view.all', 'reports.view.own')
    const url = new URL(req.url)
    const filters = parseCommissionFilters(url)
    if (url.searchParams.get('status') && !filters.status) {
      throw new ApiError(400, 'INVALID_STATUS', 'وضعیت پورسانت نامعتبر است')
    }
    // دامنهٔ شریک روی سرور اجباری است — حتی اگر partnerId در کوئری رد شود
    const forcedPartnerId = scope.partnerId ?? undefined
    if (scope.partnerId && filters.partnerId && filters.partnerId !== scope.partnerId) {
      throw new ApiError(403, 'FORBIDDEN_PARTNER', 'دسترسی فقط به پورسانت‌های شریک خودتان مجاز است')
    }
    const rows = await db.commission.findMany({
      where: { ...commissionWhere(filters), ...(forcedPartnerId ? { partnerId: forcedPartnerId } : {}) },
      include: {
        visitor: { select: { name: true } },
        partner: { select: { businessName: true } },
      },
    })

    const agg = aggregateByVisitorPartner(rows)
    const byPartnerMap = new Map<string, {
      partnerId: string | null; partnerName: string | null
      salesRls: number; commissionRls: number; paidRls: number; pendingRls: number
      visitorCommissions: Array<{ visitorId: string; visitorName: string; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number; count: number }>
    }>()
    for (const r of agg.rows) {
      const pkey = r.partnerId ?? ''
      const p = byPartnerMap.get(pkey) ?? {
        partnerId: r.partnerId, partnerName: r.partnerName,
        salesRls: 0, commissionRls: 0, paidRls: 0, pendingRls: 0,
        visitorCommissions: [],
      }
      p.salesRls += r.baseAmountRls
      p.commissionRls += r.amountRls
      p.paidRls += r.paidRls
      p.pendingRls += r.pendingRls
      p.visitorCommissions.push({
        visitorId: r.visitorId, visitorName: r.visitorName,
        baseAmountRls: r.baseAmountRls, amountRls: r.amountRls,
        paidRls: r.paidRls, pendingRls: r.pendingRls, count: r.count,
      })
      byPartnerMap.set(pkey, p)
    }
    const byPartner = [...byPartnerMap.values()].sort((a, b) => b.commissionRls - a.commissionRls)

    // مشاهدهٔ گزارش پورسانت (مخصوصاً توسط تیم داخلی برای شریک) در Audit ثبت می‌شود
    await audit({
      userId: user.id, action: 'commission.report', entityType: 'Commission', entityId: null,
      after: { partnerScoped: Boolean(scope.partnerId), rows: rows.length, from: filters.from, to: filters.to },
      ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local',
    })

    return ok({ byPartner, totals: agg.totals })
  })
}
