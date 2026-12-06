import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
console.log('users=', await db.user.count(), 'products=', await db.product.count(), 'orders=', await db.order.count())
await db.$disconnect()
