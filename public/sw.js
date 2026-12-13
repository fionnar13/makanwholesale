/*
 * Service Worker — بنکداری هوشمند (PWA)
 * رویکرد دستی (بدون next-pwa) برای سازگاری کامل با Next.js 16 / Turbopack / App Router:
 *   - فایل‌های استاتیک اثر انگشت‌دار (_next/static) و آیکن‌ها: Cache-First
 *   - ناوبری صفحات: Network-First با جایگزین کش (به‌روزرسانی‌ها فوراً می‌رسند)
 *   - APIها، درخواست‌های RSC و هر چیز پویا: هرگز کش نمی‌شوند
 * نسخه‌بندی: با هر تغییر، VERSION را بالا ببرید تا کش‌های قدیمی پاک شوند.
 */
const VERSION = 'v1'
const STATIC_CACHE = `bh-static-${VERSION}`
const PAGE_CACHE = `bh-pages-${VERSION}`

// پیش‌بارگذاری حداقلی — فقط دارایی‌های ثابت پایدار
const PRECACHE = [
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/logo.svg',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter(k => k.startsWith('bh-') && ![STATIC_CACHE, PAGE_CACHE].includes(k)).map(k => caches.delete(k))
      )
      await self.clients.claim()
    })()
  )
})

const isStaticAsset = url =>
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
  url.pathname.startsWith('/fonts/') ||
  url.pathname.startsWith('/images/') ||
  url.pathname === '/logo.svg' ||
  url.pathname === '/manifest.json'

// درخواست‌های پویا که نباید کش شوند — API و RSC/Flight مسیر اپ روتر
const isDynamic = url =>
  url.pathname.startsWith('/api/') ||
  url.searchParams.has('_rsc') ||
  url.pathname.startsWith('/_next/data')

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (isDynamic(url)) return

  // ۱) دارایی‌های استاتیک — Cache-First
  if (isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req)
        if (cached) return cached
        try {
          const res = await fetch(req)
          if (res.ok) {
            const cache = await caches.open(STATIC_CACHE)
            cache.put(req, res.clone())
          }
          return res
        } catch {
          const fallback = await caches.match(req, { ignoreSearch: true })
          if (fallback) return fallback
          return new Response('', { status: 504, statusText: 'Offline' })
        }
      })()
    )
    return
  }

  // ۲) ناوبری صفحات — Network-First با پشتیبان کش
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req)
          if (res.ok) {
            const cache = await caches.open(PAGE_CACHE)
            cache.put(req, res.clone())
          }
          return res
        } catch {
          const cached = await caches.match(req, { ignoreSearch: true })
          if (cached) return cached
          // آخرین صفحهٔ کش‌شده به‌عنوان جایگزین نهایی
          try {
            const cache = await caches.open(PAGE_CACHE)
            const keys = await cache.keys()
            if (keys.length) {
              const anyPage = await cache.match(keys[keys.length - 1])
              if (anyPage) return anyPage
            }
          } catch {
            /* بی‌اهمیت */
          }
          return new Response(
            '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>آفلاین</title><body style="font-family:system-ui;text-align:center;padding-top:40vh;background:#f6f4fc;color:#26305a"><h1>اتصال برقرار نیست</h1><p>برای استفادهٔ آفلاین، پس از اتصال دوباره صفحه را باز کنید.</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          )
        }
      })()
    )
  }
})
