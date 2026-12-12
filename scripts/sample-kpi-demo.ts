/**
 * دادهٔ نمایشی داشبورد برای اسکرین‌شات حلقه‌های KPI — فقط محیط محلی (sqlite)!
 * این فایل هرگز وارد commit/bundle نمی‌شود؛ فقط برای تست بصری محلی است.
 * اجرا: npx tsx scripts/sample-kpi-demo.ts
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const DAY = 86_400_000
const now = new Date()
const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
const at = (daysAgo: number, h = 11) => new Date(startToday.getTime() - daysAgo * DAY + h * 3600_000)

async function main() {
  const admin = await db.user.findFirst({ where: { phone: '09120000000' } })
  const visitor = await db.user.findFirst({ where: { phone: '09120000005' } })
  if (!admin || !visitor) throw new Error('admin/visitor کاربر یافت نشد — ابتدا seed را اجرا کنید')
  const customers = await db.customer.findMany({ take: 2, orderBy: { createdAt: 'asc' } })
  if (customers.length < 2) throw new Error('مشتری کافی نیست')
  const warehouse = await db.warehouse.findFirst()
  const lots = await db.inventoryLot.findMany({ where: { remainingQtyBase: { gt: 0 } }, include: { product: true }, take: 12 })
  if (!warehouse || lots.length < 6) throw new Error('انبار/لات کافی نیست')

  let n = 0
  // ── فاکتورها: امروز ۲ فاکتور ۲۵م (۱۵+۱۰) — دی ماه ۲۶۵م — ۱۴ روز اخیر ≈ ۴۵۵م ──
  const invPlan: Array<[number, number]> = [ // [daysAgo, rls]
    [13, 95_000_000], [12, 95_000_000], // پیش از ابتدای ماه میلادی (در پنجرهٔ ۱۴ روز)
    [11, 30_000_000], [9, 28_000_000], [7, 32_000_000], [5, 25_000_000],
    [3, 35_000_000], [2, 30_000_000], [1, 30_000_000], [0, 15_000_000], [0, 10_000_000],
  ]
  for (const [daysAgo, rls] of invPlan) {
    n++
    await db.invoice.create({ data: { invoiceNo: `INV-DEMO-${String(n).padStart(4, '0')}`, customerId: customers[n % 2].id, totalRls: rls, status: 'ISSUED', issuedAt: at(daysAgo, 9 + (n % 8)) } })
  }
  const salesMonth = invPlan.filter(([d]) => d < 11).reduce((s, [, r]) => s + r, 0)
  const salesToday = invPlan.filter(([d]) => d === 0).reduce((s, [, r]) => s + r, 0)
  const sales14 = invPlan.reduce((s, [, r]) => s + r, 0)

  // ── دریافت‌ها: امروز ۱۶م (۶۴٪ فروش امروز) + پخش در روزهای قبل ──
  const recPlan: Array<[number, number]> = [
    [0, 16_000_000], [2, 45_000_000], [4, 30_000_000], [6, 33_000_000], [8, 30_000_000], [11, 40_000_000], [13, 20_000_000],
  ]
  let m = 0
  for (const [daysAgo, rls] of recPlan) {
    m++
    await db.receipt.create({ data: { receiptNo: `REC-DEMO-${String(m).padStart(4, '0')}`, customerId: customers[m % 2].id, amountRls: rls, userId: admin.id, method: 'TRANSFER', createdAt: at(daysAgo, 10 + (m % 6)) } })
  }

  // ── دفتر مشتریان: بدهی خالص ۷۰م برای مشتری اول ──
  await db.customerLedger.create({ data: { customerId: customers[0].id, entryType: 'INVOICE', amountRls: 85_000_000, refType: 'INVOICE', description: 'فاکتورهای باز دمو' } })
  await db.customerLedger.create({ data: { customerId: customers[0].id, entryType: 'RECEIPT', amountRls: -15_000_000, refType: 'RECEIPT', description: 'دریافت دمو' } })
  await db.customerLedger.create({ data: { customerId: customers[1].id, entryType: 'INVOICE', amountRls: 40_000_000, refType: 'INVOICE', description: 'فاکتور دمو' } })
  await db.customerLedger.create({ data: { customerId: customers[1].id, entryType: 'RECEIPT', amountRls: -40_000_000, refType: 'RECEIPT', description: 'تسویهٔ دمو' } })

  // ── خرید ماه (دفتر تأمین‌کننده): ۱۳۰م ≈ ۵۰٪ فروش ماه ──
  const suppliers = await db.supplier.findMany({ take: 2 })
  if (suppliers.length >= 2) {
    await db.supplierLedger.create({ data: { supplierId: suppliers[0].id, entryType: 'PURCHASE', amountRls: 80_000_000, description: 'خرید دمو — سردخانه', createdAt: at(6, 9) } })
    await db.supplierLedger.create({ data: { supplierId: suppliers[1].id, entryType: 'PURCHASE', amountRls: 50_000_000, description: 'خرید دمو — کنسرو', createdAt: at(3, 9) } })
  }

  // ── خروج انبار (بهای تمام‌شده): هدف ≈ ۱۸۲م → حاشیهٔ سود ≈ ۳۰٪ ──
  const costTargets = [40_000_000, 35_000_000, 32_000_000, 30_000_000, 25_000_000, 20_000_000]
  for (let i = 0; i < costTargets.length; i++) {
    const lot = lots[i % lots.length]
    const cost = (lot.costRls ?? 0) > 0 ? (lot.costRls as number) : 5_000_000
    const delta = -Math.max(1, Math.round(costTargets[i] / cost))
    await db.inventoryLedger.create({ data: { productId: lot.productId, warehouseId: lot.warehouseId, lotId: lot.id, movement: 'OUT', physDelta: delta, refType: 'ORDER', note: 'خروج دمو', userId: admin.id, createdAt: at(i + 1, 12) } })
  }

  // ── سفارش‌ها: ۱۷ سفارش — جدید (SUBMITTED 3 + RESERVED 2) = ۵ → ≈۲۹٪ ──
  const statuses = ['SUBMITTED', 'SUBMITTED', 'SUBMITTED', 'RESERVED', 'RESERVED', 'CONFIRMED', 'CONFIRMED', 'CREDIT_APPROVED', 'PAID', 'PICKING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DISPATCHED', 'DELIVERED', 'DELIVERED', 'COMPLETED', 'CANCELLED']
  let o = 0
  for (const st of statuses) {
    o++
    const withVisitor = o % 3 === 1 // ۶ سفارش ویزیتوری این ماه
    await db.order.create({ data: {
      orderNo: `ORD-DEMO-${String(o).padStart(4, '0')}`,
      customerId: customers[o % 2].id,
      status: st,
      createdById: admin.id,
      visitorId: withVisitor ? visitor.id : null,
      totalRls: 8_000_000 + o * 3_500_000,
      itemsCountBase: 3 + (o % 5),
      isDemo: true,
      createdAt: at(o % 10, 8 + (o % 9)),
    } })
  }

  // ── یک کالای رو به اتمام برای جدول کم‌موجودی ──
  const lowLot = lots[lots.length - 1]
  await db.product.update({ where: { id: lowLot.productId }, data: { reorderPointBase: 25 } })
  const bal = await db.inventoryBalance.findFirst({ where: { productId: lowLot.productId } })
  if (bal) await db.inventoryBalance.update({ where: { id: bal.id }, data: { physicalQtyBase: 8, reservedQtyBase: 0 } })

  // ── گزارش انتظار ──
  const avgDaily = sales14 / 14
  const daysElapsed = Math.max(1, now.getDate())
  const pct = (v: number) => Math.round(v)
  console.log('salesToday =', salesToday, '| salesMonth =', salesMonth, '| sales14 =', sales14)
  console.log('pctTodayVsAvg ≈', pct((salesToday / avgDaily) * 100))
  console.log('pctMonthPace  ≈', pct((salesMonth / (avgDaily * daysElapsed)) * 100), `(daysElapsed=${daysElapsed})`)
  console.log('pctPurchase   ≈', pct((130_000_000 / salesMonth) * 100))
  console.log('pctMargin     ≈', pct(((salesMonth - 182_000_000) / salesMonth) * 100))
  console.log('pctCollected  ≈', pct((16_000_000 / salesToday) * 100))
  console.log('pctDebt       ≈', pct((70_000_000 / salesMonth) * 100))
  console.log('pctNewOrders  ≈', pct((5 / statuses.length) * 100))
  console.log('OK — دادهٔ نمایشی ساخته شد')
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => db.$disconnect())
