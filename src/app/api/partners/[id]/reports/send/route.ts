// POST ارسال گزارش یک شریک به کانال تلگرام توسط تیم داخلی — فاز ۳ بخش D (d5 — تصمیم D6)
// مجوز partners.manage (seed: ADMIN خودکار + SALES_MANAGER)؛ شریک ناموجود → 404 PARTNER_NOT_FOUND
// دکمهٔ «ارسال به کانال» نمای گزارش شریک (PartnerReportView → PartnerReportPanel) به این مسیر می‌خورد
// ارسال دادهٔ شریک به کانال بیرونی در audit ثبت می‌شود (الگوی GET همین مسیر)
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { sendPartnerReportToChannel } from '@/lib/partner-report-send'

type Ctx = { params: Promise<{ id: string }> }

const sendSchema = z.object({
  format: z.enum(['CSV', 'XLSX']).default('XLSX'),
  from: z.string().optional(),
  to: z.string().optional(),
  dataset: z.string().optional(),
  horizonDays: z.union([z.literal(30), z.literal(60), z.literal(90)]).optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params

    const body = await parseBody(req, sendSchema)
    const now = new Date()
    const from = body.from ? new Date(body.from) : new Date(now.getFullYear(), now.getMonth(), 1)
    const to = body.to ? new Date(body.to) : now
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      throw new ApiError(400, 'BAD_RANGE', 'from/to تاریخ معتبر نیستند')
    }
    if (from > to) {
      throw new ApiError(400, 'BAD_RANGE', 'تاریخ «از» باید قبل یا مساوی «تا» باشد')
    }

    const res = await sendPartnerReportToChannel(db, {
      partnerId: id,
      from,
      to,
      format: body.format,
      dataset: body.dataset,
      horizonDays: body.horizonDays,
      requestedBy: user.id,
    })
    if (!res.ok) throw new ApiError(502, 'TELEGRAM_SEND_FAILED', res.error)

    await audit({
      userId: user.id,
      action: 'partner.report.send',
      entityType: 'Partner',
      entityId: id,
      after: { format: body.format, from, to, fileName: res.fileName, bytes: res.bytes },
      ip: clientIp(req),
    })

    return ok({ sent: true, ...res })
  })
}
