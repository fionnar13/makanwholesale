// ویرایش/حذف یک سهم سهام‌داری — فاز سهام‌داری (additive)
// مجوز partners.manage؛ shareId باید متعلق به شریکِ مسیر URL باشد (گارد دوگانه در lib)
// PUT   { shareBp?, note? } — گارد جمع ≤ ۱۰۰۰۰ با کنارگذاشتن سهم فعلی
// DELETE حذف سهم — سهم صاحب کار (باقیمانده) به‌طور خودکار بزرگ‌تر می‌شود
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { deletePartnerShare, updatePartnerShare } from '@/lib/partner-shares'

type Ctx = { params: Promise<{ id: string; shareId: string }> }

const updateSchema = z.object({
  shareBp: z.number().int().min(1).max(10000).optional(),
  note: z.string().max(300).optional().nullable(),
})

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id, shareId } = await ctx.params
    const body = await parseBody(req, updateSchema)
    const updated = await db.$transaction(tx => updatePartnerShare(tx, id, shareId, body))
    await audit({
      userId: user.id, action: 'partner.share.update', entityType: 'PartnerShare', entityId: shareId,
      after: { partnerId: id, shareBp: body.shareBp, noteChanged: body.note !== undefined }, ip: clientIp(req),
    })
    return ok(updated)
  })
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id, shareId } = await ctx.params
    await db.$transaction(tx => deletePartnerShare(tx, id, shareId))
    await audit({
      userId: user.id, action: 'partner.share.delete', entityType: 'PartnerShare', entityId: shareId,
      after: { partnerId: id }, ip: clientIp(req),
    })
    return ok({ deleted: true })
  })
}
