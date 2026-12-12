// تست یکپارچه ورود داده (Excel) — فاز ۱ پرامپت کارفرما — فراخوانی مستقیم Route Handler با NextRequest واقعی
// پوشش:
//   ۱) دسترسی — 401 بدون نشست؛ 403 برای کاربر بی‌مجوز (per-entity: products.manage/customers.manage/inventory.receive)
//   ۲) فایل قالب — GET xlsx با امضای ZIP (PK) برای هر سه موجودیت
//   ۳) محصولات xlsx — پیش‌نمایش ۵ ردیف، اعمال: ساخت کالا + دسته‌بندی خودکار + بارکد واحد پایه + قیمت پیش‌فرض؛
//      اجرای دوباره → به‌روزرسانی (نه ساخت تکراری)
//   ۴) مشتریان CSV — پیام دقیق «شماره موبایل تکراری است»؛ اعمال: کد CUS خودکار + شعبهٔ اصلی؛
//      موبایل موجود در دیتابیس → خطا در پیش‌نمایش
//   ۵) موجودی اولیه — فقط از مسیر receiveStock (لات + Balance + Ledger)؛ SKU ناموجود → خطا در پیش‌نمایش
// اجرا روی PostgreSQL موقت (npm run test:integration)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { File } from 'node:buffer'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'

const { db } = await import('../../src/lib/db.ts')
const importRoute = await import('../../src/app/api/import/route.ts')

type ExcelJSModule = typeof import('exceljs')
// exceljs ورودی CJS است — همان الگوی lazy route: Workbook زیر default
async function loadExcelJSTest(): Promise<ExcelJSModule> {
  const mod = await import('exceljs')
  return ((mod as { default?: ExcelJSModule }).default ?? mod) as ExcelJSModule
}

const MGR_PERMS = ['products.manage', 'customers.manage', 'inventory.receive']

const SFX = `${Date.now()}${Math.floor(Math.random() * 1000)}`
let managerId = '', plainId = ''
let tokenManager = '', tokenPlain = ''
const createdUserIds: string[] = []

// ─── ابزار فراخوانی ───

async function callImport(form: FormData, token: string | null) {
  const headers: Record<string, string> = {}
  if (token) headers['cookie'] = `bwh_session=${token}`
  const req = new NextRequest(new Request('http://localhost:3000/api/import', { method: 'POST', headers, body: form }))
  const res = await importRoute.POST(req)
  return { status: res.status, body: await res.json() }
}

async function callTemplate(entity: string, token: string | null) {
  const headers: Record<string, string> = {}
  if (token) headers['cookie'] = `bwh_session=${token}`
  const req = new NextRequest(new Request(`http://localhost:3000/api/import?template=1&entity=${entity}`, { headers }))
  const res = await importRoute.GET(req)
  if (res.status === 200) {
    const buf = Buffer.from(await res.arrayBuffer())
    return { status: res.status, type: res.headers.get('content-type') ?? '', buf, body: null as unknown }
  }
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; details?: { need?: string } } } | null
  return { status: res.status, type: '', buf: Buffer.alloc(0), body }
}

async function xlsxFile(sheetName: string, rows: string[][]): Promise<File> {
  const { Workbook } = await loadExcelJSTest()
  const wb = new Workbook()
  const ws = wb.addWorksheet(sheetName)
  for (const r of rows) ws.addRow(r)
  const buf = await wb.xlsx.writeBuffer()
  return new File([buf as ArrayBuffer], `test-${SFX}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

function csvFile(text: string): File {
  return new File([text], `test-${SFX}.csv`, { type: 'text/csv' })
}

function importForm(file: File, entity: string, mode: string): FormData {
  const form = new FormData()
  form.append('file', file)
  form.append('entity', entity)
  form.append('mode', mode)
  return form
}

// ─── راه‌اندازی ───

before(async () => {
  // انبار پیش‌فرض — در دیتابیس تازه وجود ندارد؛ موجودی اولیه به آن می‌ریزد
  const wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  if (!wh) {
    await db.warehouse.create({ data: { code: `WH-IMP-${SFX}`, name: 'انبار تست ورود داده', isDefault: true } })
  }
  for (const code of MGR_PERMS) {
    await db.permission.upsert({ where: { code }, update: {}, create: { code, label: code } })
  }
  const role = await db.role.upsert({
    where: { name: `MGR_IMP_${SFX}` }, update: {},
    create: { name: `MGR_IMP_${SFX}`, label: 'مدیر ورود داده تست', isSystem: false },
  })
  for (const code of MGR_PERMS) {
    const p = await db.permission.findUnique({ where: { code } })
    await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId: p!.id } },
      update: {}, create: { roleId: role.id, permissionId: p!.id },
    })
  }
  const mkUser = async (phone: string, name: string, roleId: string | null) => {
    const u = await db.user.create({ data: { phone, name, passwordHash: 'test', phoneVerified: true } })
    if (roleId) await db.userRole.create({ data: { userId: u.id, roleId } })
    const token = randomBytes(24).toString('hex')
    await db.session.create({
      data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 3600_000), ip: 'test', userAgent: 'node-test' },
    })
    createdUserIds.push(u.id)
    return { id: u.id, token }
  }
  const m = await mkUser(`0951${SFX.slice(-8)}`, 'مدیر ورود داده', role.id)
  managerId = m.id; tokenManager = m.token
  const pl = await mkUser(`0952${SFX.slice(-8)}`, 'کاربر بی‌مجوز', null)
  plainId = pl.id; tokenPlain = pl.token
})

after(async () => {
  // پاکسازی بهترین‌کوشش — داده‌های ساخته‌شده در تست‌ها با SFX قابل شناسایی‌اند
  await db.product.deleteMany({ where: { sku: { startsWith: `IMP-${SFX}` } } }).catch(() => {})
  await db.customer.deleteMany({ where: { OR: [{ phone: { startsWith: '0999' } }, { code: { startsWith: 'CUS-' }, shopName: { contains: 'ورود داده' } }] } }).catch(() => {})
  await db.category.deleteMany({ where: { name: `دسته تست ورود داده ${SFX}` } }).catch(() => {})
  await db.session.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.userRole.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {})
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {})
  await db.role.deleteMany({ where: { name: `MGR_IMP_${SFX}` } }).catch(() => {})
  await db.auditLog.deleteMany({ where: { userId: managerId } }).catch(() => {})
  await db.$disconnect()
})

// ═══ ۱) دسترسی ═══

test('بدون نشست → 401؛ کاربر بی‌مجوز → 403 با need مشخص', async () => {
  const f = importForm(csvFile('نام کالا\nx'), 'products', 'preview')
  assert.equal((await callImport(f, null)).status, 401)
  const f2 = importForm(csvFile('نام کالا\nx'), 'products', 'preview')
  const noPerm = await callImport(f2, tokenPlain)
  assert.equal(noPerm.status, 403)
  assert.equal(noPerm.body.error.code, 'FORBIDDEN')
  assert.equal(noPerm.body.error.details.need, 'products.manage')

  const t = await callTemplate('products', null)
  assert.equal(t.status, 401)
  const t2 = await callTemplate('inventory', tokenPlain)
  assert.equal(t2.status, 403)
  assert.equal(t2.body.error.details.need, 'inventory.receive')
})

test('موجودیت نامعتبر و حالت نامعتبر → 400', async () => {
  const bad = importForm(csvFile('x\ny'), 'nope', 'preview')
  assert.equal((await callImport(bad, tokenManager)).status, 400)
  const badMode = importForm(csvFile('x\ny'), 'products', 'destroy')
  assert.equal((await callImport(badMode, tokenManager)).status, 400)
})

// ═══ ۲) فایل قالب ═══

test('GET قالب هر سه موجودیت — xlsx با امضای PK و سرستون فارسی', async () => {
  for (const entity of ['products', 'customers', 'inventory']) {
    const t = await callTemplate(entity, tokenManager)
    assert.equal(t.status, 200, `قالب ${entity} باید 200 بدهد`)
    assert.match(t.type, /spreadsheetml/)
    assert.equal(t.buf.subarray(0, 2).toString(), 'PK', 'امضای ZIP فایل xlsx')
    // فایل ساخته‌شده باید دوباره خواندنی باشد و سرستون با ستون‌های قالب یکی باشد
    const { Workbook } = await loadExcelJSTest()
    const wb = new Workbook()
    await wb.xlsx.load(t.buf as unknown as Parameters<Workbook['xlsx']['load']>[0])
    const ws = wb.worksheets[0]
    const { entityColumns } = await import('../../src/lib/import-excel.ts')
    const expected = (entityColumns(entity as 'products') as Array<{ label: string }>).map(c => c.label)
    const header: string[] = []
    ws.getRow(1).eachCell((cell, n) => { header[n - 1] = String(cell.value ?? '') })
    assert.deepEqual(header, expected, `سرستون قالب ${entity} دقیقاً عنوان‌های فارسی است`)
    assert.ok(wb.worksheets.some(w => w.name === 'راهنما'), 'شیت راهنما موجود است')
  }
})

// ═══ ۳) محصولات xlsx ═══

const PROD_ROWS = [
  ['نام کالا', 'کد کالا (SKU)', 'قیمت خرید (ریال)', 'قیمت فروش (ریال)', 'دسته‌بندی', 'بارکد'],
  ['روغن سرخ‌کردنی ورود داده', `IMP-${SFX}-P1`, '۱٬۸۵۰٬۰۰۰', '2,200,000', `دسته تست ورود داده ${SFX}`, '6260100123456'],
  ['قند ورود داده', `IMP-${SFX}-P2`, '450000', '520000', `دسته تست ورود داده ${SFX}`, ''],
  ['برنج ورود داده', `IMP-${SFX}-P3`, '', '', '', ''],
]

test('محصولات — پیش‌نمایش ۵ ردیف اول با شمارش معتبر؛ بدون نوشتن در دیتابیس', async () => {
  const file = await xlsxFile('قالب', PROD_ROWS)
  const r = await callImport(importForm(file, 'products', 'preview'), tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.equal(r.body.data.format, 'XLSX')
  assert.equal(r.body.data.totalRows, 3)
  assert.equal(r.body.data.validCount, 3)
  assert.equal(r.body.data.errorCount, 0)
  assert.equal(r.body.data.sample.length, 3, 'پیش‌نمایش حداکثر ۵ ردیف (این‌جا ۳)')
  assert.equal(r.body.data.sample[0].purchasePriceRls, 1850000, 'ارقام فارسی با جداکننده درست خوانده شد')

  const count = await db.product.count({ where: { sku: { startsWith: `IMP-${SFX}` } } })
  assert.equal(count, 0, 'پیش‌نمایش هیچ ردیفی نمی‌نویسد')
})

test('محصولات — اعمال: کالا + دسته‌بندی خودکار + بارکد واحد پایه + قیمت DEFAULT؛ اجرای دوباره → UPDATED', async () => {
  const file = await xlsxFile('قالب', PROD_ROWS)
  const r = await callImport(importForm(file, 'products', 'apply'), tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.created, 3)
  assert.equal(r.body.data.updated, 0)

  const p1 = await db.product.findUnique({
    where: { sku: `IMP-${SFX}-P1` },
    include: { units: true, prices: true, category: true },
  })
  assert.ok(p1, 'کالای اول ساخته شد')
  assert.equal(p1!.purchasePriceRls, 1850000, 'قیمت خرید در فیلد جدید Product ذخیره شد')
  assert.equal(p1!.category?.name, `دسته تست ورود داده ${SFX}`, 'دسته‌بندی خودکار ساخته شد')
  const base = p1!.units.find(u => u.isBase)
  assert.ok(base, 'واحد پایه ساخته شد')
  assert.equal(base!.barcode, '6260100123456', 'بارکد روی واحد پایه ثبت شد')
  const rule = await db.priceRule.findFirst({ where: { productId: p1!.id, unitId: base!.id, scope: 'DEFAULT' } })
  assert.ok(rule, 'قیمت فروش پیش‌فرض ثبت شد')
  assert.equal(rule!.priceRls, 2200000)
  const p3 = await db.product.findUnique({ where: { sku: `IMP-${SFX}-P3` } })
  assert.equal(p3!.purchasePriceRls, null, 'ستون خالی اختیاری → null')

  // اجرای دوباره — upsert بر SKU با نام/قیمت جدید
  const rows2 = [...PROD_ROWS]
  rows2[1] = ['روغن ویرایش‌شده', `IMP-${SFX}-P1`, '1900000', '2400000', '', '']
  const file2 = await xlsxFile('قالب', rows2)
  const r2 = await callImport(importForm(file2, 'products', 'apply'), tokenManager)
  assert.equal(r2.status, 200)
  assert.equal(r2.body.data.created, 0)
  assert.equal(r2.body.data.updated, 3, 'هر سه کالای موجود به‌روزرسانی شدند نه ساخته شدن دوباره')
  const p1b = await db.product.findUnique({ where: { sku: `IMP-${SFX}-P1` } })
  assert.equal(p1b!.name, 'روغن ویرایش‌شده')
  assert.equal(p1b!.purchasePriceRls, 1900000)
  const total = await db.product.count({ where: { sku: { startsWith: `IMP-${SFX}-P1` } } })
  assert.equal(total, 1, 'هیچ ردیف تکراری ساخته نشد')
})

// ═══ ۴) مشتریان CSV ═══

test('مشتریان CSV — پیام دقیق «شماره موبایل تکراری است» برای ردیف تکراری داخل فایل', async () => {
  const csv = [
    'نام مغازه,نام مالک,شماره موبایل,کد اقتصادی',
    `فروشگاه ورود داده الف ${SFX},حاج رضا,۰۹۹۹۱۱۱۱۱۱۱,411234567890`,
    `فروشگاه ورود داده ب ${SFX},حاج محمد,09991111111,`,
    ',بی‌نام,09992222222,',
  ].join('\n')
  const r = await callImport(importForm(csvFile(csv), 'customers', 'preview'), tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.totalRows, 3)
  assert.equal(r.body.data.errorCount, 2, 'تکرار موبایل ردیف ۳ + نام مغازهٔ خالی ردیف ۴')
  assert.equal(r.body.data.validCount, 1)
  const dupErr = r.body.data.errors.find((e: { message: string }) => e.message.includes('تکراری'))
  assert.ok(dupErr, 'خطای تکرار موبایل در فهرست هست')
  assert.match(dupErr.message, /ردیف 3/)
  assert.match(dupErr.message, /شماره موبایل تکراری است/, 'الگوی دقیق پیام پرامپت کارفرما')
})

test('مشتریان CSV — اعمال: کد CUS خودکار + شعبهٔ اصلی + کد اقتصادی؛ موبایل موجود در DB خطا می‌دهد', async () => {
  const csv = [
    'نام مغازه,نام مالک,شماره موبایل,کد اقتصادی',
    `سوپرمارکت ورود داده ${SFX},مالک تست,09993333333,419999999999`,
  ].join('\n')
  const file = csvFile(csv)
  const r = await callImport(importForm(file, 'customers', 'apply'), tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.created, 1)

  const c = await db.customer.findFirst({
    where: { phone: '09993333333' },
    include: { branches: true },
  })
  assert.ok(c, 'مشتری ساخته شد')
  assert.match(c!.code, /^CUS-/, 'کد مشتری با شمارندهٔ رسمی سامانه ساخته شد')
  assert.equal(c!.taxId, '419999999999', 'کد اقتصادی در taxId ثبت شد')
  assert.equal(c!.branches.length, 1, 'شعبهٔ اصلی خودکار ساخته شد')
  assert.equal(c!.branches[0].name, 'فروشگاه اصلی')

  // همان موبایل در فایل جدید → خطای DB در پیش‌نمایش (نه خطای اجرا)
  const csvDup = [
    'نام مغازه,نام مالک,شماره موبایل,کد اقتصادی',
    `فروشگاه دوباره ${SFX},مالک دوباره,09993333333,`,
  ].join('\n')
  const prev = await callImport(importForm(csvFile(csvDup), 'customers', 'preview'), tokenManager)
  assert.equal(prev.status, 200)
  assert.equal(prev.body.data.errorCount, 1)
  assert.match(prev.body.data.errors[0].message, /شماره موبایل تکراری است/)
  // اعمال همان — هیچ ردیفی وارد نمی‌شود
  const applyDup = await callImport(importForm(csvFile(csvDup), 'customers', 'apply'), tokenManager)
  assert.equal(applyDup.body.data.created, 0)
  assert.equal(applyDup.body.data.skipped, 1)
})

// ═══ ۵) موجودی اولیه ═══

test('موجودی اولیه — SKU ناموجود در پیش‌نمایش خطاست؛ اعمال فقط از مسیر Lot+Balance+Ledger', async () => {
  // ابتدا یک کالا از مسیر تست محصولات داریم؛ SKU غریبه هم در فایل هست
  const rows = [
    ['کد کالا (SKU)', 'تعداد', 'شماره بچ', 'بهای هر واحد (ریال)', 'کد انبار'],
    [`IMP-${SFX}-P2`, '۱۲۰', `LOT-IMP-${SFX}-A`, '450000', ''],
    [`IMP-${SFX}-NOPE`, '10', '', '', ''],
  ]
  const file = await xlsxFile('قالب', rows)
  const prev = await callImport(importForm(file, 'inventory', 'preview'), tokenManager)
  assert.equal(prev.status, 200)
  assert.equal(prev.body.data.errorCount, 1, 'SKU ناموجود در پیش‌نمایش خطا دارد')
  assert.match(prev.body.data.errors[0].message, /در سامانه یافت نشد/)
  assert.equal(prev.body.data.validCount, 1)

  const sku = `IMP-${SFX}-P2`
  const product = await db.product.findUnique({ where: { sku } })
  const beforeLots = await db.inventoryLot.count({ where: { productId: product!.id } })

  const r = await callImport(importForm(file, 'inventory', 'apply'), tokenManager)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.created, 1, 'فقط ردیف معتبر اعمال شد')
  assert.equal(r.body.data.failed, 0)

  const lot = await db.inventoryLot.findFirst({ where: { productId: product!.id, lotNo: `LOT-IMP-${SFX}-A` } })
  assert.ok(lot, 'لات از مسیر receiveStock ساخته شد')
  assert.equal(lot!.initialQtyBase, 120)
  assert.equal(lot!.costRls, 450000, 'بهای لات از ستون اکسل')
  assert.equal(await db.inventoryLot.count({ where: { productId: product!.id } }), beforeLots + 1)

  const ledger = await db.inventoryLedger.findFirst({ where: { lotId: lot!.id, movement: 'RECEIVE' } })
  assert.ok(ledger, 'ردیف Ledger RECEIVE ثبت شد')
  assert.equal(ledger!.physDelta, 120)

  const wh = await db.warehouse.findFirst({ where: { isDefault: true } })
  const bal = await db.inventoryBalance.findUnique({
    where: { productId_warehouseId: { productId: product!.id, warehouseId: wh!.id } },
  })
  assert.ok(bal && bal.physicalQtyBase >= 120, 'Balance فیزیکی افزایش یافت (مسیر رسمی انبار نه update مستقیم)')
})
