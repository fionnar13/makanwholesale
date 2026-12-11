/**
 * ساخت دادهٔ دمو برای اسکرین‌شات داشبورد — فقط روی محیط محلی!
 * سفارش‌ها/فاکتورها/دریافت‌ها از مسیر API واقعی ساخته می‌شوند تا اعداد داشبورد صادقانه باشند.
 * اجرا: node scripts/demo-dashboard-data.mjs
 */
const BASE = 'http://127.0.0.1:3000'

async function api(method, path, body, cookie) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const setCookie = res.headers.get('set-cookie')
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 200)}`)
  return { json, setCookie }
}

const J = (v) => JSON.stringify(v)

async function main() {
  // ۱) ورود مدیر
  const login = await api('POST', '/api/auth/login', { phone: '09120000000', password: 'Admin#1404' })
  const cookie = login.setCookie.split(';')[0]
  console.log('login ok')

  // ۲) داده‌های پایه
  const products = (await api('GET', '/api/products', null, cookie)).json.data
  const customers = (await api('GET', '/api/customers', null, cookie)).json.data
  const users = (await api('GET', '/api/users', null, cookie)).json.data
  const warehouses = (await api('GET', '/api/admin/warehouses', null, cookie)).json.data
  const drivers = users.filter(u => u.roles?.some(r => r.name === 'DRIVER'))
  const warehouseId = warehouses[0]?.id
  const driverId = drivers[0]?.id
  const withUnit = products.filter(p => p.units?.length)
  console.log(`products=${products.length} customers=${customers.length} driver=${driverId ? 'ok' : 'none'} wh=${warehouseId ? 'ok' : 'none'}`)

  // ۳) خرید ماه (SupplierLedger PURCHASE) — تامین‌کنندهٔ دمو + دو قلم دفتر
  const { PrismaClient } = await import('@prisma/client')
  const db = new PrismaClient()
  let supplier = await db.supplier.findFirst()
  if (!supplier) {
    supplier = await db.supplier.create({ data: { code: 'SUP-DEMO-01', name: 'تأمین‌کنندهٔ دمو', type: 'WHOLESALER' } })
  }
  await db.supplierLedger.createMany({
    data: [
      { supplierId: supplier.id, entryType: 'PURCHASE', amountRls: 71_200_000, description: 'خرید دمو — محمولهٔ تیر ۱۴۰۵' },
      { supplierId: supplier.id, entryType: 'PAYMENT', amountRls: -30_000_000, description: 'پرداخت به تأمین‌کننده (دمو)' },
    ],
  })
  const suppliers = await db.supplier.findMany()
  await db.$disconnect()
  console.log(`purchase ledger ok, suppliers=${suppliers.length}`)

  // ۴) سه سفارش کامل (فاکتور) + یک سفارش جدید بدون اقدام
  const picks = [
    { p: withUnit[0], cust: customers[0], qty: 2, pay: 'CASH', credit: false },
    { p: withUnit[1], cust: customers[1], qty: 3, pay: 'CREDIT', credit: true },
    { p: withUnit[2] ?? withUnit[0], cust: customers[2] ?? customers[0], qty: 1, pay: 'CASH', credit: false },
  ]
  let done = 0
  for (const k of picks) {
    if (!k.p || !k.cust) break
    const unit = k.p.units.find(u => u.isBase) ?? k.p.units[0]
    const order = (await api('POST', '/api/orders', {
      customerId: k.cust.id, payMethod: k.pay,
      items: [{ productId: k.p.id, unitId: unit.id, qty: k.qty + 5 }],
    }, cookie)).json.data
    const act = (action, extra = {}) => api('POST', `/api/orders/${order.id}`, { action, ...extra }, cookie)
    await act('confirm')
    if (k.credit) await act('creditApprove')
    await act('markPaid')
    await act('startPicking')
    await act('readyForDispatch')
    await act('dispatch', { driverId })
    await act('deliver')
    await act('complete')
    done++
    console.log(`order done: ${k.p.name} → ${k.cust.name}`)
  }
  // سفارش در انتظار اقدام (SUBMITTED)
  if (withUnit[3] && customers[3]) {
    const unit = withUnit[3].units.find(u => u.isBase) ?? withUnit[3].units[0]
    await api('POST', '/api/orders', {
      customerId: customers[3].id, payMethod: 'CREDIT',
      items: [{ productId: withUnit[3].id, unitId: unit.id, qty: 4 }],
    }, cookie)
    console.log('pending order created')
  }

  // ۵) دو دریافت امروز
  const det = (await api('GET', `/api/customers/${customers[0].id}`, null, cookie)).json.data
  await api('POST', '/api/finance/receipts', {
    customerId: customers[0].id, amountRls: 30_330_000, method: 'CASH', note: 'دریافت دمو — تسویه نقدی',
  }, cookie)
  await api('POST', '/api/finance/receipts', {
    customerId: customers[1].id, amountRls: 12_500_000, method: 'TRANSFER', note: 'دریافت دمو — کارت به کارت',
  }, cookie)
  console.log('receipts ok')

  // ۶) کنترل نهایی داشبورد
  const dash = (await api('GET', '/api/dashboard', null, cookie)).json.data
  console.log('--- dashboard ---')
  console.log(J({
    salesToday: dash.salesTodayRls, salesMonth: dash.salesMonthRls,
    purchaseMonth: dash.purchaseMonthRls, grossProfit: dash.grossProfitMonthRls,
    receiptsToday: dash.receiptsTodayRls, debt: dash.totalDebtRls,
    newOrders: dash.newOrders, chart: dash.chart.slice(-3),
  }))
  console.log(`DONE — orders=${done}`)
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
