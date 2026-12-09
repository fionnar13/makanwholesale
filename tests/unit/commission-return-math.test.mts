// تست واحد معکوس پورسانت هنگام مرجوعی — computeReturnImpact (خالص، بدون DB)
// قفل قراردادهای فاز پورسانت-مرجوعی:
//  • ارزش مرجوعی هر قلم = round(lineTotalRls / qtyBase × مقدار مرجوعی) — هم‌مبنای سند اعتبار returns/[id]
//  • گروه‌بندی per شریک با کلید partnerId ?? '' — کالای بی‌شریک در گروه ''
//  • مرجوعی کامل فقط وقتی همهٔ اقلام کامل مرجوع شده‌اند
//  • مقدار مرجوعی از مقدار سفارش بیشتر فرض نمی‌شود
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { computeReturnImpact } = await import('../../src/lib/commissions.ts')

const items = [
  { productId: 'A', qtyBase: 10, lineTotalRls: 10_000_000, partnerId: 'P1' },
  { productId: 'B', qtyBase: 4, lineTotalRls: 2_000_000, partnerId: 'P2' },
  { productId: 'C', qtyBase: 5, lineTotalRls: 1_000_000, partnerId: null },
]

test('مرجوعی کامل — همهٔ گروه‌ها با ارزش متناسب و isFullReturn درست', () => {
  const qty = new Map([['A', 10], ['B', 4], ['C', 5]])
  const impact = computeReturnImpact(items, qty)
  assert.equal(impact.isFullReturn, true)
  assert.equal(impact.valueByPartner.get('P1'), 10_000_000)
  assert.equal(impact.valueByPartner.get('P2'), 2_000_000)
  assert.equal(impact.valueByPartner.get(''), 1_000_000, 'کالای بی‌شریک در گروه خالی')
})

test('مرجوعی جزئی — فقط گروه‌های دارای مرجوعی، round هم‌مبنای سند اعتبار', () => {
  // ۳ عدد از ۱۰ → round(10M/10×۳)=۳M؛ گروه P2 بدون مرجوعی نبود
  const impact = computeReturnImpact(items, new Map([['A', 3]]))
  assert.equal(impact.isFullReturn, false)
  assert.equal(impact.valueByPartner.size, 1)
  assert.equal(impact.valueByPartner.get('P1'), 3_000_000)
  assert.equal(impact.valueByPartner.has('P2'), false)
})

test('گرد کردن نامساوی — ۳ از ۷ با خط ۹۹۹،۹۹۹ → round(999999/7×3)=۴۲۸,۵۷۱', () => {
  const it = [{ productId: 'X', qtyBase: 7, lineTotalRls: 999_999, partnerId: 'P9' }]
  const impact = computeReturnImpact(it, new Map([['X', 3]]))
  assert.equal(impact.valueByPartner.get('P9'), Math.round((999_999 / 7) * 3))
})

test('مقدار مرجوعی بیش از سفارش — گارد دفاعی با min محدود می‌شود', () => {
  const impact = computeReturnImpact(items, new Map([['A', 99]]))
  assert.equal(impact.valueByPartner.get('P1'), 10_000_000, 'بیش از مقدار خط سفارش حساب نمی‌شود')
})

test('کالای خارج از سفارش — نادیده گرفته می‌شود', () => {
  const impact = computeReturnImpact(items, new Map([['ZZZ', 5], ['A', 10], ['B', 4], ['C', 5]]))
  assert.equal(impact.isFullReturn, true, 'کالای نامرتبط اثری در تشخیص کامل ندارد')
  assert.equal(impact.valueByPartner.size, 3)
})

test('بدون هیچ مرجوعی — گروه خالی و کامل=false', () => {
  const impact = computeReturnImpact(items, new Map())
  assert.equal(impact.isFullReturn, false)
  assert.equal(impact.valueByPartner.size, 0)
})

test('سفارش بدون قلم — کامل=false (هیچ‌چیز برای معکوس نیست)', () => {
  const impact = computeReturnImpact([], new Map([['A', 1]]))
  assert.equal(impact.isFullReturn, false)
})
