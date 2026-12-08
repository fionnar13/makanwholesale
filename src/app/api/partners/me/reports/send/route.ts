// POST ارسال گزارش خودِ شریک به کانال تلگرام — فاز ۳ بخش D (d5)
// مجوز: reports.view.own (نقش PARTNER) — scoping همان مسیر GET me/reports؛ فقط گزارش خودش
// بدنه: {format?: 'CSV'|'XLSX', from?, to?, dataset?, horizonDays?} — پیش‌فرض XLSX + «اول ماه تا امروز»
// دکمهٔ «ارسال به کانال» داشبورد شریک (PartnerDashboard → PartnerReportPanel) به این مسیر می‌خورد
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody } from '@/lib/api'
import { requireAnyPerm } from '@/lib/auth'
import { getScopingFilter } from '@/lib/partner-scope'
import { sendPartnerReportToChannel } from '@/lib/partner-report-send'

const sendSchema = z.object({
  format: z.enum(['CSV', 'XLSX']).default('XLSX'),
  from: z.string().optional(),
  to: z.string().optional(),
  dataset: z.string().optional(),
  horizonDays: z.union([z.literal(30), z.literal(60), z.literal(90)]).optional(),
})

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requireAnyPerm(req, 'reports.view', 'reports.view.own')
    const scope = await getScopingFilter(user)
    // شریک بدون پروفایل/غیرفعال — همان خطاهای صریح مسیر GET
    if (!scope.partnerId) {
      if (scope.error === 'NO_PARTNER_PROFILE') {
        throw new ApiError(403, 'NO_PARTNER_PROFILE', 'پروفایل شریک تجاری برای حساب شما ثبت نشده است؛ با مدیر سامانه تماس بگیرید')
      }
      if (scope.error === 'PARTNER_INACTIVE') {
        throw new ApiError(403, 'PARTNER_INACTIVE', 'حساب شریک تجاری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید')
      }
      throw new ApiError(403, 'FORBIDDEN', 'این عملیات مخصوص شرکای تجاری است')
    }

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
      partnerId: scope.partnerId,
      from,
      to,
      format: body.format,
      dataset: body.dataset,
      horizonDays: body.horizonDays,
      requestedBy: user.id,
    })
    if (!res.ok) throw new ApiError(502, 'TELEGRAM_SEND_FAILED', res.error)
    return ok({ sent: true, ...res })
  })
}
