// یکپارچه‌سازی ووکامرس — دریافت و همگام‌سازی محصولات، سفارش‌ها و مشتریان (فاز چهار قابلیت جدید)
//
// پیش‌نیازهای سمت وردپرس (مستند در پنل و docs/integrations.md):
//   ۱) ووکامرس روی HTTPS فعال باشد — درخواست‌های http رد می‌شوند (ووکامرس فقط HTTPS را می‌پذیرد)
//   ۲) پیشخوان وردپرس → ووکامرس > تنظیمات > پیشرفته > REST API → کلید جدید با دسترسی Read/Write
//   ۳) کپی Consumer Key (با ck_ شروع می‌شود) و Consumer Secret (با cs_ شروع می‌شود)
//   ۴) آدرس سایت وردپرسی (مثل https://yourstore.com)
//
// احراز هویت: HTTP Basic Auth — base64(consumerKey:consumerSecret) در هدر Authorization
// معماری: توابع خالص نگاشت (قابل تست) + توابع شبکه با fetcher تزریق‌شدنی
// مقادیر پولی: ورودی ووکامرس × priceMultiplier به ریال صحیح (قاعدهٔ پروژه — بدون Float)
import { db } from '@/lib/db'
import { encryptValue, decryptValue } from './crypto'
import { integrationLog } from './logs'

// ── توابع خالص — قابل تست ──

/** ساخت هدر HTTP Basic Auth برای ووکامرس */
export function buildBasicAuthHeader(consumerKey: string, consumerSecret: string): string {
  const raw = `${consumerKey}:${consumerSecret}`
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`
}

/** نرمال‌سازی آدرس سایت — حذف / انتهایی، اجبار https، رد آدرس‌های نامعتبر */
export function normalizeSiteUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return { ok: false, error: 'آدرس سایت الزامی است' }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'آدرس سایت معتبر نیست — مثال: https://yourstore.com' }
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'آدرس سایت باید با https:// شروع شود — ووکامرس فقط HTTPS را می‌پذیرد' }
  }
  if (parsed.pathname && parsed.pathname !== '/') {
    return { ok: false, error: 'آدرس باید ریشهٔ سایت باشد بدون مسیر اضافه — مثال: https://yourstore.com' }
  }
  return { ok: true, url: `${parsed.protocol}//${parsed.host}` }
}

/** تبدیل قیمت ووکامرس به ریال صحیح — ضریب قابل تنظیم (۱=ریال، ۱۰=تومان→ریال) */
export function wooPriceToRls(rawPrice: string | number | null | undefined, multiplier: number): number {
  const n = typeof rawPrice === 'number' ? rawPrice : parseFloat(String(rawPrice ?? ''))
  if (!Number.isFinite(n)) return 0
  return Math.round(n * (multiplier > 0 ? multiplier : 1))
}

/** SKU قطعی برای محصول ووکامرس — بدون SKU از شناسه استفاده می‌شود تا همگام‌سازی idempotent بماند */
export function wooSkuOf(p: { id: number; sku?: string | null }): string {
  const sku = p.sku?.trim()
  return sku || `WOO-${p.id}`
}

/** نقشهٔ وضعیت سفارش ووکامرس به وضعیت سفارش سامانه */
export function mapWooOrderStatus(status: string): string {
  if (status === 'cancelled' || status === 'refunded' || status === 'trash') return 'CANCELLED'
  if (status === 'pending' || status === 'on-hold' || status === 'failed') return 'SUBMITTED'
  return 'SUBMITTED' // processing/completed و بقیه — سفارش جدید ثبت‌شده
}

/** روش پرداخت ووکامرس به روش سامانه */
export function mapWooPayMethod(paymentMethod: string | null | undefined): 'CASH' | 'TRANSFER' | 'CREDIT' {
  const m = (paymentMethod ?? '').toLowerCase()
  if (m === 'cod') return 'CASH'
  if (m === 'bacs' || m === 'cheque' || m.includes('bank') || m.includes('transfer')) return 'TRANSFER'
  return 'CREDIT'
}

/** نگاشت محصول ووکامرس به فیلدهای Product سامانه (خالص) */
export function mapWooProductToLocal(w: {
  id: number; sku?: string | null; name?: string | null; description?: string | null
  short_description?: string | null; status?: string | null
  images?: Array<{ src?: string | null }> | null
  stock_quantity?: number | null
}) {
  const desc = (w.description ?? w.short_description ?? '').replace(/<[^>]*>/g, '').trim()
  return {
    sku: wooSkuOf(w),
    name: (w.name ?? `محصول ووکامرس ${w.id}`).trim(),
    description: desc || null,
    imageUrl: w.images?.[0]?.src ?? null,
    isActive: (w.status ?? 'publish') === 'publish',
    reorderPointBase: 20,
  }
}

/** نگاشت مشتری ووکامرس به فیلدهای Customer سامانه (خالص) — code=WOO-{id} */
export function mapWooCustomerToLocal(w: {
  id: number; first_name?: string | null; last_name?: string | null
  billing?: { company?: string | null; phone?: string | null; email?: string | null; address_1?: string | null } | null
}) {
  const billing = w.billing ?? {}
  const person = [w.first_name, w.last_name].filter(Boolean).join(' ').trim()
  const shopName = (billing.company?.trim() || person || `مشتری ووکامرس ${w.id}`).trim()
  const phone = (billing.phone?.trim() || '—').slice(0, 30)
  const address1 = billing.address_1?.trim() || null
  return {
    code: `WOO-${w.id}`,
    shopName,
    ownerName: person || null,
    phone,
    address: address1,
    businessType: 'OTHER',
    status: 'ACTIVE',
  }
}

export type WooOrderItemInput = {
  id?: number; product_id?: number; variation_id?: number
  sku?: string | null; quantity?: number; price?: string | number | null
  total?: string | number | null
}

/** نگاشت سطر سفارش ووکامرس به فیلدهای OrderItem — محصول با SKU پیدا می‌شود (خالص) */
export function mapWooOrderItem(
  item: WooOrderItemInput,
  ctx: { product: { id: string; baseUnitId: string; baseUnitName: string } | null; multiplier: number },
): { ok: true; item: { productId: string; unitId: string; unitName: string; qtyBase: number; unitPriceRls: number; lineTotalRls: number; priceSnapshotJson: string } } | { ok: false; reason: string } {
  if (!ctx.product) return { ok: false, reason: `محصول با SKU «${item.sku ?? 'بدون SKU'}» در سامانه یافت نشد` }
  const qty = Math.max(0, Math.round(item.quantity ?? 1))
  const unitPriceRls = wooPriceToRls(item.price, ctx.multiplier)
  const lineTotalRls = qty * unitPriceRls
  return {
    ok: true,
    item: {
      productId: ctx.product.id,
      unitId: ctx.product.baseUnitId,
      unitName: ctx.product.baseUnitName,
      qtyBase: qty,
      unitPriceRls,
      lineTotalRls,
      priceSnapshotJson: JSON.stringify({ source: 'woocommerce', wooItemId: item.id ?? null, rawPrice: item.price ?? null, multiplier: ctx.multiplier }),
    },
  }
}

/** آمار خالی همگام‌سازی */
export function emptySyncStats() {
  return { products: { created: 0, updated: 0, skipped: 0 }, customers: { created: 0, updated: 0, skipped: 0 }, orders: { created: 0, updated: 0, skipped: 0 } }
}

export type WooSyncStats = ReturnType<typeof emptySyncStats>

// ── شبکه — fetcher پیش‌فرض fetch سراسری (در تست‌ها patch می‌شود) ──

export type WooFetcher = (url: string, init?: RequestInit) => Promise<Response>

export type WooNetConfig = {
  siteUrl: string
  consumerKey: string
  consumerSecret: string // رمزگشایی‌شده — فقط در حافظه
  priceMultiplier: number
}

async function wooRequest<T>(
  cfg: WooNetConfig,
  path: string,
  params: Record<string, string | number> | null,
  fetcher: WooFetcher,
): Promise<{ ok: true; data: T; headers: Headers } | { ok: false; status: number; error: string }> {
  const base = normalizeSiteUrl(cfg.siteUrl)
  if (!base.ok) return { ok: false, status: 400, error: base.error }
  const url = new URL(`${base.url}/wp-json/wc/v3/${path.replace(/^\//, '')}`)
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
  let res: Response
  try {
    res = await fetcher(url.toString(), {
      headers: {
        authorization: buildBasicAuthHeader(cfg.consumerKey, cfg.consumerSecret),
        accept: 'application/json',
        'user-agent': 'MakanWholesale/1.0 (+woocommerce-sync)',
      },
    })
  } catch (e) {
    return { ok: false, status: 0, error: `اتصال به سایت ووکامرس ناموفق بود: ${e instanceof Error ? e.message : 'خطای شبکه'}` }
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    let msg = `درخواست ووکامرس ناموفق بود (${res.status})`
    if (res.status === 401) msg = 'احراز هویت ووکامرس رد شد — Consumer Key/Secret را بررسی کنید (کلید باید Read/Write باشد)'
    else if (res.status === 403) msg = 'دسترسی ووکامرس رد شد — کلید REST API باید دسترسی Read/Write داشته باشد'
    else if (res.status === 404) msg = 'مسیر API ووکامرس یافت نشد — افزونهٔ WooCommerce فعال است؟ آدرس سایت را بررسی کنید'
    return { ok: false, status: res.status, error: `${msg} ${detail.slice(0, 200)}`.trim() }
  }
  try {
    const data = (await res.json()) as T
    return { ok: true, data, headers: res.headers }
  } catch {
    return { ok: false, status: res.status, error: 'پاسخ ووکامرس JSON معتبر نبود' }
  }
}

/** آزمایش اتصال — GET /wp-json/wc/v3/products?per_page=1 */
export async function wooTestConnection(cfg: WooNetConfig, fetcher: WooFetcher = fetch): Promise<{ ok: boolean; message: string; totalProducts?: number }> {
  const res = await wooRequest<Array<{ id: number; name: string }>>(cfg, 'products', { per_page: 1 }, fetcher)
  if (!res.ok) return { ok: false, message: res.error }
  const total = Number(res.headers.get('x-wp-total') ?? '0')
  return {
    ok: true,
    message: `اتصال با ووکامرس برقرار است${Number.isFinite(total) ? ` — ${total} محصول در سایت` : ''}`,
    totalProducts: Number.isFinite(total) ? total : undefined,
  }
}

// ── خواندن/ذخیره پیکربندی (جدول WooCommerceConfig) ──

/** ردیف پیکربندی — حداکثر یک سایت ووکامرس پشتیبانی می‌شود */
export async function getWooConfigRow() {
  return db.wooCommerceConfig.findFirst({ orderBy: { createdAt: 'asc' } })
}

export type WooSavedConfig = {
  siteUrl: string
  consumerKey: string
  consumerSecret: string | null // رمزگشایی‌شده — فقط برای استفاده داخلی
  syncEnabled: boolean
  syncIntervalMinutes: number
  priceMultiplier: number
}

/** خواندن پیکربندی رمزگشایی‌شده — null یعنی تنظیم نشده */
export async function readWooConfig(): Promise<(WooSavedConfig & { id: string; lastSyncAt: Date | null; lastSyncStatsJson: string | null; nextSyncAt: Date | null }) | null> {
  const row = await getWooConfigRow()
  if (!row) return null
  let consumerSecret: string | null = null
  try {
    consumerSecret = row.consumerSecretEnc ? decryptValue(row.consumerSecretEnc) : null
  } catch {
    consumerSecret = null
  }
  return {
    id: row.id,
    siteUrl: row.siteUrl,
    consumerKey: row.consumerKey,
    consumerSecret,
    syncEnabled: row.syncEnabled,
    syncIntervalMinutes: row.syncIntervalMinutes,
    priceMultiplier: row.priceMultiplier,
    lastSyncAt: row.lastSyncAt,
    lastSyncStatsJson: row.lastSyncStatsJson,
    nextSyncAt: row.nextSyncAt,
  }
}

/** ذخیره پیکربندی — secret رمزنگاری می‌شود؛ null یعنی «مقدار قبلی بماند» */
export async function saveWooConfig(patch: {
  siteUrl: string
  consumerKey: string
  consumerSecret?: string | null
  syncEnabled?: boolean
  syncIntervalMinutes?: number
  priceMultiplier?: number
}): Promise<void> {
  const existing = await getWooConfigRow()
  const secretEnc = patch.consumerSecret
    ? encryptValue(patch.consumerSecret)
    : existing?.consumerSecretEnc ?? ''
  const data = {
    siteUrl: patch.siteUrl,
    consumerKey: patch.consumerKey,
    consumerSecretEnc: secretEnc,
    ...(patch.syncEnabled !== undefined ? { syncEnabled: patch.syncEnabled } : {}),
    ...(patch.syncIntervalMinutes !== undefined ? { syncIntervalMinutes: patch.syncIntervalMinutes } : {}),
    ...(patch.priceMultiplier !== undefined ? { priceMultiplier: patch.priceMultiplier } : {}),
  }
  if (existing) {
    await db.wooCommerceConfig.update({ where: { id: existing.id }, data })
  } else {
    await db.wooCommerceConfig.create({ data: { ...data, consumerSecretEnc: secretEnc || encryptValue('') } })
  }
}

// ── همگام‌سازی ──

const MAX_PAGES_PER_RUN = 10 // سقف صفحات در هر اجرا — جلوگیری از timeout در serverless
const PER_PAGE = 50

type WooProduct = { id: number; sku?: string | null; name?: string | null; description?: string | null; short_description?: string | null; status?: string | null; images?: Array<{ src?: string | null }> | null; stock_quantity?: number | null }
type WooCustomer = { id: number; first_name?: string | null; last_name?: string | null; billing?: { company?: string | null; phone?: string | null; email?: string | null; address_1?: string | null } | null }
type WooOrder = { id: number; number?: string | null; status?: string | null; payment_method?: string | null; payment_method_title?: string | null; total?: string | null; discount_total?: string | null; customer_id?: number | null; line_items?: WooOrderItemInput[]; billing?: { company?: string | null; first_name?: string | null; last_name?: string | null; phone?: string | null; email?: string | null; address_1?: string | null } | null }

/** یافتن واحد پایهٔ محصول (یا ساخت آن) */
async function ensureBaseUnit(productId: string): Promise<{ id: string; name: string } | null> {
  const base = await db.productUnit.findFirst({ where: { productId, isBase: true } })
  if (base) return { id: base.id, name: base.name }
  const created = await db.productUnit.create({ data: { productId, name: 'عدد', factor: 1, isBase: true } })
  return { id: created.id, name: created.name }
}

/** همگام‌سازی محصولات — ایجاد/به‌روزرسانی بر اساس SKU */
export async function syncWooProducts(cfg: WooNetConfig, fetcher: WooFetcher = fetch, stats: WooSyncStats = emptySyncStats()): Promise<WooSyncStats> {
  for (let page = 1; page <= MAX_PAGES_PER_RUN; page++) {
    const res = await wooRequest<WooProduct[]>(cfg, 'products', { per_page: PER_PAGE, page, status: 'any' }, fetcher)
    if (!res.ok) {
      await integrationLog('woocommerce', 'SYNC_PRODUCTS_ERROR', { level: 'ERROR', message: res.error })
      throw new Error(res.error)
    }
    const list = res.data
    if (!Array.isArray(list) || list.length === 0) break
    for (const w of list) {
      if ((w.status ?? 'publish') === 'trash') { stats.products.skipped++; continue }
      const fields = mapWooProductToLocal(w)
      const existing = await db.product.findUnique({ where: { sku: fields.sku } })
      if (existing) {
        await db.product.update({ where: { id: existing.id }, data: fields })
        // تضمین واحد پایه — قلم‌های سفارش ووکامرس به واحد پایه وصل می‌شوند
        await ensureBaseUnit(existing.id)
        stats.products.updated++
      } else {
        const created = await db.product.create({ data: fields })
        await ensureBaseUnit(created.id)
        stats.products.created++
      }
    }
    if (list.length < PER_PAGE) break
  }
  await integrationLog('woocommerce', 'SYNC_PRODUCTS_DONE', { message: `محصولات: ${stats.products.created} جدید، ${stats.products.updated} به‌روزرسانی، ${stats.products.skipped} نادیده` })
  return stats
}

/** همگام‌سازی مشتریان — ایجاد/به‌روزرسانی بر اساس code=WOO-{id} */
export async function syncWooCustomers(cfg: WooNetConfig, fetcher: WooFetcher = fetch, stats: WooSyncStats = emptySyncStats()): Promise<WooSyncStats> {
  for (let page = 1; page <= MAX_PAGES_PER_RUN; page++) {
    const res = await wooRequest<WooCustomer[]>(cfg, 'customers', { per_page: PER_PAGE, page }, fetcher)
    if (!res.ok) {
      await integrationLog('woocommerce', 'SYNC_CUSTOMERS_ERROR', { level: 'ERROR', message: res.error })
      throw new Error(res.error)
    }
    const list = res.data
    if (!Array.isArray(list) || list.length === 0) break
    for (const w of list) {
      const fields = mapWooCustomerToLocal(w)
      const existing = await db.customer.findUnique({ where: { code: fields.code } })
      if (existing) {
        await db.customer.update({ where: { id: existing.id }, data: fields })
        stats.customers.updated++
      } else {
        await db.customer.create({ data: fields })
        stats.customers.created++
      }
    }
    if (list.length < PER_PAGE) break
  }
  await integrationLog('woocommerce', 'SYNC_CUSTOMERS_DONE', { message: `مشتریان: ${stats.customers.created} جدید، ${stats.customers.updated} به‌روزرسانی، ${stats.customers.skipped} نادیده` })
  return stats
}

/** کاربر ثبت‌کنندهٔ سفارش‌های ووکامرس — اولین ادمین فعال، وگرنه اولین کاربر فعال */
async function resolveSystemUser(): Promise<string | null> {
  const admin = await db.user.findFirst({
    where: { isActive: true, roles: { some: { role: { name: 'ADMIN' } } } },
    orderBy: { createdAt: 'asc' },
  })
  if (admin) return admin.id
  const any = await db.user.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } })
  return any?.id ?? null
}

/** مشتری سفارش — از customer_id ووکامرس، وگرنه ساخت مشتری مهمان از اطلاعات billing */
async function resolveOrderCustomer(w: WooOrder, cfg: WooNetConfig, fetcher: WooFetcher): Promise<{ id: string; created: boolean } | { error: string }> {
  if (w.customer_id) {
    const code = `WOO-${w.customer_id}`
    const found = await db.customer.findUnique({ where: { code } })
    if (found) return { id: found.id, created: false }
    // مشتری در ووکامرس هست ولی هنوز همگام نشده — همان‌جا می‌سازیم
    const single = await wooRequest<WooCustomer>(cfg, `customers/${w.customer_id}`, null, fetcher)
    if (single.ok) {
      const fields = mapWooCustomerToLocal(single.data)
      const created = await db.customer.create({ data: fields })
      return { id: created.id, created: true }
    }
  }
  // سفارش مهمان — از billing سفارش
  const billing = w.billing ?? {}
  const person = [billing.first_name, billing.last_name].filter(Boolean).join(' ').trim()
  const fields = {
    code: `WOO-GUEST-${w.id}`,
    shopName: (billing.company?.trim() || person || `سفارش مهمان ووکامرس ${w.id}`).trim(),
    ownerName: person || null,
    phone: (billing.phone?.trim() || '—').slice(0, 30),
    address: billing.address_1?.trim() || null,
    businessType: 'OTHER',
    status: 'ACTIVE',
  }
  const existing = await db.customer.findUnique({ where: { code: fields.code } })
  if (existing) return { id: existing.id, created: false }
  const created = await db.customer.create({ data: fields })
  return { id: created.id, created: true }
}

/** همگام‌سازی سفارش‌ها — ایجاد سفارش معادل با idempotencyKey=woo-order-{id} (به‌روزرسانی سفارش‌های موجود انجام نمی‌شود) */
export async function syncWooOrders(cfg: WooNetConfig, fetcher: WooFetcher = fetch, stats: WooSyncStats = emptySyncStats()): Promise<WooSyncStats> {
  const userId = await resolveSystemUser()
  if (!userId) throw new Error('کاربر فعالی برای ثبت سفارش‌های ووکامرس یافت نشد')

  for (let page = 1; page <= MAX_PAGES_PER_RUN; page++) {
    const res = await wooRequest<WooOrder[]>(cfg, 'orders', { per_page: PER_PAGE, page, orderby: 'date', order: 'asc' }, fetcher)
    if (!res.ok) {
      await integrationLog('woocommerce', 'SYNC_ORDERS_ERROR', { level: 'ERROR', message: res.error })
      throw new Error(res.error)
    }
    const list = res.data
    if (!Array.isArray(list) || list.length === 0) break

    // cache محصولات با SKU برای این صفحه
    const skus = new Set<string>()
    for (const o of list) for (const it of o.line_items ?? []) if (it.sku?.trim()) skus.add(it.sku.trim())
    const products = await db.product.findMany({
      where: { sku: { in: [...skus] } },
      include: { units: { where: { isBase: true } } },
    })
    const bySku = new Map(products.map(p => [p.sku, p]))

    for (const w of list) {
      const idemKey = `woo-order-${w.id}`
      const exists = await db.order.findUnique({ where: { idempotencyKey: idemKey } })
      if (exists) { stats.orders.skipped++; continue }

      const cust = await resolveOrderCustomer(w, cfg, fetcher)
      if ('error' in cust) {
        await integrationLog('woocommerce', 'SYNC_ORDERS_ITEM_ERROR', { level: 'WARN', message: `سفارش ${w.id}: ${cust.error}` })
        stats.orders.skipped++
        continue
      }

      const items: Array<{ productId: string; unitId: string; unitName: string; qtyBase: number; unitPriceRls: number; lineTotalRls: number; priceSnapshotJson: string }> = []
      const itemErrors: string[] = []
      for (const it of w.line_items ?? []) {
        const p = it.sku?.trim() ? bySku.get(it.sku.trim()) : null
        let baseUnit: { id: string; name: string } | undefined = p?.units[0] ? { id: p.units[0].id, name: p.units[0].name } : undefined
        // محصول بدون واحد پایه (مثلاً ساخته‌شده از مسیرهای دیگر) — واحد پایه همین‌جا ساخته می‌شود
        if (p && !baseUnit) {
          const u = await ensureBaseUnit(p.id)
          if (u) baseUnit = { id: u.id, name: u.name }
        }
        const mapped = mapWooOrderItem(it, {
          product: p && baseUnit ? { id: p.id, baseUnitId: baseUnit.id, baseUnitName: baseUnit.name } : null,
          multiplier: cfg.priceMultiplier,
        })
        if (mapped.ok) items.push(mapped.item)
        else itemErrors.push(mapped.reason)
      }
      if (items.length === 0) {
        await integrationLog('woocommerce', 'SYNC_ORDERS_ITEM_ERROR', { level: 'WARN', message: `سفارش ${w.id} بدون قلم قابل نگاشت رد شد — ${itemErrors[0] ?? 'بدون قلم'}` })
        stats.orders.skipped++
        continue
      }

      const totalRls = items.reduce((s, it) => s + it.lineTotalRls, 0)
      const discountTotalRls = wooPriceToRls(w.discount_total, cfg.priceMultiplier)
      const created = await db.order.create({
        data: {
          orderNo: `WOO-${w.number ?? w.id}`,
          customerId: cust.id,
          status: mapWooOrderStatus(w.status ?? 'processing'),
          createdById: userId,
          payMethod: mapWooPayMethod(w.payment_method),
          totalRls,
          discountTotalRls,
          itemsCountBase: items.reduce((s, it) => s + it.qtyBase, 0),
          idempotencyKey: idemKey,
          notes: `همگام‌سازی از ووکامرس — سفارش شمارهٔ ${w.number ?? w.id}${itemErrors.length ? `؛ قلم‌های نگاشت‌نشده: ${itemErrors.length}` : ''}`,
        },
      })
      for (const it of items) {
        await db.orderItem.create({
          data: {
            orderId: created.id,
            productId: it.productId,
            unitId: it.unitId,
            qtyBase: it.qtyBase,
            unitName: it.unitName,
            unitPriceRls: it.unitPriceRls,
            lineTotalRls: it.lineTotalRls,
            priceSnapshotJson: it.priceSnapshotJson,
          },
        })
      }
      stats.orders.created++
    }
    if (list.length < PER_PAGE) break
  }
  await integrationLog('woocommerce', 'SYNC_ORDERS_DONE', { message: `سفارش‌ها: ${stats.orders.created} جدید، ${stats.orders.skipped} نادیده` })
  return stats
}

export type WooSyncResult = {
  ok: boolean
  message: string
  stats: WooSyncStats
  durationMs: number
}

/** اجرای همگام‌سازی کامل — به‌روزرسانی lastSyncAt و آمار در WooCommerceConfig */
export async function runWooSync(
  opts: { scope?: 'all' | 'products' | 'customers' | 'orders'; userId?: string | null } = {},
  fetcher: WooFetcher = fetch,
): Promise<WooSyncResult> {
  const started = Date.now()
  const cfg = await readWooConfig()
  if (!cfg) return { ok: false, message: 'تنظیمات ووکامرس ثبت نشده است — ابتدا آدرس سایت و کلیدها را ذخیره کنید', stats: emptySyncStats(), durationMs: 0 }
  if (!cfg.consumerSecret) return { ok: false, message: 'Consumer Secret یافت نمی‌شود — کلید را دوباره ذخیره کنید', stats: emptySyncStats(), durationMs: 0 }

  const netCfg: WooNetConfig = {
    siteUrl: cfg.siteUrl,
    consumerKey: cfg.consumerKey,
    consumerSecret: cfg.consumerSecret,
    priceMultiplier: cfg.priceMultiplier,
  }
  const stats = emptySyncStats()
  const scope = opts.scope ?? 'all'
  const errors: string[] = []
  try {
    if (scope === 'all' || scope === 'products') {
      try { await syncWooProducts(netCfg, fetcher, stats) } catch (e) { errors.push(e instanceof Error ? e.message : 'خطای همگام‌سازی محصولات') }
    }
    if (scope === 'all' || scope === 'customers') {
      try { await syncWooCustomers(netCfg, fetcher, stats) } catch (e) { errors.push(e instanceof Error ? e.message : 'خطای همگام‌سازی مشتریان') }
    }
    if (scope === 'all' || scope === 'orders') {
      try { await syncWooOrders(netCfg, fetcher, stats) } catch (e) { errors.push(e instanceof Error ? e.message : 'خطای همگام‌سازی سفارش‌ها') }
    }
  } finally {
    const durationMs = Date.now() - started
    const ok = errors.length === 0
    const total = stats.products.created + stats.products.updated + stats.customers.created + stats.customers.updated + stats.orders.created
    const message = ok
      ? `همگام‌سازی کامل شد — ${total} آیتم همگام‌شده (${stats.products.created + stats.products.updated} محصول، ${stats.customers.created + stats.customers.updated} مشتری، ${stats.orders.created} سفارش)`
      : `همگام‌سازی با خطا: ${errors.join(' | ')}`
    await db.wooCommerceConfig.updateMany({
      data: { lastSyncAt: new Date(), lastSyncStatsJson: JSON.stringify({ ...stats, errors }) },
    })
    await integrationLog('woocommerce', ok ? 'SYNC_SUCCESS' : 'SYNC_PARTIAL_FAILED', { level: ok ? 'INFO' : 'WARN', message: message.slice(0, 400) })
    return { ok, message, stats, durationMs }
  }
}
