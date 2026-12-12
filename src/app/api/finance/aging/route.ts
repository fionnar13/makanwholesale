// گزارش سنین بدهی (Aging) — فاز ۲ پرامپت کارفرما — بخش «مالی و تحلیل»
// GET /api/finance/aging?asOf=YYYY-MM-DD (اختیاری)
//   فاکتورهای پرداخت‌نشده (ISSUED) — سررسید = صدور + مهلت اعتبار مشتری
//   سطل‌ها: سررسید نشده / ۰ تا ۳۰ / ۳۱ تا ۶۰ / ۶۱ تا ۹۰ / بیش از ۹۰ روز
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { buildAgingReport } from '@/lib/finance-reports'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'finance.view')
    const url = new URL(req.url)
    let asOf = new Date()
    const raw = url.searchParams.get('asOf')
    if (raw) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
      if (!m) throw new ApiError(400, 'BAD_DATE', 'قالب تاریخ باید YYYY-MM-DD باشد')
      asOf = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
      if (Number.isNaN(asOf.getTime())) throw new ApiError(400, 'BAD_DATE', 'تاریخ نامعتبر است')
    }

    const report = await buildAgingReport(db, { asOf })
    await audit({
      userId: user.id, action: 'report.aging', entityType: 'Report', entityId: 'aging',
      after: { asOf, customers: report.rows.length, outstandingRls: report.totalOutstandingRls },
      ip: clientIp(req),
    })
    return ok(report)
  })
}
