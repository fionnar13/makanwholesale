'use client'
// پورسانت‌ها — نمای مدیر/مدیر فروش (فاز پورسانت — بخش ۴.۲ پرامپت)
// منبع: GET /api/commissions/summary + /api/commissions — پرداخت: POST /api/commissions/[id]/pay
// محاسبهٔ مجدد: POST /api/commissions/recalculate (فقط commissions.manage)
import { useState } from 'react'
import { apiFetch, useApiData, Money, JDate, StatCard, LoadingRows, EmptyState, formatFaNumber } from './kit'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { RefreshCw, BadgeDollarSign, Calculator } from 'lucide-react'
import { toast } from 'sonner'
import type { SessionUserLike } from './types'

type SummaryRow = {
  visitorId: string; visitorName: string; partnerId: string | null; partnerName: string | null
  count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number
}
type SummaryData = { rows: SummaryRow[]; totals: { count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number } }
type CommissionItem = {
  id: string; baseAmountRls: number; rateBp: number; amountRls: number; status: string; role: string; createdAt: string
  visitor?: { name?: string } | null
  partner?: { businessName?: string } | null
  order?: { orderNo?: string } | null
}
type ListData = { count: number; items: CommissionItem[] }

export default function CommissionsView({ user }: { user: SessionUserLike }) {
  const canPay = user.permissions.includes('commissions.pay')
  const canManage = user.permissions.includes('commissions.manage')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('all')
  const [paying, setPaying] = useState<CommissionItem | null>(null)
  const [payNotes, setPayNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const qs = new URLSearchParams()
  if (from) qs.set('from', new Date(from).toISOString())
  if (to) qs.set('to', new Date(to).toISOString())
  if (status !== 'all') qs.set('status', status)
  const query = qs.toString()
  const { data: summary, loading: loadingSummary, reload: reloadSummary } = useApiData<SummaryData>(`/api/commissions/summary?${query}`)
  const { data: list, loading: loadingList, reload: reloadList } = useApiData<ListData>(`/api/commissions?${query}`)
  const reloadAll = () => { reloadSummary(); reloadList() }

  const doPay = async () => {
    if (!paying) return
    setBusy(true)
    try {
      await apiFetch(`/api/commissions/${paying.id}/pay`, { method: 'POST', body: JSON.stringify({ notes: payNotes || null }) })
      toast.success('پرداخت پورسانت ثبت شد')
      setPaying(null)
      setPayNotes('')
      reloadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ثبت پرداخت')
    } finally { setBusy(false) }
  }

  const doRecalc = async () => {
    if (!from || !to) {
      toast.error('برای محاسبهٔ مجدد، بازهٔ از/تا را انتخاب کنید')
      return
    }
    setBusy(true)
    try {
      const qsRecalc = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString() })
      const res = await apiFetch<{ orders: number; created: number }>(`/api/commissions/recalculate?${qsRecalc.toString()}`, { method: 'POST' })
      toast.success(`محاسبهٔ مجدد انجام شد — ${res.orders} سفارش، ${res.created} ردیف بازسازی`)
      reloadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در محاسبهٔ مجدد')
    } finally { setBusy(false) }
  }

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
        <StatCard label="فروش پایه بازه" value={<Money rls={summary?.totals.baseAmountRls ?? 0} />} />
        <StatCard label="مجموع پورسانت" value={<Money rls={summary?.totals.amountRls ?? 0} />} />
        <StatCard label="پرداخت‌شده" value={<Money rls={summary?.totals.paidRls ?? 0} />} tone="good" />
        <StatCard label="در انتظار پرداخت" value={<Money rls={summary?.totals.pendingRls ?? 0} />} tone="warn" />
      </div>

      <div className="flex flex-wrap items-end gap-2 mb-3">
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">از تاریخ</label>
          <DatePicker size="sm" className="w-36" value={from} onChange={setFrom} ariaLabel="از تاریخ" />
        </div>
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">تا تاریخ</label>
          <DatePicker size="sm" className="w-36" value={to} onChange={setTo} ariaLabel="تا تاریخ" />
        </div>
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">وضعیت</label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-8 text-xs w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="PENDING">در انتظار پرداخت</SelectItem>
              <SelectItem value="PAID">پرداخت شده</SelectItem>
              <SelectItem value="CANCELLED">لغو شده</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" onClick={reloadAll} className="h-8"><RefreshCw className="h-3.5 w-3.5 ml-1" /> به‌روزرسانی</Button>
        {canManage && (
          <Button variant="outline" size="sm" onClick={doRecalc} disabled={busy} className="h-8">
            <Calculator className="h-3.5 w-3.5 ml-1" /> محاسبهٔ مجدد بازه (فقط در انتظار پرداخت)
          </Button>
        )}
      </div>

      {/* جدول خلاصهٔ Visitor × Partner — «چه کسی به چه کسی چقدر» */}
      <h3 className="text-sm font-bold mb-2">خلاصهٔ ویزیتور × شریک</h3>
      {loadingSummary ? (
        <LoadingRows cols={7} />
      ) : !summary || summary.rows.length === 0 ? (
        <EmptyState text="پورسانتی در این بازه ثبت نشده" />
      ) : (
        <div className="rounded-lg border overflow-x-auto mb-5">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">ویزیتور</th>
                <th className="p-2 text-right">شریک</th>
                <th className="p-2 text-right">تعداد ردیف</th>
                <th className="p-2 text-right">فروش پایه</th>
                <th className="p-2 text-right">پورسانت</th>
                <th className="p-2 text-right">پرداخت‌شده</th>
                <th className="p-2 text-right">در انتظار</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map(r => (
                <tr key={`${r.visitorId}|${r.partnerId ?? ''}`} className="border-t">
                  <td className="p-2 text-xs font-medium">{r.visitorName}</td>
                  <td className="p-2 text-xs">{r.partnerName ?? 'بدون شریک (کارفرما)'}</td>
                  <td className="p-2 text-xs">{formatFaNumber(r.count)}</td>
                  <td className="p-2"><Money rls={r.baseAmountRls} /></td>
                  <td className="p-2 font-bold"><Money rls={r.amountRls} /></td>
                  <td className="p-2 text-emerald-700"><Money rls={r.paidRls} /></td>
                  <td className="p-2 text-amber-700"><Money rls={r.pendingRls} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* جدول ریز ردیف‌ها */}
      <h3 className="text-sm font-bold mb-2">ریز ردیف‌ها</h3>
      {loadingList ? (
        <LoadingRows cols={8} />
      ) : !list || list.items.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="rounded-lg border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">تاریخ</th>
                <th className="p-2 text-right">ویزیتور</th>
                <th className="p-2 text-right">شریک</th>
                <th className="p-2 text-right">سفارش</th>
                <th className="p-2 text-right">فروش پایه</th>
                <th className="p-2 text-right">نرخ</th>
                <th className="p-2 text-right">پورسانت</th>
                <th className="p-2 text-right">وضعیت / اقدام</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map(c => (
                <tr key={c.id} className="border-t">
                  <td className="p-2 text-xs"><JDate d={c.createdAt} /></td>
                  <td className="p-2 text-xs">{c.visitor?.name ?? '—'}</td>
                  <td className="p-2 text-xs">{c.partner?.businessName ?? 'بدون شریک (کارفرما)'}</td>
                  <td className="p-2 text-xs" dir="ltr">{c.order?.orderNo ?? '—'}</td>
                  <td className="p-2"><Money rls={c.baseAmountRls} /></td>
                  <td className="p-2 text-xs" dir="ltr">{formatFaNumber(c.rateBp / 100)}٪</td>
                  <td className="p-2 font-bold"><Money rls={c.amountRls} /></td>
                  <td className="p-2 text-xs">
                    {c.status === 'PENDING' && canPay ? (
                      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPaying(c)}>
                        <BadgeDollarSign className="h-3.5 w-3.5 ml-1" /> ثبت پرداخت
                      </Button>
                    ) : c.status === 'PENDING' ? 'در انتظار پرداخت' : c.status === 'PAID' ? (
                      <span className="text-emerald-700">پرداخت شده</span>
                    ) : (
                      <span className="text-muted-foreground">لغو شده</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!paying} onOpenChange={v => !v && setPaying(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>ثبت پرداخت پورسانت</DialogTitle>
            <DialogDescription>
              پورسانت {paying?.visitor?.name} — شریک «{paying?.partner?.businessName ?? 'بدون شریک'}» به مبلغ <Money rls={paying?.amountRls ?? 0} />
            </DialogDescription>
          </DialogHeader>
          <Input placeholder="یادداشت اختیاری (شماره سند/مرجع)" value={payNotes} onChange={e => setPayNotes(e.target.value)} />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setPaying(null)}>انصراف</Button>
            <Button size="sm" onClick={doPay} disabled={busy}>ثبت پرداخت</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
