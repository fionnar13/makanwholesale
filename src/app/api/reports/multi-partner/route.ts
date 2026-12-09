// گزارش جامع مالی چندشریکی — GET /api/reports/multi-partner?from=&to=
// تیم داخلی: reports.view — شریک تجاری: reports.view.own (سlices فقط کالاهای خودش؛
// هزینه‌های کسب‌وکار برای شریک نمایش داده نمی‌شود — اطلاعات کسب‌وکار کلان)
// فروش/COGS per شریک از همان موتور راستی‌آموزدهٔ فاز ۳ (buildPartnerReport با pl=1)؛
// پورسانت از Commission همان بازه؛ سود خالص = فروش − COGS − پورسانت − هزینه
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { handler, ok } from '@/lib/api'
import { requireScopedPerm } from '@/lib/partner-scope'
import { audit } from '@/lib/audit'
import { buildPartnerReport } from '@/lib/partner-reports'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const { user, scope } = await requireScopedPerm(req, 'reports.view', 'reports.view.own')
    const url = new URL(req.url)
    const now = new Date()
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : new Date(now.getFullYear(), now.getMonth(), 1)
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
    const isPartnerScope = Boolean(scope.partnerId)

    const partners = await db.partner.findMany({
      where: isPartnerScope ? { id: scope.partnerId! } : {},
      select: { id: true, businessName: true },
      orderBy: { businessName: 'asc' },
    })
    const commissionWhere = {
      createdAt: { gte: from, lte: to },
      status: { in: ['PENDING', 'PAID'] },
      ...(isPartnerScope ? { partnerId: scope.partnerId! } : {}),
    }
    const commissions = await db.commission.findMany({
      where: commissionWhere,
      include: { visitor: { select: { id: true, name: true } } },
    })

    const byPartner: Array<{
      partnerId: string | null; partnerName: string; salesRls: number; cogsRls: number
      commissionsRls: number; profitRls: number; marginPct: number | null
      visitorCommissions: Array<{ visitorId: string; visitorName: string; amountRls: number; status: string }>
    }> = []

    for (const p of partners) {
      const report = await buildPartnerReport(db, {
        partnerId: p.id, from, to,
        options: { reasons: false, pl: true, expiry: false },
      })
      const salesRls = report.sales?.totalRls ?? 0
      const cogsRls = report.pl?.cogsRls ?? 0
      const pCommissions = commissions.filter(c => c.partnerId === p.id)
      const commissionsRls = pCommissions.reduce((s, c) => s + c.amountRls, 0)
      const profitRls = salesRls - cogsRls - commissionsRls
      const visitorMap = new Map<string, { visitorId: string; visitorName: string; amountRls: number; status: string }>()
      for (const c of pCommissions) {
        const e = visitorMap.get(`${c.visitorId}|${c.status}`) ?? {
          visitorId: c.visitorId, visitorName: c.visitor.name, amountRls: 0, status: c.status,
        }
        e.amountRls += c.amountRls
        visitorMap.set(`${c.visitorId}|${c.status}`, e)
      }
      byPartner.push({
        partnerId: p.id, partnerName: p.businessName,
        salesRls, cogsRls, commissionsRls, profitRls,
        marginPct: salesRls > 0 ? Math.round((profitRls / salesRls) * 1000) / 10 : null,
        visitorCommissions: [...visitorMap.values()].sort((a, b) => b.amountRls - a.amountRls),
      })
    }

    // کالاهای واقعاً بی‌شریک (partnerId=null) — پس از backfill فاز ۳ عملاً نادر
    if (!isPartnerScope) {
      const nullPartnerCommissions = commissions.filter(c => c.partnerId === null)
      if (nullPartnerCommissions.length > 0) {
        const commissionsRls = nullPartnerCommissions.reduce((s, c) => s + c.amountRls, 0)
        byPartner.push({
          partnerId: null, partnerName: 'بدون شریک (کارفرما)',
          salesRls: 0, cogsRls: 0, commissionsRls,
          profitRls: -commissionsRls, marginPct: null,
          visitorCommissions: nullPartnerCommissions.map(c => ({
            visitorId: c.visitorId, visitorName: c.visitor.name, amountRls: c.amountRls, status: c.status,
          })),
        })
      }
    }

    const totalSalesRls = byPartner.reduce((s, p) => s + p.salesRls, 0)
    const totalCogsRls = byPartner.reduce((s, p) => s + p.cogsRls, 0)
    const totalCommissionsRls = byPartner.reduce((s, p) => s + p.commissionsRls, 0)
    let totalExpensesRls: number | null = null
    if (!isPartnerScope) {
      const agg = await db.expense.aggregate({
        where: { createdAt: { gte: from, lte: to } },
        _sum: { amountRls: true },
      })
      totalExpensesRls = agg._sum.amountRls ?? 0
    }
    const netProfitRls = totalSalesRls - totalCogsRls - totalCommissionsRls - (totalExpensesRls ?? 0)
    const netMarginPct = totalSalesRls > 0 ? Math.round((netProfitRls / totalSalesRls) * 1000) / 10 : null

    await audit({
      userId: user.id, action: 'report.multi-partner', entityType: 'Partner', entityId: null,
      after: { from, to, partnerScoped: isPartnerScope, partners: byPartner.length }, ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local',
    })

    return ok({
      range: { from, to },
      summary: {
        totalSalesRls, totalCogsRls, totalCommissionsRls,
        totalExpensesRls, // برای شریک: null (اطلاعات کسب‌وکار کلان)
        netProfitRls, netMarginPct,
      },
      byPartner,
    })
  })
}
