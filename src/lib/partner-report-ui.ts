// لایهٔ نمایش گزارش شریک تجاری — فاز ۳ بخش D (d4) — خالص و بدون React
// مشترک بین PartnerDashboard (me/reports) و PartnerReportView ([id]/reports تیم داخلی)
//
// وظایف این ماژول:
//   • تایپ‌های JSON پاسخ دو مسیر گزارش (همان شکل buildPartnerReport در lib/partner-reports.ts
//     پس از سریال‌سازی — Date→ISO string و alias profitLoss از d3)
//   • نگاشت تب→دیتاست CSV (قرارداد format=csv فقط برای خروجی — d3)
//   • سازندهٔ HTML مستقل چاپ/PDF — خروجی PDF سمت کلاینت با «چاپ مرورگر» انجام می‌شود
//     (قاعدهٔ پایدار: سمت سرور format فقط csv|xlsx است؛ پس PDF هیچ پارامتر API جدیدی ندارد)
// همهٔ توابع hermetic و بدون وابستگی به DB — تست: tests/unit/partner-report-ui.test.mts
import { formatFaNumber, formatToman, jalaliDate, DISPOSITION_LABELS } from '@/lib/format'

// ─── تایپ‌های JSON پاسخ گزارش (سمت کلاینت) ───

export type ReasonAgg = { reason: string; qtyBase: number; count: number }

export type InventoryRowJson = {
  productId: string
  name: string
  sku: string
  baseUnitName: string
  physicalBase: number
  reservedBase: number
  availableBase: number
}

export type SalesRowJson = { productId: string; name: string; sku: string; qtyBase: number; revenueRls: number }

export type ReturnsRowJson = {
  productId: string
  name: string
  sku: string
  qtyBase: number
  count: number
  /** فقط با reasons=1 — تفکیک دلیل همین کالا */
  reasons?: ReasonAgg[]
}

export type DispositionJson = { disposition: string; qtyBase: number; count: number }

export type ProfitLossJson = {
  revenueRls: number
  cogsRls: number
  returnsValueRls: number
  returnsCogsRls: number
  /** سود ناخالص تخمینی — همیشه با برچسب «تخمینی» (فرمول D3) */
  grossEstimatedRls: number
  byProduct: Array<{ productId: string; name: string; sku: string; baseUnitName: string } & Omit<ProfitLossJson, 'byProduct'>>
  cogsUnavailableQtyBase: number
}

export type LotJson = {
  id: string
  lotNo: string
  productId: string
  name: string
  sku: string
  baseUnitName: string
  warehouse: string
  remainingBase: number
  expiresAt: string | null
  costRls: number | null
  state: 'EXPIRED' | 'NEAR_EXPIRY' | 'OK'
}

export type PartnerReportJson = {
  partner: { id: string; businessName: string }
  range: { from: string; to: string }
  inventory: InventoryRowJson[]
  sales: { totalRls: number; totalQtyBase: number; byProduct: SalesRowJson[] }
  returns: {
    totalQtyBase: number
    count: number
    byProduct: ReturnsRowJson[]
    dispositions?: DispositionJson[]
    byReason?: ReasonAgg[]
  }
  /** alias قرارداد d3 — با pl=1 هر دو کلید به یک شیء اشاره می‌کنند */
  pl?: ProfitLossJson
  profitLoss?: ProfitLossJson
  expiry?: { horizonDays: number; near: LotJson[]; expired: LotJson[] }
}

// ─── نگاشت تب → دیتاست CSV ───
// datasetهای مجاز d3: inventory | sales | returns | reasons | dispositions | pl | expiry
// تب «خلاصه» جدول متناظر ندارد → CSV برای آن غیرفعال می‌شود (null)
export type ReportTabKey = 'summary' | 'inventory' | 'sales' | 'returns' | 'pl' | 'expiry'

export const TAB_DATASETS: Record<ReportTabKey, string | null> = {
  summary: null,
  inventory: 'inventory',
  sales: 'sales',
  returns: 'returns',
  pl: 'pl',
  expiry: 'expiry',
}

// درصد از کل — گرد به نزدیک‌ترین عدد صحیح ۰..۱۰۰؛ مخرج صفر/غیرمثبت → ۰
export function pctOfTotal(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)))
}

// نام فایل امن برای دانلود کلاینت — حذف کاراکترهای ممنوع و فاصله→خط تیره
export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/g, '')
  return cleaned || 'partner-report'
}

// ─── سازندهٔ HTML مستقل برای چاپ / ذخیرهٔ PDF ───
// سند کامل با dir=rtl؛ مرورگر با «چاپ → ذخیره به‌صورت PDF» خروجی PDF فارسی بی‌نقص می‌دهد
// (شکل‌دهی حروف و BiDi در موتور چاپ مرورگر داخلی است — برخلاف @react-pdf که فونت جدا می‌خواهد)

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function td(n: number, toman = false): string {
  return `<td>${toman ? escapeHtml(formatToman(n)) : escapeHtml(formatFaNumber(n))}</td>`
}

function table(headers: string[], rows: string[]): string {
  return `<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

export function buildPartnerPrintHtml(report: PartnerReportJson, generatedAt: Date = new Date()): string {
  const e = escapeHtml
  const pl = report.pl ?? report.profitLoss
  const inv = report.inventory
  const totalAvailable = inv.reduce((s, r) => s + r.availableBase, 0)

  // خلاصهٔ KPI
  const kpiRows = [
    `<tr><td>مجموع قابل‌فروش (واحد پایه)</td><td>${e(formatFaNumber(totalAvailable))}</td></tr>`,
    `<tr><td>فروش بازه</td><td>${e(formatToman(report.sales.totalRls))} (${e(formatFaNumber(report.sales.totalQtyBase))} پایه)</td></tr>`,
    `<tr><td>عودت بازه</td><td>${e(formatFaNumber(report.returns.totalQtyBase))} پایه در ${e(formatFaNumber(report.returns.count))} ردیف</td></tr>`,
    ...(pl ? [`<tr><td>سود ناخالص تخمینی (D3)</td><td>${e(formatToman(pl.grossEstimatedRls))}</td></tr>`] : []),
  ]

  const sections: string[] = []

  // موجودی
  if (inv.length) {
    sections.push(`<h2>موجودی (تجمیع همهٔ انبارها)</h2>${table(
      ['کالا', 'کد کالا', 'واحد پایه', 'فیزیکی', 'رزروشده', 'قابل‌فروش'],
      inv.map(r => `<tr><td>${e(r.name)}</td><td>${e(r.sku)}</td><td>${e(r.baseUnitName)}</td>${td(r.physicalBase)}${td(r.reservedBase)}${td(r.availableBase)}</tr>`),
    )}`)
  }

  // فروش
  if (report.sales.byProduct.length) {
    sections.push(`<h2>فروش بازه</h2>${table(
      ['کالا', 'کد کالا', 'مقدار (واحد پایه)', 'درآمد (تومان)'],
      report.sales.byProduct.map(r => `<tr><td>${e(r.name)}</td><td>${e(r.sku)}</td>${td(r.qtyBase)}${td(r.revenueRls, true)}</tr>`),
    )}`)
  }

  // عودت — per product + دلایل + وضعیت QC (فقط با reasons=1)
  if (report.returns.byProduct.length || report.returns.byReason?.length) {
    const parts: string[] = []
    if (report.returns.byProduct.length) {
      parts.push(table(
        ['کالا', 'کد کالا', 'مقدار مرجوعی', 'تعداد ردیف'],
        report.returns.byProduct.map(r => `<tr><td>${e(r.name)}</td><td>${e(r.sku)}</td>${td(r.qtyBase)}${td(r.count)}</tr>`),
      ))
    }
    if (report.returns.byReason?.length) {
      parts.push(`<h3>توزیع دلایل عودت</h3>${table(
        ['دلیل', 'مقدار', 'تعداد ردیف'],
        report.returns.byReason.map(r => `<tr><td>${e(r.reason)}</td>${td(r.qtyBase)}${td(r.count)}</tr>`),
      )}`)
    }
    if (report.returns.dispositions?.length) {
      parts.push(`<h3>وضعیت کنترل کیفیت</h3>${table(
        ['وضعیت', 'مقدار', 'تعداد ردیف'],
        report.returns.dispositions.map(d => `<tr><td>${e(DISPOSITION_LABELS[d.disposition] ?? d.disposition)}</td>${td(d.qtyBase)}${td(d.count)}</tr>`),
      )}`)
    }
    sections.push(`<h2>عودت بازه</h2>${parts.join('')}`)
  }

  // سود-زیان تخمینی (فرمول D3)
  if (pl) {
    const plParts = [
      table(
        ['درآمد', 'بهای تمام‌شده', 'ارزش مرجوعی', 'اعتبار مرجوعی RESTOCK', 'سود ناخالص تخمینی'],
        [`<tr>${td(pl.revenueRls, true)}${td(pl.cogsRls, true)}${td(pl.returnsValueRls, true)}${td(pl.returnsCogsRls, true)}${td(pl.grossEstimatedRls, true)}</tr>`],
      ),
      `<p class="note">سود تخمینی است؛ ${pl.cogsUnavailableQtyBase > 0 ? `${e(formatFaNumber(pl.cogsUnavailableQtyBase))} واحد پایه بهای ثبت‌شده ندارد و صفر فرض شده — ` : ''}مبنای تصمیم نهایی نیست (D3 سند فاز ۰).</p>`,
    ]
    if (pl.byProduct.length) {
      plParts.push(`<h3>به تفکیک کالا</h3>${table(
        ['کالا', 'درآمد', 'بهای تمام‌شده', 'ارزش مرجوعی', 'اعتبار RESTOCK', 'سود تخمینی'],
        pl.byProduct.map(r => `<tr><td>${e(r.name)}</td>${td(r.revenueRls, true)}${td(r.cogsRls, true)}${td(r.returnsValueRls, true)}${td(r.returnsCogsRls, true)}${td(r.grossEstimatedRls, true)}</tr>`),
      )}`)
    }
    sections.push(`<h2>سود-زیان تخمینی</h2>${plParts.join('')}`)
  }

  // انقضا (D5)
  if (report.expiry && (report.expiry.near.length || report.expiry.expired.length)) {
    const lotRow = (l: LotJson) =>
      `<tr><td>${e(l.name)}</td><td>${e(l.sku)}</td><td>${e(l.warehouse)}</td><td>${e(l.lotNo)}</td>${td(l.remainingBase)}<td>${e(jalaliDate(l.expiresAt))}</td></tr>`
    const lotHeads = ['کالا', 'کد کالا', 'انبار', 'لات', 'مانده', 'انقضا']
    const parts: string[] = []
    if (report.expiry.expired.length) parts.push(`<h3>منقضی‌شده</h3>${table(lotHeads, report.expiry.expired.map(lotRow))}`)
    if (report.expiry.near.length) parts.push(`<h3>نزدیک‌انقضا (افق ${e(formatFaNumber(report.expiry.horizonDays))} روز)</h3>${table(lotHeads, report.expiry.near.map(lotRow))}`)
    sections.push(`<h2>انقضا</h2>${parts.join('')}`)
  }

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش شریک — ${e(report.partner.businessName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Vazirmatn, Tahoma, sans-serif; font-size: 12px; color: #1c1917; margin: 0; }
  h1 { font-size: 17px; margin: 0 0 2px; }
  h2 { font-size: 14px; margin: 18px 0 6px; border-bottom: 2px solid #059669; padding-bottom: 3px; }
  h3 { font-size: 12.5px; margin: 12px 0 4px; color: #065f46; }
  .meta { color: #57534e; font-size: 11px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 10px; }
  th, td { border: 1px solid #d6d3d1; padding: 4px 6px; text-align: right; }
  th { background: #f5f5f4; font-weight: 700; }
  .note { color: #78716c; font-size: 10.5px; }
  footer { margin-top: 16px; color: #a8a29e; font-size: 10px; border-top: 1px solid #e7e5e4; padding-top: 6px; }
</style></head><body>
<h1>گزارش شریک تجاری — ${e(report.partner.businessName)}</h1>
<div class="meta">بازه: ${e(jalaliDate(report.range.from))} تا ${e(jalaliDate(report.range.to))} — زمان تولید: ${e(jalaliDate(generatedAt.toISOString()))}</div>
<h2>خلاصه</h2>${table(['شاخص', 'مقدار'], kpiRows)}
${sections.join('\n')}
<footer>بنکداری هوشمند — گزارش شریک تجاری (فاز ۳ بخش D)</footer>
</body></html>`
}
