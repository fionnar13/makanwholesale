// گزارش سود و زیان (P&L) — فاز ۲ پرامپت کارفرما — بخش «مالی و تحلیل»
// GET /api/finance/pnl?from=YYYY-MM-DD&to=YYYY-MM-DD
//   پیش‌فرض: اول ماه جاری تا اکنون
//   فرمول: درآمد فروش (Invoice) − بهای تمام‌شدهٔ فروش‌رفته (COGS انبار) − هزینه‌های عملیاتی = سود خالص
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { buildPnlReport } from '@/lib/finance-reports'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.view')
    const url = new URL(req.url)
    const now = new Date()
    const from = parseDateParam(url.searchParams.get('from'), new Date(now.getFullYear(), now.getMonth(), 1), false)
    const to = parseDateParam(url.searchParams.get('to'), now, true)
    if (from > to) throw new ApiError(400, 'BAD_RANGE', 'تاریخ «از» نباید بعد از «تا» باشد')

    const report = await buildPnlReport(db, { from, to })
    await audit({
      userId: user.id, action: 'report.pnl', entityType: 'Report', entityId: 'pnl',
      after: { from, to, netProfitRls: report.totals.netProfitRls, invoiceCount: report.invoiceCount },
      ip: clientIp(req),
    })
    return ok(report)
  })
}

/** پارامتر تاریخ YYYY-MM-DD — «تا» تا انتهای روز گسترش می‌یابد تا فروش همان روز حذف نشود */
function parseDateParam(raw: string | null, fallback: Date, endOfDay: boolean): Date {
  if (!raw) return fallback
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!m) throw new ApiError(400, 'BAD_DATE', 'قالب تاریخ باید YYYY-MM-DD باشد')
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'BAD_DATE', 'تاریخ نامعتبر است')
  if (endOfDay) d.setHours(23, 59, 59, 999)
  return d
}
