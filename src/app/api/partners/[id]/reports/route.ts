// گزارش یک شریک تجاری برای تیم داخلی — فاز ۳ بخش D (تصمیم D6 کارفرما)
// مجوز partners.manage (seed: ADMIN خودکار + SALES_MANAGER)؛ شریک در مسیر URL — بدون scoping
// همان سازندهٔ گزارش مسیر me/reports (lib/partner-reports.ts از d2/d3) — پارامترها یکسان:
//   from/to/reasons/pl/expiry/horizon/format/dataset — شریک ناموجود → 404 PARTNER_NOT_FOUND
// خروجی فایل (CSV تک‌جدولی با dataset / XLSX چندشیت) هم برای تیم داخلی مجاز است.
// مشاهدهٔ دادهٔ شریک توسط تیم داخلی در audit ثبت می‌شود (الگوی /api/integrations/export)
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { clientIp, handler, ok } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { buildPartnerReport, parsePartnerReportQuery, partnerReportFile } from '@/lib/partner-reports'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params

    const url = new URL(req.url)
    const now = new Date()
    const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now

    const q = parsePartnerReportQuery(url)
    const report = await buildPartnerReport(db, { partnerId: id, from, to, options: q.options })

    await audit({
      userId: user.id,
      action: 'partner.report.view',
      entityType: 'Partner',
      entityId: id,
      after: { from, to, reasons: q.options.reasons, pl: q.options.pl, expiry: q.options.expiry, format: q.format, dataset: q.dataset },
      ip: clientIp(req),
    })

    if (q.format === 'CSV' || q.format === 'XLSX') {
      const f = await partnerReportFile(report, q, id)
      const body = Buffer.isBuffer(f.body) ? f.body : Buffer.from(f.body, 'utf8')
      return new NextResponse(new Uint8Array(body), {
        headers: {
          'content-type': f.contentType,
          'content-disposition': `attachment; filename="${encodeURIComponent(f.name)}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        },
      })
    }
    // alias profitLoss — همان قرارداد مسیر me/reports
    return ok({ ...report, ...(report.pl ? { profitLoss: report.pl } : {}) })
  })
}
