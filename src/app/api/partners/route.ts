// شرکای تجاری — فهرست و ایجاد (فاز ۳ بخش B)
// مجوز دسترسی: partners.manage (مدیر کل + مدیر فروش — از seed)
// ایجاد شریک به‌صورت پیش‌فرض نقش PARTNER (فقط ۴ مجوز own) را به کاربر می‌دهد؛
// مجوزهای موجود کاربر هرگز حذف نمی‌شوند — فقط افزودن (قاعدهٔ additive)
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'partners.manage')
    const url = new URL(req.url)
    const q = url.searchParams.get('q')?.trim()

    const partners = await db.partner.findMany({
      where: q
        ? {
            OR: [
              { businessName: { contains: q } },
              { user: { name: { contains: q } } },
              { user: { phone: { contains: q } } },
            ],
          }
        : undefined,
      include: {
        user: { select: { id: true, name: true, phone: true, email: true, isActive: true } },
        _count: { select: { products: true } },
      },
      orderBy: { createdAt: 'desc' },
    })

    return ok(partners.map(p => ({
      id: p.id,
      businessName: p.businessName,
      contactPhone: p.contactPhone,
      isActive: p.isActive,
      notes: p.notes,
      createdAt: p.createdAt,
      user: p.user,
      productsCount: p._count.products,
    })))
  })
}

const createSchema = z.object({
  userId: z.string().min(1, 'انتخاب کاربر الزامی است'),
  businessName: z.string().min(2, 'نام کسب‌وکار الزامی است'),
  contactPhone: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
  notes: z.string().optional().nullable(),
  // پیش‌فرض true — بدون نقش PARTNER کاربر به هیچ مسیر own دسترسی ندارد
  assignRole: z.boolean().default(true),
})

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const body = await parseBody(req, createSchema)

    const target = await db.user.findUnique({ where: { id: body.userId }, select: { id: true, name: true } })
    if (!target) throw new ApiError(404, 'USER_NOT_FOUND', 'کاربر موردنظر یافت نشد')
    const existing = await db.partner.findUnique({ where: { userId: body.userId } })
    if (existing) throw new ApiError(409, 'PARTNER_EXISTS', 'این کاربر از قبل پروفایل شریک تجاری دارد')

    const partner = await db.$transaction(async tx => {
      const created = await tx.partner.create({
        data: {
          userId: body.userId,
          businessName: body.businessName,
          contactPhone: body.contactPhone ?? null,
          isActive: body.isActive,
          notes: body.notes ?? null,
        },
      })
      // اختصاص نقش PARTNER (۴ مجوز own) — فقط افزودن؛ نقش‌های دیگر کاربر دست‌نخورده می‌ماند
      if (body.assignRole) {
        const role = await tx.role.findUnique({ where: { name: 'PARTNER' } })
        if (role) {
          await tx.userRole.upsert({
            where: { userId_roleId: { userId: body.userId, roleId: role.id } },
            update: {},
            create: { userId: body.userId, roleId: role.id },
          })
        }
      }
      return created
    })

    await audit({
      userId: user.id,
      action: 'partner.create',
      entityType: 'Partner',
      entityId: partner.id,
      after: { businessName: partner.businessName, userId: partner.userId, isActive: partner.isActive },
    })
    return ok({ id: partner.id }, 201)
  })
}
