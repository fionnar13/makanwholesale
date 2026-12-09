'use client'
// «پورسانت من» — تب اپ ویزیتور (فاز پورسانت — بخش ۴.۱ پرامپت کارفرما)
// منبع: GET /api/commissions/me (مجوز commissions.view.own) — خلاصهٔ مجموع/پرداخت‌شده/در انتظار + جدول با فیلتر
import { useState } from 'react'
import { apiFetch, useApiData, Money, JDate, StatCard, LoadingRows, EmptyState } from './kit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RefreshCw } from 'lucide-react'
import { formatFaNumber } from './kit'

type CommissionItem = {
  id: string
  orderId: string
  order?: { orderNo?: string } | null
  baseAmountRls: number
  rateBp: number
  amountRls: number
  status: string
  createdAt: string
  partner?: { businessName?: string } | null
}

type MeData = {
  totals: { count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number }
  items: CommissionItem[]
}

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  PENDING: 'در انتظار پرداخت',
  PAID: 'پرداخت شده',
  CANCELLED: 'لغو شده',
}

export default function VisitorCommissionsView() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('all')
  const qs = new URLSearchParams()
  if (from) qs.set('from', new Date(from).toISOString())
  if (to) qs.set('to', new Date(to).toISOString())
  if (status !== 'all') qs.set('status', status)
  const { data, loading, reload } = useApiData<MeData>(`/api/commissions/me?${qs.toString()}`)

  return (
    <div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <StatCard label="مجموع پورسانت" value={<Money rls={data?.totals.amountRls ?? 0} />} />
        <StatCard label="پرداخت‌شده" value={<Money rls={data?.totals.paidRls ?? 0} />} tone="good" />
        <StatCard label="در انتظار" value={<Money rls={data?.totals.pendingRls ?? 0} />} tone="warn" />
      </div>

      <div className="flex flex-wrap items-end gap-2 mb-3">
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">از تاریخ</label>
          <Input type="date" value={from} onChange={e => setFrom(e.target.value)} className="h-8 text-xs w-36" />
        </div>
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">تا تاریخ</label>
          <Input type="date" value={to} onChange={e => setTo(e.target.value)} className="h-8 text-xs w-36" />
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
        <Button variant="outline" size="sm" onClick={reload} className="h-8"><RefreshCw className="h-3.5 w-3.5 ml-1" /> به‌روزرسانی</Button>
      </div>

      {loading ? (
        <LoadingRows cols={6} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState text="پورسانتی در این بازه ثبت نشده — پس از تسویهٔ سفارش‌های شما محاسبه می‌شود" />
      ) : (
        <div className="rounded-lg border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">تاریخ</th>
                <th className="p-2 text-right">شریک</th>
                <th className="p-2 text-right">سفارش</th>
                <th className="p-2 text-right">مبلغ فروش</th>
                <th className="p-2 text-right">نرخ</th>
                <th className="p-2 text-right">پورسانت</th>
                <th className="p-2 text-right">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map(c => (
                <tr key={c.id} className="border-t">
                  <td className="p-2 text-xs"><JDate d={c.createdAt} /></td>
                  <td className="p-2 text-xs">{c.partner?.businessName ?? 'بدون شریک (کارفرما)'}</td>
                  <td className="p-2 text-xs" dir="ltr">{c.order?.orderNo ?? '—'}</td>
                  <td className="p-2"><Money rls={c.baseAmountRls} /></td>
                  <td className="p-2 text-xs" dir="ltr">{formatFaNumber(c.rateBp / 100)}٪</td>
                  <td className="p-2 font-bold"><Money rls={c.amountRls} /></td>
                  <td className="p-2 text-xs">{COMMISSION_STATUS_LABELS[c.status] ?? c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export { apiFetch }
