'use client'
// داشبورد مدیریتی — ارقام واقعی از Database
import { useApiData, Money, JDate, StatCard, Spinner, StatusBadge, Num, formatFaNumber } from './kit'
import type { SessionUserLike, ViewKeyLike } from './types'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import type { CSSProperties } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLgSkin } from '@/hooks/use-lg-skin'

/* تولتیپ شیشه‌ای سفارشی نمودار خطی — زیر پوستهٔ Liquid با لبهٔ .lg-glass کیت، در کلاسیک کارت ساده.
   Recharts پراپ‌های active/payload/label را تزریق می‌کند؛ glass فقط حالت ظاهری را انتخاب می‌کند. */
function GlassChartTooltip({
  active,
  payload,
  label,
  glass,
}: {
  active?: boolean
  label?: string
  payload?: Array<{ name?: string; dataKey?: string | number; value?: number | string; color?: string; stroke?: string; fill?: string }>
  glass?: boolean
}) {
  if (!active || !payload || payload.length === 0) return null
  const faName = (k?: string) => (k === 'sales' ? 'فروش' : k === 'collections' ? 'وصول' : k ?? '')
  return (
    <div
      dir="rtl"
      className={glass ? 'lg-glass lg-glass--soft' : 'rounded-xl border bg-card'}
      style={{ padding: glass ? '9px 15px 10px' : '10px 12px', minWidth: 172, fontFamily: 'inherit', fontSize: 13 }}
    >
      {label != null && label !== '' && (
        <div className="mb-1.5 text-[11px] font-bold" style={glass ? { color: 'var(--lg-ink-3)' } : undefined}>
          {label}
        </div>
      )}
      {payload.map((p, i) => {
        const key = typeof p.dataKey === 'string' ? p.dataKey : p.name
        const fill = p.stroke ?? p.color ?? p.fill ?? (i === 0 ? 'var(--lg-c1)' : 'var(--lg-c2)')
        return (
          <div key={p.dataKey ?? p.name ?? i} className="flex items-center gap-2 py-0.5" style={glass ? { color: 'var(--lg-ink)' } : undefined}>
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: fill, boxShadow: 'inset 0 1px 1px rgba(255,255,255,.7), 0 0 0 1.5px rgba(255,255,255,.85)' }}
            />
            <span className="font-medium">{faName(key)}:</span>
            <b>{formatFaNumber(Math.round((Number(p.value) || 0) / 10))} تومان</b>
          </div>
        )
      })}
    </div>
  )
}

// کوتاه‌سازی مبالغ محور برای خوانایی
const shortMoney = (v: number) => {
  if (v >= 1_000_000_000) return `${formatFaNumber(Math.round(v / 1_000_000_000))} میلیارد`
  if (v >= 1_000_000) return `${formatFaNumber(Math.round(v / 1_000_000))} م`
  if (v >= 1000) return `${formatFaNumber(Math.round(v / 1000))} ه`
  return formatFaNumber(v)
}

type LotAlert = DashboardData['nearExpiryLots'][number]

/** ردیف هشدار انقضا — لات منقضی/فوریتی (≤۷ روز) قرمز، نزدیک انقضا (≤۳۰ روز) نارنجی */
function ExpiryRow({ lot }: { lot: LotAlert }) {
  const expired = lot.urgency === 'EXPIRED'
  const critical = lot.urgency === 'CRITICAL'
  return (
    <TableRow>
      <TableCell className="text-sm">
        <div>{lot.product}</div>
        <div className="text-[11px] text-muted-foreground" dir="ltr">{lot.lotNo.slice(0, 18)}</div>
      </TableCell>
      <TableCell className="text-sm">{formatFaNumber(lot.remainingBase)} پایه</TableCell>
      <TableCell className="text-xs"><JDate d={lot.expiresAt} /></TableCell>
      <TableCell>
        {expired ? (
          <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">منقضی</span>
        ) : (
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${critical ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
            {formatFaNumber(lot.daysLeft)} روز
          </span>
        )}
      </TableCell>
    </TableRow>
  )
}

type DashboardData = {
  salesTodayRls: number
  salesTodayCount: number
  salesMonthRls: number
  salesMonthCount: number
  purchaseMonthRls: number
  cogsMonthRls: number
  grossProfitMonthRls: number
  receiptsTodayRls: number
  receiptsTodayCount: number
  totalDebtRls: number
  totalCreditRls: number
  activeCustomers30d: number
  statusCounts: Record<string, number>
  newOrders: number
  awaitingDispatch: number
  lowStock: Array<{ productId: string; name: string; availableBase: number; reorderPoint: number; unit: string }>
  totalAvailableBase: number
  /** تعداد کالاهای دارای موجودی — مخرج حلقهٔ «سلامت موجودی» */
  productCount: number
  nearExpiryLots: Array<{ id: string; lotNo: string; product: string; expiresAt: string; remainingBase: number; daysLeft: number; urgency: string }>
  expiredLots: Array<{ id: string; lotNo: string; product: string; expiresAt: string; remainingBase: number; daysLeft: number; urgency: string }>
  chart: Array<{ day: string; sales: number; collections: number }>
  visitorPerf: Array<{ userId: string; name: string; orders: number; totalRls: number }>
}

export default function DashboardView({ user, go }: { user: SessionUserLike; go: (v: ViewKeyLike) => void }) {
  const { data, loading, error, reload } = useApiData<DashboardData>('/api/dashboard')
  const lgOn = useLgSkin()

  if (loading) return <Spinner label="در حال محاسبه شاخص‌ها…" />
  if (error) return (
    <div className="text-center py-10">
      <p className="text-sm text-rose-600">{error}</p>
      <button onClick={reload} className="text-sm underline mt-2">تلاش مجدد</button>
    </div>
  )
  if (!data) return null

  const d = data
  const s = d.statusCounts
  // هشدار انقضا — لات‌های منقضی + ۳۰ روز آینده، مرتب بر اساس کمترین روز باقی‌مانده
  const alertLots = [...d.expiredLots, ...d.nearExpiryLots].sort((a, b) => a.daysLeft - b.daysLeft)

  /* ── حلقه‌های درصدی ۸ کارت بالای داشبورد — هر ۸ حلقه «همیشه» با عدد واقعی پر می‌شوند
     (حتی با دادهٔ صفر: ۰٪ یا ۱۰۰٪ بر اساس منطق هر شاخص) تا کارت‌ها هرگز ساده نمانند.
     همهٔ درصدها فقط از دادهٔ واقعی همین پاسخ API محاسبه می‌شوند. ── */
  const salesTotal14 = d.chart.reduce((acc, r) => acc + r.sales, 0)
  const colTotal14 = d.chart.reduce((acc, r) => acc + r.collections, 0)
  const avgDailySales = d.chart.length > 0 ? salesTotal14 / d.chart.length : 0
  const clampPct = (v: number) => Math.max(0, Math.min(100, Math.round(v)))
  // ۱) فروش امروز نسبت به میانگین روزهای اخیر — بدون میانگین: فروش امروز خودِ معیار است
  const pctTodayVsAvg = avgDailySales > 0 ? clampPct((d.salesTodayRls / avgDailySales) * 100) : (d.salesTodayRls > 0 ? 100 : 0)
  // ۲) آهنگ فروش ماه — فروش ماه تقسیم بر آهنگ موردانتظارِ ۱۴ روز اخیر برای روزهای گذشتۀ ماه
  const daysElapsed = Math.max(1, new Date().getDate())
  const monthPaceBase = avgDailySales * daysElapsed
  const pctMonthPace = monthPaceBase > 0 ? clampPct((d.salesMonthRls / monthPaceBase) * 100) : (d.salesMonthRls > 0 ? 100 : 0)
  // ۳) خرید ماه نسبت به فروش ماه
  const pctPurchaseVsSales = d.salesMonthRls > 0 ? clampPct((d.purchaseMonthRls / d.salesMonthRls) * 100) : (d.purchaseMonthRls > 0 ? 100 : 0)
  // ۴) حاشیهٔ سود ناخالص از فروش ماه — بدون فروش: ۰٪
  const pctMargin = d.salesMonthRls > 0 ? clampPct((d.grossProfitMonthRls / d.salesMonthRls) * 100) : 0
  // ۵) وصول امروز نسبت به فروش امروز — بدون فروش امروز: فقط دریافت امروز معیار است
  const pctCollectedToday = d.salesTodayRls > 0 ? clampPct((d.receiptsTodayRls / d.salesTodayRls) * 100) : (d.receiptsTodayRls > 0 ? 100 : 0)
  // ۶) نسبت بدهی مشتریان به فروش ماه (ریسک نقدینگی) — بدون فروش: بدهیِ موجود یعنی ۱۰۰٪ ریسک
  const pctDebtVsSales = d.salesMonthRls > 0 ? clampPct((d.totalDebtRls / d.salesMonthRls) * 100) : (d.totalDebtRls > 0 ? 100 : 0)
  // ۷) سهم سفارش‌های جدید (ثبت‌شده + رزرو) از کل سفارش‌های سیستم
  const totalOrders = Object.values(s).reduce((acc, n) => acc + n, 0)
  const pctNewOrders = totalOrders > 0 ? clampPct((d.newOrders / totalOrders) * 100) : 0
  // ۸) سلامت موجودی — درصد کالاهایی که موجودی‌شان بالای نقطهٔ سفارش است
  const pctStockHealth = d.productCount > 0 ? clampPct(((d.productCount - Math.min(d.lowStock.length, d.productCount)) / d.productCount) * 100) : 0
  // نمودار خطی: خط فروش با var(--lg-c1) و خط وصول با var(--lg-c2) — زیر پوستهٔ Liquid پالت مایع کیت،
  // در کلاسیک همین دو متغیر روی کانتینر به سبز/کهربایی برند بازنگاشت می‌شوند.
  const classicChartVars = { '--lg-c1': '#059669', '--lg-c2': '#d97706' } as CSSProperties

  return (
    <div className="grid gap-6">
      {/* شاخص‌های اصلی — هر ۸ کارت با حلقهٔ درصد شیشه‌ای (.lg-stat--ring کیت کارفرما) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="فروش امروز (فاکتور شده)" tone="good" value={<Money rls={d.salesTodayRls} />} hint={`${formatFaNumber(d.salesTodayCount)} فاکتور`} pct={pctTodayVsAvg} ringCap="نسبت به میانگین ۱۴ روز اخیر" />
        <StatCard label="فروش ماه جاری" tone="good" value={<Money rls={d.salesMonthRls} />} hint={`${formatFaNumber(d.salesMonthCount)} فاکتور`} pct={pctMonthPace} ringCap="آهنگ ماه در برابر روند اخیر" />
        <StatCard label="خرید ماه جاری" value={<Money rls={d.purchaseMonthRls} />} hint="از تأمین‌کنندگان" pct={pctPurchaseVsSales} ringCap="نسبت به فروش ماه" />
        <StatCard label="سود ناخالص تخمینی ماه" tone={d.grossProfitMonthRls >= 0 ? 'good' : 'bad'} value={<Money rls={d.grossProfitMonthRls} />} hint="بر مبنای بهای تمام‌شده لات‌های خروجی" pct={pctMargin} ringCap="حاشیهٔ سود از فروش ماه" />
        <StatCard label="دریافت امروز" tone="good" value={<Money rls={d.receiptsTodayRls} />} hint={`${formatFaNumber(d.receiptsTodayCount)} دریافت`} pct={pctCollectedToday} ringCap="وصول نسبت به فروش امروز" />
        <StatCard label="بدهی مشتریان (مطالبات)" tone="warn" value={<Money rls={d.totalDebtRls} />} hint={`بستانکاری: ${formatFaNumber(d.totalCreditRls / 10)} تومان`} pct={pctDebtVsSales} ringCap="نسبت بدهی به فروش ماه" />
        <StatCard label="سفارش‌های جدید" tone={d.newOrders > 0 ? 'warn' : 'default'} value={formatFaNumber(d.newOrders)} hint={`در انتظار اقدام — شامل ثبت‌شده و رزرو`} pct={pctNewOrders} ringCap="سهم از کل سفارش‌ها" />
        <StatCard label="موجودی قابل فروش" value={`${formatFaNumber(d.totalAvailableBase)} پایه`} hint={`${formatFaNumber(d.activeCustomers30d)} مشتری فعال در ۳۰ روز`} pct={pctStockHealth} ringCap="کالاهای بالای نقطهٔ سفارش" />
      </div>

      {/* وضعیت سفارش‌ها */}
      <div className="rounded-xl border bg-card p-4">
        <div className="text-sm font-bold mb-3">وضعیت سفارش‌ها</div>
        {/* چیپ‌های وضعیت — زیر پوستهٔ Liquid با بافت .lg-chip کیت (§2.2 مرجع) */}
        <div className={lgOn ? 'lg-chips' : 'flex flex-wrap gap-2'}>
          {['SUBMITTED', 'RESERVED', 'CONFIRMED', 'CREDIT_APPROVED', 'PAID', 'PICKING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED'].map(k => (
            <div key={k} className={lgOn ? 'lg-chip' : 'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 bg-stone-50'}>
              <StatusBadge status={k} />
              <span className={lgOn ? 'lg-chip__count' : 'text-sm font-bold'}>{formatFaNumber(s[k] ?? 0)}</span>
            </div>
          ))}
        </div>
        {user.permissions.includes('orders.view') && (
          <button onClick={() => go('orders')} className="text-xs text-emerald-700 hover:underline mt-3">رفتن به سفارش‌ها ←</button>
        )}
      </div>

      {/* نمودار خطی/مساحتی — روند فروش و وصول مطالبات ۱۴ روز اخیر — کانتینر شیشه‌ای .lg-glass.lg-panel */}
      <div
        className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card p-4'}
        style={lgOn ? undefined : classicChartVars}
        dir="ltr"
      >
        <div className="text-sm font-bold mb-3" dir="rtl">روند فروش و وصول مطالبات — ۱۴ روز اخیر</div>
        {salesTotal14 === 0 && colTotal14 === 0 ? (
          // حالت خالی — حلقهٔ شیشه‌ای با پیام «داده‌ای برای نمایش وجود ندارد»
          lgOn ? (
            <div className="flex flex-col items-center gap-3 py-6" dir="rtl">
              <div className="lg-donut-empty" aria-hidden>
                <span className="lg-donut-empty__ring" />
                <span className="lg-donut-empty__label">
                  <b>بدون داده</b>
                  <span>۱۴ روز اخیر</span>
                </span>
              </div>
              <p className="text-sm font-medium text-muted-foreground text-center leading-6">
                داده‌ای برای نمایش وجود ندارد
                <br />
                <span className="text-xs font-normal opacity-80">
                  در ۱۴ روز اخیر فروش یا وصولی ثبت نشده — با ثبت اولین سفارش، روند فروش و وصول اینجا زنده می‌شود
                </span>
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-8">داده‌ای برای نمایش وجود ندارد</p>
          )
        ) : (
          <>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={d.chart} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
                <defs>
                  <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--lg-c1)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--lg-c1)" stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--lg-c2)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--lg-c2)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={lgOn ? 'var(--lg-line)' : '#e7e5e4'} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: lgOn ? 'var(--lg-ink-2)' : '#78716c' }} reversed />
                <YAxis tick={{ fontSize: 10, fill: lgOn ? 'var(--lg-ink-2)' : '#78716c' }} tickFormatter={shortMoney} orientation="right" width={70} />
                <Tooltip
                  content={<GlassChartTooltip glass={lgOn} />}
                  cursor={lgOn ? { stroke: 'var(--lg-c1)', strokeDasharray: '4 4', strokeOpacity: 0.55 } : undefined}
                />
                <Legend formatter={(v: string) => (v === 'sales' ? 'فروش' : 'وصول')} />
                <Area type="monotone" dataKey="sales" stroke="var(--lg-c1)" fill="url(#gSales)" strokeWidth={2.5} />
                <Area type="monotone" dataKey="collections" stroke="var(--lg-c2)" fill="url(#gCol)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
            {colTotal14 > 0 && salesTotal14 > 0 && (
              <p className="text-xs text-muted-foreground text-center mt-1" dir="rtl">
                نسبت وصول به فروش دوره: <b>{formatFaNumber(clampPct((colTotal14 / salesTotal14) * 100))}٪</b>
              </p>
            )}
          </>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* کالاهای زیر نقطهٔ سفارش — فاز انبارداری پیشرفته: پنل شیشه‌ای lg-panel + جدول بافت lg-table */}
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card overflow-hidden'}>
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span className="text-sm font-bold">کالاهای زیر نقطه سفارش</span>
            <span className="text-xs text-muted-foreground">({formatFaNumber(d.lowStock.length)} مورد)</span>
          </div>
          {d.lowStock.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">موجودی همه کالاها بالای نقطه سفارش است</p>
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <Table>
                <TableHeader><TableRow><TableHead>کالا</TableHead><TableHead>قابل فروش</TableHead><TableHead>نقطه سفارش</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.lowStock.slice(0, 8).map(l => (
                    <TableRow key={l.productId}>
                      <TableCell className="text-sm">{l.name}</TableCell>
                      <TableCell><span className="text-rose-600 font-bold">{formatFaNumber(l.availableBase)}</span> {l.unit}</TableCell>
                      <TableCell className="text-sm">{formatFaNumber(l.reorderPoint)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {d.lowStock.length > 8 && (
            <p className="text-[11px] text-muted-foreground mt-2">و {formatFaNumber(d.lowStock.length - 8)} مورد دیگر…</p>
          )}
        </div>

        {/* کالاهای نزدیک انقضا — افق ۳۰ روز (WARNING) با شدت CRITICAL ۷ روز؛ لات منقضی قرمز */}
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card overflow-hidden'}>
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="h-4 w-4 text-orange-500" />
            <span className="text-sm font-bold">کالاهای نزدیک انقضا</span>
            <span className="text-xs text-muted-foreground">(۳۰ روز آینده — {formatFaNumber(alertLots.length)} بچ)</span>
          </div>
          {alertLots.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">بچی در بازه هشدار انقضا نیست</p>
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <Table>
                <TableHeader><TableRow><TableHead>کالا / بچ</TableHead><TableHead>موجودی</TableHead><TableHead>انقضا</TableHead><TableHead>روز مانده</TableHead></TableRow></TableHeader>
                <TableBody>
                  {alertLots.slice(0, 8).map(l => <ExpiryRow key={l.id} lot={l} />)}
                </TableBody>
              </Table>
            </div>
          )}
          {alertLots.length > 8 && (
            <p className="text-[11px] text-muted-foreground mt-2">و {formatFaNumber(alertLots.length - 8)} بچ دیگر…</p>
          )}
        </div>
      </div>

      {/* عملکرد ویزیتورها */}
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b text-sm font-bold">عملکرد ویزیتورها — ماه جاری (سفارش‌های ثبت‌شده)</div>
        {d.visitorPerf.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">سفارشی از ویزیتورها ثبت نشده است</p>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>ویزیتور</TableHead><TableHead>تعداد سفارش</TableHead><TableHead>مبلغ</TableHead></TableRow></TableHeader>
            <TableBody>
              {d.visitorPerf.map(v => (
                <TableRow key={v.userId}>
                  <TableCell className="text-sm">{v.name}</TableCell>
                  <TableCell><Num n={v.orders} /></TableCell>
                  <TableCell><Money rls={v.totalRls} className="font-bold" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}
