// تست بصری PDF فاکتور واقعی — رندر نمونه و تبدیل به تصویر برای بازبینی
import { renderInvoicePdfBuffer } from '../src/lib/invoice-pdf'
import { buildInvoiceModel } from '../src/lib/invoice-document'
import { writeFileSync } from 'node:fs'

const order = {
  id: 'ord-1', orderNo: 'ORD-20261129-0001', status: 'DELIVERED', payMethod: 'CREDIT',
  paidAt: null, deliveredAt: new Date(), totalRls: 5_280_000, itemsCountBase: 58,
  notes: 'تحویل پشت انبار — نمونه',
  customer: { shopName: 'فروشگاه کاوه', code: 'CUS-1001', phone: '09120000000', address: 'تهران، بازار بزرگ، پلاک ۱۲' },
  items: [
    { id: 'i1', unitName: 'کارتن', qtyBase: 24, unitPriceRls: 220_000, lineTotalRls: 5_280_000, priceSnapshotJson: JSON.stringify({ scope: 'CUSTOMER' }), product: { name: 'رب گوجه‌فرنگی ۸۰۰ گرمی' } },
    { id: 'i2', unitName: 'بسته', qtyBase: 20, unitPriceRls: 95_000, lineTotalRls: 1_900_000, priceSnapshotJson: JSON.stringify({ scope: 'DEFAULT' }), product: { name: 'روغن سرخ‌کردنی ۱٫۳۵ لیتری' } },
    { id: 'i3', unitName: 'کارتن', qtyBase: 14, unitPriceRls: 310_000, lineTotalRls: 4_340_000, priceSnapshotJson: null, product: { name: 'پنیر لیقوان ۴۰۰ گرمی' } },
  ],
}
const invoice = { invoiceNo: 'MK-2611-0007', status: 'ISSUED', issuedAt: new Date(), note: 'نمونه برای بازبینی بصری', totalRls: 11_520_000 }

async function main() {
  const m = buildInvoiceModel(order, invoice, 'بنکداری هوشمند')
  const buf = await renderInvoicePdfBuffer(m)
  writeFileSync('/tmp/invoice-sample.pdf', buf)
  console.log('bytes:', buf.length)
}
main().catch(e => { console.error(e); process.exit(1) })
