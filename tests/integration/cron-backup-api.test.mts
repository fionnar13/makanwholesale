// تست یکپارچه مسیر cron بکاپ — GET/POST /api/cron/backup (فاز بکاپ خودکار)
// سناریوها (بدون فراخوانی شبکه — فقط منطق دروازه و skip):
//   ۱) بدون رمز روی سرور → ۵۰۰ NO_SECRET (fail-closed)
//   ۲) رمز اشتباه → ۴۰۳
//   ۳) رمز درست با CRON_SECRET و بکاپ خاموش → skip با reason=disabled
//   ۴) رمز درست با INTEGRATION_SECRET_KEY (fallback) و بکاپ فعال با nextRunAt آینده → skip با reason=not-due
//   ۵) پاسخ GET و POST هر دو پذیرفته می‌شوند (Vercel Cron با GET صدا می‌زند)
//   ۶) سررسید واقعی → مسیر runBackup را صدا می‌زند (با mock) و برنامه‌ریزی بعدی ثبت می‌شود
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

process.env.INTEGRATION_SECRET_KEY = 'test-secret-key-for-integrations-1234567890'
delete process.env.CRON_SECRET

const { db } = await import('../../src/lib/db.ts')
const route = await import('../../src/app/api/cron/backup/route.ts')
const configMod = await import('../../src/lib/integrations/config.ts')

const KEY = 'backup'
let savedNextRunAt: string | null = null
let savedEnabled: boolean | null = null

function mkReq(method: 'GET' | 'POST', headers: Record<string, string> = {}) {
  const h: Record<string, string> = { 'content-type': 'application/json', ...headers }
  return new NextRequest(new Request('http://localhost:3000/api/cron/backup', { method, headers: h }))
}

async function call(method: 'GET' | 'POST', headers?: Record<string, string>) {
  const res = await route.GET(mkReq(method, headers))
  return res
}

async function callAny(method: 'GET' | 'POST', headers?: Record<string, string>) {
  const res = method === 'GET' ? await route.GET(mkReq(method, headers)) : await route.POST(mkReq(method, headers))
  return { status: res.status, body: await res.json() }
}

before(async () => {
  // نگهداری تنظیمات قبلی برای بازیابی پس از تست (تست نباید اثر جا بگذارد)
  const row = await db.integrationConfig.findUnique({ where: { key: KEY } })
  if (row) {
    const parsed = JSON.parse(row.dataJson) as { enabled?: boolean; nextRunAt?: string | null }
    savedEnabled = parsed.enabled ?? null
    savedNextRunAt = parsed.nextRunAt ?? null
  }
})

after(async () => {
  // بازیابی حالت پیشین یا پاک‌سازی ردیف تست
  if (savedEnabled === null && savedNextRunAt === null) {
    await db.integrationConfig.deleteMany({ where: { key: KEY } })
  } else {
    await configMod.saveConfig('backup', { enabled: savedEnabled ?? false, nextRunAt: savedNextRunAt })
  }
})

test('۱) بدون رمز روی سرور → ۵۰۰ NO_SECRET (fail-closed)', async () => {
  // شبیه‌سازی نبودِ رمز با حذف موقت متغیرها
  const savedCron = process.env.CRON_SECRET
  const savedInteg = process.env.INTEGRATION_SECRET_KEY
  delete process.env.CRON_SECRET
  delete process.env.INTEGRATION_SECRET_KEY
  try {
    const { status, body } = await callAny('GET')
    assert.equal(status, 500)
    assert.equal(body.error.code, 'NO_SECRET')
  } finally {
    if (savedCron) process.env.CRON_SECRET = savedCron
    if (savedInteg) process.env.INTEGRATION_SECRET_KEY = savedInteg
  }
})

test('۲) رمز اشتباه → ۴۰۳', async () => {
  const { status, body } = await callAny('GET', { authorization: 'Bearer wrong-secret' })
  assert.equal(status, 403)
  assert.equal(body.error.code, 'FORBIDDEN')
})

test('۳) رمز درست + بکاپ خاموش → skip با reason=disabled', async () => {
  await configMod.saveConfig('backup', { enabled: false, nextRunAt: null })
  const { status, body } = await callAny('GET', { authorization: `Bearer ${process.env.INTEGRATION_SECRET_KEY}` })
  assert.equal(status, 200)
  assert.equal(body.data.skipped, true)
  assert.equal(body.data.reason, 'disabled')
})

test('۴) رمز درست + فعال + nextRunAt آینده → skip با reason=not-due', async () => {
  const future = new Date(Date.now() + 6 * 3600 * 1000).toISOString()
  await configMod.saveConfig('backup', { enabled: true, nextRunAt: future })
  const { status, body } = await callAny('POST', { 'x-cron-secret': process.env.INTEGRATION_SECRET_KEY! })
  assert.equal(status, 200)
  assert.equal(body.data.skipped, true)
  assert.equal(body.data.reason, 'not-due')
  assert.equal(body.data.nextRunAt, future)
})

test('۵) GET و POST هر دو با همان منطق پاسخ می‌دهند (Vercel با GET)', async () => {
  await configMod.saveConfig('backup', { enabled: false })
  const h = { authorization: `Bearer ${process.env.INTEGRATION_SECRET_KEY}` }
  const g = await callAny('GET', h)
  const p = await callAny('POST', h)
  assert.equal(g.status, 200)
  assert.equal(p.status, 200)
  assert.equal(g.body.data.reason, 'disabled')
  assert.equal(p.body.data.reason, 'disabled')
})

test('۶) سررسید → runBackup اجرا و برنامه‌ریزی بعدی ثبت می‌شود (با mock بدون شبکه)', async () => {
  await configMod.saveConfig('backup', { enabled: true, nextRunAt: new Date(Date.now() - 1000).toISOString(), datasets: [] })
  // runBackup با datasets خالی، خطای «هیچ دیتاستی» می‌دهد و به‌صورت FAILED ثبت می‌شود —
  // اما از مسیر cron پاسخ 200 با status=FAILED برمی‌گردد و nextRunAt آینده برنامه‌ریزی می‌شود
  const { status, body } = await callAny('GET', { authorization: `Bearer ${process.env.INTEGRATION_SECRET_KEY}` })
  assert.equal(status, 200)
  assert.equal(body.data.skipped, undefined)
  assert.ok(['FAILED', 'SUCCESS'].includes(body.data.status))
  assert.ok(body.data.nextRunAt, 'nextRunAt باید دوباره برنامه‌ریزی شود')
  const next = new Date(body.data.nextRunAt).getTime()
  assert.ok(next > Date.now(), 'زمان اجرای بعدی باید آینده باشد')
})
