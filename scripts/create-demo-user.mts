// ساخت کاربر دموی مدیر برای محیط توسعه محلی — مطابق حساب نمایشی صفحه ورود
// مصرف: npx tsx scripts/create-demo-user.mts
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/auth'

const db = new PrismaClient()
const u = await db.user.upsert({
  where: { phone: '09120000000' },
  update: { passwordHash: hashPassword('Admin#1404'), isActive: true },
  create: { phone: '09120000000', name: 'مدیر سامانه', passwordHash: hashPassword('Admin#1404'), phoneVerified: true, isActive: true },
})
console.log('USER_READY', u.phone)
await db.$disconnect()
