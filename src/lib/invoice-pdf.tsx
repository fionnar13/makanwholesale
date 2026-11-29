// فاکتور PDF — سند A4 با فونت Vazirmatn و RTL (فاز ۲ — بخش B)
// با @react-pdf/renderer (نسخهٔ ۴ — shaping فارسی و BiDi داخلی دارد؛ تأیید شده با probe) —
// فونت‌ها از public/fonts خوانده می‌شوند (TTF کامیت‌شده در ریپو — embed در PDF تست می‌شود).
// مدل داده همان buildInvoiceModel است — هیچ عددی این‌جا دوباره محاسبه نمی‌شود.
import { Font, Document, Page, Text, View, StyleSheet, renderToBuffer } from '@react-pdf/renderer'
import type { InvoiceModel } from '@/lib/invoice-document'
import { formatToman, formatRial, jalaliDateTime } from '@/lib/format'
import path from 'node:path'
import { existsSync } from 'node:fs'

const FONTS_DIR = path.join(process.cwd(), 'public', 'fonts')
const REG = path.join(FONTS_DIR, 'Vazirmatn-Regular.ttf')
const BOLD = path.join(FONTS_DIR, 'Vazirmatn-Bold.ttf')

// ثبت یک‌بار در سطح ماژول — در نبود فایل (مثلاً بیلد ناقص) خطای واضح می‌دهیم
if (!existsSync(REG) || !existsSync(BOLD)) {
  throw new Error(`فونت‌های Vazirmatn در public/fonts یافت نشد — مسیر: ${FONTS_DIR}`)
}
Font.register({
  family: 'Vazirmatn',
  fonts: [
    { src: REG, fontWeight: 400 },
    { src: BOLD, fontWeight: 700 },
  ],
})

const styles = StyleSheet.create({
  page: { fontFamily: 'Vazirmatn', fontSize: 10, padding: 34, color: '#1c1917' },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: '#059669', paddingBottom: 10, marginBottom: 14 },
  brand: { fontFamily: 'Vazirmatn', fontWeight: 700, fontSize: 15, color: '#065f46' },
  brandSmall: { fontSize: 8, color: '#78716c', marginTop: 2 },
  meta: { textAlign: 'left', fontSize: 9, color: '#57534e', lineHeight: 1.7 },
  card: { borderWidth: 1, borderColor: '#e7e5e4', borderRadius: 6, padding: 10, fontSize: 9.5, lineHeight: 1.7, flex: 1 },
  cardsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  cardTitle: { fontFamily: 'Vazirmatn', fontWeight: 700, fontSize: 8, color: '#78716c', marginBottom: 3 },
  table: { borderWidth: 1, borderColor: '#d6d3d1', borderRadius: 4 },
  row: { flexDirection: 'row' },
  headRow: { backgroundColor: '#f0fdf4', fontFamily: 'Vazirmatn', fontWeight: 700, color: '#065f46' },
  cell: { padding: 6, fontSize: 9, borderRightWidth: 1, borderRightColor: '#f0f0ef' },
  c1: { width: '6%' }, c2: { width: '34%' }, c3: { width: '14%' }, c4: { width: '14%' },
  c5: { width: '16%' }, c6: { width: '16%' },
  num: { textAlign: 'left' },
  bold: { fontFamily: 'Vazirmatn', fontWeight: 700 },
  total: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#059669', borderRadius: 6, fontSize: 12 },
  note: { marginTop: 10, fontSize: 8.5, color: '#57534e', backgroundColor: '#fafaf9', padding: 8, borderRadius: 4 },
  foot: { marginTop: 20, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: '#a8a29e' },
  badge: { fontSize: 8, color: '#065f46' },
})

const PAY_LABELS: Record<string, string> = { CREDIT: 'اعتباری', CASH: 'نقدی', TRANSFER: 'کارت‌به‌کارت/انتقالی' }

export function InvoicePdfDocument({ m }: { m: InvoiceModel }) {
  const fa = (n: number) => n.toLocaleString('fa-IR')
  return (
    <Document title={`فاکتور ${m.invoiceNo}`} language="fa">
      <Page size="A4" style={styles.page}>
        <View style={styles.header} fixed>
          <View>
            <Text style={styles.brand}>{m.siteName}</Text>
            <Text style={styles.brandSmall}>فاکتور فروش</Text>
          </View>
          <View style={styles.meta}>
            <Text>شمارهٔ فاکتور: <Text style={styles.bold}>{m.invoiceNo}</Text>  <Text style={styles.badge}>{m.statusLabel}</Text></Text>
            <Text>شمارهٔ سفارش: {m.orderNo}   تاریخ صدور: {jalaliDateTime(m.issuedAt)}</Text>
          </View>
        </View>

        <View style={styles.cardsRow}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>مشتری</Text>
            <Text style={styles.bold}>{m.customer.name} (کد: {m.customer.code})</Text>
            <Text>تلفن: {m.customer.phone}</Text>
            {m.customer.address ? <Text>نشانی: {m.customer.address}</Text> : null}
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>اقلام و پرداخت</Text>
            <Text>{fa(m.itemsCount)} قلم ({fa(m.itemsCountBase)} واحد پایه)</Text>
            <Text>روش پرداخت: {m.payMethod ? PAY_LABELS[m.payMethod] ?? m.payMethod : '—'}</Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={[styles.row, styles.headRow]} fixed>
            <Text style={[styles.cell, styles.c1]}>#</Text>
            <Text style={[styles.cell, styles.c2]}>کالا</Text>
            <Text style={[styles.cell, styles.c3]}>واحد</Text>
            <Text style={[styles.cell, styles.c4]}>مقدار (پایه)</Text>
            <Text style={[styles.cell, styles.c5]}>قیمت واحد (ریال)</Text>
            <Text style={[styles.cell, styles.c6]}>مبلغ خط (ریال)</Text>
          </View>
          {m.items.map((i, idx) => (
            <View style={styles.row} key={i.id} wrap={false}>
              <Text style={[styles.cell, styles.c1]}>{idx + 1}</Text>
              <Text style={[styles.cell, styles.c2]}>{i.productName}</Text>
              <Text style={[styles.cell, styles.c3]}>{i.unitName}</Text>
              <Text style={[styles.cell, styles.c4, styles.num]}>{fa(i.qtyBase)}</Text>
              <Text style={[styles.cell, styles.c5, styles.num]}>{fa(i.unitPriceRls)}</Text>
              <Text style={[styles.cell, styles.c6, styles.num, styles.bold]}>{fa(i.lineTotalRls)}</Text>
            </View>
          ))}
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.cell, { width: '84%' }]}>جمع کل فاکتور</Text>
            <Text style={[styles.cell, styles.c6, styles.num]}>{fa(m.totalRls)}</Text>
          </View>
        </View>

        <View style={styles.total}>
          <Text style={styles.bold}>مبلغ قابل پرداخت</Text>
          <Text style={styles.bold}>{formatRial(m.totalRls)}  ({formatToman(m.totalRls)})</Text>
        </View>

        {m.note ? <View style={styles.note}><Text>یادداشت: {m.note}</Text></View> : null}

        <View style={styles.foot} fixed>
          <Text>این فاکتور به‌صورت الکترونیکی صادر شده است — امضا و مهر معتبر است</Text>
          <Text>{m.invoiceNo}</Text>
        </View>
      </Page>
    </Document>
  )
}

/** رندر PDF فاکتور به بافر — ورودی مدل واحد invoice-document */
export async function renderInvoicePdfBuffer(m: InvoiceModel): Promise<Buffer> {
  return renderToBuffer(<InvoicePdfDocument m={m} />)
}
