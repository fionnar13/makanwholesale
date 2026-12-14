// یکپارچه‌سازی ووکامرس — تنظیمات (GET/PUT)، آزمایش اتصال و همگام‌سازی دستی (POST)
// دسترسی: فقط مجوز users.manage (مدیر کل / آدمین)
// secret هرگز در پاسخ برنمی‌گردد؛ فقط وضعیت «ثبت‌شده/ثبت‌نشده»
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handler, ok, parseBody } from '@/lib/api'
import { requirePerm } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { clientIp } from '@/lib/api'
import {
  readWooConfig, saveWooConfig, wooTestConnection, runWooSync,
  normalizeSiteUrl, emptySyncStats,
} from '@/lib/integrations/woocommerce'

function maskKey(key: string): string {
  if (!key) return ''
  return key.length > 10 ? `${key.slice(0, 8)}…${key.slice(-4)}` : '••••'
}

export async function GET(req: NextRequest) {
  return handler(async () => {
    await requirePerm(req, 'users.manage')
    const cfg = await readWooConfig()
    if (!cfg) return ok({ configured: false, stats: emptySyncStats() })
    let stats = emptySyncStats()
    try {
      if (cfg.lastSyncStatsJson) stats = JSON.parse(cfg.lastSyncStatsJson)
    } catch { stats = emptySyncStats() }
    return ok({
      configured: true,
      siteUrl: cfg.siteUrl,
      consumerKey: maskKey(cfg.consumerKey),
      secretSet: !!cfg.consumerSecret,
      syncEnabled: cfg.syncEnabled,
      syncIntervalMinutes: cfg.syncIntervalMinutes,
      priceMultiplier: cfg.priceMultiplier,
      lastSyncAt: cfg.lastSyncAt?.toISOString() ?? null,
      nextSyncAt: cfg.nextSyncAt?.toISOString() ?? null,
      stats,
    })
  })
}

const saveSchema = z.object({
  siteUrl: z.string().trim().min(4, 'آدرس سایت الزامی است').max(200),
  consumerKey: z.string().trim().regex(/^ck_[A-Za-z0-9]{20,}$/, 'Consumer Key باید با ck_ شروع شود'),
  consumerSecret: z.string().trim().regex(/^cs_[A-Za-z0-9]{20,}$/, 'Consumer Secret باید با cs_ شروع شود').optional().nullable(),
  syncEnabled: z.boolean().optional(),
  syncIntervalMinutes: z.number().int().min(0).max(1440).optional(),
  priceMultiplier: z.number().int().min(1).max(100000).optional(),
})

export async function PUT(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'users.manage')
    const body = await parseBody(req, saveSchema)

    const norm = normalizeSiteUrl(body.siteUrl)
    if (!norm.ok) throw new ApiError(400, 'BAD_SITE_URL', norm.error)

    const existing = await readWooConfig()
    const secretProvided = typeof body.consumerSecret === 'string' && body.consumerSecret.trim()
    if (!existing && !secretProvided) {
      throw new ApiError(400, 'SECRET_REQUIRED', 'در اولین ذخیره، Consumer Secret الزامی است')
    }

    await saveWooConfig({
      siteUrl: norm.url,
      consumerKey: body.consumerKey,
      consumerSecret: secretProvided ? body.consumerSecret!.trim() : null,
      syncEnabled: body.syncEnabled,
      syncIntervalMinutes: body.syncIntervalMinutes,
      priceMultiplier: body.priceMultiplier,
    })

    await audit({
      userId: user.id, action: 'integration.woocommerce.save', entityType: 'WooCommerceConfig', entityId: 'woocommerce',
      after: { siteUrl: norm.url, consumerKeyChanged: true, secretChanged: !!secretProvided, syncEnabled: body.syncEnabled, priceMultiplier: body.priceMultiplier },
      ip: clientIp(req),
    })

    const cfg = await readWooConfig()
    return ok({
      configured: true,
      siteUrl: cfg!.siteUrl,
      consumerKey: maskKey(cfg!.consumerKey),
      secretSet: !!cfg!.consumerSecret,
      syncEnabled: cfg!.syncEnabled,
      syncIntervalMinutes: cfg!.syncIntervalMinutes,
      priceMultiplier: cfg!.priceMultiplier,
    })
  })
}

const actionSchema = z.object({
  action: z.enum(['test', 'sync']),
  scope: z.enum(['all', 'products', 'customers', 'orders']).optional(),
})

export async function POST(req: NextRequest) {
  return handler(async () => {
    const user = await requirePerm(req, 'users.manage')
    const body = await parseBody(req, actionSchema)

    if (body.action === 'test') {
      const cfg = await readWooConfig()
      if (!cfg?.consumerSecret) {
        throw new ApiError(400, 'NOT_CONFIGURED', 'ابتدا آدرس سایت و کلیدهای ووکامرس را ذخیره کنید')
      }
      const res = await wooTestConnection({
        siteUrl: cfg.siteUrl, consumerKey: cfg.consumerKey, consumerSecret: cfg.consumerSecret, priceMultiplier: cfg.priceMultiplier,
      })
      await audit({
        userId: user.id, action: 'integration.woocommerce.test', entityType: 'WooCommerceConfig', entityId: 'woocommerce',
        after: { ok: res.ok }, ip: clientIp(req),
      })
      return ok(res)
    }

    // action === 'sync'
    const result = await runWooSync({ scope: body.scope ?? 'all', userId: user.id })
    await audit({
      userId: user.id, action: 'integration.woocommerce.sync', entityType: 'WooCommerceConfig', entityId: 'woocommerce',
      after: { ok: result.ok, scope: body.scope ?? 'all', stats: result.stats, durationMs: result.durationMs },
      ip: clientIp(req),
    })
    return ok(result)
  })
}
