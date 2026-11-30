// شرکای تجاری — جزئیات، ویرایش و حذف (فاز ۳ بخش B)
// مجوز دسترسی: partners.manage؛ حذف فقط با نقش ADMIN (ADMIN_ONLY)
// قواعد حذف: شریک دارای کالای متصل حذف نمی‌شود (PARTNER_HAS_PRODUCTS) تا
// partnerId کالاها بی‌صدا null نشود؛ حذف Partner پروفایل کاربر را پاک می‌کند
// و نقش PARTNER را نیز از او برمی‌دارد (کاسکادی برعکس: User→Partner دست‌نخورده)
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params
    const p = await db.partner.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, phone: true, email: true, isActive: true, lastLoginAt: true } },
        products: {
          select: { id: true, sku: true, name: true, isActive: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
      },
    })
    if (!p) throw new ApiError(404, 'NOT_FOUND', 'شریک تجاری یافت نشد')

    return ok({
      id: p.id,
      businessName: p.businessName,
      contactPhone: p.contactPhone,
      isActive: p.isActive,
      notes: p.notes,
      createdAt: p.createdAt,
      user: p.user,
      products: p.products,
    })
  })
}

const patchSchema = z.object({
  businessName: z.string().min(2).optional(),
  contactPhone: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  notes: z.string().optional().nullable(),
})

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params
    const body = await parseBody(req, patchSchema)

    const before = await db.partner.findUnique({ where: { id } })
    if (!before) throw new ApiError(404, 'NOT_FOUND', 'شریک تجاری یافت نشد')

    const partner = await db.partner.update({
      where: { id },
      data: {
        ...(body.businessName !== undefined ? { businessName: body.businessName } : {}),
        ...(body.contactPhone !== undefined ? { contactPhone: body.contactPhone } : {}),
        // غیرفعال‌سازی شریک = بستن دسترسی own بدون حذف داده‌ها (خطای PARTNER_INACTIVE در scoping)
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    })

    await audit({
      userId: user.id,
      action: 'partner.update',
      entityType: 'Partner',
      entityId: id,
      before: { businessName: before.businessName, isActive: before.isActive, contactPhone: before.contactPhone },
      after: { businessName: partner.businessName, isActive: partner.isActive, contactPhone: partner.contactPhone },
    })
    return ok({ id: partner.id, isActive: partner.isActive })
  })
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    // حذف — فقط مدیر کل (تصمیم بخش B)
    if (!user.roles.includes('ADMIN')) {
      throw new ApiError(403, 'ADMIN_ONLY', 'حذف شریک تجاری فقط توسط مدیر کل مجاز است')
    }
    const { id } = await ctx.params
    const partner = await db.partner.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    })
    if (!partner) throw new ApiError(404, 'NOT_FOUND', 'شریک تجاری یافت نشد')
    if (partner._count.products > 0) {
      throw new ApiError(409, 'PARTNER_HAS_PRODUCTS', 'این شریک دارای کالای متصل است؛ ابتدا اتصال کالاها را تغییر دهید')
    }

    await db.$transaction(async tx => {
      await tx.partner.delete({ where: { id } })
      // نقش PARTNER دیگر برای این کاربر بی‌معناست — برمی‌داریم تا خطای NO_PARTNER_PROFILE صریح دیده شود
      const role = await tx.role.findUnique({ where: { name: 'PARTNER' } })
      if (role) await tx.userRole.deleteMany({ where: { userId: partner.userId, roleId: role.id } })
    })

    await audit({
      userId: user.id,
      action: 'partner.delete',
      entityType: 'Partner',
      entityId: id,
      before: { businessName: partner.businessName, userId: partner.userId },
    })
    return ok({ id })
  })
}
