'use client'
// پنل شریک تجاری — فاز ۳ بخش D (d4)
// نمای اختصاصی نقش PARTNER: ۶ تب (خلاصه/موجودی/فروش/عودت/سود-زیان/انقضا) + خروجی‌ها
// منبع داده: GET /api/partners/me/reports?reasons=1&pl=1&expiry=1 (مسیر additive د3)
// scoping سمت سرور تضمین می‌کند فقط کالاهای خود شریک برگردد (lib/partner-scope.ts)
import { PageHeader } from './kit'
import { PartnerReportPanel } from './PartnerReportPanel'
import PartnerCommissionsSection from './PartnerCommissionsSection'

export default function PartnerDashboard() {
  return (
    <div>
      <PageHeader
        title="پنل شریک تجاری"
        desc="موجودی، فروش و عودت کالاهای شما + سود-زیان تخمینی و هشدار انقضا — همیشه فقط کالاهای متصل به پروفایل شما"
      />
      <PartnerReportPanel base="/api/partners/me/reports" />
      <PartnerCommissionsSection />
    </div>
  )
}
