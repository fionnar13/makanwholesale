// گزارش سهم سهام‌داران از فروش/سود — فاز سهام‌داری (additive)
// مجوز partners.manage؛ مشاهده در audit ثبت می‌شود (الگوی گزارش شریک — دادهٔ مالی شریک)
// GET /api/partner-shares/report?from=&to=&partnerId=
//   پیش‌فرض بازه: اول ماه جاری تا اکنون
//   partnerId خالی → همهٔ شرکای دارای سهام‌دار
//   مبنا: فروش = قرارداد sales.totalRls گزارش شریک (DELIVERED/COMPLETED)؛
//         سود = فرمول D3 همان گزارش (برچسب «تخمینی») — توزیع: round(مبلغ × shareBp/۱۰۰۰۰)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { clientIp, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { buildPartnerShareReport } from '@/lib/partner-shares'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const url = new URL(req.url)
    const now = new Date()
    const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now
    const partnerId = url.searchParams.get('partnerId') || null

    const report = await buildPartnerShareReport(db, { partnerId, from, to })
    await audit({
      userId: user.id, action: 'partner.share.report', entityType: 'Partner',
      entityId: partnerId ?? 'ALL',
      after: { from, to, partners: report.partners.length }, ip: clientIp(req),
    })
    return ok(report)
  })
}
