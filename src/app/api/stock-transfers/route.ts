// انتقال موجودی بین انبارها — فاز ۳ بخش C
// POST: ثبت انتقال اتمیک (فقط POSTED) — مجوز inventory.transfer (تصمیم فاز ۰: فقط WAREHOUSE_MANAGER، ADMIN خودکار)
// GET : فهرست انتقال‌ها — مجوز inventory.view (شریک تجاری با inventory.view.own فقط اقلام کالای خودش)
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody, clientIp } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { requireScopedPerm, partnerProductFilter } from '@/lib/partner-scope'
import { transferStock } from '@/lib/inventory'
import { audit } from '@/lib/audit'

const transferSchema = z.object({
  fromWarehouseId: z.string().min(1, 'انتخاب انبار مبدأ الزامی است'),
  toWarehouseId: z.string().min(1, 'انتخاب انبار مقصد الزامی است'),
  note: z.string().max(500, 'یادداشت حداکثر ۵۰۰ کاراکتر است').optional().nullable(),
  items: z.array(z.object({
    productId: z.string().min(1, 'انتخاب کالا الزامی است'),
    qtyBase: z.number().int().min(1, 'مقدار باید عدد صحیح مثبت باشد'),
  })).min(1, 'حداقل یک قلم کالا لازم است'),
}).superRefine((v, ctx) => {
  // هر کالا فقط یک‌بار در اقلام — برداشت‌های یک کالا باید تجمیع شود نه تکرار
  const seen = new Set<string>()
  for (const it of v.items) {
    if (seen.has(it.productId)) {
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'هر کالا فقط یک‌بار در اقلام انتقال می‌تواند باشد' })
    }
    seen.add(it.productId)
  }
})

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'inventory.transfer')
    const body = await parseBody(req, transferSchema)
    // وجود کالاها — 404 صریح (همان الگوی receive)
    const ids = [...new Set(body.items.map(i => i.productId))]
    const products = await db.product.findMany({ where: { id: { in: ids } }, select: { id: true } })
    if (products.length !== ids.length) {
      const missing = ids.filter(id => !products.some(p => p.id === id))
      throw new ApiError(404, 'NOT_FOUND', 'کالا یا کالاهای درخواستی یافت نشدند', { missing })
    }

    const result = await db.$transaction(tx => transferStock(tx, {
      fromWarehouseId: body.fromWarehouseId,
      toWarehouseId: body.toWarehouseId,
      items: body.items,
      createdById: user.id,
      note: body.note ?? null,
    }))

    await audit({
      userId: user.id, action: 'inventory.transfer', entityType: 'StockTransfer', entityId: result.transferId,
      after: { code: result.code, fromWarehouseId: body.fromWarehouseId, toWarehouseId: body.toWarehouseId, items: body.items },
      ip: clientIp(req),
    })
    return ok({ transferId: result.transferId, code: result.code }, 201)
  })
}

export async function GET(req: NextRequest) {
  return handler(async () => {
    // فاز ۳ بخش B — شریک تجاری فقط انتقال‌های حاوی کالای خودش را می‌بیند (سرریز به همهٔ انبارها)
    const { scope } = await requireScopedPerm(req, 'inventory.view', 'inventory.view.own')
    const url = new URL(req.url)
    const take = Math.min(Math.max(parseInt(url.searchParams.get('take') ?? '50', 10) || 50, 1), 200)
    const warehouseId = url.searchParams.get('warehouseId')
    const productId = url.searchParams.get('productId')

    const itemFilter = {
      ...(productId ? { productId } : {}),
      ...partnerProductFilter(scope),
    }

    const rows = await db.stockTransfer.findMany({
      where: {
        ...(warehouseId ? { OR: [{ fromWarehouseId: warehouseId }, { toWarehouseId: warehouseId }] } : {}),
        ...(Object.keys(itemFilter).length > 0 ? { items: { some: itemFilter } } : {}),
      },
      include: {
        fromWarehouse: { select: { code: true, name: true } },
        toWarehouse: { select: { code: true, name: true } },
        createdBy: { select: { name: true } },
        items: { include: { product: { select: { name: true, sku: true, baseUnitName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    })

    return ok({
      transfers: rows.map(t => ({
        id: t.id, code: t.code, status: t.status, note: t.note, createdAt: t.createdAt,
        fromWarehouse: t.fromWarehouse, toWarehouse: t.toWarehouse,
        createdBy: t.createdBy?.name ?? null,
        items: t.items.map(i => ({
          productId: i.productId, qtyBase: i.qtyBase, product: i.product,
        })),
      })),
    })
  })
}
