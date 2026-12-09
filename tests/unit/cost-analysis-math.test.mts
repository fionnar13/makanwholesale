// تست واحد آمار بهای تمام‌شده — بدون دیتابیس (فاز پورسانت، بخش ۴ پرامپت کارفرما)
import { test } from 'node:test'
import assert from 'node:assert/strict'

const ca = await import('../../src/lib/cost-analysis.ts')

const mk = (lotNo: string, costRls: number | null, initial: number, remaining: number, day: number) => ({
  lotNo, costRls, initialQtyBase: initial, remainingQtyBase: remaining,
  createdAt: new Date(Date.UTC(2026, 11, day)),
})

test('computeCostStats — میانگین موزون با initialQtyBase', () => {
  const stats = ca.computeCostStats([
    mk('L1', 100_000, 100, 40, 1),
    mk('L2', 120_000, 100, 60, 2),
  ])
  // وزن‌ها بر initial: (100000×100 + 120000×100)/200 = 110000
  assert.equal(stats.averageCostRls, 110_000)
  assert.equal(stats.lastCostRls, 120_000) // لات جدیدتر
  assert.equal(stats.minCostRls, 100_000)
  assert.equal(stats.maxCostRls, 120_000)
  assert.equal(stats.costedLots, 2)
})

test('computeCostStats — لات بدون cost نادیده گرفته می‌شود اما در lotCount می‌آید', () => {
  const stats = ca.computeCostStats([
    mk('L0', null, 50, 50, 1),
    mk('L1', 200_000, 10, 5, 2),
  ])
  assert.equal(stats.lotCount, 2)
  assert.equal(stats.costedLots, 1)
  assert.equal(stats.averageCostRls, 200_000)
})

test('computeCostStats — بدون هیچ لات هزینه‌دار همه null (بدون حدس)', () => {
  const stats = ca.computeCostStats([mk('L0', null, 10, 10, 1)])
  assert.equal(stats.averageCostRls, null)
  assert.equal(stats.lastCostRls, null)
  assert.equal(stats.lots.length, 0)
})

test('marginAndSuggestion — حاشیهٔ فعلی و قیمت پیشنهادی با هدف ۲۵٪', () => {
  const got = ca.marginAndSuggestion(150_000, 200_000, 25)
  assert.equal(got.currentMarginPct, 25) // (200-150)/200 = 25%
  assert.equal(got.suggestedPriceRls, 200_000) // 150000/(1-0.25)
  assert.deepEqual(got.marginAnalysis, { low: 20, target: 25, high: 30 })
})

test('marginAndSuggestion — بدون هزینه یا بدون قیمت → null (بدون حدس)', () => {
  assert.equal(ca.marginAndSuggestion(null, 200_000, 25).currentMarginPct, null)
  assert.equal(ca.marginAndSuggestion(null, 200_000, 25).suggestedPriceRls, null)
  assert.equal(ca.marginAndSuggestion(150_000, null, 25).currentMarginPct, null)
  assert.equal(ca.marginAndSuggestion(150_000, 200_000, 25).suggestedPriceRls, 200_000)
})
