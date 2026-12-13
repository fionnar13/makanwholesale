// دادهٔ نمایشی برای اسکرین‌شات گزارش‌های مالی — فقط دیتابیس لوکال
// فاکتور سنین بدهی (۴ مشتری با سررسیدهای متفاوت) + درآمد/COGS/هزینهٔ ماه جاری + پورسانت و سهام شریک
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const DAY = 86_400_000
const TAG = 'DEMO-FIN'

const ago = (days: number, h = 10) => new Date(Date.now() - days * DAY - (12 - h) * 3600_000)

async function main() {
  const admin = await db.user.findUnique({ where: { phone: '09120000000' } })
  if (!admin) throw new Error('ادمین یافت نشد — اول seed را اجرا کنید')

  // ── پاکسازی اجرای قبلی همین اسکریپت ──
  await db.invoice.deleteMany({ where: { invoiceNo: { startsWith: TAG } } })
  await db.customerLedger.deleteMany({ where: { description: { contains: TAG } } })
  await db.commission.deleteMany({ where: { orderId: { startsWith: `${TAG}-ORD` } } })
  await db.order.deleteMany({ where: { orderNo: { startsWith: `${TAG}-ORD` } } })
  await db.expense.deleteMany({ where: { category: { in: ['حمل و نقل', 'اجاره', 'حقوق'] }, userId: admin.id } })
  const oldLots = await db.inventoryLot.findMany({ where: { lotNo: { startsWith: 'LOT-FINSHOT' } } })
  for (const lot of oldLots) {
    await db.inventoryLedger.deleteMany({ where: { lotId: lot.id } })
  }
  await db.inventoryLot.deleteMany({ where: { lotNo: { startsWith: 'LOT-FINSHOT' } } })

  // ── ۱) سنین بدهی — چهار مشتری دمو با مهلت‌های متفاوت ──
  const specs: Array<{ code: string; creditDays: number; issuedDaysAgo: number; amount: number }> = [
    { code: 'CUS-1001', creditDays: 0, issuedDaysAgo: 15, amount: 45_000_000 }, // ۰-۳۰
    { code: 'CUS-1002', creditDays: 0, issuedDaysAgo: 45, amount: 28_000_000 }, // ۳۱-۶۰
    { code: 'CUS-1003', creditDays: 0, issuedDaysAgo: 100, amount: 62_000_000 }, // +۹۰ قرمز
    { code: 'CUS-1004', creditDays: 30, issuedDaysAgo: 0, amount: 18_000_000 }, // سررسید نشده
  ]
  let agingTotal = 0
  for (const s of specs) {
    const c = await db.customer.update({ where: { code: s.code }, data: { creditDays: s.creditDays }, include: { ledger: true } })
    await db.invoice.create({
      data: { invoiceNo: `${TAG}-AGE-${s.code}`, customerId: c.id, totalRls: s.amount, status: 'ISSUED', issuedAt: ago(s.issuedDaysAgo) },
    })
    // Ledger مشتری هم باید بدهی را نشان دهد (سازگاری با نماهای دیگر)
    await db.customerLedger.create({
      data: { customerId: c.id, entryType: 'INVOICE', amountRls: s.amount, refType: 'INVOICE', description: `فاکتور نمایشی ${TAG}`, userId: admin.id },
    })
    agingTotal += s.amount
  }
  console.log(`Aging: ۴ فاکتور — مجموع ${agingTotal / 1e6}م تومان؟ (ریال)`)

  // ── ۲) درآمد ماه جاری — ۷ فاکتور پخش‌شده در ماه ──
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  const dayInMonth = Math.max(1, Math.floor((Date.now() - monthStart.getTime()) / DAY))
  let revenue = 0
  const revenueAmounts = [120, 85, 64, 95, 70, 110, 88] // میلیون ریال
  for (let i = 0; i < revenueAmounts.length; i++) {
    const amount = revenueAmounts[i] * 1_000_000
    const day = Math.min(dayInMonth, 1 + i * Math.max(1, Math.floor(dayInMonth / revenueAmounts.length)))
    const c = await db.customer.findUniqueOrThrow({ where: { code: specs[i % specs.length].code } })
    await db.invoice.create({
      data: { invoiceNo: `${TAG}-REV-${i}`, customerId: c.id, totalRls: amount, status: i === 6 ? 'PAID' : 'ISSUED', issuedAt: new Date(monthStart.getTime() + day * DAY - DAY / 3) },
    })
    revenue += amount
  }
  console.log(`Revenue این ماه: ${(revenue / 1e6)}م ریال`)

  // ── ۳) COGS — لات هزینه‌دار + خروج‌های واقعی ──
  const products = await db.product.findMany({ where: { isActive: true }, take: 3, orderBy: { createdAt: 'asc' } })
  const wh = await db.warehouse.findFirstOrThrow({ where: { isDefault: true } })
  let cogs = 0
  for (let i = 0; i < products.length; i++) {
    const p = products[i]
    const lot = await db.inventoryLot.create({
      data: { productId: p.id, warehouseId: wh.id, lotNo: `LOT-FINSHOT-${i}`, initialQtyBase: 5000, remainingQtyBase: 5000, costRls: 650_000, refType: 'SEED' },
    })
    await db.inventoryBalance.upsert({
      where: { productId_warehouseId: { productId: p.id, warehouseId: wh.id } },
      update: { physicalQtyBase: { increment: 5000 } },
      create: { productId: p.id, warehouseId: wh.id, physicalQtyBase: 5000 },
    })
    // خروج = درآمد فاکتور i ÷ بهای واحد → مجموع ≈ ۴۵٪ درآمد
    const qty = Math.round((revenueAmounts[i] * 1_000_000 * 0.45) / 650_000)
    await db.inventoryLedger.create({
      data: { productId: p.id, warehouseId: wh.id, lotId: lot.id, movement: 'OUT', physDelta: -qty, refType: 'ORDER', note: 'خروج نمایشی', userId: admin.id, createdAt: new Date(monthStart.getTime() + (i + 1) * DAY / 2) },
    })
    cogs += qty * 650_000
  }
  // یک خروج بدون لات هزینه‌دار — برای بنر شفافیت COGS ناقص
  await db.inventoryLedger.create({
    data: { productId: products[0].id, warehouseId: wh.id, movement: 'OUT', physDelta: -37, refType: 'ORDER', note: 'خروج نمایشی بدون لات', userId: admin.id },
  })
  console.log(`COGS این ماه: ${(cogs / 1e6)}م ریال`)

  // ── ۴) هزینه‌های عملیاتی ──
  const expenses = [
    { category: 'حمل و نقل', amountRls: 85_000_000 },
    { category: 'اجاره', amountRls: 120_000_000 },
    { category: 'حقوق', amountRls: 210_000_000 },
  ]
  for (const e of expenses) {
    await db.expense.create({ data: { ...e, userId: admin.id } })
  }
  const expensesTotal = expenses.reduce((s, e) => s + e.amountRls, 0)
  console.log(`Expenses: ${(expensesTotal / 1e6)}م ریال`)

  // ── ۵) شریک + پورسانت + سهام — استفاده از شریک دموی seed (PRT-DEMO-0001) ──
  let partner = await db.partner.findFirst({ where: { businessName: 'شرکت بازرگانی نمونه' } })
  if (!partner) {
    const pu = await db.user.upsert({
      where: { phone: '09160000000' },
      update: {},
      create: { phone: '09160000000', name: 'شرکت بازرگانی نمونه', passwordHash: 'demo', phoneVerified: true },
    })
    partner = await db.partner.upsert({
      where: { userId: pu.id },
      update: {},
      create: { userId: pu.id, businessName: 'شرکت بازرگانی نمونه', contactPhone: '09160000000' },
    })
  }
  const sh1 = await db.user.upsert({
    where: { phone: '09170000001' },
    update: {},
    create: { phone: '09170000001', name: 'شریک سهام‌دار — آقای رضایی', passwordHash: 'demo', phoneVerified: true },
  })
  const sh2 = await db.user.upsert({
    where: { phone: '09170000002' },
    update: {},
    create: { phone: '09170000002', name: 'شریک سهام‌دار — خانم موسوی', passwordHash: 'demo', phoneVerified: true },
  })
  await db.partnerShare.upsert({ where: { partnerId_userId: { partnerId: partner.id, userId: sh1.id } }, update: { shareBp: 3000 }, create: { partnerId: partner.id, userId: sh1.id, shareBp: 3000 } })
  await db.partnerShare.upsert({ where: { partnerId_userId: { partnerId: partner.id, userId: sh2.id } }, update: { shareBp: 2500 }, create: { partnerId: partner.id, userId: sh2.id, shareBp: 2500 } })

  // دو سفارش پورسانت‌دار برای شریک دمو — کالای متصل به همان شریک
  const partnerProduct = await db.product.findFirstOrThrow({ where: { partnerId: partner.id, isActive: true }, include: { units: { where: { isBase: true } } } })
  const unit = partnerProduct.units[0] ?? await db.productUnit.create({ data: { productId: partnerProduct.id, name: 'عدد', factor: 1, isBase: true } })
  await db.priceRule.upsert({
    where: { id: (await db.priceRule.findFirst({ where: { productId: partnerProduct.id, unitId: unit.id, scope: 'DEFAULT' } }))?.id ?? 'none' },
    update: { priceRls: 2_000_000 },
    create: { productId: partnerProduct.id, unitId: unit.id, scope: 'DEFAULT', priceRls: 2_000_000, minQtyBase: 1 },
  })
  const custA = await db.customer.findUniqueOrThrow({ where: { code: 'CUS-1001' } })
  const commissionSpecs = [
    { n: 1, qty: 30, base: 60_000_000, rateBp: 500, amount: 3_000_000, status: 'PENDING' as const },
    { n: 2, qty: 18, base: 36_000_000, rateBp: 400, amount: 1_440_000, status: 'PAID' as const },
  ]
  for (const s of commissionSpecs) {
    const order = await db.order.create({
      data: {
        orderNo: `${TAG}-ORD-${s.n}`, customerId: custA.id, createdById: admin.id, visitorId: admin.id,
        status: 'COMPLETED', payMethod: 'CASH', totalRls: s.base, itemsCountBase: s.qty, completedAt: ago(2),
      },
    })
    await db.orderItem.create({
      data: { orderId: order.id, productId: partnerProduct.id, unitId: unit.id, qtyBase: s.qty, unitName: 'عدد', unitPriceRls: 2_000_000, lineTotalRls: s.base, priceSnapshotJson: '{}' },
    })
    await db.commission.create({
      data: { orderId: order.id, visitorId: admin.id, partnerId: partner.id, baseAmountRls: s.base, rateBp: s.rateBp, amountRls: s.amount, role: 'VISITOR', status: s.status, paidAt: s.status === 'PAID' ? ago(1) : null, paidById: s.status === 'PAID' ? admin.id : null },
    })
  }
  console.log('Partner ledger: پورسانت ۳م PENDING + ۱٫۴۴م PAID + سهام ۳۰٪/۲۵٪')

  await db.$disconnect()
  console.log('دادهٔ نمایشی مالی آماده شد')
}

main().catch(async e => {
  console.error(e)
  await db.$disconnect()
  process.exit(1)
})
