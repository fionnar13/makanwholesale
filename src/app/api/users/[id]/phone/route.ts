// ویرایش شماره موبایل (نام کاربری ورود) کاربر توسط ادمین — فاز چهار قابلیت جدید
// دسترسی: فقط نقش ادمین — هم مجوز users.manage و هم عضویت در نقش ADMIN بررسی می‌شود
// قواعد: فرمت ^09\d{9}$ و یکتا بودن شماره در جدول User (تکراری → 409)
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'

type Ctx = { params: Promise<{ id: string }> }

const patchSchema = z.object({
  phone: z.string().regex(/^09\d{9}$/, 'شماره موبایل معتبر نیست — باید ۱۱ رقم و با ۰۹ شروع شود'),
})

export async function PATCH(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const me = await requirePerm(req, 'users.manage')
    // سخت‌گیری اضافی طبق الزام فاز ۱ — فقط نقش ادمین (نه فقط دارندهٔ مجوز)
    if (!me.roles.includes('ADMIN')) {
      throw new ApiError(403, 'FORBIDDEN', 'ویرایش شماره موبایل فقط برای نقش ادمین مجاز است')
    }

    const { id } = await ctx.params
    const body = await parseBody(req, patchSchema)

    const target = await db.user.findUnique({ where: { id } })
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'کاربر یافت نشد')

    const normalized = body.phone.trim()
    if (target.phone !== normalized) {
      const taken = await db.user.findUnique({ where: { phone: normalized } })
      if (taken) throw new ApiError(409, 'PHONE_TAKEN', 'این شماره موبایل قبلاً برای کاربر دیگری ثبت شده است')
    }

    // کاربران گوگل (بدون شماره) با این عملیات شماره‌دار می‌شوند — پس از آن ورود با موبایل ممکن است
    await db.user.update({ where: { id }, data: { phone: normalized, phoneVerified: true } })

    await audit({
      userId: me.id, action: 'user.phone.update', entityType: 'User', entityId: id,
      before: { phone: target.phone }, after: { phone: normalized },
    })
    return ok({ id, phone: normalized })
  })
}
