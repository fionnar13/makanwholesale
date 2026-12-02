// موتور موجودی — رزرو اتمیک، آزادسازی، خروج FEFO، ورود کالا، تعدیل
// همه عملیات داخل Transaction انجام می‌شود و از Conditional Update
// برای جلوگیری از فروش بیش از موجودی (Overselling) استفاده می‌کند.
import { Prisma, PrismaClient } from '@prisma/client'
import { ApiError } from '@/lib/api'
import { nextNumber } from '@/lib/numbering'

type Tx = Prisma.TransactionClient

export type ReserveItem = { productId: string; warehouseId: string; qtyBase: number }

export function availableOf(physical: number, reserved: number): number {
  return physical - reserved
}

/** رزرو اتمیک واقعی با SQL شرطی */
export async function reserveStockAtomic(
  tx: Tx,
  items: ReserveItem[],
  ref: { refType: string; refId: string; userId?: string | null; note?: string },
) {
  const perProduct = new Map<string, { warehouseId: string; qty: number }>()
  for (const it of items) {
    const prev = perProduct.get(it.productId)
    perProduct.set(it.productId, { warehouseId: it.warehouseId, qty: (prev?.qty ?? 0) + it.qtyBase })
  }

  for (const [productId, v] of perProduct) {
    // ۱) کنترل وجود رکورد و موجودی
    const balance = await tx.inventoryBalance.findUnique({
      where: { productId_warehouseId: { productId, warehouseId: v.warehouseId } },
    })
    if (!balance) {
      throw new ApiError(409, 'NO_STOCK', 'برای این کالا در انبار مورد نظر موجودی ثبت نشده است', { productId })
    }
    // ۲) Update شرطی اتمیک — فقط اگر Available کافی باشد
    //    (tagged-template با identifierهای نقل‌قول‌شده — سازگار با SQLite و PostgreSQL)
    const updated = await tx.$executeRaw`
      UPDATE "InventoryBalance"
      SET "reservedQtyBase" = "reservedQtyBase" + ${v.qty}
      WHERE "productId" = ${productId} AND "warehouseId" = ${v.warehouseId}
        AND ("physicalQtyBase" - "reservedQtyBase") >= ${v.qty}`
    if (updated === 0) {
      const fresh = await tx.inventoryBalance.findUnique({
        where: { productId_warehouseId: { productId, warehouseId: v.warehouseId } },
      })
      const avail = fresh ? fresh.physicalQtyBase - fresh.reservedQtyBase : 0
      throw new ApiError(409, 'INSUFFICIENT_STOCK',
        `موجودی قابل فروش کافی نیست (قابل فروش: ${avail}، درخواست: ${v.qty})`,
        { productId, availableBase: avail, requestedBase: v.qty })
    }
    // ۳) Ledger موجودی
    await tx.inventoryLedger.create({
      data: {
        productId, warehouseId: v.warehouseId, movement: 'RESERVE',
        physDelta: 0, reservedDelta: v.qty,
        refType: ref.refType, refId: ref.refId,
        userId: ref.userId ?? null, note: ref.note ?? 'رزرو سفارش',
      },
    })
  }
}

/** آزادسازی کنترل‌شده رزرو (لغو/رد سفارش) */
export async function releaseStockAtomic(
  tx: Tx,
  items: ReserveItem[],
  ref: { refType: string; refId: string; userId?: string | null; note?: string },
) {
  const perProduct = new Map<string, { warehouseId: string; qty: number }>()
  for (const it of items) {
    const prev = perProduct.get(it.productId)
    perProduct.set(it.productId, { warehouseId: it.warehouseId, qty: (prev?.qty ?? 0) + it.qtyBase })
  }
  for (const [productId, v] of perProduct) {
    const updated = await tx.$executeRaw`
      UPDATE "InventoryBalance"
      SET "reservedQtyBase" = "reservedQtyBase" - ${v.qty}
      WHERE "productId" = ${productId} AND "warehouseId" = ${v.warehouseId}
        AND "reservedQtyBase" >= ${v.qty}`
    if (updated === 0) {
      throw new ApiError(409, 'RELEASE_CONFLICT', 'رزرو برای آزادسازی کافی نیست', { productId, requestedBase: v.qty })
    }
    await tx.inventoryLedger.create({
      data: {
        productId, warehouseId: v.warehouseId, movement: 'RELEASE',
        physDelta: 0, reservedDelta: -v.qty,
        refType: ref.refType, refId: ref.refId,
        userId: ref.userId ?? null, note: ref.note ?? 'آزادسازی رزرو',
      },
    })
  }
}

/** خروج فیزیکی کالا با FEFO — فقط در نقطه تأییدشده انبار (تحویل/خروج واقعی) */
export async function issueStockFEFO(
  tx: Tx,
  items: ReserveItem[],
  ref: { refType: string; refId: string; userId?: string | null; note?: string },
) {
  for (const it of items) {
    let remaining = it.qtyBase
    const lots = await tx.inventoryLot.findMany({
      where: { productId: it.productId, warehouseId: it.warehouseId, remainingQtyBase: { gt: 0 } },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }],
    })
    for (const lot of lots) {
      if (remaining <= 0) break
      const take = Math.min(lot.remainingQtyBase, remaining)
      if (take <= 0) continue
      await tx.inventoryLot.update({
        where: { id: lot.id },
        data: { remainingQtyBase: { decrement: take } },
      })
      remaining -= take
      await tx.inventoryLedger.create({
        data: {
          productId: it.productId, warehouseId: it.warehouseId, lotId: lot.id,
          movement: 'OUT', physDelta: -take, reservedDelta: 0,
          refType: ref.refType, refId: ref.refId,
          userId: ref.userId ?? null, note: ref.note ?? `خروج FEFO بچ ${lot.lotNo}`,
        },
      })
    }
    if (remaining > 0) {
      throw new ApiError(409, 'PHYSICAL_SHORTAGE',
        `موجودی فیزیکی برای خروج کافی نیست (کمبود: ${remaining} واحد پایه)`,
        { productId: it.productId, shortageBase: remaining })
    }
    // کاهش موجودی فیزیکی و رزرو به‌اندازه خروج
    const updated = await tx.$executeRaw`
      UPDATE "InventoryBalance"
      SET "physicalQtyBase" = "physicalQtyBase" - ${it.qtyBase},
          "reservedQtyBase" = "reservedQtyBase" - ${it.qtyBase}
      WHERE "productId" = ${it.productId} AND "warehouseId" = ${it.warehouseId}
        AND "physicalQtyBase" >= ${it.qtyBase} AND "reservedQtyBase" >= ${it.qtyBase}`
    if (updated === 0) {
      throw new ApiError(409, 'PHYSICAL_SHORTAGE', 'کاهش موجودی فیزیکی ناموفق بود', { productId: it.productId })
    }
  }
}

/** ورود کالا به انبار — ایجاد لات با بچ/انقضا */
export async function receiveStock(
  tx: Tx,
  input: {
    productId: string; warehouseId: string; qtyBase: number;
    lotNo: string; producedAt?: Date | null; expiresAt?: Date | null;
    supplierId?: string | null;
  },
  ref: { refType: string; refId: string | null; userId?: string | null; note?: string },
) {
  const lot = await tx.inventoryLot.create({
    data: {
      productId: input.productId,
      warehouseId: input.warehouseId,
      lotNo: input.lotNo,
      producedAt: input.producedAt ?? null,
      expiresAt: input.expiresAt ?? null,
      supplierId: input.supplierId ?? null,
      initialQtyBase: input.qtyBase,
      remainingQtyBase: input.qtyBase,
      refType: ref.refType,
      refId: ref.refId,
    },
  })
  await tx.inventoryBalance.upsert({
    where: { productId_warehouseId: { productId: input.productId, warehouseId: input.warehouseId } },
    update: { physicalQtyBase: { increment: input.qtyBase } },
    create: {
      productId: input.productId, warehouseId: input.warehouseId,
      physicalQtyBase: input.qtyBase, reservedQtyBase: 0,
    },
  })
  await tx.inventoryLedger.create({
    data: {
      productId: input.productId, warehouseId: input.warehouseId, lotId: lot.id,
      movement: 'RECEIVE', physDelta: input.qtyBase, reservedDelta: 0,
      refType: ref.refType, refId: ref.refId,
      userId: ref.userId ?? null, note: ref.note ?? 'ورود کالا به انبار',
    },
  })
  return lot
}

/** تعدیل موجودی فیزیکی (با دلیل الزامی) */
export async function adjustStock(
  tx: Tx,
  input: { productId: string; warehouseId: string; deltaBase: number; reason: string },
  ref: { userId?: string | null; refType?: string; refId?: string },
) {
  if (input.deltaBase === 0) throw new ApiError(400, 'BAD_ADJUST', 'مقدار تعدیل نباید صفر باشد')
  if (input.deltaBase > 0) {
    await tx.inventoryBalance.upsert({
      where: { productId_warehouseId: { productId: input.productId, warehouseId: input.warehouseId } },
      update: { physicalQtyBase: { increment: input.deltaBase } },
      create: {
        productId: input.productId, warehouseId: input.warehouseId,
        physicalQtyBase: input.deltaBase, reservedQtyBase: 0,
      },
    })
  } else {
    const updated = await tx.$executeRaw`
      UPDATE "InventoryBalance"
      SET "physicalQtyBase" = "physicalQtyBase" + ${input.deltaBase}
      WHERE "productId" = ${input.productId} AND "warehouseId" = ${input.warehouseId}
        AND ("physicalQtyBase" + ${input.deltaBase}) >= 0
        AND ("physicalQtyBase" - "reservedQtyBase") >= ${-input.deltaBase}`
    if (updated === 0) {
      throw new ApiError(409, 'ADJUST_CONFLICT', 'تعدیل ناممکن است؛ موجودی فیزیکی یا رزرو کافی نیست')
    }
  }
  await tx.inventoryLedger.create({
    data: {
      productId: input.productId, warehouseId: input.warehouseId,
      movement: 'ADJUST', physDelta: input.deltaBase, reservedDelta: 0,
      refType: ref.refType ?? 'ADJUST', refId: ref.refId ?? null,
      userId: ref.userId ?? null, note: input.reason,
    },
  })
}

// ─── انتقال بین انبارها — فاز ۳ بخش C ───

// ورودی خالص لات برای تقسیم FEFO (بدون تایپ Prisma — تست hermetic)
export type FefoLotInput = {
  id: string
  lotNo: string
  remainingQtyBase: number
  expiresAt: Date | null
  createdAt: Date
  producedAt?: Date | null
  costRls?: number | null
  supplierId?: string | null
}

export type FefoAllocation = { lot: FefoLotInput; takeQtyBase: number }

export type FefoSplitResult = {
  allocations: FefoAllocation[]
  shortfallBase: number // >0 یعنی مقدار تأمین‌نشده — مبنای خطا در transferStock
  expiredRemainingBase: number // مجموع باقی‌ماندهٔ لات‌های منقضی — اگر کمبود را پوشش دهد، خطا EXPIRED_LOT است
}

/**
 * تقسیم FEFO برای انتقال بین انبارها — تصمیم تأییدشدهٔ کارفرما: لات منقضی (expiresAt < now)
 * کاندید انتقال نیست؛ اگر کمبود فقط به‌خاطر لات‌های منقضی باشد، caller خطای EXPIRED_LOT می‌دهد،
 * وگرنه INSUFFICIENT_STOCK. ترتیب دقیقاً مطابق issueStockFEFO: انقضای نزدیک‌تر اول، لات بی‌انقضا
 * در انتها (NULLS LAST)، هم‌انقضا قدیمی‌ترِ createdAt اول.
 * خالص و بدون I/O — فقط عدد برمی‌گرداند؛ تصمیم خطا با caller است.
 */
export function splitFefo(lots: FefoLotInput[], qtyBase: number, now: Date): FefoSplitResult {
  const eligible = lots
    .filter(l => l.remainingQtyBase > 0 && (!l.expiresAt || l.expiresAt.getTime() >= now.getTime()))
    .sort((a, b) => {
      const ae = a.expiresAt ? a.expiresAt.getTime() : Infinity
      const be = b.expiresAt ? b.expiresAt.getTime() : Infinity
      if (ae !== be) return ae - be
      return a.createdAt.getTime() - b.createdAt.getTime()
    })
  const expiredRemainingBase = lots
    .filter(l => l.remainingQtyBase > 0 && l.expiresAt && l.expiresAt.getTime() < now.getTime())
    .reduce((s, l) => s + l.remainingQtyBase, 0)

  const allocations: FefoAllocation[] = []
  let remaining = qtyBase
  for (const lot of eligible) {
    if (remaining <= 0) break
    const take = Math.min(lot.remainingQtyBase, remaining)
    allocations.push({ lot, takeQtyBase: take })
    remaining -= take
  }
  return { allocations, shortfallBase: Math.max(remaining, 0), expiredRemainingBase }
}

/**
 * انتقال اتمیک موجودی بین دو انبار — فاز ۳ بخش C — فقط POSTED (تصمیم فاز ۰: بدون DRAFT).
 * همهٔ عملیات در یک Transaction است: هر خطا Rollback کامل می‌کند (شامل خود سند انتقال).
 *
 * هم‌زمانی (Concurrency) — پاسخ به سؤال تأییدشدهٔ کارفرما:
 *   ردیف Balance مبدأ قبل از خواندن لات‌ها با SELECT … FOR UPDATE قفل می‌شود (PostgreSQL).
 *   این قفل نقطهٔ سریال‌شدن همهٔ عملیات متغیر روی همان (کالا، انبار) است — receive/adjust/
 *   reserve/issue/transfer همه داخل تراکنش، Balance همان ردیف را به‌روز می‌کنند؛ پس هر
 *   تراکنش هم‌زمان پشت این قفل می‌ایستد و بعد از آزادشدن، دادهٔ تازه را می‌بیند.
 *   Serializable به‌جای آن نیازمند Retry خطای P2034 در لایهٔ API بود؛ انتخاب نشد.
 *   روی این قفل، دو گارد شرطی نیز دفاع لایه‌لایه هستند:
 *   ۱) گارد Balance: (physical − reserved) ≥ qty — مقدار رزروشده قابل انتقال نیست.
 *   ۲) گارد Lot: decrement شرطی لات — هیچ لاتی منفی نمی‌شود؛ شکست → Rollback کامل.
 */
export async function transferStock(
  tx: Tx,
  args: {
    fromWarehouseId: string
    toWarehouseId: string
    items: Array<{ productId: string; qtyBase: number }>
    createdById?: string | null
    note?: string | null
  },
): Promise<{ transferId: string; code: string }> {
  // ۱) گاردهای سطح انتقال — سند بدون اقلام معنادار ساخته نمی‌شود
  if (args.fromWarehouseId === args.toWarehouseId) {
    throw new ApiError(400, 'SAME_WAREHOUSE', 'انبار مبدأ و مقصد انتقال نباید یکی باشند')
  }
  const [fromWh, toWh] = await Promise.all([
    tx.warehouse.findUnique({ where: { id: args.fromWarehouseId } }),
    tx.warehouse.findUnique({ where: { id: args.toWarehouseId } }),
  ])
  if (!fromWh) throw new ApiError(404, 'NOT_FOUND', 'انبار مبدأ یافت نشد', { fromWarehouseId: args.fromWarehouseId })
  if (!toWh) throw new ApiError(404, 'NOT_FOUND', 'انبار مقصد یافت نشد', { toWarehouseId: args.toWarehouseId })
  if (!fromWh.isActive || !toWh.isActive) {
    throw new ApiError(409, 'WAREHOUSE_INACTIVE', 'انبار غیرفعال مبدأ یا مقصد انتقال نیست', {
      fromWarehouseId: args.fromWarehouseId, toWarehouseId: args.toWarehouseId,
      fromActive: fromWh.isActive, toActive: toWh.isActive,
    })
  }

  // ۲) سربرگ سند — اول ساخته می‌شود تا refId ردیف‌های Ledger قابل ردیابی باشد؛
  //    هر خطا در ادامه، خودِ سند را نیز Rollback می‌کند (رفتار اتمیک تراکنش)
  const code = await nextNumber(tx, 'TRF')
  const transfer = await tx.stockTransfer.create({
    data: {
      code,
      fromWarehouseId: args.fromWarehouseId,
      toWarehouseId: args.toWarehouseId,
      status: 'POSTED',
      note: args.note ?? null,
      createdById: args.createdById ?? null,
    },
  })

  // ۳) اقلام با ترتیب قطعی productId — جلوگیری از Deadlock در انتقال‌های هم‌زمان
  const sortedItems = [...args.items].sort((a, b) => a.productId.localeCompare(b.productId))
  const now = new Date()

  for (const item of sortedItems) {
    // قفل ردیف Balance مبدأ — اگر رکورد نباشد، گارد بعدی با available=۰ خطا می‌دهد
    await tx.$queryRaw`SELECT id FROM "InventoryBalance"
      WHERE "productId" = ${item.productId} AND "warehouseId" = ${args.fromWarehouseId}
      FOR UPDATE`

    // گارد Balance — مقدار رزروشده (پیش‌فروش) قابل انتقال نیست
    const balance = await tx.inventoryBalance.findUnique({
      where: { productId_warehouseId: { productId: item.productId, warehouseId: args.fromWarehouseId } },
    })
    const avail = balance ? balance.physicalQtyBase - balance.reservedQtyBase : 0
    if (avail < item.qtyBase) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK',
        `موجودی قابل انتقال کافی نیست (قابل انتقال: ${avail}، درخواست: ${item.qtyBase})`,
        { productId: item.productId, availableBase: avail, requestedBase: item.qtyBase })
    }

    // FEFO مبدأ — لات منقضی کاندید انتقال نیست (تصمیم تأییدشدهٔ کارفرما)
    const lots = await tx.inventoryLot.findMany({
      where: { productId: item.productId, warehouseId: args.fromWarehouseId, remainingQtyBase: { gt: 0 } },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }],
    })
    const split = splitFefo(lots, item.qtyBase, now)
    if (split.shortfallBase > 0) {
      if (split.expiredRemainingBase >= split.shortfallBase) {
        // کمبود فقط به‌خاطر لات‌های منقضی است — خطای اختصاصی برای اقدام انباردار (اسکرپ/تعدیل)
        throw new ApiError(409, 'EXPIRED_LOT',
          `انتقال ناممکن است؛ موجودی مازاد فقط در لات‌های منقضی است (کمبود: ${split.shortfallBase} واحد پایه، لات منقضی: ${split.expiredRemainingBase})`,
          { productId: item.productId, shortfallBase: split.shortfallBase, expiredRemainingBase: split.expiredRemainingBase })
      }
      throw new ApiError(409, 'INSUFFICIENT_STOCK',
        `موجودی لات‌های سالم برای انتقال کافی نیست (کمبود: ${split.shortfallBase} واحد پایه)`,
        { productId: item.productId, shortfallBase: split.shortfallBase })
    }

    // برداشت لات‌به‌لات + لات آینه در مقصد + دو ردیف Ledger با refId مشترک
    for (const { lot, takeQtyBase } of split.allocations) {
      // گارد Lot — decrement شرطی؛ هیچ لاتی منفی نمی‌شود (شکست → Rollback کامل)
      const dec = await tx.$executeRaw`
        UPDATE "InventoryLot" SET "remainingQtyBase" = "remainingQtyBase" - ${takeQtyBase}
        WHERE "id" = ${lot.id} AND "remainingQtyBase" >= ${takeQtyBase}`
      if (dec === 0) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK',
          'لات مبدأ هم‌زمان با تراکنش دیگری تغییر کرده است؛ لطفاً دوباره تلاش کنید',
          { productId: item.productId, lotNo: lot.lotNo })
      }
      // لات آینه — همان بچ/تولید/انقضا/بها/تأمین‌کننده؛ حفظ زنجیرهٔ FEFO و بهای تمام‌شده
      // lotNo کلید یکتای سراسری نیست (ترکیب product+warehouse) — بدون تضاد
      const mirror = await tx.inventoryLot.create({
        data: {
          productId: item.productId,
          warehouseId: args.toWarehouseId,
          lotNo: lot.lotNo,
          producedAt: lot.producedAt,
          expiresAt: lot.expiresAt,
          supplierId: lot.supplierId ?? null,
          initialQtyBase: takeQtyBase,
          remainingQtyBase: takeQtyBase,
          costRls: lot.costRls ?? null,
          refType: 'TRANSFER',
          refId: transfer.id,
        },
      })
      await tx.inventoryLedger.create({
        data: {
          productId: item.productId, warehouseId: args.fromWarehouseId, lotId: lot.id,
          movement: 'TRANSFER_OUT', physDelta: -takeQtyBase, reservedDelta: 0,
          refType: 'TRANSFER', refId: transfer.id,
          userId: args.createdById ?? null,
          note: args.note ?? `انتقال خروجی بچ ${lot.lotNo}`,
        },
      })
      await tx.inventoryLedger.create({
        data: {
          productId: item.productId, warehouseId: args.toWarehouseId, lotId: mirror.id,
          movement: 'TRANSFER_IN', physDelta: takeQtyBase, reservedDelta: 0,
          refType: 'TRANSFER', refId: transfer.id,
          userId: args.createdById ?? null,
          note: args.note ?? `انتقال ورودی بچ ${lot.lotNo}`,
        },
      })
    }

    // گارد نهایی Balance مبدأ — کاهش اتمیک با همان شرط رزرو (دفاع لایه‌لایه)
    const decBal = await tx.$executeRaw`
      UPDATE "InventoryBalance" SET "physicalQtyBase" = "physicalQtyBase" - ${item.qtyBase}
      WHERE "productId" = ${item.productId} AND "warehouseId" = ${args.fromWarehouseId}
        AND ("physicalQtyBase" - "reservedQtyBase") >= ${item.qtyBase}`
    if (decBal === 0) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'کاهش موجودی انبار مبدأ ناموفق بود', { productId: item.productId })
    }

    // افزایش Balance مقصد — upsert اتمیک؛ انبار مقصد از صفر هم پوشش داده می‌شود
    await tx.inventoryBalance.upsert({
      where: { productId_warehouseId: { productId: item.productId, warehouseId: args.toWarehouseId } },
      update: { physicalQtyBase: { increment: item.qtyBase } },
      create: {
        productId: item.productId, warehouseId: args.toWarehouseId,
        physicalQtyBase: item.qtyBase, reservedQtyBase: 0,
      },
    })
  }

  // ۴) اقلام سند — پس از موفقیت همهٔ حرکات انبار
  await tx.stockTransferItem.createMany({
    data: args.items.map(i => ({ transferId: transfer.id, productId: i.productId, qtyBase: i.qtyBase })),
  })

  return { transferId: transfer.id, code: transfer.code }
}

// مانده حساب مشتری از Ledger مالی
export async function customerBalance(tx: Tx | PrismaClient, customerId: string): Promise<number> {
  const agg = await tx.customerLedger.aggregate({
    where: { customerId },
    _sum: { amountRls: true },
  })
  return agg._sum.amountRls ?? 0
}

// بررسی کم‌موجودی پس از عملیات — برای اعلان
export async function checkLowStock(dbp: PrismaClient | Tx, productId: string, warehouseId: string) {
  const bal = await dbp.inventoryBalance.findUnique({
    where: { productId_warehouseId: { productId, warehouseId } },
    include: { product: true },
  })
  if (!bal) return null
  const avail = bal.physicalQtyBase - bal.reservedQtyBase
  if (avail < bal.product.reorderPointBase) {
    return { productId, productName: bal.product.name, availableBase: avail, reorderPoint: bal.product.reorderPointBase }
  }
  return null
}

void Prisma
