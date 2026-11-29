// تست واحد PDF فاکتور + قالب‌های سند — فاز ۲ بخش B — بدون دیتابیس
// پوشش: embed شدن فونت Vazirmatn در خروجی PDF (FontFile2)، سحرماندن PDF معتبر (%PDF)،
// تگ‌های قالب HTML و فرار امن HTML در متن تلگرام
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { buildInvoiceModel, renderInvoiceHtml, renderInvoiceTelegramText, escapeHtml } =
  await import('../../src/lib/invoice-document.ts')
const { renderInvoicePdfBuffer } = await import('../../src/lib/invoice-pdf.tsx')

const order = {
  id: 'ord-1', orderNo: 'ORD-20261129-0001', status: 'DELIVERED', payMethod: 'CREDIT',
  paidAt: null, deliveredAt: new Date('2026-11-29T10:00:00Z'), totalRls: 5_280_000, itemsCountBase: 24,
  notes: 'تحویل پشت انبار',
  customer: { shopName: 'فروشگاه کاوه', code: 'CUS-1001', phone: '09120000000', address: 'تهران — بازار' },
  items: [{
    id: 'i1', unitName: 'کارتن', qtyBase: 24, unitPriceRls: 220_000, lineTotalRls: 5_280_000,
    priceSnapshotJson: JSON.stringify({ scope: 'DEFAULT' }),
    product: { name: 'رب گوجه‌فرنگی ۸۰۰ گرمی' },
  }],
}
const invoice = { invoiceNo: 'MK-2611-0007', status: 'ISSUED', issuedAt: new Date('2026-11-29T09:30:00Z'), note: null, totalRls: 5_280_000 }

test('PDF — رندر فاکتور فارسی با embed شدن فونت Vazirmatn (FontFile2) و سرفایل معتبر %PDF', async () => {
  const m = buildInvoiceModel(order, invoice, 'بنکداری هوشمند')
  const buf = await renderInvoicePdfBuffer(m)

  // سرفایل معتبر PDF
  assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-')
  // embed فونت — FontFile2 یعنی TTF واقعی داخل فایل است (نه ارجاع بیرونی)
  assert.ok(buf.includes('FontFile2'), 'فونت باید به‌صورت FontFile2 embed شده باشد')
  assert.ok(buf.includes('Vazirmatn'), 'نام فونت Vazirmatn در PDF ثبت شده باشد')
  // حجم معقول — سند با فونت embed و متن فارسی نباید تهی باشد
  assert.ok(buf.length > 10_000, `حجم PDF: ${buf.length} بایت`)
})

test('PDF — اعداد و مبلغ فاکتور از مدل واحد می‌آیند (بدون محاسبهٔ موازی)', async () => {
  const m = buildInvoiceModel(order, invoice, 'بنکداری هوشمند')
  assert.equal(m.totalRls, 5_280_000)
  assert.equal(m.totalRlsText.includes('۵٬۲۸۰٬۰۰۰'), true, 'مبلغ با ارقام فارسی قالب شده')
  assert.ok(m.totalToman.includes('۵۲۸٬۰۰۰'), 'تومان = ریال ÷ ۱۰')
  assert.equal(m.statusLabel, 'صادر شده')
  // هر دو قالب از همان مدل تغذیه می‌شوند
  const html = renderInvoiceHtml(m)
  assert.ok(html.includes('MK-2611-0007'))
  assert.ok(html.includes('@media print'))
  assert.ok(html.includes('رب گوجه‌فرنگی ۸۰۰ گرمی'))
})

test('متن تلگرام — فرار امن HTML و وضعیت DRAFT هشدار پیش‌نمایش دارد', () => {
  assert.equal(escapeHtml('<b>&"\''), '&lt;b&gt;&amp;&quot;&#39;')

  const m = buildInvoiceModel(order, invoice, 'بنکداری هوشمند')
  const text = renderInvoiceTelegramText(m)
  assert.ok(text.includes('MK-2611-0007'))
  assert.ok(text.includes('فروشگاه کاوه'))
  assert.ok(!text.includes('<script>'), 'هیچ HTML خامی نباید عبور کند')

  const draft = buildInvoiceModel(order, { ...invoice, status: 'DRAFT' }, 'بنکداری هوشمند')
  assert.ok(renderInvoiceTelegramText(draft).includes('پیش‌نمایش'))
})
