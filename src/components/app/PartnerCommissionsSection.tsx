'use client'
// بخش «پورسانت ویزیتورها» در پنل شریک تجاری (فاز پورسانت — بخش ۴.۳ پرامپت، اولویت پایین)
// «هر شریک باید بداند چه کسی (کدام ویزیتور) چقدر از او طلب دارد» — منبع:
// GET /api/commissions/report (مجوز reports.view.own شریک — scoping روی سرور اجباری است)
import { useState } from 'react'
import { apiFetch, useApiData, Money, StatCard, LoadingRows, EmptyState } from './kit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RefreshCw } from 'lucide-react'
import { formatFaNumber } from './kit'

type VisitorCommission = { visitorId: string; visitorName: string; amountRls: number; status: string }
type PartnerSlice = {
  partnerId: string | null; partnerName: string
  salesRls: number; commissionsRls: number; paidRls: number; pendingRls: number
  visitorCommissions: VisitorCommission[]
}
type ReportData = {
  byPartner: PartnerSlice[]
  totals: { count: number; baseAmountRls: number; amountRls: number; paidRls: number; pendingRls: number }
}

const STATUS_LABELS: Record<string, string> = { PENDING: 'در انتظار پرداخت', PAID: 'پرداخت شده', CANCELLED: 'لغو شده' }

export default function PartnerCommissionsSection() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const qs = new URLSearchParams()
  if (from) qs.set('from', new Date(from).toISOString())
  if (to) qs.set('to', new Date(to).toISOString())
  const { data, loading, reload } = useApiData<ReportData>(`/api/commissions/report?${qs.toString()}`)

  return (
    <div className="mt-6 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-base font-bold">پورسانت ویزیتورها — بدهی ما به فروشندگان</h2>
        <div className="flex flex-wrap items-end gap-2">
          <Input type="date" value={from} onChange={e => setFrom(e.target.value)} className="h-8 text-xs w-36" />
          <Input type="date" value={to} onChange={e => setTo(e.target.value)} className="h-8 text-xs w-36" />
          <Button variant="outline" size="sm" onClick={reload} className="h-8"><RefreshCw className="h-3.5 w-3.5 ml-1" /> به‌روزرسانی</Button>
        </div>
      </div>

      {loading ? (
        <LoadingRows cols={4} />
      ) : !data || data.byPartner.length === 0 ? (
        <EmptyState text="پورسانتی برای کالاهای شما در این بازه محاسبه نشده است" />
      ) : (
        data.byPartner.map(p => (
          <div key={p.partnerId ?? 'none'} className="mb-4">
            <div className="grid grid-cols-3 gap-2 mb-2">
              <StatCard label="فروش کالاهای شما (پایه پورسانت)" value={<Money rls={p.salesRls} />} />
              <StatCard label="پرداخت‌شده به ویزیتورها" value={<Money rls={p.paidRls} />} tone="good" />
              <StatCard label="در انتظار پرداخت" value={<Money rls={p.pendingRls} />} tone="warn" />
            </div>
            {p.visitorCommissions.length === 0 ? (
              <EmptyState text="برای این بازه پورسانت ویزیتوری ثبت نشده" />
            ) : (
              <div className="rounded-lg border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="p-2 text-right">ویزیتور</th>
                      <th className="p-2 text-right">وضعیت</th>
                      <th className="p-2 text-right">مبلغ پورسانت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.visitorCommissions.map((v, i) => (
                      <tr key={`${v.visitorId}|${v.status}|${i}`} className="border-t">
                        <td className="p-2 text-xs font-medium">{v.visitorName}</td>
                        <td className="p-2 text-xs">{STATUS_LABELS[v.status] ?? v.status}</td>
                        <td className="p-2 font-bold"><Money rls={v.amountRls} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  )
}
