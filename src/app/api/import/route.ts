// ورود داده (Excel/CSV) — پرامپت کارفرما: فاز ۱ سیستم ورود داده
// POST /api/import   — multipart: file + entity (products|customers|inventory) + mode (preview|apply)
// GET  /api/import?template=1&entity=… — دانلود فایل قالب xlsx هر موجودیت
//   • preview → فقط تجزیه/اعتبارسنجی + پیش‌نمایش ۵ ردیف اول + گزارش خطا (بدون نوشتن)
//   • apply   → اعمال نهایی ردیف‌های معتبر (سطر به سطر اتمیک)
//
// نکته‌های قراردادی:
//   • exceljs با lazy import بارگذاری می‌شود (جلوگیری از OOM/مشکل باندل در Vercel)
//   • فایل کاملاً در حافظه پردازش می‌شود — هیچ نوشتن روی دیسک انجام نمی‌شود
//   • موجودی اولیه فقط از مسیر مدل‌های انبار/لات ثبت می‌شود (receiveStock: Lot+Balance+Ledger)
//   • دسترسی per-entity: products→products.manage، customers→customers.manage، inventory→inventory.receive
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { Workbook } from 'exceljs'
import { db } from '@/lib/db'
import { ApiError, handler, ok, clientIp } from '@/lib/api'
import { requireAuth } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { nextNumber } from '@/lib/numbering'
import { receiveStock } from '@/lib/inventory'
import { parseCSV } from '@/lib/integrations/importers'
import {
  isImportEntity, entityColumns, normalizeHeader, normalizeCell, validateRows, templateSheets,
  ENTITY_LABELS, type ImportEntity, type EntityRow, type RowError,
} from '@/lib/import-excel'

export const maxDuration = 60 // آپلود بزرگ روی Vercel

const MAX_FILE_BYTES = 10 * 1024 * 1024 // ۱۰ مگابایت
const MAX_ROWS = 2000
const PREVIEW_ROWS = 5 // قرارداد کارفرما: پیش‌نمایش ۵ ردیف اول قبل از تأیید نهایی

// مجوز لازم هر موجودیت — با نقش‌های موجود ادغام‌پذیر است (بدون تغییر نقش‌ها)
const ENTITY_PERM: Record<ImportEntity, string> = {
  products: 'products.manage',
  customers: 'customers.manage',
  inventory: 'inventory.receive',
}

type ExcelJSModule = typeof import('exceljs')
// lazy import — بارگذاری exceljs فقط در لحظهٔ نیاز (قرارداد کارفرما برای Vercel)
async function loadExcelJS(): Promise<ExcelJSModule> {
  const mod = await import('exceljs')
  return ((mod as { default?: ExcelJSModule }).default ?? mod) as ExcelJSModule
}

// ─── تجزیه فایل در حافظه → ردیف‌های خام ───

async function extractRawRows(fileName: string, buf: Buffer, entity: ImportEntity): Promise<{ format: string; rows: Array<Record<string, unknown>> }> {
  const lower = fileName.toLowerCase()
  const cols = entityColumns(entity)

  // نگاشت عنوان ستون → فیلد (عنوان فارسی قالب یا نام انگلیسی جایگزین)
  const headerMap = new Map<string, string>()
  for (const c of cols) {
    headerMap.set(normalizeHeader(c.label), c.field)
    for (const a of c.aliases) headerMap.set(normalizeHeader(a), c.field)
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const { Workbook: WorkbookCtor } = await loadExcelJS()
    const wb = new WorkbookCtor()
    await wb.xlsx.load(buf as unknown as Parameters<Workbook['xlsx']['load']>[0])
    const ws = wb.worksheets[0]
    if (!ws || ws.rowCount < 2) throw new ApiError(400, 'EMPTY_FILE', 'فایل اکسل خالی است یا فقط سرستون دارد')
    const headers: string[] = []
    ws.getRow(1).eachCell((cell, colNumber) => {
      headers[colNumber] = normalizeHeader(String(cell.value ?? ''))
    })
    const rows: Array<Record<string, unknown>> = []
    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return
      const obj: Record<string, unknown> = {}
      let hasValue = false
      row.eachCell((cell, colNumber) => {
        const field = headerMap.get(headers[colNumber] ?? '')
        if (!field) return
        const v = normalizeCell(cell.value)
        if (v !== null) hasValue = true
        obj[field] = v
      })
      if (hasValue) rows.push(obj)
    })
    if (rows.length === 0) throw new ApiError(400, 'EMPTY_FILE', 'هیچ ردیف داده‌ای در فایل یافت نشد')
    return { format: 'XLSX', rows }
  }

  // CSV — تجزیهٔ سازگار با RFC 4180 (نقل‌قول و کامای داخل فیلد)
  const text = buf.toString('utf8').replace(/^\uFEFF/, '')
  const lines = parseCSV(text)
  if (lines.length < 2) throw new ApiError(400, 'EMPTY_FILE', 'فایل CSV خالی است یا فقط سرستون دارد')
  const headers = lines[0].map(h => headerMap.get(normalizeHeader(h)) ?? null)
  const rows: Array<Record<string, unknown>> = []
  for (const cells of lines.slice(1)) {
    const obj: Record<string, unknown> = {}
    let hasValue = false
    cells.forEach((v, i) => {
      const field = headers[i]
      if (!field) return
      const nv = normalizeCell(v)
      if (nv !== null) hasValue = true
      obj[field] = nv
    })
    if (hasValue) rows.push(obj)
  }
  if (rows.length === 0) throw new ApiError(400, 'EMPTY_FILE', 'هیچ ردیف داده‌ای در فایل یافت نشد')
  return { format: 'CSV', rows }
}

// ─── بررسی‌های خواندنی دیتابیس برای گزارش خطای کامل در پیش‌نمایش ───

async function dbOnlyErrors(entity: ImportEntity, rows: EntityRow[]): Promise<RowError[]> {
  const errors: RowError[] = []
  if (entity === 'inventory') {
    const skus = [...new Set(rows.map(r => r.inventory!.sku))]
    const found = await db.product.findMany({ where: { sku: { in: skus } }, select: { sku: true } })
    const foundSet = new Set(found.map(p => p.sku))
    for (const r of rows) {
      if (!foundSet.has(r.inventory!.sku)) {
        errors.push({ row: r.row, field: 'sku', message: `کد کالا «${r.inventory!.sku}» در سامانه یافت نشد — ابتدا کالا را وارد کنید` })
      }
    }
  }
  if (entity === 'customers') {
    // الگوی پیام کارفرما: «ردیف N: شماره موبایل تکراری است»
    const norm = (p: string) => p.replace(/\D/g, '').replace(/^0+/, '')
    const phones = rows.map(r => r.customers!.phone)
    const existing = await db.customer.findMany({ where: { phone: { in: phones } }, select: { phone: true } })
    const existingSet = new Set(existing.map(c => norm(c.phone)))
    for (const r of rows) {
      if (existingSet.has(norm(r.customers!.phone))) {
        errors.push({ row: r.row, field: 'phone', message: `ردیف ${r.row}: شماره موبایل تکراری است (این شماره در سامانه ثبت شده)` })
      }
    }
  }
  return errors
}

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requireAuth(req)

    const form = await req.formData().catch(() => null)
    if (!form) throw new ApiError(400, 'BAD_FORM', 'فایل multipart ارسال نشده است')
    const file = form.get('file')
    if (!(file instanceof File)) throw new ApiError(400, 'NO_FILE', 'فایلی پیوست نشده است')
    if (file.size > MAX_FILE_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', 'حجم فایل بیش از ۱۰ مگابایت است')
    if (file.size === 0) throw new ApiError(400, 'EMPTY_FILE', 'فایل خالی است')

    const entityRaw = String(form.get('entity') ?? '')
    if (!isImportEntity(entityRaw)) throw new ApiError(400, 'BAD_ENTITY', 'موجودیت باید products، customers یا inventory باشد')
    const entity = entityRaw
    const perm = ENTITY_PERM[entity]
    if (!user.permissions.includes(perm)) {
      throw new ApiError(403, 'FORBIDDEN', `برای ورود دادهٔ «${ENTITY_LABELS[entity]}» مجوز «${perm}» لازم است`, { need: perm })
    }

    const mode = z.enum(['preview', 'apply']).safeParse(String(form.get('mode') ?? 'preview'))
    if (!mode.success) throw new ApiError(400, 'BAD_MODE', 'حالت باید preview یا apply باشد')

    // تجزیه کامل در حافظه — بدون نوشتن روی دیسک
    const buf = Buffer.from(await file.arrayBuffer())
    const { format, rows: rawRows } = await extractRawRows(file.name, buf, entity)
    if (rawRows.length > MAX_ROWS) {
      throw new ApiError(413, 'TOO_MANY_ROWS', `حداکثر ${MAX_ROWS} ردیف در هر بار ورود مجاز است (${rawRows.length} ردیف دریافت شد)`)
    }

    const validated = validateRows(entity, rawRows)
    const dbErrors = await dbOnlyErrors(entity, validated.rows)
    const allErrors = [...validated.errors, ...dbErrors]
    const errorRows = new Set(allErrors.map(e => e.row))
    const validRows = validated.rows.filter(r => !errorRows.has(r.row))

    if (mode.data === 'preview') {
      const sample = validRows.slice(0, PREVIEW_ROWS).map(r => ({
        row: r.row,
        ...(r.products ?? r.customers ?? r.inventory ?? {}),
      }))
      return ok({
        entity, format, fileName: file.name,
        totalRows: validated.totalRows,
        validCount: validRows.length,
        errorCount: allErrors.length,
        sample,
        errors: allErrors.slice(0, 50),
      })
    }

    // ─── اعمال نهایی — سطر به سطر اتمیک؛ خطای هر سطر بقیه را نمی‌شکند ───
    const results: Array<{ row: number; action: string; key: string; error?: string }> = []
    let created = 0, updated = 0, failed = 0

    for (const r of validRows) {
      try {
        if (entity === 'products' && r.products) {
          const action = await applyProductRow(r.products)
          if (action === 'created') created++; else updated++
          results.push({ row: r.row, action: action.toUpperCase(), key: r.products.sku })
        } else if (entity === 'customers' && r.customers) {
          const code = await applyCustomerRow(r.customers, user.id)
          created++
          results.push({ row: r.row, action: 'CREATED', key: `${code} — ${r.customers.shopName}` })
        } else if (entity === 'inventory' && r.inventory) {
          const lotNo = await applyInventoryRow(r.inventory, user.id)
          created++
          results.push({ row: r.row, action: 'CREATED', key: `${r.inventory.sku} × ${r.inventory.qty} — بچ ${lotNo}` })
        }
      } catch (e) {
        failed++
        results.push({ row: r.row, action: 'FAILED', key: '', error: e instanceof Error ? e.message : 'خطای ناشناخته' })
      }
    }

    await audit({
      userId: user.id, action: 'data.import', entityType: 'Import', entityId: entity,
      after: { file: file.name, format, total: validated.totalRows, created, updated, failed, skipped: validated.totalRows - validRows.length },
      ip: clientIp(req),
    })

    return ok({
      entity, format, fileName: file.name,
      totalRows: validated.totalRows,
      created, updated, failed,
      skipped: validated.totalRows - validRows.length,
      results: results.slice(0, 200),
    })
  })
}

// ─── اعمال یک ردیف محصول — upsert بر SKU + دسته‌بندی خودکار + واحد پایه + قیمت پیش‌فرض ───

async function applyProductRow(row: NonNullable<EntityRow['products']>): Promise<'created' | 'updated'> {
  return db.$transaction(async tx => {
    // دسته‌بندی — اگر نبود خودکار ساخته می‌شود (قرارداد کارفرما)
    let categoryId: string | null = null
    if (row.category) {
      const cat = await tx.category.upsert({ where: { name: row.category }, update: {}, create: { name: row.category } })
      categoryId = cat.id
    }

    const existing = await tx.product.findUnique({ where: { sku: row.sku }, include: { units: true } })
    if (existing) {
      await tx.product.update({
        where: { id: existing.id },
        data: {
          name: row.name,
          ...(categoryId ? { categoryId } : {}),
          ...(row.purchasePriceRls != null ? { purchasePriceRls: row.purchasePriceRls } : {}),
        },
      })
      // واحد پایه — بارکد و قیمت فروش فقط با مقدار ارائه‌شده به‌روز می‌شود
      const base = existing.units.find(u => u.isBase) ?? [...existing.units].sort((a, b) => a.factor - b.factor)[0]
      if (base) {
        if (row.barcode) {
          await tx.productUnit.update({ where: { id: base.id }, data: { barcode: row.barcode } })
        }
        if (row.salePriceRls != null && row.salePriceRls > 0) {
          const rule = await tx.priceRule.findFirst({
            where: { productId: existing.id, unitId: base.id, scope: 'DEFAULT', isActive: true },
            orderBy: [{ minQtyBase: 'asc' }, { id: 'asc' }],
          })
          if (rule) {
            await tx.priceRule.update({ where: { id: rule.id }, data: { priceRls: row.salePriceRls } })
          } else {
            await tx.priceRule.create({
              data: { productId: existing.id, unitId: base.id, scope: 'DEFAULT', priceRls: row.salePriceRls, minQtyBase: 1 },
            })
          }
        }
      }
      return 'updated'
    }

    // کالای جدید — واحد پایه + قیمت پیش‌فرض فروش
    const created = await tx.product.create({
      data: {
        sku: row.sku, name: row.name, categoryId,
        purchasePriceRls: row.purchasePriceRls,
        baseUnitName: 'عدد', minOrderQtyBase: 1, orderMultipleBase: 1, reorderPointBase: 20,
      },
    })
    const unit = await tx.productUnit.create({
      data: { productId: created.id, name: 'عدد', factor: 1, isBase: true, barcode: row.barcode },
    })
    if (row.salePriceRls != null && row.salePriceRls > 0) {
      await tx.priceRule.create({
        data: { productId: created.id, unitId: unit.id, scope: 'DEFAULT', priceRls: row.salePriceRls, minQtyBase: 1 },
      })
    }
    return 'created'
  })
}

// ─── اعمال یک ردیف مشتری — کد خودکار + شعبهٔ اصلی؛ تکراری‌ها از پیش فیلتر شده‌اند ───

async function applyCustomerRow(row: NonNullable<EntityRow['customers']>, userId: string): Promise<string> {
  return db.$transaction(async tx => {
    const code = await nextNumber(tx, 'CUS')
    const created = await tx.customer.create({
      data: {
        code, shopName: row.shopName, ownerName: row.ownerName,
        phone: row.phone, taxId: row.taxId,
        businessType: 'GROCERY', groupKey: 'REGULAR',
        createdById: userId,
      },
    })
    await tx.customerBranch.create({
      data: { customerId: created.id, name: 'فروشگاه اصلی', phone: row.phone },
    })
    return code
  })
}

// ─── اعمال یک ردیف موجودی اولیه — از مسیر رسمی انبار: Lot + Balance + Ledger ───

async function applyInventoryRow(row: NonNullable<EntityRow['inventory']>, userId: string): Promise<string> {
  return db.$transaction(async tx => {
    const product = await tx.product.findUnique({ where: { sku: row.sku } })
    if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', `کد کالا «${row.sku}» در سامانه یافت نشد`)

    let warehouse = row.warehouseCode
      ? await tx.warehouse.findUnique({ where: { code: row.warehouseCode } })
      : null
    if (!warehouse) warehouse = await tx.warehouse.findFirst({ where: { isDefault: true } })
    if (!warehouse) warehouse = await tx.warehouse.findFirst({ where: { isActive: true } })
    if (!warehouse) throw new ApiError(409, 'NO_WAREHOUSE', 'هیچ انباری برای ثبت موجودی یافت نشد — ابتدا انبار بسازید')
    if (!warehouse.isActive) throw new ApiError(409, 'WAREHOUSE_INACTIVE', 'انبار مقصد غیرفعال است')

    // بهای هر واحد — ستون اکسل، وگرنه قیمت خرید ثبت‌شدهٔ کالا (مبنای بهای تمام‌شده)
    const costRls = row.costRls ?? (product.purchasePriceRls != null && product.purchasePriceRls > 0 ? product.purchasePriceRls : null)
    const lotNo = row.lotNo || await nextNumber(tx, 'LOT-IMP')

    const lot = await receiveStock(tx, {
      productId: product.id, warehouseId: warehouse.id,
      qtyBase: row.qty, lotNo,
    }, { refType: 'RECEIVE', refId: null, userId, note: 'ورود اولیه از اکسل' })

    // بهای لات — receiveStock فیلد cost نمی‌گیرد؛ پس از ساخت لات مقداردهی می‌شود
    if (costRls != null && costRls > 0) {
      await tx.inventoryLot.update({ where: { id: lot.id }, data: { costRls } })
    }
    return lot.lotNo
  })
}

// ─── دانلود فایل قالب (Template) هر موجودیت ───

export async function GET(req: NextRequest) {
  return handler(async () => {
    const user = await requireAuth(req)
    const url = new URL(req.url)
    if (url.searchParams.get('template') !== '1') {
      throw new ApiError(400, 'BAD_REQUEST', 'این مسیر فقط برای دانلود فایل قالب است (?template=1)')
    }
    const entityRaw = url.searchParams.get('entity') ?? ''
    if (!isImportEntity(entityRaw)) throw new ApiError(400, 'BAD_ENTITY', 'موجودیت باید products، customers یا inventory باشد')
    const entity = entityRaw
    const perm = ENTITY_PERM[entity]
    if (!user.permissions.includes(perm)) {
      throw new ApiError(403, 'FORBIDDEN', `برای دریافت قالب «${ENTITY_LABELS[entity]}» مجوز «${perm}» لازم است`, { need: perm })
    }

    const { Workbook: WorkbookCtor } = await loadExcelJS()
    const wb = new WorkbookCtor()
    const tpl = templateSheets(entity)

    // شیت قالب — سرستون + ردیف نمونه
    const ws = wb.addWorksheet(tpl.name)
    ws.addRow(tpl.header)
    ws.getRow(1).font = { bold: true }
    for (const s of tpl.samples) ws.addRow(s)
    ws.columns.forEach((col, i) => { col.width = Math.max(18, (tpl.header[i] ?? '').length + 6) })

    // شیت راهنما — توضیح هر ستون
    const gs = wb.addWorksheet('راهنما')
    gs.addRow(['ستون', 'الزامی؟', 'توضیح'])
    gs.getRow(1).font = { bold: true }
    for (const g of tpl.guide) gs.addRow(g)
    gs.columns.forEach((col, i) => { col.width = [20, 10, 60][i] ?? 20 })

    const buffer = await wb.xlsx.writeBuffer()
    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="bwh-template-${entity}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    })
  })
}
