'use client'
// صفحهٔ فاکتور سفارش — قابل چاپ با دکمه‌های چاپ/PDF/تلگرام (فاز ۲ — بخش B)
// مسیر: /orders/[id]/invoice — خارج از اپ تک‌صفحه‌ای؛ احراز هویت با همان کوکی نشست
// داده از GET /api/orders/[id]/invoice?format=json (مدل واحد — همان اعداد HTML/PDF/تلگرام)
import { useState } from 'react'
import { useParams } from 'next/navigation'
import { apiFetch, useApiData, Spinner } from '@/components/app/kit'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { ArrowRight, Printer, FileDown, Send, ExternalLink } from 'lucide-react'
import type { InvoiceModel } from '@/lib/invoice-document'

type InvoiceApiModel = InvoiceModel & { invoiceAction: string; ledgerWritten: boolean }

const STATUS_CLASS: Record<string, string> = {
  DRAFT: 'bg-amber-100 text-amber-800',
  ISSUED: 'bg-emerald-100 text-emerald-800',
  PAID: 'bg-sky-100 text-sky-800',
  CANCELLED: 'bg-rose-100 text-rose-800',
}

const PAY_LABELS: Record<string, string> = { CREDIT: 'اعتباری', CASH: 'نقدی', TRANSFER: 'کارت‌به‌کارت/انتقالی' }

export default function OrderInvoicePage() {
  const params = useParams<{ id: string }>()
  const id = params?.id
  const { data: m, loading, error } = useApiData<InvoiceApiModel>(id ? `/api/orders/${id}/invoice?format=json` : null)
  const [busy, setBusy] = useState(false)

  const sendTelegram = async () => {
    if (!id) return
    setBusy(true)
    try {
      const res = await apiFetch<{ sent: boolean; error: string | null }>(`/api/orders/${id}/invoice/send`, { method: 'POST', body: '{}' })
      if (res.sent) toast.success('فاکتور با تلگرام ارسال شد')
      else toast.error(`ارسال تلگرام ناموفق: ${res.error ?? 'خطای نامشخص'}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ارسال ناموفق بود')
    } finally {
      setBusy(false)
    }
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100 p-6">
        <div className="bg-white rounded-xl border p-8 max-w-md text-center grid gap-4">
          <p className="text-sm text-rose-600">{error}</p>
          <a href="/" className="text-sm text-emerald-700 font-bold hover:underline">ورود به سامانه</a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-stone-100 py-6 invoice-page">
      {/* ابزارک‌ها — در چاپ مخفی می‌شوند */}
      <div className="no-print max-w-[800px] mx-auto mb-4 flex flex-wrap items-center gap-2">
        <a href={id ? `/orders/${id}/invoice/pdf` : '#'} target="_blank" rel="noreferrer">
          <Button variant="outline" size="sm"><FileDown className="h-4 w-4 ml-1" /> دانلود PDF</Button>
        </a>
        <Button variant="outline" size="sm" onClick={sendTelegram} disabled={!!busy}><Send className="h-4 w-4 ml-1" /> ارسال تلگرام</Button>
        <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4 ml-1" /> چاپ</Button>
        <Button variant="ghost" size="sm" onClick={() => { if (typeof window !== 'undefined' && window.history.length > 1) window.history.back() }}>
          <ArrowRight className="h-4 w-4 ml-1" /> بازگشت
        </Button>
        <span className="flex-1" />
        <a href={`/api/orders/${id}/invoice`} target="_blank" rel="noreferrer" className="text-xs text-stone-500 hover:text-emerald-700 flex items-center gap-1">
          نسخهٔ HTML استاندارد <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {loading && <Spinner />}
      {m && (
        <div className="invoice-sheet bg-white max-w-[800px] mx-auto rounded-xl border border-stone-200 shadow-sm" dir="rtl">
          {/* سرصفحه */}
          <div className="flex justify-between items-start border-b-2 border-emerald-600 px-7 pt-6 pb-4">
            <div>
              <div className="text-xl font-black text-emerald-800">{m.siteName}</div>
              <div className="text-[11px] text-stone-500 mt-1">فاکتور فروش</div>
            </div>
            <div className="text-left text-xs text-stone-600 leading-6">
              <div>
                شمارهٔ فاکتور: <b className="font-mono" dir="ltr">{m.invoiceNo}</b>{' '}
                <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS_CLASS[m.status] ?? ''}`}>{m.statusLabel}</span>
              </div>
              <div>شمارهٔ سفارش: <span className="font-mono" dir="ltr">{m.orderNo}</span> | تاریخ صدور: {new Intl.DateTimeFormat('fa-IR', { calendar: 'persian', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(m.issuedAt))}</div>
            </div>
          </div>

          {m.status === 'DRAFT' && (
            <div className="no-print mx-7 mt-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2">
              ⚠️ این فاکتور پیش‌نمایش است — پس از تحویل سفارش قطعی می‌شود و سند بدهی ثبت می‌گردد.
            </div>
          )}

          {/* کارت‌ها */}
          <div className="grid sm:grid-cols-2 gap-3 px-7 py-4 text-sm">
            <div className="rounded-lg border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 mb-1 font-bold">مشتری</div>
              <b>{m.customer.name}</b> <span className="text-xs text-stone-500">(کد: <span dir="ltr">{m.customer.code}</span>)</span>
              <div className="text-xs text-stone-600">تلفن: <span dir="ltr">{m.customer.phone}</span></div>
              {m.customer.address && <div className="text-xs text-stone-600">نشانی: {m.customer.address}</div>}
            </div>
            <div className="rounded-lg border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 mb-1 font-bold">اقلام و پرداخت</div>
              <div>{new Intl.NumberFormat('fa-IR').format(m.itemsCount)} قلم ({new Intl.NumberFormat('fa-IR').format(m.itemsCountBase)} واحد پایه)</div>
              <div className="text-xs text-stone-600">روش پرداخت: {m.payMethod ? PAY_LABELS[m.payMethod] ?? m.payMethod : '—'}</div>
            </div>
          </div>

          {/* جدول اقلام */}
          <div className="px-7 pb-4">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-emerald-50 text-emerald-800">
                  <th className="p-2 text-right font-bold text-xs border-b border-stone-300">#</th>
                  <th className="p-2 text-right font-bold text-xs border-b border-stone-300">کالا</th>
                  <th className="p-2 text-right font-bold text-xs border-b border-stone-300">واحد</th>
                  <th className="p-2 text-left font-bold text-xs border-b border-stone-300">مقدار (پایه)</th>
                  <th className="p-2 text-left font-bold text-xs border-b border-stone-300">قیمت واحد (ریال)</th>
                  <th className="p-2 text-left font-bold text-xs border-b border-stone-300">مبلغ خط (ریال)</th>
                </tr>
              </thead>
              <tbody>
                {m.items.map((i, idx) => (
                  <tr key={i.id} className="border-b border-stone-100">
                    <td className="p-2 text-xs">{idx + 1}</td>
                    <td className="p-2">{i.productName}</td>
                    <td className="p-2 text-xs">{i.unitName}</td>
                    <td className="p-2 text-left text-xs tabular-nums">{new Intl.NumberFormat('fa-IR').format(i.qtyBase)}</td>
                    <td className="p-2 text-left text-xs tabular-nums">{new Intl.NumberFormat('fa-IR').format(i.unitPriceRls)}</td>
                    <td className="p-2 text-left text-xs tabular-nums font-bold">{new Intl.NumberFormat('fa-IR').format(i.lineTotalRls)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50 font-black">
                  <td colSpan={5} className="p-2 text-xs">جمع کل فاکتور</td>
                  <td className="p-2 text-left text-sm tabular-nums">{new Intl.NumberFormat('fa-IR').format(m.totalRls)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* جمع کل */}
          <div className="mx-7 mb-4 flex justify-between items-center border border-dashed border-emerald-600 rounded-lg px-4 py-3">
            <span className="text-sm font-bold">مبلغ قابل پرداخت</span>
            <span className="text-lg font-black">{m.totalRlsText} <small className="font-medium text-stone-500">(معادل {m.totalToman})</small></span>
          </div>

          {m.note && (
            <div className="mx-7 mb-4 text-xs text-stone-600 bg-stone-50 rounded-lg px-3 py-2">یادداشت: {m.note}</div>
          )}

          <div className="flex justify-between text-[11px] text-stone-400 px-7 pb-6">
            <span>این فاکتور به‌صورت الکترونیکی صادر شده است — امضا و مهر معتبر است</span>
            <span className="font-mono" dir="ltr">{m.invoiceNo}</span>
          </div>
        </div>
      )}

      {/* چاپ: فقط سند — ابزارک‌ها و پس‌زمینه حذف */}
      <style>{`
        @media print {
          body { background: #fff !important; }
          .no-print { display: none !important; }
          .invoice-page { padding: 0 !important; background: #fff !important; }
          .invoice-sheet { max-width: none !important; margin: 0 !important; border-radius: 0 !important; border: none !important; box-shadow: none !important; }
          @page { size: A4; margin: 12mm; }
        }
      `}</style>
    </div>
  )
}
