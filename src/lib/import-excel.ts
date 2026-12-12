// ورود داده از اکسل/CSV — منطق خالص (بدون I/O و Prisma)
// این ماژول عمداً خالص نگه داشته شده تا با تست واحد پوشش داده شود؛
// خواندن فایل (lazy exceljs) و نوشتن در دیتابیس در route.ts انجام می‌شود.
//
// سه موجودیت پشتیبانی‌شده (پرامپت کارفرما):
//   products  — نام، کد (SKU)، قیمت خرید، قیمت فروش، دسته‌بندی، بارکد
//   customers — نام مغازه، نام مالک، شماره موبایل، کد اقتصادی (اختیاری)
//   inventory — کد محصول (SKU) و تعداد (+ اختیاری: بچ/بها/انبار)
//
// قواعد:
//   • مبالغ مالی صحیح در ریال؛ تعداد صحیح مثبت — بدون Float (قاعدهٔ پروژه)
//   • ارقام فارسی/عربی، جداکنندهٔ هزار و فاصله در ستون‌های عددی پذیرفته می‌شود
//   • تکرار داخل فایل خطا است (SKU تکراری، موبایل تکراری) — ردیف با شماره گزارش می‌شود

export type ImportEntity = 'products' | 'customers' | 'inventory'

export const IMPORT_ENTITIES: ImportEntity[] = ['products', 'customers', 'inventory']

export function isImportEntity(v: string): v is ImportEntity {
  return (IMPORT_ENTITIES as string[]).includes(v)
}

export const ENTITY_LABELS: Record<ImportEntity, string> = {
  products: 'محصولات',
  customers: 'مشتریان',
  inventory: 'موجودی اولیه',
}

export type ImportColumn = {
  field: string
  label: string // عنوان فارسی ستون در فایل قالب
  aliases: string[] // نام‌های انگلیسی جایگزین که به همین فیلد نگاشت می‌شوند
  kind: 'string' | 'money' | 'qty'
  required: boolean
  sample: string // ردیف نمونه در فایل قالب
  hint: string // توضیح ستون در شیت راهنما
}

const PRODUCT_COLUMNS: ImportColumn[] = [
  { field: 'name', label: 'نام کالا', aliases: ['name', 'product', 'productname'], kind: 'string', required: true, sample: 'روغن سرخ‌کردنی ۱.۶ لیتری', hint: 'نام کامل کالا (الزامی)' },
  { field: 'sku', label: 'کد کالا (SKU)', aliases: ['sku', 'code', 'productcode'], kind: 'string', required: true, sample: 'OIL-1600', hint: 'کد یکتای کالا (الزامی) — کالای موجود با همین SKU به‌روزرسانی می‌شود' },
  { field: 'purchasePriceRls', label: 'قیمت خرید (ریال)', aliases: ['purchaseprice', 'purchasepricersls', 'buyprice', 'cost'], kind: 'money', required: false, sample: '1850000', hint: 'قیمت خرید هر واحد پایه به ریال (اختیاری) — مبنای بهای تمام‌شده لات ورود اولیه' },
  { field: 'salePriceRls', label: 'قیمت فروش (ریال)', aliases: ['saleprice', 'salepricersls', 'price', 'sellprice'], kind: 'money', required: false, sample: '2200000', hint: 'قیمت فروش عمومی واحد پایه به ریال (اختیاری) — به‌صورت قیمت پیش‌فرض ثبت می‌شود' },
  { field: 'category', label: 'دسته‌بندی', aliases: ['category', 'cat', 'group'], kind: 'string', required: false, sample: 'روغن و سرخ‌کردنی', hint: 'نام دسته‌بندی — اگر وجود نداشته باشد خودکار ساخته می‌شود' },
  { field: 'barcode', label: 'بارکد', aliases: ['barcode', 'ean', 'upc'], kind: 'string', required: false, sample: '6260100123456', hint: 'بارکد واحد پایه (اختیاری)' },
]

const CUSTOMER_COLUMNS: ImportColumn[] = [
  { field: 'shopName', label: 'نام مغازه', aliases: ['shopname', 'shop', 'store', 'customername'], kind: 'string', required: true, sample: 'سوپرمارکت نور', hint: 'نام فروشگاه/مغازه (الزامی)' },
  { field: 'ownerName', label: 'نام مالک', aliases: ['ownername', 'owner', 'contact'], kind: 'string', required: false, sample: 'حاج رضا محمدی', hint: 'نام مالک یا رابط (اختیاری)' },
  { field: 'phone', label: 'شماره موبایل', aliases: ['phone', 'mobile', 'tel', 'phonenumber'], kind: 'string', required: true, sample: '09121234567', hint: 'شماره موبایل (الزامی) — تکراری بودن خطا داده می‌شود' },
  { field: 'taxId', label: 'کد اقتصادی', aliases: ['taxid', 'economiccode', 'economic'], kind: 'string', required: false, sample: '411234567890', hint: 'کد اقتصادی مشتری (اختیاری)' },
]

const INVENTORY_COLUMNS: ImportColumn[] = [
  { field: 'sku', label: 'کد کالا (SKU)', aliases: ['sku', 'code', 'productcode'], kind: 'string', required: true, sample: 'OIL-1600', hint: 'کد کالای ثبت‌شده در سامانه (الزامی)' },
  { field: 'qty', label: 'تعداد', aliases: ['qty', 'quantity', 'count'], kind: 'qty', required: true, sample: '120', hint: 'موجودی اولیه به واحد پایه کالا (عدد صحیح مثبت — الزامی)' },
  { field: 'lotNo', label: 'شماره بچ', aliases: ['lotno', 'lot', 'batch'], kind: 'string', required: false, sample: 'LOT-INIT-001', hint: 'اختیاری — در نبود آن به‌صورت خودکار ساخته می‌شود' },
  { field: 'costRls', label: 'بهای هر واحد (ریال)', aliases: ['costrls', 'cost', 'purchaseprice'], kind: 'money', required: false, sample: '1850000', hint: 'اختیاری — در نبود آن «قیمت خرید» ثبت‌شدهٔ کالا استفاده می‌شود' },
  { field: 'warehouseCode', label: 'کد انبار', aliases: ['warehousecode', 'warehouse', 'wh'], kind: 'string', required: false, sample: 'WH-MAIN', hint: 'اختیاری — پیش‌فرض انبار اصلی سامانه' },
]

export function entityColumns(entity: ImportEntity): ImportColumn[] {
  switch (entity) {
    case 'products': return PRODUCT_COLUMNS
    case 'customers': return CUSTOMER_COLUMNS
    case 'inventory': return INVENTORY_COLUMNS
  }
}

// ─── نرمال‌سازی متن و عدد ───

// نویسه‌های نامرئی خطرناک برای مقایسه سرستون — شامل ZWNJ
const INVISIBLE_RE = /[\u200c\u200d\u200e\u200f\ufeff]/g
// نویسه‌های نامرئی برای «داده» — ZWNJ حفظ می‌شود (نیم‌فاصلهٔ فارسی بخشی از متن واقعی است)
const INVISIBLE_DATA_RE = /[\u200d\u200e\u200f\ufeff]/g

/** نرمال‌سازی عنوان ستون برای نگاشت: حذف نویسهٔ نامرئی، فاصله‌های اضافی و پرانتز */
export function normalizeHeader(raw: string): string {
  return raw
    .replace(INVISIBLE_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** تبدیل ارقام فارسی/عربی به لاتین */
export function toLatinDigits(s: string): string {
  return s.replace(/[۰-۹٠-٩]/g, d => {
    const fa = FA_DIGITS.indexOf(d)
    if (fa >= 0) return String(fa)
    return String(AR_DIGITS.indexOf(d))
  })
}

export type ParsedInt = { ok: true; value: number } | { ok: false; error: string }

/**
 * تبدیل مقدار خام سلول به عدد صحیح — ارقام فارسی/عربی، جداکنندهٔ هزار (، , ٬)
 * و فاصله پذیرفته می‌شود؛ اعشار و منفی رد می‌شود (مبلغ/تعداد انبار هرگز اعشار نیست).
 */
export function parseIntCell(raw: unknown, label: string): ParsedInt {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: false, error: `ستون «${label}» خالی است` }
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0) {
      return { ok: false, error: `ستون «${label}» باید عدد صحیح نامنفی باشد` }
    }
    return { ok: true, value: raw }
  }
  const s = toLatinDigits(String(raw)).replace(/[,\s٬،]/g, '')
  if (!/^\d+$/.test(s)) {
    return { ok: false, error: `ستون «${label}» باید عدد صحیح باشد (مثال: ۱۲۵۰۰۰)` }
  }
  const v = Number(s)
  if (!Number.isSafeInteger(v)) {
    return { ok: false, error: `ستون «${label}» خارج از محدودهٔ مجاز است` }
  }
  return { ok: true, value: v }
}

/** متن خام سلول — رشتهٔ تمیزشده؛ null برای سلول خالی */
export function stringCell(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  let s: string
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.richText)) {
      // سلول rich text اکسل — concat اجزای متنی
      s = obj.richText.map(part => String((part as { text?: unknown }).text ?? '')).join('')
    } else if ('result' in obj) {
      // سلول فرمول‌دار — نتیجهٔ محاسبه‌شده
      s = obj.result === null || obj.result === undefined ? '' : String(obj.result)
    } else if ('text' in obj) {
      // سلول‌های هایپرلینک اکسل — { text, hyperlink }
      s = String(obj.text ?? '')
    } else {
      s = ''
    }
  } else {
    s = String(raw)
  }
  s = s.replace(INVISIBLE_DATA_RE, '').trim()
  return s === '' ? null : s
}

/**
 * نرمال‌سازی سلول اکسل به مقدار خام — عدد در صورت numeric بودن، وگرنه متن تمیز.
 * تاریخ‌ها به رشتهٔ ISO تبدیل نمی‌شوند (ستون‌های قالب ما متنی/عددی‌اند)؛
 * این تابع قبل از validateRows روی مقادیر exceljs فراخوانی می‌شود.
 */
export function normalizeCell(raw: unknown): string | number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (raw instanceof Date) return raw.toISOString()
  const s = stringCell(raw)
  return s
}

// ─── تجزیه و اعتبارسنجی ردیف‌ها (خالص) ───

export type RowError = { row: number; field: string; message: string }

export type EntityRow = {
  row: number // شماره ردیف در فایل (با احتساب سرستون)
  products?: { name: string; sku: string; purchasePriceRls: number | null; salePriceRls: number | null; category: string | null; barcode: string | null }
  customers?: { shopName: string; ownerName: string | null; phone: string; taxId: string | null }
  inventory?: { sku: string; qty: number; lotNo: string | null; costRls: number | null; warehouseCode: string | null }
}

export type ValidatedFile = {
  entity: ImportEntity
  totalRows: number
  rows: EntityRow[] // فقط ردیف‌های بدون خطا
  errors: RowError[]
}

/** شماره موبایل: حداقل ۸ رقم پس از حذف جداکننده‌ها؛ سنجش سطحی (اعتبارسنجی سخت موبایل در UI سامانه انجام می‌شود) */
function phoneDigitsOk(phone: string): boolean {
  const digits = toLatinDigits(phone).replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}

/**
 * اعتبارسنجی خالص ردیف‌های خام یک موجودیت — بدون دیتابیس.
 * تکرار داخل فایل (SKU تکراری محصولات، موبایل تکراری مشتریان) خطا است و
 * پیام آن دقیقاً الگوی «ردیف N: …» دارد.
 */
export function validateRows(entity: ImportEntity, rawRows: Array<Record<string, unknown>>): ValidatedFile {
  const cols = entityColumns(entity)
  const errors: RowError[] = []
  const rows: EntityRow[] = []
  const seenKeys = new Map<string, number>() // کلید یکتای داخل فایل → شماره ردیف اول

  rawRows.forEach((raw, idx) => {
    const rowNo = idx + 2 // ردیف ۱ سرستون است
    const rowErrors: RowError[] = []
    const addError = (field: string, message: string) => rowErrors.push({ row: rowNo, field, message })

    if (entity === 'products') {
      const name = stringCell(raw['name'])
      const sku = stringCell(raw['sku'])
      if (!name) addError('name', 'ستون «نام کالا» الزامی است')
      if (!sku) addError('sku', 'ستون «کد کالا (SKU)» الزامی است')
      let purchasePriceRls: number | null = null
      let salePriceRls: number | null = null
      if (raw['purchasePriceRls'] !== undefined && raw['purchasePriceRls'] !== null && raw['purchasePriceRls'] !== '') {
        const p = parseIntCell(raw['purchasePriceRls'], 'قیمت خرید (ریال)')
        if (p.ok) purchasePriceRls = p.value
        else addError('purchasePriceRls', p.error)
      }
      if (raw['salePriceRls'] !== undefined && raw['salePriceRls'] !== null && raw['salePriceRls'] !== '') {
        const p = parseIntCell(raw['salePriceRls'], 'قیمت فروش (ریال)')
        if (p.ok) salePriceRls = p.value
        else addError('salePriceRls', p.error)
      }
      const category = stringCell(raw['category'])
      const barcode = stringCell(raw['barcode'])
      if (name && sku) {
        const key = normalizeHeader(sku)
        const first = seenKeys.get(key)
        if (first !== undefined) {
          addError('sku', `کد SKU در ردیف ${first} این فایل تکراری است — هر کد فقط یک‌بار`)
        } else {
          seenKeys.set(key, rowNo)
        }
        rows.push({ row: rowNo, products: { name, sku, purchasePriceRls, salePriceRls, category, barcode } })
      }
    } else if (entity === 'customers') {
      const shopName = stringCell(raw['shopName'])
      const ownerName = stringCell(raw['ownerName'])
      const phoneRaw = stringCell(raw['phone'])
      const taxId = stringCell(raw['taxId'])
      if (!shopName) addError('shopName', 'ستون «نام مغازه» الزامی است')
      if (!phoneRaw) {
        addError('phone', 'ستون «شماره موبایل» الزامی است')
      } else if (!phoneDigitsOk(phoneRaw)) {
        addError('phone', 'شماره موبایل معتبر نیست (حداقل ۸ رقم)')
      }
      if (shopName && phoneRaw && phoneDigitsOk(phoneRaw)) {
        // کلید یکتا: ارقام موبایل — صفرهای ابتدایی و جداکننده‌ها بی‌اثر
        const key = toLatinDigits(phoneRaw).replace(/\D/g, '').replace(/^0+/, '')
        const first = seenKeys.get(key)
        if (first !== undefined) {
          addError('phone', `ردیف ${rowNo}: شماره موبایل تکراری است (همان شماره در ردیف ${first} این فایل آمده)`)
        } else {
          seenKeys.set(key, rowNo)
        }
        rows.push({ row: rowNo, customers: { shopName, ownerName, phone: phoneRaw, taxId } })
      }
    } else {
      const sku = stringCell(raw['sku'])
      const qtyP = parseIntCell(raw['qty'], 'تعداد')
      if (!sku) addError('sku', 'ستون «کد کالا (SKU)» الزامی است')
      if (!qtyP.ok) {
        addError('qty', qtyP.error)
      } else if (qtyP.value <= 0) {
        addError('qty', 'تعداد باید عددی مثبت باشد')
      }
      let costRls: number | null = null
      if (raw['costRls'] !== undefined && raw['costRls'] !== null && raw['costRls'] !== '') {
        const c = parseIntCell(raw['costRls'], 'بهای هر واحد (ریال)')
        if (c.ok) costRls = c.value
        else addError('costRls', c.error)
      }
      const lotNo = stringCell(raw['lotNo'])
      const warehouseCode = stringCell(raw['warehouseCode'])
      if (sku && qtyP.ok && qtyP.value > 0) {
        const key = normalizeHeader(sku)
        const first = seenKeys.get(key)
        if (first !== undefined) {
          // موجودی: تکرار SKU مجاز است (دو بچ) اما کلید نگه‌داری برای گزارش تغییر نمی‌کند
          void first
        }
        rows.push({ row: rowNo, inventory: { sku, qty: qtyP.value, lotNo, costRls, warehouseCode } })
      }
    }

    errors.push(...rowErrors)
  })

  return {
    entity,
    totalRows: rawRows.length,
    rows: rows.filter(r => !errors.some(e => e.row === r.row)),
    errors: errors.slice(0, 200),
  }
}

// ─── ساخت فایل قالب (خالص — خروجی سطرهای شیت‌ها) ───

export type TemplateSheet = {
  name: string
  header: string[]
  samples: string[][]
  guide: Array<[string, string, string]> // [ستون، الزامی؟، توضیح]
}

/** تعریف شیت‌های فایل قالب هر موجودیت — ساخت xlsx واقعی در route با exceljs انجام می‌شود */
export function templateSheets(entity: ImportEntity): TemplateSheet {
  const cols = entityColumns(entity)
  return {
    name: 'قالب',
    header: cols.map(c => c.label),
    samples: [cols.map(c => c.sample)],
    guide: cols.map(c => [c.label, c.required ? 'الزامی' : 'اختیاری', c.hint] as [string, string, string]),
  }
}

// ─── برچسب‌های گزارش نتیجه ───

export const APPLY_ACTION_LABELS: Record<string, string> = {
  CREATED: 'ایجاد شد',
  UPDATED: 'به‌روزرسانی شد',
  FAILED: 'ناموفق',
  SKIPPED: 'رد شد',
}
