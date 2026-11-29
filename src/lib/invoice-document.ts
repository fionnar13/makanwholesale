// سند فاکتور — مدل نمایش، قالب HTML قابل چاپ و متن تلگرام (فاز ۲ — بخش B)
// همهٔ توابع این فایل خالص هستند (بدون دیتابیس) — ورودی اشیاء ساده است.
// نقطهٔ دادهٔ واحد: buildInvoiceModel — هم HTML، هم JSON صفحهٔ فاکتور، هم متن تلگرام
//   و هم PDF (بخش بعدی) از همین مدل تغذیه می‌شوند تا هیچ مسیری عدد/متن موازی نسازد.
import { formatRial, formatToman, jalaliDateTime } from '@/lib/format'

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'پیش‌نمایش (قطعی نشده)',
  ISSUED: 'صادر شده',
  PAID: 'پرداخت شده',
  CANCELLED: 'ابطال شده',
}

export type InvoiceItemLine = {
  id: string
  productName: string
  unitName: string
  qtyBase: number
  unitPriceRls: number
  lineTotalRls: number
  scope?: string | null
}

export type InvoiceModel = {
  invoiceNo: string
  status: string
  statusLabel: string
  issuedAt: string
  orderId: string
  orderNo: string
  orderStatus: string
  payMethod: string | null
  paidAt: string | null
  deliveredAt: string | null
  customer: { name: string; code: string; phone: string; address: string | null }
  items: InvoiceItemLine[]
  itemsCount: number
  itemsCountBase: number
  totalRls: number
  totalToman: string
  totalRlsText: string
  note: string | null
  siteName: string
}

type OrderShape = {
  id: string
  orderNo: string
  status: string
  payMethod: string | null
  paidAt: Date | string | null
  deliveredAt: Date | string | null
  totalRls: number
  itemsCountBase: number
  notes?: string | null
  customer: { shopName: string; code: string; phone: string; address?: string | null }
  items: Array<{
    id: string
    unitName?: string
    qtyBase: number
    unitPriceRls: number
    lineTotalRls: number
    priceSnapshotJson?: string | null
    product?: { name: string } | null
  }>
}

const iso = (d: Date | string | null): string | null =>
  d == null ? null : typeof d === 'string' ? d : d.toISOString()

/** ساخت مدل فاکتور از سفارش + فاکتور — خالص و بدون دیتابیس */
export function buildInvoiceModel(
  order: OrderShape,
  invoice: { invoiceNo: string; status: string; issuedAt: Date | string; note?: string | null; totalRls: number },
  siteName = 'بنکداری هوشمند',
): InvoiceModel {
  const items: InvoiceItemLine[] = order.items.map(i => {
    let scope: string | null = null
    try {
      const snap = typeof i.priceSnapshotJson === 'string' && i.priceSnapshotJson ? JSON.parse(i.priceSnapshotJson) : null
      scope = (snap?.scope as string) ?? null
    } catch { scope = null }
    return {
      id: i.id,
      productName: i.product?.name ?? '—',
      unitName: i.unitName ?? '—',
      qtyBase: i.qtyBase,
      unitPriceRls: i.unitPriceRls,
      lineTotalRls: i.lineTotalRls,
      scope,
    }
  })
  return {
    invoiceNo: invoice.invoiceNo,
    status: invoice.status,
    statusLabel: INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status,
    issuedAt: iso(invoice.issuedAt) ?? new Date().toISOString(),
    orderId: order.id,
    orderNo: order.orderNo,
    orderStatus: order.status,
    payMethod: order.payMethod ?? null,
    paidAt: iso(order.paidAt),
    deliveredAt: iso(order.deliveredAt),
    customer: {
      name: order.customer.shopName,
      code: order.customer.code,
      phone: order.customer.phone,
      address: order.customer.address ?? null,
    },
    items,
    itemsCount: items.length,
    itemsCountBase: order.itemsCountBase,
    totalRls: invoice.totalRls,
    totalToman: formatToman(invoice.totalRls),
    totalRlsText: formatRial(invoice.totalRls),
    note: invoice.note ?? order.notes ?? null,
    siteName,
  }
}

/** فرار امن HTML — هر متن دیتابیسی قبل از ورود به قالب از این می‌گذرد */
export function escapeHtml(v: string | null | undefined): string {
  if (v == null) return ''
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const SCOPE_LABELS: Record<string, string> = {
  DEFAULT: 'عمومی',
  CUSTOMER: 'اختصاصی',
  GROUP: 'گروه',
}

/**
 * قالب HTML قابل چاپ فاکتور — خودکفا (استایل inline + @media print).
 * فونت Vazirmatn از /fonts (پوشهٔ public) — در نبودش Tahoma جایگزین است.
 */
export function renderInvoiceHtml(m: InvoiceModel): string {
  const e = escapeHtml
  const rows = m.items.map((i, idx) => `
        <tr>
          <td class="num">${idx + 1}</td>
          <td>${e(i.productName)}</td>
          <td>${e(i.unitName)}</td>
          <td class="num">${i.qtyBase.toLocaleString('fa-IR')}</td>
          <td class="num">${i.unitPriceRls.toLocaleString('fa-IR')}</td>
          <td class="num strong">${i.lineTotalRls.toLocaleString('fa-IR')}</td>
        </tr>`).join('')

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>فاکتور ${e(m.invoiceNo)}</title>
<style>
  @font-face { font-family: 'Vazirmatn'; src: url('/fonts/Vazirmatn-Regular.ttf') format('truetype'); font-weight: normal; }
  @font-face { font-family: 'Vazirmatn'; src: url('/fonts/Vazirmatn-Bold.ttf') format('truetype'); font-weight: bold; }
  * { box-sizing: border-box; }
  body { font-family: 'Vazirmatn', Tahoma, sans-serif; margin: 0; padding: 24px; background: #f5f5f4; color: #1c1917; }
  .sheet { max-width: 800px; margin: 0 auto; background: #fff; border: 1px solid #e7e5e4; border-radius: 12px; padding: 28px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #059669; padding-bottom: 14px; }
  .brand { font-size: 20px; font-weight: 800; color: #065f46; }
  .brand small { display: block; font-size: 11px; font-weight: 400; color: #6b7280; margin-top: 2px; }
  .meta { text-align: left; font-size: 12px; color: #57534e; line-height: 1.9; }
  .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .badge.DRAFT { background: #fef3c7; color: #92400e; }
  .badge.ISSUED { background: #d1fae5; color: #065f46; }
  .badge.PAID { background: #dbeafe; color: #1e40af; }
  .badge.CANCELLED { background: #fee2e2; color: #991b1b; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 18px 0; }
  .card { border: 1px solid #e7e5e4; border-radius: 10px; padding: 12px 14px; font-size: 13px; }
  .card h3 { margin: 0 0 6px; font-size: 11px; color: #78716c; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #f0fdf4; color: #065f46; padding: 8px; border-bottom: 1px solid #d1d5db; text-align: right; font-size: 12px; }
  td { padding: 8px; border-bottom: 1px solid #f0f0ef; }
  td.num { text-align: left; font-variant-numeric: tabular-nums; }
  td.strong { font-weight: 700; }
  tfoot td { font-weight: 800; background: #f0fdf4; font-size: 14px; }
  .total-line { display: flex; justify-content: space-between; margin-top: 16px; padding: 12px 16px; border: 1px dashed #059669; border-radius: 10px; font-size: 15px; }
  .total-line b { font-size: 18px; }
  .note { margin-top: 12px; font-size: 12px; color: #57534e; background: #fafaf9; border-radius: 8px; padding: 10px 12px; }
  .foot { margin-top: 22px; display: flex; justify-content: space-between; font-size: 11px; color: #a8a29e; }
  @media print {
    body { background: #fff; padding: 0; }
    .sheet { border: none; border-radius: 0; max-width: none; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div class="brand">${e(m.siteName)}<small>فاکتور فروش</small></div>
      <div class="meta">
        شمارهٔ فاکتور: <b dir="ltr">${e(m.invoiceNo)}</b> <span class="badge ${e(m.status)}">${e(m.statusLabel)}</span><br />
        شمارهٔ سفارش: <span dir="ltr">${e(m.orderNo)}</span> | تاریخ صدور: ${jalaliDateTime(m.issuedAt)}
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>مشتری</h3>
        <b>${e(m.customer.name)}</b> (کد: <span dir="ltr">${e(m.customer.code)}</span>)<br />
        تلفن: <span dir="ltr">${e(m.customer.phone)}</span>
        ${m.customer.address ? `<br />نشانی: ${e(m.customer.address)}` : ''}
      </div>
      <div class="card">
        <h3>اقلام و پرداخت</h3>
        ${m.itemsCount.toLocaleString('fa-IR')} قلم (${m.itemsCountBase.toLocaleString('fa-IR')} واحد پایه)<br />
        روش پرداخت: ${m.payMethod === 'CREDIT' ? 'اعتباری' : m.payMethod === 'CASH' ? 'نقدی' : m.payMethod === 'TRANSFER' ? 'کارت‌به‌کارت/انتقالی' : '—'}
      </div>
    </div>
    <table>
      <thead>
        <tr><th>#</th><th>کالا</th><th>واحد</th><th>مقدار (پایه)</th><th>قیمت واحد (ریال)</th><th>مبلغ خط (ریال)</th></tr>
      </thead>
      <tbody>${rows}
      </tbody>
      <tfoot>
        <tr><td colspan="5">جمع کل فاکتور</td><td class="num strong">${m.totalRls.toLocaleString('fa-IR')}</td></tr>
      </tfoot>
    </table>
    <div class="total-line"><span>مبلغ قابل پرداخت</span><b>${e(m.totalRlsText)} <small>(معادل ${e(m.totalToman)} تومان)</small></b></div>
    ${m.note ? `<div class="note">یادداشت: ${e(m.note)}</div>` : ''}
    <div class="foot">
      <span>این فاکتور به‌صورت الکترونیکی صادر شده است — امضا و مهر معتبر است</span>
      <span dir="ltr">${e(m.invoiceNo)}</span>
    </div>
  </div>
</body>
</html>`
}

/** متن تلگرام فاکتور — parse_mode: HTML (فرار الزامی) */
export function renderInvoiceTelegramText(m: InvoiceModel): string {
  const e = escapeHtml
  return [
    `🧾 <b>فاکتور ${e(m.invoiceNo)}</b> (${e(m.statusLabel)})`,
    `مشتری: ${e(m.customer.name)} — کد ${e(m.customer.code)}`,
    `سفارش: ${e(m.orderNo)} | اقلام: ${m.itemsCount} قلم`,
    `مبلغ کل: ${e(m.totalRlsText)} (${e(m.totalToman)} تومان)`,
    `تاریخ صدور: ${jalaliDateTime(m.issuedAt)}`,
    '',
    m.status === 'DRAFT'
      ? '⚠️ این فاکتور پیش‌نمایش است و پس از تحویل سفارش قطعی می‌شود'
      : `مشاهدهٔ فاکتور: /orders/${e(m.orderId)}/invoice`,
  ].join('\n')
}
