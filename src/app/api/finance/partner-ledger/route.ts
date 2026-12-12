// گزارش تسویه شرکا (Partner Ledger) — فاز ۲ پرامپت کارفرما — بخش «مالی و تحلیل»
// GET /api/finance/partner-ledger?from=YYYY-MM-DD&to=YYYY-MM-DD
//   در یک بازهٔ مشخص: پورسانت محاسبه‌شده / واریز شده / ماندهٔ قابل پرداخت هر شریک تجاری
//   + سهم سهام‌داران (PartnerShare) از فروش و سود تخمینی دوره
// مجوز: commissions.view.all (مدیر کل/مدیر فروش) یا finance.view (مدیر مالی/حسابدار) —
// شریک تجاری (PARTNER) به این گزارش دسترسی ندارد (دادهٔ مالی بین‌شرکای سامانه).
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok } from '@/lib/api'
import { requireAnyPerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { buildPartnerLedger } from '@/lib/finance-reports'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requireAnyPerm(req, 'commissions.view.all', 'finance.view')
    const url = new URL(req.url)
    const now = new Date()
    const from = parseDateParam(url.searchParams.get('from'), new Date(now.getFullYear(), now.getMonth(), 1), false)
    const to = parseDateParam(url.searchParams.get('to'), now, true)
    if (from > to) throw new ApiError(400, 'BAD_RANGE', 'تاریخ «از» نباید بعد از «تا» باشد')

    const report = await buildPartnerLedger(db, { from, to })
    await audit({
      userId: user.id, action: 'report.partner-ledger', entityType: 'Report', entityId: 'partner-ledger',
      after: { from, to, partners: report.rows.length, payableRls: report.totals.payableRls },
      ip: clientIp(req),
    })
    return ok(report)
  })
}

function parseDateParam(raw: string | null, fallback: Date, endOfDay: boolean): Date {
  if (!raw) return fallback
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!m) throw new ApiError(400, 'BAD_DATE', 'قالب تاریخ باید YYYY-MM-DD باشد')
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'BAD_DATE', 'تاریخ نامعتبر است')
  if (endOfDay) d.setHours(23, 59, 59, 999)
  return d
}
