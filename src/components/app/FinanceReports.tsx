'use client'
// گزارش‌های مالی و تحلیلی — فاز ۲ پرامپت کارفرما — بخش «مالی و تحلیل»
// سه نما:
//   ۱) PnlView — سود و زیان: درآمد − COGS − هزینه‌ها = سود خالص + نمودار Liquid Glass (var(--lg-c1))
//   ۲) AgingView — سنین بدهی: فاکتورهای پرداخت‌نشده بر حسب روزهای گذشته از سررسید (قرمز بالای ۹۰ روز)
//   ۳) PartnerLedgerView — تسویه شرکا: پورسانت محاسبه‌شده/واریزشده/مانده + سهم سهام‌داران
import { useState } from 'react'
import { useApiData, DataTable, Money, JDate, PageHeader, StatCard, formatFaNumber, Spinner, EmptyState } from './kit'
import { Bar, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import type { CSSProperties } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Handshake, RefreshCw, TriangleAlert } from 'lucide-react'
import { useLgSkin } from '@/hooks/use-lg-skin'

// ─── ابزار مشترک ───

const shortMoney = (v: number) => {
  if (v >= 1_000_000_000) return `${formatFaNumber(Math.round(v / 1_000_000_000))} میلیارد`
  if (v >= 1_000_000) return `${formatFaNumber(Math.round(v / 1_000_000))} م`
  if (v >= 1000) return `${formatFaNumber(Math.round(v / 1000))} ه`
  return formatFaNumber(v)
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** فیلتر بازهٔ زمانی — پیش‌فرض: اول ماه جاری تا امروز (قرارداد همهٔ گزارش‌های مالی) */
function DateRangeFilter({ from, to, onChange }: {
  from: string
  to: string
  onChange: (patch: { from?: string; to?: string }) => void
}) {
  const monthStart = isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <Input type="date" className="w-40" value={from} onChange={e => onChange({ from: e.target.value })} aria-label="از تاریخ" />
      <span className="text-xs text-muted-foreground">تا</span>
      <Input type="date" className="w-40" value={to} onChange={e => onChange({ to: e.target.value })} aria-label="تا تاریخ" />
      <Button variant="outline" size="sm" onClick={() => onChange({ from: monthStart, to: isoDay(new Date()) })}>این ماه</Button>
      <Button variant="outline" size="sm" onClick={() => {
        const d = new Date()
        d.setMonth(d.getMonth() - 3)
        onChange({ from: isoDay(d), to: isoDay(new Date()) })
      }}>۳ ماه اخیر</Button>
      <Button variant="outline" size="sm" onClick={() => {
        const d = new Date()
        d.setFullYear(d.getFullYear() - 1)
        onChange({ from: isoDay(d), to: isoDay(new Date()) })
      }}>یک سال اخیر</Button>
    </div>
  )
}

/* تولتیپ شیشه‌ای نمودار P&L — همان الگوی داشبورد (کیت Liquid Glass) */
function PnlTooltip({ active, payload, label, glass }: {
  active?: boolean
  label?: string
  payload?: Array<{ dataKey?: string | number; value?: number | string }>
  glass?: boolean
}) {
  if (!active || !payload || payload.length === 0) return null
  const faName = (k?: string) =>
    k === 'revenueRls' ? 'درآمد' : k === 'cogsRls' ? 'بهای تمام‌شده' : k === 'expensesRls' ? 'هزینه‌ها' : k === 'profitRls' ? 'سود خالص' : k ?? ''
  return (
    <div
      dir="rtl"
      className={glass ? 'lg-glass lg-glass--soft' : 'rounded-xl border bg-card'}
      style={{ padding: glass ? '9px 15px 10px' : '10px 12px', minWidth: 190, fontFamily: 'inherit', fontSize: 13 }}
    >
      {label != null && label !== '' && (
        <div className="mb-1.5 text-[11px] font-bold" style={glass ? { color: 'var(--lg-ink-3)' } : undefined}>{label}</div>
      )}
      {payload.map((p, i) => (
        <div key={p.dataKey ?? i} className="flex items-center gap-2 py-0.5" style={glass ? { color: 'var(--lg-ink)' } : undefined}>
          <span className="font-medium">{faName(typeof p.dataKey === 'string' ? p.dataKey : undefined)}:</span>
          <b>{formatFaNumber(Math.round((Number(p.value) || 0) / 10))} تومان</b>
        </div>
      ))}
    </div>
  )
}

// ═════════════════════ ۱) سود و زیان ═════════════════════

type PnlSeriesPoint = { key: string; label: string; revenueRls: number; cogsRls: number; expensesRls: number; profitRls: number }
type PnlReport = {
  from: string; to: string; granularity: 'day' | 'month'
  totals: {
    revenueRls: number; cogsRls: number; expensesRls: number
    grossProfitRls: number; netProfitRls: number
    grossMarginPct: number | null; netMarginPct: number | null
  }
  invoiceCount: number
  expensesByCategory: Array<{ label: string; amountRls: number }>
  series: PnlSeriesPoint[]
  cogsUnavailableQtyBase: number
}

export function PnlView() {
  const lgOn = useLgSkin()
  const [from, setFrom] = useState(isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [to, setTo] = useState(isoDay(new Date()))
  const { data, loading, error } = useApiData<PnlReport>(`/api/finance/pnl?from=${from}&to=${to}`)

  return (
    <div>
      <PageHeader
        title="گزارش سود و زیان"
        desc="درآمد فروش − بهای تمام‌شدهٔ کالای فروش‌رفته − هزینه‌های عملیاتی = سود خالص — منبع: فاکتورها، لات‌های انبار و سندهای هزینه"
      />
      <DateRangeFilter from={from} to={to} onChange={p => { if (p.from !== undefined) setFrom(p.from); if (p.to !== undefined) setTo(p.to) }} />
      {loading && <Spinner label="در حال محاسبهٔ سود و زیان…" />}
      {error && <p className="text-sm text-rose-600 py-6 text-center">{error}</p>}
      {data && <PnlBody data={data} lgOn={lgOn} />}
    </div>
  )
}

function PnlBody({ data, lgOn }: { data: PnlReport; lgOn: boolean }) {
  const t = data.totals
  const hasAny = t.revenueRls !== 0 || t.cogsRls !== 0 || t.expensesRls !== 0
  const chartVars = { '--lg-c1': '#059669', '--lg-c2': '#d97706', '--lg-line': '#e7e5e4', '--lg-ink-2': '#78716c' } as CSSProperties
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="درآمد فروش دوره" tone="good" value={<Money rls={t.revenueRls} />} hint={`${formatFaNumber(data.invoiceCount)} فاکتور صادرشده`} />
        <StatCard label="بهای تمام‌شدهٔ فروش‌رفته (COGS)" tone="warn" value={<Money rls={t.cogsRls} />} hint="خروج واقعی انبار × بهای لات" />
        <StatCard label="هزینه‌های عملیاتی" tone="warn" value={<Money rls={t.expensesRls} />} hint="سندهای هزینهٔ دوره" />
        <StatCard
          label="سود خالص"
          tone={t.netProfitRls >= 0 ? 'good' : 'bad'}
          value={<Money rls={t.netProfitRls} />}
          hint={t.netMarginPct != null ? `حاشیهٔ خالص: ${formatFaNumber(t.netMarginPct)}٪` : 'بدون درآمد برای محاسبهٔ حاشیه'}
        />
      </div>

      {!hasAny ? (
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card'}>
          <EmptyState text="در این بازه درآمد، بهای تمام‌شده یا هزینه‌ای ثبت نشده است" />
        </div>
      ) : (
        <div
          className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card p-4'}
          style={lgOn ? undefined : chartVars}
          dir="ltr"
        >
          <div className="text-sm font-bold mb-3" dir="rtl">
            روند {data.granularity === 'day' ? 'روزانه' : 'ماهانه'} — درآمد، بهای تمام‌شده، هزینه و سود خالص
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={data.series} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={lgOn ? 'var(--lg-line)' : '#e7e5e4'} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: lgOn ? 'var(--lg-ink-2)' : '#78716c' }} reversed />
              <YAxis tick={{ fontSize: 10, fill: lgOn ? 'var(--lg-ink-2)' : '#78716c' }} tickFormatter={shortMoney} orientation="right" width={70} />
              <Tooltip content={<PnlTooltip glass={lgOn} />} cursor={lgOn ? { fill: 'rgba(165,172,218,.12)' } : undefined} />
              <Legend
                formatter={(v: string) =>
                  v === 'revenueRls' ? 'درآمد' : v === 'cogsRls' ? 'بهای تمام‌شده' : v === 'expensesRls' ? 'هزینه‌ها' : 'سود خالص'}
              />
              <Bar dataKey="revenueRls" fill={lgOn ? 'var(--lg-c1)' : '#059669'} radius={[4, 4, 0, 0]} maxBarSize={38} />
              <Bar dataKey="cogsRls" fill={lgOn ? 'rgba(165,172,218,.75)' : '#a8a29e'} radius={[4, 4, 0, 0]} maxBarSize={38} />
              <Bar dataKey="expensesRls" fill={lgOn ? 'rgba(244,162,86,.85)' : '#f59e0b'} radius={[4, 4, 0, 0]} maxBarSize={38} />
              <Line type="monotone" dataKey="profitRls" stroke={lgOn ? 'var(--lg-c2)' : '#d97706'} strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        {/* تفکیک هزینه‌ها */}
        <DataTable
          columns={[
            { key: 'cat', header: 'دستهٔ هزینه', cell: (r: PnlReport['expensesByCategory'][0]) => <span className="text-sm">{r.label}</span> },
            { key: 'amount', header: 'مبلغ دوره', cell: (r: PnlReport['expensesByCategory'][0]) => <Money rls={r.amountRls} className="text-sm font-bold" /> },
          ]}
          rows={data.expensesByCategory}
          rowKey={r => r.label}
          empty="هزینه‌ای ثبت نشده است"
        />

        {/* حاشیه‌ها + شفافیت COGS */}
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card p-4'}>
          <div className="text-sm font-bold mb-3">شاخص‌های حاشیه</div>
          <div className="grid gap-2 text-sm">
            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="text-muted-foreground">حاشیهٔ سود ناخالص</span>
              <b>{t.grossMarginPct != null ? `${formatFaNumber(t.grossMarginPct)}٪` : '—'}</b>
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="text-muted-foreground">حاشیهٔ سود خالص</span>
              <b>{t.netMarginPct != null ? `${formatFaNumber(t.netMarginPct)}٪` : '—'}</b>
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="text-muted-foreground">سود ناخالص</span>
              <Money rls={t.grossProfitRls} className="font-bold" />
            </div>
            {data.cogsUnavailableQtyBase > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <TriangleAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  بهای تمام‌شدهٔ {formatFaNumber(data.cogsUnavailableQtyBase)} واحد پایه بدون لات هزینه‌دار ثبت شده —
                  سود واقعی اندکی بیش از عدد نمایش‌داده‌شده است.
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ═════════════════════ ۲) سنین بدهی ═════════════════════

type AgingBucketKey = 'NOT_DUE' | 'B0_30' | 'B31_60' | 'B61_90' | 'B90P'
type AgingCustomerRow = {
  customerId: string; code: string; shopName: string; creditDays: number
  invoiceCount: number; totalRls: number
  buckets: Record<AgingBucketKey, number>
  oldestIssuedAt: string | null
  maxDaysPastDue: number
}
type AgingReport = {
  asOf: string
  rows: AgingCustomerRow[]
  totals: Record<AgingBucketKey, number>
  totalOutstandingRls: number
}

const AGING_LABELS: Record<AgingBucketKey, string> = {
  NOT_DUE: 'سررسید نشده',
  B0_30: '۰ تا ۳۰ روز',
  B31_60: '۳۱ تا ۶۰ روز',
  B61_90: '۶۱ تا ۹۰ روز',
  B90P: 'بیش از ۹۰ روز',
}

export function AgingView() {
  const [refresh, setRefresh] = useState(0)
  const { data, loading, error } = useApiData<AgingReport>(refresh >= 0 ? '/api/finance/aging' : null)

  return (
    <div>
      <PageHeader
        title="گزارش سنین بدهی"
        desc="فاکتورهای پرداخت‌نشده به تفکیک روزهای گذشته از سررسید — سررسید = تاریخ صدور + مهلت اعتبار هر مشتری"
        actions={<Button variant="outline" size="sm" onClick={() => setRefresh(r => r + 1)}><RefreshCw className="h-4 w-4 ml-1" /> به‌روزرسانی</Button>}
      />
      {loading && <Spinner label="در حال محاسبهٔ سنین بدهی…" />}
      {error && <p className="text-sm text-rose-600 py-6 text-center">{error}</p>}
      {data && <AgingBody data={data} />}
    </div>
  )
}

function AgingBody({ data }: { data: AgingReport }) {
  const t = data.totals
  const overdue = t.B0_30 + t.B31_60 + t.B61_90 + t.B90P
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="کل مطالبات جاری" tone="warn" value={<Money rls={data.totalOutstandingRls} />} hint={`${formatFaNumber(data.rows.length)} مشتری بدهکار`} />
        <StatCard label="سررسید گذشته (مجموع)" tone={overdue > 0 ? 'bad' : 'good'} value={<Money rls={overdue} />} hint="جمع سطل‌های سررسیدشده" />
        <StatCard label="۰ تا ۳۰ روز گذشته" tone={t.B0_30 > 0 ? 'warn' : 'default'} value={<Money rls={t.B0_30} />} />
        <StatCard label="بیش از ۹۰ روز" tone={t.B90P > 0 ? 'bad' : 'good'} value={<Money rls={t.B90P} />} hint="نیازمند اقدام فوری وصول" />
      </div>

      {data.rows.length === 0 ? (
        <EmptyState text="فاکتور پرداخت‌نشده‌ای وجود ندارد" />
      ) : (
        <DataTable
          columns={[
            {
              key: 'customer', header: 'مشتری',
              cell: (r: AgingCustomerRow) => (
                <div className={r.maxDaysPastDue > 90 ? 'text-rose-600' : undefined}>
                  <span className="text-sm font-medium">{r.shopName}</span>
                  <span className="text-[11px] text-muted-foreground mr-1.5" dir="ltr">({r.code})</span>
                  {r.maxDaysPastDue > 90 && (
                    <Badge className="border-transparent bg-rose-600 text-white mr-1.5 text-[10px]">بحرانی</Badge>
                  )}
                </div>
              ),
            },
            { key: 'count', header: 'فاکتور', cell: (r: AgingCustomerRow) => <span className="text-xs">{formatFaNumber(r.invoiceCount)}</span> },
            { key: 'total', header: 'مانده کل', cell: (r: AgingCustomerRow) => <Money rls={r.totalRls} className="text-sm font-bold" /> },
            { key: 'notdue', header: AGING_LABELS.NOT_DUE, cell: (r: AgingCustomerRow) => <Money rls={r.buckets.NOT_DUE} className="text-xs text-emerald-700" /> },
            { key: 'b1', header: AGING_LABELS.B0_30, cell: (r: AgingCustomerRow) => <Money rls={r.buckets.B0_30} className="text-xs" /> },
            { key: 'b2', header: AGING_LABELS.B31_60, cell: (r: AgingCustomerRow) => <Money rls={r.buckets.B31_60} className="text-xs text-amber-700" /> },
            { key: 'b3', header: AGING_LABELS.B61_90, cell: (r: AgingCustomerRow) => <Money rls={r.buckets.B61_90} className="text-xs text-orange-700" /> },
            { key: 'b4', header: AGING_LABELS.B90P, cell: (r: AgingCustomerRow) => <Money rls={r.buckets.B90P} className={`text-xs font-bold ${r.buckets.B90P > 0 ? 'text-rose-600' : ''}`} /> },
            { key: 'oldest', header: 'قدیمی‌ترین فاکتور', cell: (r: AgingCustomerRow) => <span className="text-xs"><JDate d={r.oldestIssuedAt} /></span> },
            { key: 'credit', header: 'مهلت', cell: (r: AgingCustomerRow) => <span className="text-xs">{formatFaNumber(r.creditDays)} روز</span> },
          ]}
          rows={data.rows}
          rowKey={r => r.customerId}
          empty="فاکتور پرداخت‌نشده‌ای وجود ندارد"
        />
      )}
    </div>
  )
}

// ═════════════════════ ۳) تسویه شرکا ═════════════════════

type PartnerLedgerRow = {
  partnerId: string | null
  partnerName: string | null
  salesRls: number
  commissionRls: number
  paidRls: number
  payableRls: number
  count: number
  visitors: Array<{ partnerId: string | null; visitorId: string; visitorName: string; baseAmountRls: number; commissionRls: number; paidRls: number; payableRls: number; count: number }>
  shareholders: Array<{ userId: string; userName: string; percent: number; salesShareRls: number; profitShareRls: number }>
  shareSalesAllocatedRls: number
  shareProfitAllocatedRls: number
  shareUnallocated: { percent: number; salesRls: number; profitRls: number }
}
type PartnerLedgerReport = {
  from: string; to: string
  rows: PartnerLedgerRow[]
  totals: { salesRls: number; commissionRls: number; paidRls: number; payableRls: number }
}

export function PartnerLedgerView() {
  const lgOn = useLgSkin()
  const [from, setFrom] = useState(isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [to, setTo] = useState(isoDay(new Date()))
  const { data, loading, error } = useApiData<PartnerLedgerReport>(`/api/finance/partner-ledger?from=${from}&to=${to}`)

  return (
    <div>
      <PageHeader
        title="تسویه شرکا"
        desc="پورسانت محاسبه‌شده، واریزشده و ماندهٔ قابل پرداخت هر شریک تجاری در بازهٔ انتخابی — به‌همراه سهم سهام‌داران از فروش و سود دوره"
      />
      <DateRangeFilter from={from} to={to} onChange={p => { if (p.from !== undefined) setFrom(p.from); if (p.to !== undefined) setTo(p.to) }} />
      {loading && <Spinner label="در حال محاسبهٔ تسویه شرکا…" />}
      {error && <p className="text-sm text-rose-600 py-6 text-center">{error}</p>}
      {data && <PartnerLedgerBody data={data} lgOn={lgOn} />}
    </div>
  )
}

function PartnerLedgerBody({ data, lgOn }: { data: PartnerLedgerReport; lgOn: boolean }) {
  const t = data.totals
  if (data.rows.length === 0) {
    return (
      <div className="grid gap-4">
        <LedgerTotals t={t} />
        <EmptyState text="در این بازه پورسانت یا سهامی برای شرکا محاسبه نشده است" />
      </div>
    )
  }
  return (
    <div className="grid gap-4">
      <LedgerTotals t={t} />

      <DataTable
        columns={[
          {
            key: 'partner', header: 'شریک تجاری',
            cell: (r: PartnerLedgerRow) => (
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Handshake className="h-3.5 w-3.5 text-teal-500" />
                {r.partnerName ?? 'کالاهای بی‌شریک'}
              </span>
            ),
          },
          { key: 'sales', header: 'مجموع فروش', cell: (r: PartnerLedgerRow) => <Money rls={r.salesRls} className="text-sm" /> },
          { key: 'commission', header: 'پورسانت محاسبه‌شده', cell: (r: PartnerLedgerRow) => <Money rls={r.commissionRls} className="text-sm font-bold" /> },
          { key: 'paid', header: 'پورسانت واریز شده', cell: (r: PartnerLedgerRow) => <Money rls={r.paidRls} className="text-sm text-emerald-700" /> },
          { key: 'payable', header: 'مانده قابل پرداخت', cell: (r: PartnerLedgerRow) => <Money rls={r.payableRls} className={`text-sm font-black ${r.payableRls > 0 ? 'text-amber-700' : 'text-emerald-700'}`} /> },
          { key: 'count', header: 'سند پورسانت', cell: (r: PartnerLedgerRow) => <span className="text-xs">{formatFaNumber(r.count)}</span> },
        ]}
        rows={data.rows}
        rowKey={r => r.partnerId ?? '_none'}
        empty="در این بازه پورسانتی محاسبه نشده است"
      />

      {/* تفکیک سهام‌داران — فقط شرکای دارای سهام */}
      {data.rows.some(r => r.shareholders.length > 0) && (
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card p-4'}>
          <div className="text-sm font-bold mb-3">سهم سهام‌داران از فروش و سود دوره</div>
          <div className="grid lg:grid-cols-2 gap-3">
            {data.rows.filter(r => r.shareholders.length > 0).map(r => (
              <div key={r.partnerId ?? '_none'} className="rounded-xl border overflow-hidden">
                <div className="px-3 py-2 text-xs font-bold border-b bg-stone-50 flex items-center justify-between">
                  <span>{r.partnerName}</span>
                  <span className="text-[10px] text-muted-foreground font-normal">
                    سهم صاحب کار: {formatFaNumber(Math.round(r.shareUnallocated.percent))}٪ — <Money rls={r.shareUnallocated.profitRls} />
                  </span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>سهام‌دار</TableHead>
                      <TableHead>درصد</TableHead>
                      <TableHead>سهم از فروش</TableHead>
                      <TableHead>سهم از سود</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {r.shareholders.map(s => (
                      <TableRow key={s.userId}>
                        <TableCell className="text-xs font-medium">{s.userName}</TableCell>
                        <TableCell className="text-xs">{formatFaNumber(Math.round(s.percent))}٪</TableCell>
                        <TableCell className="text-xs"><Money rls={s.salesShareRls} /></TableCell>
                        <TableCell className="text-xs font-bold"><Money rls={s.profitShareRls} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* تفکیک ویزیتورهای هر شریک — پورسانت‌های پرداختی/مانده */}
      {data.rows.some(r => r.visitors.length > 0) && (
        <div className={lgOn ? 'lg-glass lg-glass--soft lg-panel' : 'rounded-xl border bg-card p-4'}>
          <div className="text-sm font-bold mb-3">پورسانت به تفکیک گیرنده (ویزیتور/نقش)</div>
          <DataTable
            columns={[
              { key: 'partner', header: 'شریک', cell: (r: FlatVisitorRow) => <span className="text-xs">{r.partnerName ?? 'کالاهای بی‌شریک'}</span> },
              { key: 'visitor', header: 'گیرندهٔ پورسانت', cell: (r: FlatVisitorRow) => <span className="text-xs font-medium">{r.visitorName}</span> },
              { key: 'base', header: 'پایهٔ فروش', cell: (r: FlatVisitorRow) => <Money rls={r.baseAmountRls} className="text-xs" /> },
              { key: 'commission', header: 'پورسانت', cell: (r: FlatVisitorRow) => <Money rls={r.commissionRls} className="text-xs font-bold" /> },
              { key: 'paid', header: 'واریز شده', cell: (r: FlatVisitorRow) => <Money rls={r.paidRls} className="text-xs text-emerald-700" /> },
              { key: 'payable', header: 'مانده', cell: (r: FlatVisitorRow) => <Money rls={r.payableRls} className={`text-xs font-bold ${r.payableRls > 0 ? 'text-amber-700' : ''}`} /> },
            ]}
            rows={data.rows.flatMap(r => r.visitors.map(v => ({ ...v, partnerName: r.partnerName })))}
            rowKey={(r: FlatVisitorRow) => `${r.partnerId ?? '_none'}-${r.visitorId}`}
            empty="پورسانتی ثبت نشده است"
          />
        </div>
      )}
    </div>
  )
}

type FlatVisitorRow = PartnerLedgerRow['visitors'][0] & { partnerName: string | null }

function LedgerTotals({ t }: { t: PartnerLedgerReport['totals'] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <StatCard label="مجموع فروش پایهٔ شرکا" tone="good" value={<Money rls={t.salesRls} />} />
      <StatCard label="پورسانت محاسبه‌شده" value={<Money rls={t.commissionRls} />} />
      <StatCard label="پورسانت واریز شده" tone="good" value={<Money rls={t.paidRls} />} />
      <StatCard label="ماندهٔ قابل پرداخت" tone={t.payableRls > 0 ? 'warn' : 'good'} value={<Money rls={t.payableRls} />} hint="پورسانت‌های در انتظار تسویه" />
    </div>
  )
}
