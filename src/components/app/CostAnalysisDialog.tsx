'use client'
// دیالوگ «تحلیل قیمت» — بهای تمام‌شده و پیشنهاد قیمت (فاز پورسانت — بخش ۴.۲ پرامپت)
// منبع: GET /api/pricing/cost-analysis?productId= (مجوز products.view)
import { useState } from 'react'
import { apiFetch, useApiData, Money, LoadingRows, EmptyState, formatFaNumber } from './kit'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type Analysis = {
  productId: string; sku: string; productName: string; baseUnitName: string
  averageCostRls: number | null; lastCostRls: number | null; minCostRls: number | null; maxCostRls: number | null
  currentPriceRls: number | null; currentMarginPct: number | null; targetMarginPct: number
  suggestedPriceRls: number | null
  marginAnalysis: { low: number; target: number; high: number }
  lots: Array<{ lotNo: string; costRls: number; qtyBase: number }>
}

export default function CostAnalysisDialog({ productId, onClose }: { productId: string | null; onClose: () => void }) {
  const [targetMargin, setTargetMargin] = useState('25')
  const { data, loading } = useApiData<Analysis>(
    productId ? `/api/pricing/cost-analysis?productId=${productId}&targetMargin=${encodeURIComponent(targetMargin)}` : null,
  )

  return (
    <Dialog open={!!productId} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>تحلیل قیمت — {data?.productName ?? '…'}</DialogTitle>
          <DialogDescription>
            میانگین موزون بهای لات‌ها بر اساس حجم خرید + قیمت مبنای واحد پایه — برای کالای بدون لاتِ هزینه‌دار، پیشنهاد قیمت صادر نمی‌شود
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">حاشیهٔ هدف:</span>
          <Select value={targetMargin} onValueChange={setTargetMargin}>
            <SelectTrigger className="h-8 text-xs w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['15', '20', '25', '30', '35'].map(v => <SelectItem key={v} value={v} dir="ltr">{v}٪</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {loading ? (
          <LoadingRows cols={3} />
        ) : !data ? (
          <EmptyState />
        ) : (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
              <Info label="میانگین هزینه" value={data.averageCostRls != null ? <Money rls={data.averageCostRls} /> : '—'} />
              <Info label="آخرین هزینه" value={data.lastCostRls != null ? <Money rls={data.lastCostRls} /> : '—'} />
              <Info label="کمینه / بیشینه" value={data.minCostRls != null ? `${formatFaNumber(data.minCostRls)} / ${formatFaNumber(data.maxCostRls ?? data.minCostRls)}` : '—'} />
              <Info label="قیمت فعلی واحد پایه" value={data.currentPriceRls != null ? <Money rls={data.currentPriceRls} /> : '—'} />
            </div>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <Info label={`حاشیهٔ کم (${data.marginAnalysis.low}٪)`} value={<Money rls={priceAt(data.averageCostRls, data.marginAnalysis.low)} />} />
              <Info label={`حاشیهٔ هدف (${data.marginAnalysis.target}٪)`} value={<Money rls={data.suggestedPriceRls} />} highlight />
              <Info label={`حاشیهٔ بالا (${data.marginAnalysis.high}٪)`} value={<Money rls={priceAt(data.averageCostRls, data.marginAnalysis.high)} />} />
            </div>
            <p className="text-xs mb-2">
              حاشیهٔ فعلی: {data.currentMarginPct != null ? `${formatFaNumber(data.currentMarginPct)}٪` : 'نامشخص (هزینه یا قیمت مفقود است)'}
              {' — '}
              قیمت پیشنهادی با حاشیهٔ هدف: {data.suggestedPriceRls != null ? <Money rls={data.suggestedPriceRls} /> : '—'}
            </p>
            {data.lots.length > 0 && (
              <div className="rounded-lg border overflow-x-auto max-h-48">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="p-2 text-right">لات</th>
                      <th className="p-2 text-right">بهای هر واحد پایه</th>
                      <th className="p-2 text-right">موجودی باقی</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lots.map(l => (
                      <tr key={l.lotNo} className="border-t">
                        <td className="p-2" dir="ltr">{l.lotNo}</td>
                        <td className="p-2"><Money rls={l.costRls} /></td>
                        <td className="p-2">{formatFaNumber(l.qtyBase)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>بستن</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function priceAt(avgCostRls: number | null, marginPct: number): number | null {
  if (avgCostRls == null || marginPct >= 100 || marginPct <= 0) return null
  return Math.round(avgCostRls / (1 - marginPct / 100))
}

function Info({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border p-2 ${highlight ? 'bg-emerald-50 border-emerald-200' : 'bg-stone-50'}`}>
      <div className="text-[10px] text-muted-foreground mb-1">{label}</div>
      <div className={`text-sm font-bold ${highlight ? 'text-emerald-700' : ''}`}>{value}</div>
    </div>
  )
}
