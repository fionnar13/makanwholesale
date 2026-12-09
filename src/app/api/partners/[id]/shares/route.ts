// سهام‌داران یک شریک تجاری — فاز سهام‌داری (additive)
// مجوز partners.manage (همان CRUD شریک)؛ شریک ناموجود → 404 PARTNER_NOT_FOUND
// GET  فهرست سهم‌ها + جمع تخصیص‌شده/باقیمانده
// POST افزودن سهام‌دار { userId, shareBp, note? } — shareBp بر نقطهٔ پایهٔ ۱۰۰۰۰ (۵۰۰۰ = ۵۰٪)
//      گاردها: صحت bp / تکراری نبودن (partnerId,userId) / جمع ≤ ۱۰۰۰۰
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { clientIp, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { createPartnerShare, listPartnerShares } from '@/lib/partner-shares'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params
    const result = await listPartnerShares(db, id)
    return ok(result)
  })
}

const createSchema = z.object({
  userId: z.string().min(1, 'انتخاب سهام‌دار الزامی است'),
  shareBp: z.number().int().min(1, 'سهم باید حداقل ۰.۰۱٪ باشد').max(10000, 'سهم حداکثر ۱۰۰٪ است'),
  note: z.string().max(300).optional().nullable(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  return handler(async () => {
    const user = await requirePerm(req, 'partners.manage')
    const { id } = await ctx.params
    const body = await parseBody(req, createSchema)
    const created = await db.$transaction(tx => createPartnerShare(tx, id, body))
    await audit({
      userId: user.id, action: 'partner.share.create', entityType: 'PartnerShare', entityId: created.id,
      after: { partnerId: id, userId: body.userId, shareBp: body.shareBp }, ip: clientIp(req),
    })
    return ok(created, 201)
  })
}
