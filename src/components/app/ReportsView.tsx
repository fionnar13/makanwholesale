'use client'
// گزارش‌های تحلیلی — فروش، انبار، مطالبات، عملکرد ویزیتورها
import { useState } from 'react'
import { useApiData, DataTable, Money, JDate, PageHeader, StatCard, formatFaNumber, Spinner, Ring } from './kit'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ScatterChart, Scatter, ZAxis } from 'recharts'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'

type SalesDay = { day: string; dayLabel: string; revenueRls: number }
type SalesProduct = { id: string; name: string; sku: string; qtyBase: number; revenueRls: number }
type SalesCustomer = { id: string; name: string; code: string; orders: number; revenueRls: number }
type SalesVisitor = { id: string; name: string; orders: number; revenueRls: number }
type SalesTerritory = { id: string; name: string; orders: number; revenueRls: number }

type InventoryReport = {
  balances: Array<{ product: { name: string; sku: string; baseUnitName: string }; warehouse: string; physicalBase: number; reservedBase: number; availableBase: number; belowReorder: boolean }>
  nearExpiry: Array<{ product: { name: string }; lotNo: string; expiresAt: string; remainingBase: number }>
  expired: Array<{ product: { name: string }; lotNo: string; expiresAt: string; remainingBase: number }>
}
type Receivable = { code: string; shopName: string; balanceRls: number; creditLimitRls: number; creditDays: number; usagePct: number | null; lastReceiptAt: string | null }

type VisitorPerfData = {
  summary: { totalVisits: number; orderedVisits: number; noOrderVisits: number; notPresentVisits: number; paymentVisits: number; conversionPct: number }
  visitors: Array<{ visitorId: string; name: string; visits: number; orderedVisits: number; noOrderVisits: number; notPresentVisits: number; paymentVisits: number; conversionPct: number; ordersCount: number; orderedAmountRls: number }>
  partnerBreakdown: Array<{ key: string; visitorId: string; visitorName: string; partnerId: string | null; partnerName: string; ordersCount: number; amountRls: number }>
}

type ReportsUserLike = { permissions: string[] }

const shortMoney = (v: number) => {
  if (v >= 1_000_000_000) return `${formatFaNumber(Math.round(v / 1_000_000_000))} میلیارد`
  if (v >= 1_000_000) return `${formatFaNumber(Math.round(v / 1_000_000))} م`
  if (v >= 1000) return `${formatFaNumber(Math.round(v / 1000))} ه`
  return formatFaNumber(v)
}

export default function ReportsView({ user }: { user?: ReportsUserLike } = {}) {
  const [groupBy, setGroupBy] = useState('day')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const qs = `type=sales&groupBy=${groupBy}${from ? `&from=${new Date(from).toISOString()}` : ''}${to ? `&to=${new Date(to).toISOString()}` : ''}`

  return (
    <div>
      <PageHeader title="گزارش‌های تحلیلی" desc="فیلتر تاریخ روی همه گزارش‌ها اعمال می‌شود — منبع داده: Database واقعی" />

      <Tabs defaultValue="sales">
        <TabsList>
          <TabsTrigger value="sales">فروش</TabsTrigger>
          <TabsTrigger value="inventory">انبار</TabsTrigger>
          <TabsTrigger value="receivables">مطالبات</TabsTrigger>
          {user?.permissions.includes('reports.view') && <TabsTrigger value="visitor-perf">عملکرد ویزیتورها</TabsTrigger>}
          {user?.permissions.includes('reports.view') && <TabsTrigger value="rfm">تحلیل RFM</TabsTrigger>}
        </TabsList>

        <TabsContent value="sales" className="mt-4">
          <div className="flex flex-wrap gap-2 mb-4">
            <Select value={groupBy} onValueChange={setGroupBy}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="day">روند روزانه</SelectItem>
                <SelectItem value="product">به تفکیک کالا</SelectItem>
                <SelectItem value="customer">به تفکیک مشتری</SelectItem>
                <SelectItem value="visitor">به تفکیک ویزیتور</SelectItem>
                <SelectItem value="territory">به تفکیک منطقه</SelectItem>
              </SelectContent>
            </Select>
            <DatePicker className="w-40" value={from} onChange={setFrom} ariaLabel="از تاریخ" />
            <DatePicker className="w-40" value={to} onChange={setTo} ariaLabel="تا تاریخ" />
          </div>
          <SalesReport qs={qs} groupBy={groupBy} />
        </TabsContent>

        <TabsContent value="inventory" className="mt-4"><InventoryReportTab /></TabsContent>
        <TabsContent value="receivables" className="mt-4"><ReceivablesTab /></TabsContent>
        {/* عملکرد ویزیتورها — فقط برای مجوز reports.view (شریک تجاری این گزارش را نمی‌بیند) */}
        {user?.permissions.includes('reports.view') && (
          <TabsContent value="visitor-perf" className="mt-4"><VisitorPerformanceTab /></TabsContent>
        )}
        {user?.permissions.includes('reports.view') && (
          <TabsContent value="rfm" className="mt-4"><RfmTab /></TabsContent>
        )}
      </Tabs>
    </div>
  )
}

function SalesReport({ qs, groupBy }: { qs: string; groupBy: string }) {
  const { data, loading, error } = useApiData<SalesDay[] | SalesProduct[] | SalesCustomer[] | SalesVisitor[] | SalesTerritory[]>(`/api/reports?${qs}`)

  if (loading) return <Spinner />
  if (error) return <p className="text-sm text-rose-600 py-6 text-center">{error}</p>

  if (groupBy === 'day') {
    const rows = (data as SalesDay[]) ?? []
    const total = rows.reduce((s, r) => s + r.revenueRls, 0)
    return (
      <div className="grid gap-4">
        <StatCard label="جمع فروش دوره (تحویل‌شده)" tone="good" value={<Money rls={total} />} />
        {rows.length === 0 ? <p className="text-sm text-muted-foreground text-center py-6">در این دوره فروشی ثبت نشده است</p> : (
          <div className="rounded-xl border bg-card p-4" dir="ltr">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={rows} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="dayLabel" tick={{ fontSize: 11 }} reversed />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={shortMoney} orientation="right" width={70} />
                <Tooltip formatter={(v: number) => [`${formatFaNumber(Math.round(v / 10))} تومان`, 'فروش']} labelStyle={{ direction: 'rtl' }} />
                <Bar dataKey="revenueRls" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <DataTable
          columns={[
            { key: 'day', header: 'روز', cell: (r: SalesDay) => <span className="text-sm">{r.dayLabel}</span> },
            { key: 'revenue', header: 'فروش', cell: (r: SalesDay) => <Money rls={r.revenueRls} className="text-sm font-bold" /> },
          ]}
          rows={rows}
          rowKey={(r: SalesDay) => r.day}
          empty="داده‌ای نیست"
        />
      </div>
    )
  }

  if (groupBy === 'product') {
    const rows = (data as SalesProduct[]) ?? []
    return (
      <DataTable
        columns={[
          { key: 'name', header: 'کالا', cell: (r: SalesProduct) => <div><div className="text-sm">{r.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{r.sku}</div></div> },
          { key: 'qty', header: 'تعداد فروش (پایه)', cell: (r: SalesProduct) => <span className="text-sm">{formatFaNumber(r.qtyBase)}</span> },
          { key: 'revenue', header: 'درآمد', cell: (r: SalesProduct) => <Money rls={r.revenueRls} className="text-sm font-bold" /> },
        ]}
        rows={rows}
        rowKey={(r: SalesProduct) => r.id}
        empty="در این دوره فروشی ثبت نشده است"
      />
    )
  }

  if (groupBy === 'customer') {
    const rows = (data as SalesCustomer[]) ?? []
    return (
      <DataTable
        columns={[
          { key: 'name', header: 'مشتری', cell: (r: SalesCustomer) => <span className="text-sm">{r.name} <span className="text-[11px] text-muted-foreground" dir="ltr">({r.code})</span></span> },
          { key: 'orders', header: 'سفارش', cell: (r: SalesCustomer) => <span className="text-sm">{formatFaNumber(r.orders)}</span> },
          { key: 'revenue', header: 'درآمد', cell: (r: SalesCustomer) => <Money rls={r.revenueRls} className="text-sm font-bold" /> },
        ]}
        rows={rows}
        rowKey={(r: SalesCustomer) => r.id}
        empty="در این دوره فروشی ثبت نشده است"
      />
    )
  }

  if (groupBy === 'visitor') {
    const rows = (data as SalesVisitor[]) ?? []
    return (
      <DataTable
        columns={[
          { key: 'name', header: 'ویزیتور', cell: (r: SalesVisitor) => <span className="text-sm">{r.name}</span> },
          { key: 'orders', header: 'سفارش', cell: (r: SalesVisitor) => <span className="text-sm">{formatFaNumber(r.orders)}</span> },
          { key: 'revenue', header: 'درآمد', cell: (r: SalesVisitor) => <Money rls={r.revenueRls} className="text-sm font-bold" /> },
        ]}
        rows={rows}
        rowKey={(r: SalesVisitor) => r.id}
        empty="در این دوره فروشی ثبت نشده است"
      />
    )
  }

  const rows = (data as SalesTerritory[]) ?? []
  return (
    <DataTable
      columns={[
        { key: 'name', header: 'منطقه', cell: (r: SalesTerritory) => <span className="text-sm">{r.name}</span> },
        { key: 'orders', header: 'سفارش', cell: (r: SalesTerritory) => <span className="text-sm">{formatFaNumber(r.orders)}</span> },
        { key: 'revenue', header: 'درآمد', cell: (r: SalesTerritory) => <Money rls={r.revenueRls} className="text-sm font-bold" /> },
      ]}
      rows={rows}
      rowKey={(r: SalesTerritory) => r.id}
      empty="در این دوره فروشی ثبت نشده است"
    />
  )
}

function InventoryReportTab() {
  const { data, loading, error } = useApiData<InventoryReport>('/api/reports?type=inventory')
  if (error) return <p className="text-sm text-rose-600 py-6 text-center">{error}</p>
  return (
    <div className="grid gap-4">
      {data && (data.expired.length > 0 || data.nearExpiry.length > 0) && (
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-2.5 text-sm font-bold border-b bg-stone-50">هشدار انقضا (۹۰ روز آینده و گذشته)</div>
          <div className="p-3 grid gap-1.5 text-xs max-h-40 overflow-y-auto">
            {data.expired.map(l => (
              <div key={l.lotNo} className="flex justify-between rounded-lg bg-rose-50 border border-rose-100 px-2.5 py-1.5">
                <span>{l.product.name} — <span dir="ltr">{l.lotNo}</span></span>
                <span className="text-rose-700 font-bold">منقضی — {formatFaNumber(l.remainingBase)} پایه</span>
              </div>
            ))}
            {data.nearExpiry.map(l => (
              <div key={l.lotNo} className="flex justify-between rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-1.5">
                <span>{l.product.name} — <span dir="ltr">{l.lotNo}</span></span>
                <span className="text-amber-700">انقضا: <JDate d={l.expiresAt} /></span>
              </div>
            ))}
          </div>
        </div>
      )}
      <DataTable
        columns={[
          { key: 'product', header: 'کالا', cell: (b: InventoryReport['balances'][0]) => <div><div className="text-sm">{b.product.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{b.product.sku}</div></div> },
          { key: 'wh', header: 'انبار', cell: (b: InventoryReport['balances'][0]) => <span className="text-xs">{b.warehouse}</span> },
          { key: 'physical', header: 'فیزیکی', cell: (b: InventoryReport['balances'][0]) => <span className="text-sm">{formatFaNumber(b.physicalBase)}</span> },
          { key: 'reserved', header: 'رزروشده', cell: (b: InventoryReport['balances'][0]) => <span className="text-sm text-amber-700">{formatFaNumber(b.reservedBase)}</span> },
          { key: 'available', header: 'قابل فروش', cell: (b: InventoryReport['balances'][0]) => <span className={`text-sm font-black ${b.belowReorder ? 'text-rose-600' : 'text-emerald-700'}`}>{formatFaNumber(b.availableBase)}</span> },
        ]}
        rows={data?.balances ?? []}
        loading={loading}
        rowKey={(b: InventoryReport['balances'][0]) => `${b.product.sku}-${b.warehouse}`}
        empty="موجودی‌ای نیست"
      />
    </div>
  )
}

function ReceivablesTab() {
  const { data, loading, error } = useApiData<Receivable[]>('/api/reports?type=receivables')
  if (error) return <p className="text-sm text-rose-600 py-6 text-center">{error}</p>
  return (
    <DataTable
      columns={[
        { key: 'customer', header: 'مشتری', cell: (r: Receivable) => <span className="text-sm">{r.shopName} <span className="text-[11px] text-muted-foreground" dir="ltr">({r.code})</span></span> },
        { key: 'balance', header: 'مانده بدهی', cell: (r: Receivable) => <Money rls={r.balanceRls} className={`text-sm font-bold ${r.balanceRls > 0 ? 'text-amber-700' : 'text-emerald-700'}`} /> },
        { key: 'limit', header: 'سقف اعتبار', cell: (r: Receivable) => <Money rls={r.creditLimitRls} className="text-xs" /> },
        {
          key: 'usage', header: 'مصرف اعتبار', cell: (r: Receivable) => r.usagePct != null ? (
            <div className="w-32"><Progress value={Math.min(100, r.usagePct)} aria-label="مصرف اعتبار" /><span className="text-[10px] text-muted-foreground">{formatFaNumber(r.usagePct)}٪</span></div>
          ) : <span className="text-xs text-muted-foreground">—</span>,
        },
        { key: 'days', header: 'مهلت', cell: (r: Receivable) => <span className="text-xs">{formatFaNumber(r.creditDays)} روز</span> },
        { key: 'last', header: 'آخرین دریافت', cell: (r: Receivable) => <span className="text-xs">{r.lastReceiptAt ? <JDate d={r.lastReceiptAt} /> : '—'}</span> },
      ]}
      rows={data ?? []}
      loading={loading}
      rowKey={(r: Receivable) => r.code}
      empty="داده‌ای نیست"
    />
  )
}

// ─── عملکرد ویزیتورها — فاز ۲ ───
// جدول شیشه‌ای با نرخ تبدیل (حلقه lg-ring زیر پوستهٔ Liquid) + تفکیک ویزیتور کنار شریک تجاری
function VisitorPerformanceTab() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const qs = `${from ? `&from=${new Date(from).toISOString()}` : ''}${to ? `&to=${new Date(to).toISOString()}` : ''}`
  const { data, loading, error } = useApiData<VisitorPerfData>(`/api/reports/visitor-performance?1=1${qs}`)

  if (error) return <p className="text-sm text-rose-600 py-6 text-center">{error}</p>
  if (loading && !data) return <Spinner label="در حال محاسبه نرخ تبدیل…" />
  if (!data) return null

  const s = data.summary

  return (
    <div className="grid gap-4">
      {/* خلاصهٔ بازه — نرخ تبدیل کل با حلقهٔ درصدی */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="کل بازدیدها" value={formatFaNumber(s.totalVisits)} hint={`${formatFaNumber(s.paymentVisits)} وصول وجه`} />
        <StatCard label="منجر به سفارش" tone="good" value={formatFaNumber(s.orderedVisits)} hint={`${formatFaNumber(s.noOrderVisits)} بدون سفارش`} />
        <StatCard label="نرخ تبدیل کل" tone={s.conversionPct >= 50 ? 'good' : s.conversionPct > 0 ? 'warn' : 'default'} value={`${formatFaNumber(s.conversionPct)}٪`} pct={s.conversionPct} ringCap="سفارش از کل بازدید" />
        <StatCard label="عدم حضور" tone={s.notPresentVisits > 0 ? 'warn' : 'default'} value={formatFaNumber(s.notPresentVisits)} hint="فروشگاه در دسترس نبوده" />
      </div>

      {/* جدول ویزیتورها */}
      <DataTable
        columns={[
          { key: 'name', header: 'ویزیتور', cell: (r: VisitorPerfData['visitors'][number]) => <span className="text-sm font-medium">{r.name}</span> },
          { key: 'visits', header: 'بازدید', cell: (r: VisitorPerfData['visitors'][number]) => <span className="text-sm">{formatFaNumber(r.visits)}</span> },
          { key: 'ordered', header: 'منجر به سفارش', cell: (r: VisitorPerfData['visitors'][number]) => <span className="text-sm text-emerald-700 font-bold">{formatFaNumber(r.orderedVisits)}</span> },
          { key: 'orders', header: 'سفارش‌های ثبت‌شده', cell: (r: VisitorPerfData['visitors'][number]) => <span className="text-sm">{formatFaNumber(r.ordersCount)}</span> },
          { key: 'amount', header: 'مبلغ سفارش‌ها', cell: (r: VisitorPerfData['visitors'][number]) => <Money rls={r.orderedAmountRls} className="text-sm font-bold" /> },
          {
            key: 'conv', header: 'نرخ تبدیل', cell: (r: VisitorPerfData['visitors'][number]) => <ConversionCell pct={r.conversionPct} />,
          },
        ]}
        rows={data.visitors}
        rowKey={(r: VisitorPerfData['visitors'][number]) => r.visitorId}
        empty="در این بازه بازدیدی ثبت نشده است"
      />

      {/* تفکیک هر ویزیتور کنار هر شریک تجاری — از پورسانت‌های سفارش‌های بازه */}
      <div>
        <div className="text-sm font-bold mb-2 mt-2">تفکیک ویزیتور کنار شریک تجاری</div>
        <DataTable
          columns={[
            { key: 'visitor', header: 'ویزیتور', cell: (b: VisitorPerfData['partnerBreakdown'][number]) => <span className="text-sm">{b.visitorName}</span> },
            { key: 'partner', header: 'شریک تجاری', cell: (b: VisitorPerfData['partnerBreakdown'][number]) => <span className="text-sm">{b.partnerName}</span> },
            { key: 'orders', header: 'تعداد سفارش', cell: (b: VisitorPerfData['partnerBreakdown'][number]) => <span className="text-sm">{formatFaNumber(b.ordersCount)}</span> },
            { key: 'amount', header: 'مبلغ پایه فروش', cell: (b: VisitorPerfData['partnerBreakdown'][number]) => <Money rls={b.amountRls} className="text-sm font-bold" /> },
          ]}
          rows={data.partnerBreakdown}
          rowKey={(b: VisitorPerfData['partnerBreakdown'][number]) => b.key}
          empty="در این بازه پورسانتی محاسبه نشده است"
        />
      </div>
    </div>
  )
}

/** سلول نرخ تبدیل — حلقهٔ درصدی lg-ring زیر پوستهٔ Liquid؛ در کلاسیک درصد متنی */
function ConversionCell({ pct }: { pct: number }) {
  const tone = pct >= 50 ? 'good' as const : pct > 0 ? 'warn' as const : 'neutral' as const
  return (
    <div className="flex items-center justify-center" style={{ width: 56, height: 56 }}>
      <div style={{ transform: 'scale(0.68)', transformOrigin: 'center' }}>
        <Ring pct={pct} tone={tone} />
      </div>
    </div>
  )
}

// ─── تحلیل RFM — فاز تکمیل مشتریان ───
// نمودار حبابی (تازگی × تعداد × مبلغ) + چیپ گروه‌ها + جدول بافت lg-table
type RfmRow = {
  customerId: string; code: string; shopName: string; groupKey: string; status: string
  loyaltyPoints: number; clubTier: string
  recencyDays: number | null; frequency: number; monetaryRls: number
  scores: { r: number; f: number; m: number }
  segment: string; segmentLabel: string
}
type RfmData = {
  summary: Record<string, number>
  generatedAt: string
  customers: RfmRow[]
}

const RFM_COLORS: Record<string, string> = {
  NO_PURCHASE: '#a3abd0',
  NEW: '#4c78f6',
  LOYAL: '#10b981',
  LOST: '#f0447a',
  AT_RISK: '#f59e0b',
  PROMISING: '#8b5cf6',
}

function RfmTab() {
  const [segment, setSegment] = useState('ALL')
  const { data, loading, error } = useApiData<RfmData>(`/api/reports/customer-rfm${segment !== 'ALL' ? `?segment=${segment}` : ''}`)

  if (error) return <p className="text-sm text-rose-600 py-6 text-center">{error}</p>
  if (loading && !data) return <Spinner label="در حال تحلیل رفتار خرید…" />
  if (!data) return null

  const rows = data.customers
  const summary = data.summary
  // فقط مشتریان با خرید در نمودار حبابی — محور تازگی روز است
  const chartRows = rows.filter(r => r.recencyDays != null).map(r => ({
    ...r,
    recency: r.recencyDays ?? 0,
    monetaryM: Math.round(r.monetaryRls / 1_000_000), // میلیون ریال برای سایز حباب
  }))

  return (
    <div className="grid gap-4">
      {/* چیپ شمارش گروه‌ها */}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setSegment('ALL')} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${segment === 'ALL' ? 'bg-stone-900 text-white border-stone-900' : 'bg-card hover:bg-stone-50'}`}>
          همه ({formatFaNumber(Object.values(summary).reduce((a, b) => a + b, 0))})
        </button>
        {Object.entries(summary).map(([k, n]) => (
          <button key={k} onClick={() => setSegment(k)} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${segment === k ? 'text-white border-transparent' : 'bg-card hover:bg-stone-50'}`}
            style={segment === k ? { background: RFM_COLORS[k] ?? '#334155' } : { borderColor: (RFM_COLORS[k] ?? '#334155') + '55' }}>
            <span className="inline-block h-2 w-2 rounded-full ml-1.5 align-middle" style={{ background: RFM_COLORS[k] ?? '#334155' }} aria-hidden />
            {segmentFaLabel(k)} ({formatFaNumber(n)})
          </button>
        ))}
      </div>

      {chartRows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">هنوز خرید تحویل‌شده‌ای ثبت نشده است — پس از اولین تحویل، تحلیل RFM اینجا زنده می‌شود</p>
      ) : (
        <div className="rounded-xl border bg-card p-4" dir="ltr">
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 12, right: 24, bottom: 16, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
              <XAxis
                type="number" dataKey="recency" name="تازگی" unit=" روز"
                tick={{ fontSize: 11 }} reversed tickFormatter={(v: number) => formatFaNumber(Math.round(v))}
                label={{ value: 'روز از آخرین خرید (کمتر = بهتر)', position: 'insideBottom', offset: -8, fontSize: 11, fill: '#78716c' }}
              />
              <YAxis
                type="number" dataKey="frequency" name="تعداد خرید"
                tick={{ fontSize: 11 }} orientation="right" width={56} allowDecimals={false} tickFormatter={(v: number) => formatFaNumber(Math.round(v))}
                label={{ value: 'تعداد خرید', angle: -90, position: 'insideRight', offset: 8, fontSize: 11, fill: '#78716c' }}
              />
              <ZAxis type="number" dataKey="monetaryM" range={[40, 420]} name="مبلغ" />
              <Tooltip
                cursor={{ strokeDasharray: '4 4' }}
                formatter={(v: number | string, name: string) => {
                  if (name === 'مبلغ') return [`${formatFaNumber(Number(v))} م.ریال`, name]
                  if (name === 'تازگی') return [`${formatFaNumber(Number(v))} روز`, name]
                  return [formatFaNumber(Number(v)), name]
                }}
                labelStyle={{ direction: 'rtl' }}
                content={({ payload }) => {
                  const p = payload?.[0]?.payload as RfmRow & { recency: number; monetaryM: number } | undefined
                  if (!p) return null
                  return (
                    <div dir="rtl" className="rounded-xl border bg-card px-3 py-2 text-xs shadow-md" style={{ minWidth: 180 }}>
                      <div className="font-bold mb-1">{p.shopName}</div>
                      <div>گروه: <b style={{ color: RFM_COLORS[p.segment] }}>{p.segmentLabel}</b></div>
                      <div>تازگی: {formatFaNumber(p.recency)} روز</div>
                      <div>تعداد خرید: {formatFaNumber(p.frequency)}</div>
                      <div>مبلغ کل: {formatFaNumber(p.monetaryRls / 10)} تومان</div>
                      <div>امتیاز باشگاه: {formatFaNumber(p.loyaltyPoints)}</div>
                    </div>
                  )
                }}
              />
              {Object.keys(RFM_COLORS).map(seg => (
                <Scatter key={seg} name={segmentFaLabel(seg)} data={chartRows.filter(r => r.segment === seg)} fill={RFM_COLORS[seg]} fillOpacity={0.75} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* جدول کامل — بافت lg-table زیر پوستهٔ Liquid خودکار اعمال می‌شود */}
      <DataTable
        columns={[
          { key: 'shop', header: 'مشتری', cell: (r: RfmRow) => <div><div className="text-sm font-medium">{r.shopName}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{r.code}</div></div> },
          { key: 'segment', header: 'گروه', cell: (r: RfmRow) => <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: (RFM_COLORS[r.segment] ?? '#334155') + '22', color: RFM_COLORS[r.segment] }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: RFM_COLORS[r.segment] }} aria-hidden />{r.segmentLabel}</span> },
          { key: 'recency', header: 'تازگی (روز)', cell: (r: RfmRow) => <span className="text-sm">{r.recencyDays == null ? '—' : formatFaNumber(r.recencyDays)}</span> },
          { key: 'freq', header: 'تعداد خرید', cell: (r: RfmRow) => <span className="text-sm">{formatFaNumber(r.frequency)}</span> },
          { key: 'monetary', header: 'مبلغ کل', cell: (r: RfmRow) => <Money rls={r.monetaryRls} className="text-sm font-bold" /> },
          { key: 'scores', header: 'امتیاز R/F/M', cell: (r: RfmRow) => <span className="text-xs text-muted-foreground" dir="ltr">{r.scores.r}/{r.scores.f}/{r.scores.m}</span> },
          { key: 'club', header: 'باشگاه', cell: (r: RfmRow) => <span className="text-xs">{formatFaNumber(r.loyaltyPoints)} امتیاز</span> },
        ]}
        rows={rows}
        rowKey={(r: RfmRow) => r.customerId}
        empty="مشتری‌ای نیست"
      />
    </div>
  )
}

function segmentFaLabel(segment: string): string {
  return ({
    NO_PURCHASE: 'بدون خرید',
    NEW: 'تازه‌وارد',
    LOYAL: 'وفادار',
    LOST: 'از دست رفته',
    AT_RISK: 'در خطر ریزش',
    PROMISING: 'بالقوه',
  } as Record<string, string>)[segment] ?? segment
}
