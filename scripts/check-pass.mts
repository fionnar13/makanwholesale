import { PrismaClient } from '@prisma/client'
import { verifyPassword } from '../src/lib/auth.ts'
const db = new PrismaClient()
const u = await db.user.findFirst({ where: { phone: '09120000000' } })
console.log('found=', !!u, 'isActive=', u?.isActive, 'hashPrefix=', u?.passwordHash?.slice(0, 15))
if (u) console.log('verify Admin#1404 =', verifyPassword('Admin#1404', u.passwordHash))
await db.$disconnect()
