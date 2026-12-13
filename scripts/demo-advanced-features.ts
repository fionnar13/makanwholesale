// دادهٔ نمایشی برای راستی‌آزمایی بصری سه ماژول (انبارداری/ویزیتور/باشگاه) — لوکال فقط
// اجرا: node --import tsx scripts/demo-advanced-features.ts
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { ensureInvoice } from '../src/lib/invoices'
import { receiveStock } from '../src/lib/inventory'

const db = new PrismaClient()

async function main() {
  const visitor = await db.user.findFirst({ where: { phone: '09120000005' } }) // ویزیتور اهواز
  const customer = await db.customer.findFirst({ where: { code: 'CUS-1001' } }) // سوپرمارکت کاوه
  const customer2 = await db.customer.findFirst({ where: { code: 'CUS-1002' } })
  const product = await db.product.findFirst({ where: { sku: 'TOM-CC-800' } })
  const wh = await db.warehouse.findFirst({ where: { code: 'WH-MAIN' } })
  if (!visitor || !customer || !customer2 || !product || !wh) throw new Error('seed data missing')

  // ── ۱) بازدیدهای ویزیتور — نتایج متفاوت امروز/دیروز (idempotent — فقط بار اول) ──
  const now = Date.now()
  const day = 86_400_000
  const visitExists = await db.visit.findFirst({ where: { visitorId: visitor.id, customerId: customer.id, note: 'سفارش رب گوجه‌فرنگی' } })
  if (!visitExists) {
    await db.visit.create({ data: { visitorId: visitor.id, customerId: customer.id, startedAt: new Date(now - 1 * day), endedAt: new Date(now - 1 * day + 1_800_000), result: 'ORDERED', note: 'سفارش رب گوجه‌فرنگی' } })
    await db.visit.create({ data: { visitorId: visitor.id, customerId: customer2.id, startedAt: new Date(now - 2 * day), endedAt: new Date(now - 2 * day + 900_000), result: 'NO_ORDER', noOrderReason: 'موجودی انبار مشتری پر است' } })
    await db.visit.create({ data: { visitorId: visitor.id, customerId: customer2.id, startedAt: new Date(now - 3 * day), result: 'NOT_PRESENT' } })
  }

  // ── ۲) سفارش تحویل‌شدهٔ ویزیتور برای سوپرمارکت کاوه + فاکتور قطعی → امتیاز باشگاه ──
  const existing = await db.order.findFirst({ where: { orderNo: 'DEMO-ADV-1' } })
  let orderId = existing?.id
  if (!orderId) {
    const order = await db.order.create({
      data: {
        orderNo: 'DEMO-ADV-1', customerId: customer.id, createdById: visitor.id, visitorId: visitor.id,
        status: 'DELIVERED', totalRls: 25_000_000, payMethod: 'CASH',
        deliveredAt: new Date(now - 1 * day), reservedAt: new Date(now - 1 * day), confirmedAt: new Date(now - 1 * day),
        items: {
          create: [{
            productId: product.id, unitId: 'demo-unit', qtyBase: 250,
            unitName: 'عدد', unitPriceRls: 100_000, lineTotalRls: 25_000_000,
            priceSnapshotJson: JSON.stringify({ scope: 'DEFAULT', unitFactor: 1 }),
          }],
        },
      },
    })
    orderId = order.id
  }
  await db.$transaction(tx => ensureInvoice(tx, orderId!, 'DELIVERY'))

  // ── ۳) لات نزدیک انقضا (۱۰ روز دیگر) برای هشدار قرمز/نارنجی داشبورد ──
  const lotExists = await db.inventoryLot.findFirst({ where: { lotNo: 'DEMO-NEAR-EXPIRY' } })
  if (!lotExists) {
    await db.$transaction(tx => receiveStock(
      tx,
      { productId: product.id, warehouseId: wh.id, qtyBase: 60, lotNo: 'DEMO-NEAR-EXPIRY', expiresAt: new Date(now + 10 * day), producedAt: new Date(now - 80 * day) },
      { refType: 'RECEIVE', refId: null, userId: visitor.id, note: 'دادهٔ نمایشی هشدار انقضا' },
    ))
  }

  const c = await db.customer.findUnique({ where: { id: customer.id } })
  console.log('OK — customer loyalty:', c?.loyaltyPoints, c?.clubTier)
  await db.$disconnect()
}

main().catch(async e => { console.error(e); await db.$disconnect(); process.exit(1) })
