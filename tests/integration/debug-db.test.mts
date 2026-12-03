import test from 'node:test'
import assert from 'node:assert'
import { PrismaClient } from '@prisma/client'

test('DEBUG: Can we connect to the database?', async () => {
  console.log('--- DATABASE_URL VALUE IS:', process.env.DATABASE_URL)
  
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is completely missing in the test environment!')
  }

  const prisma = new PrismaClient()
  try {
    await prisma.$connect()
    console.log('SUCCESS: Connected to the database!')
  } catch (error) {
    console.error('FAILED TO CONNECT:', error)
    throw error
  } finally {
    await prisma.$disconnect()
  }
})