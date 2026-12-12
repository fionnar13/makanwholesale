// پیش‌نمایش داشبورد «Makan × Tunely» — فقط نمایشی (فاز ۴)
// هدف: تأیید بصری زبان طراحی پیش از اعمال به داشبورد اصلی (app/dashboard را ندارد؛ اپ تک‌صفحه‌ای است)
// هیچ فراخوانی API وجود ندارد — همهٔ اعداد نمونهٔ ثابت‌اند و هیچ محتوایی از داشبورد موزیک کپی نشده است.
// نگاشت معنایی: سفارش‌ها/مشتریان/محصولات/گزارش‌ها به‌جای موزیک/علاقه‌مندی/پلی‌لیست/پادکست
import type { Metadata } from "next"
import {
  Activity,
  BarChart3,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  Package,
  Search,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react"
import { Badge } from "@/components/mk/Badge"
import { IconButton } from "@/components/mk/IconButton"

export const metadata: Metadata = {
  title: "پیش‌نمایش داشبورد | بنکداری هوشمند",
}

const NAV = [
  { label: "داشبورد", icon: LayoutDashboard, active: true },
  { label: "سفارش‌ها", icon: ClipboardList },
  { label: "مشتریان", icon: Users },
  { label: "محصولات", icon: Package },
  { label: "گزارش‌ها", icon: BarChart3 },
  { label: "فعالیت‌ها", icon: Activity },
  { label: "تنظیمات", icon: Settings },
]

const STATS = [
  { label: "فروش امروز", value: "۴۲۸٬۰۰۰٬۰۰۰", unit: "تومان", hint: "۱۲٪ نسبت به دیروز", grad: "bg-[linear-gradient(160deg,rgba(159,209,201,0.8),rgba(111,176,174,0.8))]", icon: TrendingUp, iconColor: "text-brand-700" },
  { label: "سفارش‌های در جریان", value: "۲۳", unit: "سفارش", hint: "۵ سفارش در انتظار تأیید", grad: "bg-[linear-gradient(160deg,rgba(215,224,232,0.7),rgba(182,196,209,0.7))]", icon: ClipboardList, iconColor: "text-[#6a7f94]" },
  { label: "مشتریان فعال", value: "۱۷۲", unit: "مشتری", hint: "۸ مشتری جدید این هفته", grad: "bg-[linear-gradient(160deg,rgba(238,246,251,0.9),rgba(200,222,236,1))]", icon: Users, iconColor: "text-[#4f6f8c]" },
  { label: "پورسانت ماه", value: "۸۴٬۵۰۰٬۰۰۰", unit: "تومان", hint: "۶ ویزیتور فعال", grad: "bg-[linear-gradient(160deg,rgba(168,166,211,0.85),rgba(132,129,184,0.85))]", icon: Wallet, iconColor: "text-[#6b5fb0]" },
]

const WEEK = [
  { day: "شنبه", v: 62 },
  { day: "یکشنبه", v: 78 },
  { day: "دوشنبه", v: 45 },
  { day: "سه‌شنبه", v: 88 },
  { day: "چهارشنبه", v: 71 },
  { day: "پنجشنبه", v: 94 },
  { day: "جمعه", v: 36 },
]

function BarChart() {
  const H = 150
  return (
    <svg viewBox={`0 0 280 ${H + 22}`} className="h-44 w-full" role="img" aria-label="نمودار فروش هفته — دادهٔ نمونه">
      <defs>
        <linearGradient id="mk-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#56a3aa" />
          <stop offset="100%" stopColor="#2f6f77" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map(g => (
        <line key={g} x1="0" x2="280" y1={8 + (g * (H - 8)) / 2} y2={8 + (g * (H - 8)) / 2} stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
      ))}
      {WEEK.map((d, i) => {
        const bw = 24
        const gap = (280 - WEEK.length * bw) / (WEEK.length + 1)
        const x = gap + i * (bw + gap)
        const h = (d.v / 100) * (H - 14)
        return (
          <g key={d.day}>
            <rect x={x} y={H - h} width={bw} height={h} rx="6" fill="url(#mk-bar)" />
            <text x={x + bw / 2} y={H + 14} textAnchor="middle" fontSize="9" fill="#41505f">{d.day}</text>
          </g>
        )
      })}
    </svg>
  )
}

export default function DashboardPreviewPage() {
  return (
    <div className="w-full max-w-6xl rounded-[36px] glass p-4 text-ink-900 md:p-5">
      {/* نشانِ نمایشی بودن — این صفحه هیچ دادهٔ واقعی نمی‌خواند */}
      <div className="mb-3 flex items-center justify-between px-1">
        <Badge variant="brand">پیش‌نمایش نمایشی — بدون فراخوانی API</Badge>
        <span className="text-[11px] text-ink-700">زبان طراحی «Makan × Tunely» — فاز ۴</span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[250px_1fr]">
        {/* سایدبار سرمه‌ای — معادل .side با شعاع ۳۰px */}
        <aside className="glass-dark flex flex-col gap-1.5 rounded-[30px] p-4 text-white">
          <div className="mb-4 flex items-center gap-3 px-2 pt-2">
            <span className="grid size-11 place-items-center rounded-full bg-gradient-to-b from-[#d9e4ee] to-[#9fb3c6] text-base font-black text-navy-800 shadow-[0_0_0_4px_rgba(255,255,255,0.12),0_10px_20px_-8px_rgba(0,0,0,0.6)]">
              م
            </span>
            <div>
              <p className="text-sm font-medium">سلام، مدیر</p>
              <p className="text-[11px] text-white/70">پنل مدیریت بنکداری</p>
            </div>
          </div>
          <nav className="grid gap-1" aria-label="ناوبری پیش‌نمایش">
            {NAV.map(item => (
              <span
                key={item.label}
                aria-current={item.active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-[13px] ${
                  item.active
                    ? "bg-gradient-to-b from-[#e9f0f5] to-[#c7d5e0] font-semibold text-navy-800 shadow-[0_8px_18px_-8px_rgba(0,0,0,0.55)] ring-1 ring-white/70"
                    : "text-[#cbd6e1] hover:bg-white/10 hover:text-white"
                }`}
              >
                <item.icon className={`size-5 ${item.active ? "text-brand-700" : ""}`} aria-hidden />
                {item.label}
              </span>
            ))}
          </nav>
          {/* معادل Go Premium — ارتقا به پلن حرفه‌ای */}
          <div className="mt-auto rounded-[22px] bg-gradient-to-b from-[#26384b] to-[#1f2f40] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.07),inset_0_0_0_1px_rgba(255,255,255,0.05)]">
            <p className="text-sm font-medium text-white">ارتقا به پلن حرفه‌ای</p>
            <p className="mt-1 text-[11px] leading-5 text-[#a9b7c5]">گزارش‌های پیشرفته، کاربران نامحدود و پشتیبانی ویژه</p>
            <span className="pill mt-3 text-[12px]">مشاهده پلن‌ها</span>
          </div>
        </aside>

        {/* ستون اصلی */}
        <div className="grid content-start gap-5">
          {/* نوار بالا: عنوان + جستجوی سریع + اعلان‌ها */}
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="me-auto text-2xl font-bold text-white [text-shadow:0_1px_0_rgba(255,255,255,0.4),0_3px_8px_rgba(40,55,70,0.35)] md:text-3xl">
              داشبورد
            </h1>
            <div className="flex h-11 min-w-56 items-center gap-2.5 rounded-full bg-gradient-to-b from-white/85 to-white/60 px-4 shadow-[inset_0_2px_4px_rgba(40,60,80,0.18),0_1px_0_rgba(255,255,255,0.6)]">
              <Search className="size-4 text-ink-700" aria-hidden />
              <span className="text-xs text-ink-700">جستجوی سریع در سفارش‌ها و مشتریان…</span>
            </div>
            <IconButton variant="light" badgeCount={3} aria-label="اعلان‌ها">
              <ClipboardList className="size-5" aria-hidden />
            </IconButton>
            <IconButton variant="brand" aria-label="حساب کاربری">
              <span className="text-sm font-bold">م</span>
            </IconButton>
          </div>

          {/* بنر «سفارش در جریان» — معادل Now Playing، بدون تصویر موزیک */}
          <div className="glass flex items-center gap-4 rounded-3xl bg-gradient-to-l from-[rgba(74,94,116,0.72)] to-[rgba(98,120,142,0.55)] p-4 md:p-5">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-b from-[#56a3aa] to-brand-700 text-white shadow-[0_10px_18px_-8px_rgba(30,90,95,0.8)]">
              <Boxes className="size-6" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">سفارش در جریان — کد MK-۱۴۰۵-۰۹۱۸</p>
              <p className="mt-0.5 text-xs text-white/80">فروشگاه اصغرزاده · ۱۲ قلم کالا · در حال جمع‌آوری انبار</p>
            </div>
            <span className="pill text-xs">پیگیری سفارش</span>
          </div>

          {/* چهار کارت آمار با گرادیانت‌های کیت */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {STATS.map(s => (
              <div key={s.label} className={`${s.grad} rounded-3xl p-5 transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none hover:-translate-y-1`}>
                <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-gradient-to-b from-white/75 to-white/35 shadow-[0_8px_14px_-8px_rgba(0,0,0,0.4)] ring-1 ring-white/60">
                  <s.icon className={`size-6 ${s.iconColor}`} aria-hidden />
                </span>
                <p className="text-sm font-semibold text-ink-900">{s.label}</p>
                <p className="mt-1.5 text-2xl font-bold tracking-tight text-ink-900">
                  {s.value} <span className="text-xs font-normal text-ink-900">{s.unit}</span>
                </p>
                <p className="mt-2 text-[11px] text-ink-900">{s.hint}</p>
              </div>
            ))}
          </div>

          {/* پنل نمودار SVG ساده */}
          <div className="glass grid gap-3 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink-900">فروش هفته جاری</h2>
              <Badge variant="soft">دادهٔ نمونه</Badge>
            </div>
            <BarChart />
          </div>
        </div>
      </div>
    </div>
  )
}
