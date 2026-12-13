// فاکتور — نقطهٔ واحد ساخت/به‌روزرسانی فاکتور سفارش (فاز ۲ — بخش B)
//
// چرا ensureInvoice؟ پیش از این بخش، فاکتور فقط در لحظهٔ تحویل در
// applyDeliveryEffects ساخته می‌شد. با افزودن صفحهٔ فاکتور و ارسال، به یک
// نقطهٔ واحد نیاز داریم که «اگر فاکتور نیست بسازد، اگر هست دست نخورد» —
// هم مسیر تحویل و هم مسیر مشاهده/چاپ/PDF/ارسال از همین تابع استفاده می‌کنند.
//
// قواعد کلیدی:
//  • شماره‌گذاری فاکتور از این پس ماهانه MK-YYMM-NNNN است (فاز ۲ بخش B مصوب) —
//    فاکتورهای قدیمی INV- روزانه معتبر و دست‌نخورده می‌مانند.
//  • وضعیت‌ها: DRAFT (پیش‌نمایش قبل از تحویل) | ISSUED (صادرشده) | PAID | CANCELLED
//  • سند بدهی INVOICE در دفتر مشتری فقط یک‌بار و فقط هنگام قطعی‌شدن فاکتور ثبت
//    می‌شود (DRAFT هرگز سند بدهی ندارد) — بدون دوگانه‌ثبتی.
//  • تراکنشی — tx فراخوان پاس داده می‌شود (همان تراکنش تحویل یا تراکنش کوتاه API).
import { Prisma, PrismaClient } from '@prisma/client'
import { ApiError } from '@/lib/api'
import { nextMonthlyNumber } from '@/lib/numbering'
import { isOnSpotPayment } from '@/lib/delivery-shared'
import { applyLoyalty } from '@/lib/loyalty'

type Tx = Prisma.TransactionClient | PrismaClient

/** مسیر فراخوانی — DELIVERY: داخل تراکنش تحویل؛ VIEW: مشاهده/چاپ/PDF/ارسال */
export type InvoiceMode = 'DELIVERY' | 'VIEW'

export type InvoiceStatusValue = 'DRAFT' | 'ISSUED' | 'PAID'

export type InvoicePlan = {
  action: 'create' | 'activate' | 'keep' | 'unavailable'
  /** وضعیت هدف برای create/activate؛ برای keep وضعیت فعلی ردیف موجود */
  status: InvoiceStatusValue
  /** آیا سند بدهی INVOICE باید ثبت شود؟ فقط صدور/فعال‌سازی قطعی، هرگز DRAFT و هرگز تکراری */
  ledger: boolean
}

type OrderLike = { status: string; paidAt: Date | null }
type InvoiceLike = { status: string } | null

/**
 * تصمیم خالص ساخت/به‌روزرسانی فاکتور — بدون دیتابیس، برای تست واحد.
 *
 *  mode=DELIVERY (پس از گارد اتمیک claim؛ سفارش در حال DELIVERED شدن است):
 *   • بدون فاکتور        → create با ISSUED/PAID + سند بدهی
 *   • فاکتور DRAFT موجود → activate (همان ردیف/شماره؛ فقط قطعی می‌شود) + سند بدهی
 *   • فاکتور قطعی موجود  → keep بدون سند جدید (هرگز دوگانه‌ثبتی نمی‌شود)
 *
 *  mode=VIEW (مشاهده/چاپ/PDF/ارسال):
 *   • سفارش لغو/ردشده بدون فاکتور → unavailable (فاکتوری معنا ندارد)
 *   • سفارش تحویل‌شده بدون فاکتور (سفارش‌های قدیمی) → create با ISSUED (یا PAID اگر paidAt) + سند بدهی
 *   • سفارش در جریان بدون فاکتور → create با DRAFT بدون سند بدهی (پیش‌نمایش)
 *   • فاکتور موجود → keep بدون تغییر
 */
export function resolveInvoicePlan(
  existing: InvoiceLike,
  order: OrderLike,
  mode: InvoiceMode,
  paymentMethod?: string | null,
): InvoicePlan {
  const deliveryPaid: InvoiceStatusValue =
    isOnSpotPayment(paymentMethod) || order.paidAt != null ? 'PAID' : 'ISSUED'

  if (mode === 'DELIVERY') {
    if (!existing) return { action: 'create', status: deliveryPaid, ledger: true }
    if (existing.status === 'DRAFT') return { action: 'activate', status: deliveryPaid, ledger: true }
    return { action: 'keep', status: (existing.status as InvoiceStatusValue) ?? 'ISSUED', ledger: false }
  }

  // mode = VIEW
  if (!existing) {
    if (order.status === 'CANCELLED' || order.status === 'REJECTED') {
      return { action: 'unavailable', status: 'DRAFT', ledger: false }
    }
    const delivered = order.status === 'DELIVERED' || order.status === 'COMPLETED'
    if (delivered) {
      return { action: 'create', status: order.paidAt != null ? 'PAID' : 'ISSUED', ledger: true }
    }
    return { action: 'create', status: 'DRAFT', ledger: false }
  }
  return { action: 'keep', status: (existing.status as InvoiceStatusValue) ?? 'ISSUED', ledger: false }
}

/** سند بدهی INVOICE — تنها نقطهٔ ثبت بدهی فاکتور در دفتر مشتری */
async function writeInvoiceLedger(
  tx: Tx,
  order: { id: string; customerId: string; totalRls: number; orderNo: string },
  invoice: { id: string; invoiceNo: string },
  userId?: string | null,
) {
  await tx.customerLedger.create({
    data: {
      customerId: order.customerId,
      entryType: 'INVOICE',
      amountRls: order.totalRls,
      refType: 'INVOICE',
      refId: invoice.id,
      description: `فاکتور ${invoice.invoiceNo} بابت سفارش ${order.orderNo}`,
      userId: userId ?? null,
    },
  })
}

export type EnsureInvoiceResult = {
  invoice: { id: string; invoiceNo: string; status: string; totalRls: number; orderId: string | null; issuedAt: Date }
  plan: InvoicePlan
  /** true فقط در create (شمارهٔ MK جدید مصرف شده)؛ activate ردیف موجود را قطعی می‌کند */
  created: boolean
}

/**
 * اگر فاکتور برای سفارش هست همان را برمی‌گرداند؛ نیست با شمارهٔ ماهانهٔ MK می‌سازد.
 * داخل تراکنش صدا زده شود. DELIVERY فقط از مسیر تحویل (applyDeliveryEffects) —
 * بقیهٔ مسیرها VIEW هستند.
 */
export async function ensureInvoice(
  tx: Tx,
  orderId: string,
  mode: InvoiceMode,
  opts?: { paymentMethod?: string | null; userId?: string | null },
): Promise<EnsureInvoiceResult> {
  const order = await tx.order.findUnique({ where: { id: orderId } })
  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد')

  const existing = await tx.invoice.findUnique({ where: { orderId: order.id } })
  const plan = resolveInvoicePlan(existing, order, mode, opts?.paymentMethod)

  if (plan.action === 'unavailable') {
    throw new ApiError(409, 'INVOICE_NOT_AVAILABLE', 'برای سفارش لغو یا ردشده فاکتوری صادر نمی‌شود')
  }

  if (plan.action === 'keep' && existing) {
    return {
      invoice: existing as EnsureInvoiceResult['invoice'],
      plan,
      created: false,
    }
  }

  if (plan.action === 'create') {
    const invoiceNo = await nextMonthlyNumber(tx, 'MK')
    const invoice = await tx.invoice.create({
      data: {
        invoiceNo,
        orderId: order.id,
        customerId: order.customerId,
        totalRls: order.totalRls,
        status: plan.status,
      },
    })
    if (plan.ledger) {
      await writeInvoiceLedger(tx, order, invoice, opts?.userId)
      await accrueLoyalty(tx, order)
    }
    return { invoice, plan, created: true }
  }

  // activate — پیش‌نمایش DRAFT با تحویل قطعی می‌شود؛ همان ردیف و همان شماره می‌ماند
  if (!existing) throw new ApiError(500, 'INVOICE_STATE', 'وضعیت فاکتور نامعتبر است')
  const invoice = await tx.invoice.update({
    where: { id: existing.id },
    data: { status: plan.status, totalRls: order.totalRls },
  })
  if (plan.ledger) {
    await writeInvoiceLedger(tx, order, invoice, opts?.userId)
    await accrueLoyalty(tx, order)
  }
  return { invoice, plan, created: false }
}

/**
 * شارژ امتیاز باشگاه مشتریان — فقط در صدور قطعی (plan.ledger = true) درون همان تراکنش.
 * مسیر keep هرگز اینجا نمی‌رسد پس هرگز دوگانه شارژ نمی‌شود؛
 * امتیاز = floor(مبلغ سفارش ÷ ۱٬۰۰۰٬۰۰۰ ریال) و سطح از آستانه‌های lib/loyalty.ts.
 * داخل تراکنش است: اگر شارژ امتیاز شکست بخورد، صدور فاکتور و سند مالی هم Rollback می‌شود (اتمیک کامل).
 */
async function accrueLoyalty(tx: Tx, order: { customerId: string; totalRls: number }) {
  const customer = await tx.customer.findUnique({
    where: { id: order.customerId },
    select: { loyaltyPoints: true },
  })
  if (!customer) return // مشتری حذف‌شده — فاکتور مهم‌تر است
  const res = applyLoyalty(customer.loyaltyPoints, order.totalRls)
  await tx.customer.update({
    where: { id: order.customerId },
    data: { loyaltyPoints: res.points, clubTier: res.tier },
  })
}

void Prisma
