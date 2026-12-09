// تست واحد لایهٔ نمایش گزارش شریک — فاز ۳ بخش D (d4) — بدون دیتابیس (hermetic)
// قفل قراردادهای d4:
//  ۱) سازندهٔ HTML چاپ/PDF — خروجی client-side PDF؛ ساختار RTL، بخش‌های additive شرطی، escape
//  ۲) نگاشت تب→دیتاست CSV + pctOfTotal + sanitizeFileName
//  ۳) قراردادهای سورس UI — nav PARTNER (رفع باگ nav خالی)، resolveInitialView PARTNER،
//     تب «شرکای تجاری» با گیت partners.manage در AdminDataView و بازشدن گیت nav آن برای SALES_MANAGER
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const uiMod = await import(join(ROOT, 'src/lib/partner-report-ui.ts'))
const {
  buildPartnerPrintHtml, pctOfTotal, sanitizeFileName, TAB_DATASETS,
} = uiMod as {
  buildPartnerPrintHtml: (r: unknown, generatedAt?: Date) => string
  pctOfTotal: (part: number, total: number) => number
  sanitizeFileName: (raw: string) => string
  TAB_DATASETS: Record<string, string | null>
}

function src(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

// گزارش نمونه — تمام بخش‌ها (شکل JSON مسیرهای d3 با reasons/pl/expiry=1)
function fullReport() {
  return {
    partner: { id: 'PRT-1', businessName: 'شرکت بازرگانی <نمونه>' },
    range: { from: '2026-12-01T00:00:00.000Z', to: '2026-12-03T00:00:00.000Z' },
    inventory: [
      { productId: 'P1', name: 'روغن <فوق>', sku: 'OIL-1', baseUnitName: 'کارتن', physicalBase: 100, reservedBase: 20, availableBase: 80 },
      { productId: 'P2', name: 'برنج', sku: 'RICE-1', baseUnitName: 'کیسه', physicalBase: 0, reservedBase: 0, availableBase: 0 },
    ],
    sales: {
      totalRls: 1_000_000,
      totalQtyBase: 10,
      byProduct: [{ productId: 'P1', name: 'روغن', sku: 'OIL-1', qtyBase: 10, revenueRls: 1_000_000 }],
    },
    returns: {
      totalQtyBase: 3,
      count: 2,
      byProduct: [
        {
          productId: 'P1', name: 'روغن', sku: 'OIL-1', qtyBase: 3, count: 2,
          reasons: [{ reason: 'خرابی', qtyBase: 2, count: 1 }, { reason: 'نامشخص', qtyBase: 1, count: 1 }],
        },
      ],
      dispositions: [
        { disposition: 'RESTOCK', qtyBase: 2, count: 1 },
        { disposition: 'SCRAP', qtyBase: 1, count: 1 },
      ],
      byReason: [{ reason: 'خرابی', qtyBase: 2, count: 1 }, { reason: 'نامشخص', qtyBase: 1, count: 1 }],
    },
    pl: {
      revenueRls: 1_000_000,
      cogsRls: 600_000,
      returnsValueRls: 300_000,
      returnsCogsRls: 150_000,
      grossEstimatedRls: 250_000,
      byProduct: [{
        productId: 'P1', name: 'روغن', sku: 'OIL-1', baseUnitName: 'کارتن',
        revenueRls: 1_000_000, cogsRls: 600_000, returnsValueRls: 300_000,
        returnsCogsRls: 150_000, grossEstimatedRls: 250_000,
      }],
      cogsUnavailableQtyBase: 5,
    },
    expiry: {
      horizonDays: 30,
      near: [{ id: 'L1', lotNo: 'LOT-A', productId: 'P1', name: 'روغن', sku: 'OIL-1', baseUnitName: 'کارتن', warehouse: 'انبار مرکزی', remainingBase: 10, expiresAt: '2026-12-20T00:00:00.000Z', costRls: 5_000, state: 'NEAR_EXPIRY' }],
      expired: [{ id: 'L2', lotNo: 'LOT-B', productId: 'P1', name: 'روغن', sku: 'OIL-1', baseUnitName: 'کارتن', warehouse: 'انبار مرکزی', remainingBase: 4, expiresAt: '2026-11-01T00:00:00.000Z', costRls: null, state: 'EXPIRED' }],
    },
  }
}

// ─── ۱) سازندهٔ HTML چاپ/PDF ───

test('print: سند مستقل RTL با نام شریک و بازه و زمان تولید', () => {
  const html = buildPartnerPrintHtml(fullReport(), new Date('2026-12-03T10:00:00Z'))
  assert.ok(html.startsWith('<!DOCTYPE html>'), 'سند کامل HTML')
  assert.ok(html.includes('dir="rtl"'), 'راست‌به‌چپ')
  assert.ok(html.includes('&lt;نمونه&gt;'), 'نام شریک escape شده')
  assert.ok(html.includes('گزارش شریک تجاری'), 'عنوان سند')
  assert.ok(html.includes('زمان تولید'), 'متادیتای تولید')
})

test('print: escape نام کالای حاوی کاراکتر HTML', () => {
  const html = buildPartnerPrintHtml(fullReport(), new Date())
  assert.ok(!html.includes('<فوق>'), 'برچسب خام نباید داخل جدول بیاید')
  assert.ok(html.includes('&lt;فوق&gt;'), 'escape شده')
})

test('print: همهٔ بخش‌ها با گزارش کامل حاضرند', () => {
  const html = buildPartnerPrintHtml(fullReport(), new Date())
  for (const title of ['موجودی', 'فروش بازه', 'عودت بازه', 'توزیع دلایل عودت', 'وضعیت کنترل کیفیت', 'سود-زیان تخمینی', 'انقضا']) {
    assert.ok(html.includes(title), `بخش «${title}»`)
  }
  assert.ok(html.includes('ورود مجدد به انبار'), 'برچسب فارسی RESTOCK از DISPOSITION_LABELS')
  assert.ok(html.includes('تومان'), 'مبالغ به تومان')
})

test('print: بخش‌های additive فقط وقتی در گزارش‌اند (بدون pl/profitLoss/expiry)', () => {
  const r = fullReport() as Record<string, unknown>
  delete r.pl
  delete r.profitLoss
  delete r.expiry
  const html = buildPartnerPrintHtml(r, new Date())
  assert.ok(!html.includes('سود-زیان تخمینی'), 'بدون سود-زیان')
  assert.ok(!html.includes('<h2>انقضا</h2>'), 'بدون انقضا')
  assert.ok(html.includes('<h2>موجودی'), 'موجودی هست')
})

test('print: alias profitLoss (بدون pl) هم بخش سود-زیان را می‌سازد', () => {
  const r = fullReport() as Record<string, unknown>
  // قرارداد d3: پاسخ مسیرها هنگام pl=1 هر دو کلید pl و profitLoss را دارد — فقط alias هم کافی است
  r.profitLoss = r.pl
  delete r.pl
  const html = buildPartnerPrintHtml(r, new Date())
  assert.ok(html.includes('سود-زیان تخمینی'), 'alias profitLoss خوانده شد')
})

test('print: هشدار cogsUnavailableQtyBase در یادداشت سود تخمینی', () => {
  const html = buildPartnerPrintHtml(fullReport(), new Date())
  assert.ok(html.includes('بهای ثبت‌شده ندارد'), 'شفافیت سود تخمینی')
})

// ─── ۲) هلپرهای خالص ───

test('TAB_DATASETS: نگاشت تب به dataset — خلاصه بدون جدول CSV', () => {
  assert.equal(TAB_DATASETS.summary, null)
  assert.equal(TAB_DATASETS.inventory, 'inventory')
  assert.equal(TAB_DATASETS.sales, 'sales')
  assert.equal(TAB_DATASETS.returns, 'returns')
  assert.equal(TAB_DATASETS.pl, 'pl')
  assert.equal(TAB_DATASETS.expiry, 'expiry')
})

test('pctOfTotal: گرد به ۰..۱۰۰ و محافظت از مخرج صفر', () => {
  assert.equal(pctOfTotal(50, 100), 50)
  assert.equal(pctOfTotal(1, 3), 33)
  assert.equal(pctOfTotal(2, 3), 67)
  assert.equal(pctOfTotal(120, 100), 100, 'سقف ۱۰۰')
  assert.equal(pctOfTotal(10, 0), 0, 'مخرج صفر')
  assert.equal(pctOfTotal(10, -5), 0, 'مخرج منفی')
})

test('sanitizeFileName: کاراکترهای ممنوع و فاصله‌ها و طول', () => {
  assert.equal(sanitizeFileName('شرکت الف/ب:C*?"<>|'), 'شرکت-الف-ب-C')
  assert.equal(sanitizeFileName('  الف   ب  '), 'الف-ب')
  assert.equal(sanitizeFileName('///'), 'partner-report', 'fallback نام خالی')
  assert.ok(sanitizeFileName('x'.repeat(200)).length <= 60, 'سقف طول ۶۰')
})

// ─── ۳) قراردادهای سورس UI (الگوی تست partner-scope) ───

test('سورس App.tsx: آیتم nav شریک با roles:[PARTNER] + ViewKey partner + شاخهٔ resolveInitialView', () => {
  const app = src('src/components/app/App.tsx')
  assert.ok(app.includes("'partner'"), 'ViewKey partner')
  assert.match(app, /\{ key: 'partner', label: 'پنل شریک تجاری', icon: Handshake, roles: \['PARTNER'\]/, 'nav PARTNER — رفع باگ nav خالی')
  assert.match(app, /roles\.includes\('PARTNER'\) && !u\.permissions\.includes\('dashboard\.view'\)\) return 'partner'/, 'resolveInitialView شریک')
  assert.match(app, /case 'partner': return <PartnerDashboard/, 'renderView شریک')
})

test('سورس App.tsx: گیت nav پنل مدیریت داده‌ها برای SALES_MANAGER باز شده (partners.manage)', () => {
  const app = src('src/components/app/App.tsx')
  // فاز پورسانت — FINANCE_MANAGER/ACCOUNTANT هم اضافه شدند (تب هزینه‌ها با مجوز خودشان گیت می‌خورد؛ docs/COMMISSION_DESIGN.md بخش ۵)
  assert.match(app, /\{ key: 'admin-data', label: 'پنل مدیریت داده‌ها', icon: Database, roles: \['ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT'\]/, 'nav admin-data — مدیر فروش/مالی/حسابدار هم')
  assert.ok(!app.match(/\{ key: 'admin-data'[^}]*users\.manage/), 'گیت قدیمی users.manage برداشته شده')
})

test('سورس AdminDataView: تب شرکای تجاری با گیت partners.manage و تب‌های دیگر با users.manage', () => {
  const admin = src('src/components/app/AdminDataView.tsx')
  assert.ok(admin.includes('شرکای تجاری'), 'عنوان تب')
  assert.match(admin, /canPartners = user\.permissions\.includes\('partners\.manage'\)/, 'گیت تب شرکا')
  assert.match(admin, /canUsers = user\.permissions\.includes\('users\.manage'\)/, 'گیت تب‌های پایه')
  assert.match(admin, /canUsers \? '\/api\/admin\/overview' : null/, 'overview فقط برای دارندهٔ users.manage')
  assert.match(admin, /<PartnersTab user=\{user\} \/>/, 'تب شرکا رندر می‌شود')
})

test('سورس PartnerDashboard/PartnerReportView: دو مسیر d3 و کلیدهای قرارداد', () => {
  const dash = src('src/components/app/PartnerDashboard.tsx')
  assert.ok(dash.includes('/api/partners/me/reports'), 'مسیر گزارش خود شریک')
  const view = src('src/components/app/PartnerReportView.tsx')
  assert.ok(view.includes('/api/partners/${partnerId}/reports'), 'مسیر گزارش شریک دیگر')
  assert.ok(view.includes('شرکای تجاری'), 'تب شرکا در همین فایل')
  const panel = src('src/components/app/PartnerReportPanel.tsx')
  for (const key of ['reasons', 'pl', 'expiry', 'horizon', 'format=csv', 'format=xlsx']) {
    assert.ok(panel.includes(key), `پارامتر d3 «${key}» در پنل`)
  }
})
