// تست واحد توابع خالص cron — فاز بکاپ خودکار
//   ۱) isBackupDue — سررسید بر اساس nextRunAt
//   ۲) extractProvidedSecret — هدر Authorization Bearer و x-cron-secret
//   ۳) checkCronAccess — fail-closed بدون رمز، تطبیق CRON_SECRET، fallback INTEGRATION_SECRET_KEY، رد رمز اشتباه
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { isBackupDue } = await import('../../src/lib/integrations/backup.ts')
const { extractProvidedSecret, checkCronAccess } = await import('../../src/lib/cron-auth.ts')

// ── isBackupDue ──

test('isBackupDue — nextRunAt خالی یعنی سررسید (اولین اجرا)', () => {
  assert.equal(isBackupDue(null), true)
  assert.equal(isBackupDue(''), true)
})

test('isBackupDue — مقدار خراب هم سررسید است (fail-open تا برنامه‌ریزی اصلاح شود)', () => {
  assert.equal(isBackupDue('not-a-date'), true)
})

test('isBackupDue — زمان گذشته = سررسید؛ زمان آینده = نه', () => {
  const now = new Date('2026-12-15T10:00:00.000Z')
  assert.equal(isBackupDue('2026-12-15T09:59:59.000Z', now), true)
  assert.equal(isBackupDue('2026-12-15T10:00:00.000Z', now), true) // دقیقاً الان = سررسید
  assert.equal(isBackupDue('2026-12-15T10:00:01.000Z', now), false)
})

// ── extractProvidedSecret ──

function headersOf(map: Record<string, string>): { get(name: string): string | null } {
  return { get: (name: string) => map[name.toLowerCase()] ?? null }
}

test('extractProvidedSecret — Bearer و x-cron-secret و نبودِ هدر', () => {
  assert.equal(extractProvidedSecret(headersOf({ authorization: 'Bearer abc123' })), 'abc123')
  assert.equal(extractProvidedSecret(headersOf({ authorization: 'bearer abc123' })), 'abc123') // case-insensitive
  assert.equal(extractProvidedSecret(headersOf({ 'x-cron-secret': 'xyz789' })), 'xyz789')
  assert.equal(extractProvidedSecret(headersOf({})), null)
  assert.equal(extractProvidedSecret(headersOf({ authorization: 'Basic xxx' })), null) // غیر Bearer
  assert.equal(extractProvidedSecret(headersOf({ authorization: 'Bearer ' })), null) // توکن خالی
})

// ── checkCronAccess ──

function mkReq(map: Record<string, string>) {
  return { headers: headersOf(map) } as unknown as import('next/server').NextRequest
}

test('checkCronAccess — نبودِ هیچ رمز روی سرور → ۵۰۰ fail-closed', () => {
  const r = checkCronAccess(mkReq({}), {})
  assert.equal(r.ok, false)
  if (!r.ok) {
    assert.equal(r.status, 500)
    assert.equal(r.code, 'NO_SECRET')
  }
})

test('checkCronAccess — تطبیق CRON_SECRET با Authorization Bearer', () => {
  const r = checkCronAccess(mkReq({ authorization: 'Bearer sec-123' }), { CRON_SECRET: 'sec-123' })
  assert.equal(r.ok, true)
  const r2 = checkCronAccess(mkReq({ 'x-cron-secret': 'sec-123' }), { CRON_SECRET: 'sec-123' })
  assert.equal(r2.ok, true)
})

test('checkCronAccess — fallback به INTEGRATION_SECRET_KEY وقتی CRON_SECRET خالی است', () => {
  const r = checkCronAccess(mkReq({ authorization: 'Bearer integ-9' }), { INTEGRATION_SECRET_KEY: 'integ-9' })
  assert.equal(r.ok, true)
})

test('checkCronAccess — اولویت با CRON_SECRET در برابر INTEGRATION_SECRET_KEY', () => {
  // اگر CRON_SECRET تنظیم شده باشد، INTEGRATION_SECRET_KEY به‌تنهایی پذیرفته نیست
  const wrong = checkCronAccess(mkReq({ authorization: 'Bearer integ-9' }), { CRON_SECRET: 'cron-1', INTEGRATION_SECRET_KEY: 'integ-9' })
  assert.equal(wrong.ok, false)
  const right = checkCronAccess(mkReq({ authorization: 'Bearer cron-1' }), { CRON_SECRET: 'cron-1', INTEGRATION_SECRET_KEY: 'integ-9' })
  assert.equal(right.ok, true)
})

test('checkCronAccess — رمز اشتباه یا غایب → ۴۰۳', () => {
  const wrong = checkCronAccess(mkReq({ authorization: 'Bearer nope' }), { CRON_SECRET: 'sec-123' })
  assert.equal(wrong.ok, false)
  if (!wrong.ok) assert.equal(wrong.status, 403)
  const missing = checkCronAccess(mkReq({}), { CRON_SECRET: 'sec-123' })
  assert.equal(missing.ok, false)
  if (!missing.ok) assert.equal(missing.status, 403)
})
