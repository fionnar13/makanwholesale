'use client'
// پنل مشترک گزارش شریک تجاری — فاز ۳ بخش D (d4)
// یک سازنده برای دو مسیر d3:
//   • PartnerDashboard → /api/partners/me/reports (نقش PARTNER)
//   • PartnerReportView → /api/partners/[id]/reports (تیم داخلی — partners.manage)
// همیشه با reasons=1&pl=1&expiry=1 fetch می‌شود (خروجی پیش‌فرض بدون پارامترها دست‌نخورده است —
// این فقط یک انتخاب کلاینت برای نمایش همهٔ بخش‌هاست).
// خروجی‌ها: CSV جدول تب فعلی (dataset — d3)، Excel چندشیت (format=xlsx)، JSON کلاینت،
// PDF = پنجرهٔ چاپ مرورگر (قاعدهٔ پایدار: سمت سرور format فقط csv|xlsx).
import { useMemo, useState } from 'react'
import { useApiData, DataTable, Money, JDate, StatCard, ErrorState, Spinner, EmptyState } from './kit'
import { formatFaNumber, DISPOSITION_LABELS } from '@/lib/format'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import { FileDown, FileSpreadsheet, FileJson, Printer, RefreshCw, Send } from 'lucide-react'
import {
  buildPartnerPrintHtml, pctOfTotal, sanitizeFileName, TAB_DATASETS,
  type PartnerReportJson, type ReportTabKey,
} from '@/lib/partner-report-ui'

const HORIZONS = ['30', '60', '90'] as const // D5

// تایپ‌های کمکی ردیف‌های بخش‌های additive — خوانایی جدول‌ها
type ReasonRow = NonNullable<PartnerReportJson['returns']['byReason']>[0]
type DispositionRow = NonNullable<PartnerReportJson['returns']['dispositions']>[0]
type PlProduct = NonNullable<PartnerReportJson['pl']>['byProduct'][0]
type LotRow = NonNullable<PartnerReportJson['expiry']>['near'][0]

// دانلود فایل از پاسخ API — الگوی IntegrationsView (content-disposition → anchor)
async function downloadBlob(res: Response, fallbackName: string) {
  const blob = await res.blob()
  const dispo = res.headers.get('content-disposition') ?? ''
  const m = dispo.match(/filename\*=UTF-8''([^;]+)/) ?? dispo.match(/filename="([^"]+)"/)
  const name = m ? decodeURIComponent(m[1]) : fallbackName
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export function PartnerReportPanel({ base }: { base: string }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [horizon, setHorizon] = useState<string>('90')
  const [tab, setTab] = useState<ReportTabKey>('summary')
  const [busy, setBusy] = useState<string | null>(null)

  const url = useMemo(() => {
    const p = new URLSearchParams({ reasons: '1', pl: '1', expiry: '1', horizon })
    if (from) p.set('from', new Date(from).toISOString())
    if (to) p.set('to', new Date(to).toISOString())
    return `${base}?${p.toString()}`
  }, [base, from, to, horizon])

  const { data: report, loading, error, reload } = useApiData<PartnerReportJson>(url)

  const csvDataset = TAB_DATASETS[tab]

  const downloadCsv = async (dataset: string) => {
    setBusy(`csv-${dataset}`)
    try {
      const sep = url.includes('?') ? '&' : '?'
      const res = await fetch(`${url}${sep}format=csv&dataset=${dataset}`, { credentials: 'include' })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.error?.message ?? 'خطا در تولید خروجی CSV')
      }
      await downloadBlob(res, `partner-${dataset}.csv`)
      toast.success('خروجی CSV دانلود شد')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در دانلود CSV')
    } finally { setBusy(null) }
  }

  const downloadXlsx = async () => {
    setBusy('xlsx')
    try {
      const sep = url.includes('?') ? '&' : '?'
      const res = await fetch(`${url}${sep}format=xlsx`, { credentials: 'include' })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.error?.message ?? 'خطا در تولید فایل Excel')
      }
      await downloadBlob(res, 'partner-report.xlsx')
      toast.success('فایل Excel دانلود شد')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در دانلود Excel')
    } finally { setBusy(null) }
  }

  // d5 — ارسال به کانال تلگرام: فایل Excel چندشیت (یا CSV جدول تب فعلی) به Chat ID تنظیم‌شده
  // در یکپارچه‌سازی‌ها می‌رود — همان پارامترهای فعال نما (بازه/افق) با POST به ${base}/send
  const sendChannel = async (fmt: 'XLSX' | 'CSV', dataset?: string) => {
    setBusy(`send-${fmt}-${dataset ?? 'all'}`)
    try {
      const payload: Record<string, unknown> = { format: fmt }
      if (dataset) payload.dataset = dataset
      if (from) payload.from = new Date(from).toISOString()
      if (to) payload.to = new Date(to).toISOString()
      payload.horizonDays = Number(horizon)
      const res = await fetch(`${base}/send`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const j = await res.json().catch(() => null)
      if (!res.ok || !j?.ok) throw new Error(j?.error?.message ?? 'ارسال به کانال ناموفق بود')
      toast.success(`به کانال تلگرام ارسال شد — ${j.data?.fileName ?? ''}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ارسال به کانال ناموفق بود')
    } finally { setBusy(null) }
  }

  const downloadJson = () => {
    if (!report) return
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `partner-report-${sanitizeFileName(report.partner.businessName)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success('خروجی JSON دانلود شد')
  }

  const printPdf = () => {
    if (!report) return
    const w = window.open('', '_blank')
    if (!w) {
      toast.error('مرورگر پنجرهٔ چاپ را مسدود کرد — مسدودکنندهٔ پنجره‌های بازشو را برای این سایت غیرفعال کنید')
      return
    }
    w.document.open()
    w.document.write(buildPartnerPrintHtml(report))
    w.document.close()
    w.focus()
    w.print()
  }

  if (error) {
    // پیام‌های صریح سرور (NO_PARTNER_PROFILE / PARTNER_INACTIVE / FORBIDDEN / PARTNER_NOT_FOUND) همین‌جا نمایش داده می‌شود
    return <ErrorState text={error} onRetry={reload} />
  }

  return (
    <div>
      {/* نوار ابزار — بازهٔ تاریخ + افق انقضا + به‌روزرسانی + خروجی‌ها */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Input type="date" className="w-36 h-9 text-xs" value={from} onChange={e => setFrom(e.target.value)} aria-label="از تاریخ" />
        <Input type="date" className="w-36 h-9 text-xs" value={to} onChange={e => setTo(e.target.value)} aria-label="تا تاریخ" />
        <Select value={horizon} onValueChange={setHorizon}>
          <SelectTrigger className="w-40 h-9 text-xs" aria-label="افق انقضا"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="30">افق انقضا: ۳۰ روز</SelectItem>
            <SelectItem value="60">افق انقضا: ۶۰ روز</SelectItem>
            <SelectItem value="90">افق انقضا: ۹۰ روز</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-9" onClick={reload} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ml-1 ${loading ? 'animate-spin' : ''}`} /> به‌روزرسانی
        </Button>
        <div className="flex-1" />
        {/* خروجی‌ها */}
        <Button
          variant="outline" size="sm" className="h-9" disabled={!csvDataset || !!busy}
          title={csvDataset ? `دانلود جدول این تب (CSV — ${csvDataset})` : 'برای CSV یکی از تب‌های جدولی را انتخاب کنید'}
          onClick={() => csvDataset && downloadCsv(csvDataset)}
        >
          <FileDown className="h-3.5 w-3.5 ml-1" /> CSV
        </Button>
        {tab === 'returns' && (
          <Button variant="ghost" size="sm" className="h-9" disabled={!!busy} onClick={() => downloadCsv('reasons')} title="جدول دلایل عودت">
            CSV دلایل
          </Button>
        )}
        <Button variant="outline" size="sm" className="h-9" disabled={!report || !!busy} onClick={downloadXlsx}>
          <FileSpreadsheet className="h-3.5 w-3.5 ml-1" /> Excel
        </Button>
        <Button variant="outline" size="sm" className="h-9" disabled={!report} onClick={downloadJson}>
          <FileJson className="h-3.5 w-3.5 ml-1" /> JSON
        </Button>
        <Button variant="outline" size="sm" className="h-9" disabled={!report} onClick={printPdf} title="چاپ / ذخیره به‌صورت PDF">
          <Printer className="h-3.5 w-3.5 ml-1" /> PDF
        </Button>
        {/* d5 — ارسال به کانال تلگرام */}
        {csvDataset && (
          <Button
            variant="ghost" size="sm" className="h-9" disabled={!report || !!busy}
            title={`ارسال جدول این تب (CSV — ${csvDataset}) به کانال تلگرام`}
            onClick={() => csvDataset && sendChannel('CSV', csvDataset)}
          >
            <Send className="h-3.5 w-3.5 ml-1" /> CSV به کانال
          </Button>
        )}
        <Button
          variant="outline" size="sm" className="h-9 border-emerald-200 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900"
          disabled={!report || !!busy}
          title="فایل Excel چندشیت به کانال/چت تنظیم‌شده در پنل یکپارچه‌سازی‌ها → تلگرام ارسال می‌شود"
          onClick={() => sendChannel('XLSX')}
        >
          <Send className={`h-3.5 w-3.5 ml-1 ${busy === 'send-XLSX-all' ? 'animate-pulse' : ''}`} /> ارسال به کانال
        </Button>
      </div>

      {report && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mb-3">
          <span>شریک: <span className="font-bold text-foreground">{report.partner.businessName}</span></span>
          <span aria-hidden>•</span>
          <span>بازه: <JDate d={report.range.from} /> تا <JDate d={report.range.to} /></span>
          {report.expiry && <><span aria-hidden>•</span><span>افق انقضای فعال: {formatFaNumber(report.expiry.horizonDays)} روز</span></>}
        </div>
      )}

      <Tabs value={tab} onValueChange={v => setTab(v as ReportTabKey)}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="summary">خلاصه</TabsTrigger>
          <TabsTrigger value="inventory">موجودی</TabsTrigger>
          <TabsTrigger value="sales">فروش</TabsTrigger>
          <TabsTrigger value="returns">عودت</TabsTrigger>
          <TabsTrigger value="pl">سود-زیان</TabsTrigger>
          <TabsTrigger value="expiry">انقضا</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="mt-4">
          {report ? <SummaryTab r={report} /> : <Spinner />}
        </TabsContent>
        <TabsContent value="inventory" className="mt-4">
          {report ? <InventoryTab r={report} /> : <Spinner />}
        </TabsContent>
        <TabsContent value="sales" className="mt-4">
          {report ? <SalesTab r={report} /> : <Spinner />}
        </TabsContent>
        <TabsContent value="returns" className="mt-4">
          {report ? <ReturnsTab r={report} /> : <Spinner />}
        </TabsContent>
        <TabsContent value="pl" className="mt-4">
          {report ? <PlTab r={report} /> : <Spinner />}
        </TabsContent>
        <TabsContent value="expiry" className="mt-4">
          {report ? <ExpiryTab r={report} /> : <Spinner />}
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── تب خلاصه — KPI (مجموع قابل‌فروش، فروش بازه، عودت بازه، سود ناخالص + انقضا) ───
function SummaryTab({ r }: { r: PartnerReportJson }) {
  const pl = r.pl ?? r.profitLoss
  const totalAvailable = r.inventory.reduce((s, x) => s + x.availableBase, 0)
  const grossPositive = (pl?.grossEstimatedRls ?? 0) >= 0
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard label="مجموع قابل‌فروش (واحد پایه)" tone="default" value={formatFaNumber(totalAvailable)} hint={`${formatFaNumber(r.inventory.length)} کالا`} />
      <StatCard label="فروش بازه" tone="good" value={<Money rls={r.sales.totalRls} />} hint={`${formatFaNumber(r.sales.totalQtyBase)} پایه — ${formatFaNumber(r.sales.byProduct.length)} کالا`} />
      <StatCard label="عودت بازه" tone="warn" value={`${formatFaNumber(r.returns.totalQtyBase)} پایه`} hint={`${formatFaNumber(r.returns.count)} ردیف مرجوعی`} />
      <StatCard
        label="سود ناخالص تخمینی (D3)"
        tone={pl ? (grossPositive ? 'good' : 'bad') : 'default'}
        value={pl ? <Money rls={pl.grossEstimatedRls} /> : '—'}
        hint={pl ? <span>تخمینی — مبنای تصمیم نهایی نیست</span> : 'با پارامتر pl محاسبه نمی‌شود'}
      />
      <StatCard
        label="نزدیک‌انقضا (افق فعال)"
        tone={r.expiry?.near.length ? 'warn' : 'default'}
        value={r.expiry ? formatFaNumber(r.expiry.near.length) : '—'}
        hint={r.expiry ? `افق ${formatFaNumber(r.expiry.horizonDays)} روز` : undefined}
      />
      <StatCard
        label="منقضی‌شده"
        tone={r.expiry?.expired.length ? 'bad' : 'default'}
        value={r.expiry ? formatFaNumber(r.expiry.expired.length) : '—'}
        hint={r.expiry?.expired.length ? 'نیاز به اقدام — تب انقضا' : undefined}
      />
    </div>
  )
}

// ─── تب موجودی — per product + فیزیکی/رزرو/قابل‌فروش ───
function InventoryTab({ r }: { r: PartnerReportJson }) {
  return (
    <DataTable
      columns={[
        { key: 'name', header: 'کالا', cell: (x: PartnerReportJson['inventory'][0]) => <div><div className="text-sm font-medium">{x.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{x.sku}</div></div> },
        { key: 'unit', header: 'واحد پایه', cell: (x: PartnerReportJson['inventory'][0]) => <span className="text-xs">{x.baseUnitName}</span> },
        { key: 'physical', header: 'فیزیکی', cell: (x: PartnerReportJson['inventory'][0]) => <span className="text-sm">{formatFaNumber(x.physicalBase)}</span> },
        { key: 'reserved', header: 'رزروشده', cell: (x: PartnerReportJson['inventory'][0]) => <span className="text-sm text-amber-700">{formatFaNumber(x.reservedBase)}</span> },
        { key: 'available', header: 'قابل فروش', cell: (x: PartnerReportJson['inventory'][0]) => <span className={`text-sm font-black ${x.availableBase <= 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{formatFaNumber(x.availableBase)}</span> },
      ]}
      rows={r.inventory}
      rowKey={(x: PartnerReportJson['inventory'][0]) => x.productId}
      empty="موجودی‌ای برای کالاهای شما ثبت نشده است"
    />
  )
}

// ─── تب فروش — per product + درصد از کل ───
function SalesTab({ r }: { r: PartnerReportJson }) {
  const total = r.sales.totalRls
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="جمع فروش بازه" tone="good" value={<Money rls={total} />} />
        <StatCard label="مقدار فروش بازه" tone="default" value={`${formatFaNumber(r.sales.totalQtyBase)} پایه`} />
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'کالا', cell: (x: PartnerReportJson['sales']['byProduct'][0]) => <div><div className="text-sm font-medium">{x.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{x.sku}</div></div> },
          { key: 'qty', header: 'مقدار (پایه)', cell: (x: PartnerReportJson['sales']['byProduct'][0]) => <span className="text-sm">{formatFaNumber(x.qtyBase)}</span> },
          { key: 'revenue', header: 'درآمد', cell: (x: PartnerReportJson['sales']['byProduct'][0]) => <Money rls={x.revenueRls} className="text-sm font-bold" /> },
          {
            key: 'share', header: 'درصد از کل', cell: (x: PartnerReportJson['sales']['byProduct'][0]) => {
              const pct = pctOfTotal(x.revenueRls, total)
              return (
                <div className="w-28">
                  <Progress value={pct} aria-label={`درصد ${x.name}`} />
                  <span className="text-[10px] text-muted-foreground">{formatFaNumber(pct)}٪</span>
                </div>
              )
            },
          },
        ]}
        rows={r.sales.byProduct}
        rowKey={(x: PartnerReportJson['sales']['byProduct'][0]) => x.productId}
        empty="در این بازه فروشی ثبت نشده است"
      />
    </div>
  )
}

// ─── تب عودت — per product (+دلایل هر کالا) + byReason + dispositions ───
function ReturnsTab({ r }: { r: PartnerReportJson }) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="مجموع مرجوعی بازه" tone="warn" value={`${formatFaNumber(r.returns.totalQtyBase)} پایه`} />
        <StatCard label="تعداد ردیف مرجوعی" tone="default" value={formatFaNumber(r.returns.count)} />
      </div>

      <div>
        <div className="text-sm font-bold mb-2">به تفکیک کالا</div>
        <DataTable
          columns={[
            { key: 'name', header: 'کالا', cell: (x: PartnerReportJson['returns']['byProduct'][0]) => <div><div className="text-sm font-medium">{x.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{x.sku}</div></div> },
            { key: 'qty', header: 'مقدار مرجوعی', cell: (x: PartnerReportJson['returns']['byProduct'][0]) => <span className="text-sm">{formatFaNumber(x.qtyBase)}</span> },
            { key: 'count', header: 'ردیف', cell: (x: PartnerReportJson['returns']['byProduct'][0]) => <span className="text-sm">{formatFaNumber(x.count)}</span> },
            {
              key: 'reasons', header: 'دلایل (این کالا)', cell: (x: PartnerReportJson['returns']['byProduct'][0]) => (
                <div className="flex flex-wrap gap-1">
                  {(x.reasons ?? []).map(rg => (
                    <Badge key={rg.reason} variant="secondary" className="text-[10px] font-normal" title={`${formatFaNumber(rg.qtyBase)} پایه`}>
                      {rg.reason} ({formatFaNumber(rg.qtyBase)})
                    </Badge>
                  ))}
                </div>
              ),
            },
          ]}
          rows={r.returns.byProduct}
          rowKey={(x: PartnerReportJson['returns']['byProduct'][0]) => x.productId}
          empty="در این بازه مرجوعی ثبت نشده است"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <div className="text-sm font-bold mb-2">توزیع دلایل (کل شریک)</div>
          <DataTable
            columns={[
              { key: 'reason', header: 'دلیل', cell: (x: ReasonRow) => <span className="text-sm font-medium">{x.reason}</span> },
              { key: 'qty', header: 'مقدار', cell: (x: ReasonRow) => <span className="text-sm">{formatFaNumber(x.qtyBase)}</span> },
              { key: 'count', header: 'ردیف', cell: (x: ReasonRow) => <span className="text-sm">{formatFaNumber(x.count)}</span> },
            ]}
            rows={r.returns.byReason ?? []}
            rowKey={(x: ReasonRow) => x.reason}
            empty={r.returns.byProduct.length ? '—' : 'داده‌ای نیست'}
          />
        </div>
        <div>
          <div className="text-sm font-bold mb-2">وضعیت کنترل کیفیت</div>
          <DataTable
            columns={[
              { key: 'disposition', header: 'وضعیت', cell: (x: DispositionRow) => (
                <Badge className={`border-transparent text-[10px] ${x.disposition === 'RESTOCK' ? 'bg-emerald-100 text-emerald-800' : x.disposition === 'SCRAP' ? 'bg-rose-100 text-rose-800' : x.disposition === 'QUARANTINE' ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-700'}`}>
                  {DISPOSITION_LABELS[x.disposition] ?? x.disposition}
                </Badge>
              ) },
              { key: 'qty', header: 'مقدار', cell: (x: DispositionRow) => <span className="text-sm">{formatFaNumber(x.qtyBase)}</span> },
              { key: 'count', header: 'ردیف', cell: (x: DispositionRow) => <span className="text-sm">{formatFaNumber(x.count)}</span> },
            ]}
            rows={r.returns.dispositions ?? []}
            rowKey={(x: DispositionRow) => x.disposition}
            empty={r.returns.byProduct.length ? '—' : 'داده‌ای نیست'}
          />
        </div>
      </div>
    </div>
  )
}

// ─── تب سود-زیان — فرمول D3 + تفکیک کالا ───
function PlTab({ r }: { r: PartnerReportJson }) {
  const pl = r.pl ?? r.profitLoss
  if (!pl) return <EmptyState text="سود-زیان برای این گزارش محاسبه نشده است" />
  const positive = pl.grossEstimatedRls >= 0
  return (
    <div className="grid gap-4">
      {pl.cogsUnavailableQtyBase > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          بهای {formatFaNumber(pl.cogsUnavailableQtyBase)} واحد پایه بدون ثبت هزینه است — برای آن‌ها بهای صفر فرض شده؛ سود تخمینی محتاطانه نیست.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="درآمد بازه" tone="default" value={<Money rls={pl.revenueRls} />} />
        <StatCard label="بهای تمام‌شده خروج‌ها" tone="default" value={<Money rls={pl.cogsRls} />} />
        <StatCard label="ارزش مرجوعی" tone="warn" value={<Money rls={pl.returnsValueRls} />} />
        <StatCard label="اعتبار هزینهٔ RESTOCK" tone="good" value={<Money rls={pl.returnsCogsRls} />} hint="فقط کالای برگشته به انبار" />
        <StatCard label="سود ناخالص تخمینی (D3)" tone={positive ? 'good' : 'bad'} value={<Money rls={pl.grossEstimatedRls} />} hint="تخمینی — مبنای تصمیم نهایی نیست" />
      </div>
      <DataTable
        columns={[
          { key: 'name', header: 'کالا', cell: (x: PlProduct) => <div><div className="text-sm font-medium">{x.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{x.sku}</div></div> },
          { key: 'revenue', header: 'درآمد', cell: (x: PlProduct) => <Money rls={x.revenueRls} className="text-sm" /> },
          { key: 'cogs', header: 'بهای تمام‌شده', cell: (x: PlProduct) => <Money rls={x.cogsRls} className="text-sm" /> },
          { key: 'returnsValue', header: 'ارزش مرجوعی', cell: (x: PlProduct) => <Money rls={x.returnsValueRls} className="text-sm text-amber-700" /> },
          { key: 'returnsCogs', header: 'اعتبار RESTOCK', cell: (x: PlProduct) => <Money rls={x.returnsCogsRls} className="text-sm text-emerald-700" /> },
          { key: 'gross', header: 'سود تخمینی', cell: (x: PlProduct) => <Money rls={x.grossEstimatedRls} className={`text-sm font-black ${x.grossEstimatedRls >= 0 ? 'text-emerald-700' : 'text-rose-600'}`} /> },
        ]}
        rows={pl.byProduct}
        rowKey={(x: PlProduct) => x.productId}
        empty="در این بازه سود-زیانی محاسبه نشد"
      />
    </div>
  )
}

// ─── تب انقضا — منقضی + نزدیک‌انقضا با افق انتخابی (D5) ───
function ExpiryTab({ r }: { r: PartnerReportJson }) {
  if (!r.expiry) return <EmptyState text="انقضا برای این گزارش درخواست نشده است" />
  const lotCols = [
    { key: 'name', header: 'کالا', cell: (x: LotRow) => <div><div className="text-sm font-medium">{x.name}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{x.sku}</div></div> },
    { key: 'wh', header: 'انبار', cell: (x: LotRow) => <span className="text-xs">{x.warehouse}</span> },
    { key: 'lot', header: 'لات', cell: (x: LotRow) => <span className="text-xs font-mono" dir="ltr">{x.lotNo}</span> },
    { key: 'rem', header: 'مانده', cell: (x: LotRow) => <span className="text-sm">{formatFaNumber(x.remainingBase)}</span> },
    { key: 'exp', header: 'انقضا', cell: (x: LotRow) => <JDate d={x.expiresAt} /> },
    { key: 'cost', header: 'بهای واحد', cell: (x: LotRow) => x.costRls != null ? <Money rls={x.costRls} className="text-xs" /> : <span className="text-xs text-muted-foreground">ثبت‌نشده</span> },
  ]
  return (
    <div className="grid gap-5">
      <div>
        <div className="text-sm font-bold mb-2 text-rose-700">منقضی‌شده ({formatFaNumber(r.expiry.expired.length)})</div>
        <DataTable columns={lotCols} rows={r.expiry.expired} rowKey={(x: LotRow) => x.id} empty="لات منقضی‌شده‌ای نیست" />
      </div>
      <div>
        <div className="text-sm font-bold mb-2 text-amber-700">نزدیک‌انقضا — افق {formatFaNumber(r.expiry.horizonDays)} روز ({formatFaNumber(r.expiry.near.length)})</div>
        <DataTable columns={lotCols} rows={r.expiry.near} rowKey={(x: LotRow) => x.id} empty="لات نزدیک‌انقضایی در این افق نیست" />
      </div>
    </div>
  )
}
