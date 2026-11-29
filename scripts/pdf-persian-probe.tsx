// تست سریع رندر فارسی با @react-pdf/renderer — بررسی shaping و RTL
import { renderToBuffer, Font, Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer'
import { writeFileSync } from 'node:fs'

Font.register({
  family: 'Vazirmatn',
  fonts: [
    { src: '/home/z/my-project/public/fonts/Vazirmatn-Regular.ttf', fontWeight: 400 },
    { src: '/home/z/my-project/public/fonts/Vazirmatn-Bold.ttf', fontWeight: 700 },
  ],
})

const styles = StyleSheet.create({
  page: { fontFamily: 'Vazirmatn', direction: 'rtl', padding: 30, fontSize: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
})

const Doc = () => (
  <Document>
    <Page size="A4" style={styles.page}>
      <Text style={{ fontFamily: 'Vazirmatn', fontWeight: 700, fontSize: 16, marginBottom: 12 }}>فاکتور فروش — بنکداری هوشمند</Text>
      <View style={styles.row}><Text>شماره فاکتور:</Text><Text style={{ direction: 'ltr' }}>MK-2611-0001</Text></View>
      <Text>مشتری: فروشگاه کاوه — تلفن ۰۹۱۲۰۰۰۰۰۰۰</Text>
      <Text style={{ marginTop: 8 }}>مبلغ کل: ۲٬۲۰۰٬۰۰۰ ریال (معادل ۲۲۰٬۰۰۰ تومان)</Text>
      <Text style={{ marginTop: 8 }}>سلام سفارش رب گوجه‌فرنگی ۸۰۰ گرمی — آزمون حروف فارسی: گ چ پ ژ ک ی</Text>
      <Text style={{ marginTop: 8, direction: 'ltr' }}>Latin test: Invoice Total 2,200,000 IRR</Text>
    </Page>
  </Document>
)

async function main() {
  const buf = await renderToBuffer(<Doc />)
  writeFileSync('/tmp/react-pdf-fa-test.pdf', buf)
  console.log('PDF bytes:', buf.length)
  console.log('has FontFile2 (embedded font):', buf.includes('FontFile2'))
  console.log('has Vazirmatn name:', buf.includes('Vazirmatn'))
}
main().catch(e => { console.error(e); process.exit(1) })
