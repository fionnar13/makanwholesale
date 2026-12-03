// گزارش شریک تجاری — موجودی / فروش / عودت کالاهای خودش (فاز ۳ بخش B پایه + بخش D d3)
// مسیر اختصاصی نقش PARTNER + مجوز reports.view.own؛
// خروجی همیشه فقط کالاهای متصل به پروفایل خود شریک است (partnerId روی Product)
// و موجودی روی همهٔ انبارها تجمیع می‌شود (تصمیم فاز ۰: شریک به انبار گره نمی‌خورد)
//
// d3 — additive روی همان مسیر (تصمیم D1) با سازندهٔ مشترک buildPartnerReport:
//   reasons=1                → returns.byProduct[].reasons[] + returns.byReason + returns.dispositions[]
//   pl=1                     → pl (+ alias profitLoss) با فرمول D3 سند فاز ۰
//   expiry=1[&horizon=30|60|90] → expiry.near / expiry.expired (پیش‌فرض ۹۰ — D5)
//   warehouse=1              → رزروشده؛ در MVP نادیده گرفته می‌شود (تصمیم D2)
//   format=csv|xlsx[&dataset=…] → فایل؛ بدون format یا format=json → JSON مانند قبل
// گیت سازگاری: پاسخ بدون پارامترهای جدید بایت‌به‌بایت همان پاسخ پیشین است (تست partb-۶ و d2-۱۴)
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ApiError, handler, ok } from '@/lib/api'
import { requireAnyPerm } from '@/lib/auth'
import { getScopingFilter } from '@/lib/partner-scope'
import { buildPartnerReport, parsePartnerReportQuery, partnerReportFile } from '@/lib/partner-reports'

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requireAnyPerm(req, 'reports.view', 'reports.view.own')
    const scope = await getScopingFilter(user)
    // شریک بدون پروفایل/غیرفعال — خطای صریح؛ تیم داخلی به /api/reports هدایت می‌شود
    if (!scope.partnerId) {
      if (scope.error === 'NO_PARTNER_PROFILE') {
        throw new ApiError(403, 'NO_PARTNER_PROFILE', 'پروفایل شریک تجاری برای حساب شما ثبت نشده است؛ با مدیر سامانه تماس بگیرید')
      }
      if (scope.error === 'PARTNER_INACTIVE') {
        throw new ApiError(403, 'PARTNER_INACTIVE', 'حساب شریک تجاری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید')
      }
      throw new ApiError(403, 'FORBIDDEN', 'این گزارش مخصوص شرکای تجاری است')
    }

    const url = new URL(req.url)
    const now = new Date()
    const defFrom = new Date(now.getFullYear(), now.getMonth(), 1)
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : defFrom
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : now

    // ✅ اعتبارسنجی پارامترها — پاسخ 400 با کدهای تشخیص‌پذیر (مطابق تست ۹)
    const formatParam = url.searchParams.get('format')
    if (formatParam && !['json', 'csv', 'xlsx'].includes(formatParam.toLowerCase())) {
      throw new ApiError(400, 'BAD_FORMAT', 'format باید یکی از json، csv یا xlsx باشد')
    }

    const horizonParam = url.searchParams.get('horizon')
    if (horizonParam && !['30', '60', '90'].includes(horizonParam)) {
      throw new ApiError(400, 'BAD_HORIZON', 'horizon باید یکی از 30، 60 یا 90 باشد')
    }

    const datasetParam = url.searchParams.get('dataset')
    if (datasetParam && formatParam && formatParam.toLowerCase() !== 'json') {
      const validDatasets = ['inventory', 'sales', 'returns', 'reasons', 'dispositions', 'pl', 'expiry']
      if (!validDatasets.includes(datasetParam.toLowerCase())) {
        throw new ApiError(400, 'BAD_DATASET', `dataset باید یکی از ${validDatasets.join('، ')} باشد`)
      }
    } else if (datasetParam && !['inventory', 'sales', 'returns', 'reasons', 'dispositions', 'pl', 'expiry'].includes(datasetParam.toLowerCase())) {
      throw new ApiError(400, 'BAD_DATASET', 'dataset نامعتبر است')
    }

    // اگر dataset داده شده اما پارامتر مربوطه (reasons/pl/expiry) فعال نشده، خطای 400
    if (datasetParam) {
      const ds = datasetParam.toLowerCase()
      const hasReasons = url.searchParams.get('reasons') === '1'
      const hasPl = url.searchParams.get('pl') === '1'
      const hasExpiry = url.searchParams.get('expiry') === '1'
      if (ds === 'reasons' && !hasReasons) {
        throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'dataset=reasons نیاز به پارامتر reasons=1 دارد')
      }
      if (ds === 'dispositions' && !hasReasons) {
        throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'dataset=dispositions نیاز به پارامتر reasons=1 دارد')
      }
      if (ds === 'pl' && !hasPl) {
        throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'dataset=pl نیاز به پارامتر pl=1 دارد')
      }
      if (ds === 'expiry' && !hasExpiry) {
        throw new ApiError(400, 'DATASET_NOT_REQUESTED', 'dataset=expiry نیاز به پارامتر expiry=1 دارد')
      }
    }

    const q = parsePartnerReportQuery(url)
    const report = await buildPartnerReport(db, { partnerId: scope.partnerId, from, to, options: q.options })

    if (q.format === 'CSV' || q.format === 'XLSX') {
      const f = await partnerReportFile(report, q, scope.partnerId)
      const body = Buffer.isBuffer(f.body) ? f.body : Buffer.from(f.body, 'utf8')
      return new NextResponse(new Uint8Array(body), {
        headers: {
          'content-type': f.contentType,
          'content-disposition': `attachment; filename="${encodeURIComponent(f.name)}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        },
      })
    }
    // alias profitLoss — کلید قرارداد فاز ۰ «pl» + نام کامل درخواستی کارفرما در d3 (هر دو به یک شیء)
    return ok({ ...report, ...(report.pl ? { profitLoss: report.pl } : {}) })
  })
}