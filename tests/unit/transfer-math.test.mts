// تست واحد ریاضی انتقال بین انبارها — فاز ۳ بخش C — بدون دیتابیس (hermetic)
// قفل قراردادهای تأییدشدهٔ فاز ۰ بخش C:
//  ۱) تابع خالص splitFefo — تقسیم FEFO مطابق issueStockFEFO (انقضای نزدیک‌تر اول،
//     لات بی‌انقضا در انتها، هم‌انقضا قدیمی‌ترِ createdAt اول)
//  ۲) تصمیم تأییدشدهٔ کارفرما: لات منقضی (expiresAt < now) کاندید انتقال نیست —
//     مبنای خطای EXPIRED_LOT در transferStock (بخش C-c2)
//  ۳) قرارداد schema — دو مدل StockTransfer/StockTransferItem + Warehouse.isActive (additive)
//  ۴) قرارداد migration — فقط ADD COLUMN/CREATE TABLE/CREATE INDEX/FK؛ بدون DROP
//  ۵) قرارداد seed — مجوز inventory.transfer فقط به WAREHOUSE_MANAGER (ADMIN خودکار) + انبار WH-BRANCH
//  ۶) قرارداد برچسب‌ها — TRANSFER_OUT/TRANSFER_IN در MOVEMENT_LABELS فارسی آماده‌اند
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// ورود ماژول موتور موجودی — در سطح ماژول به دیتابیس وصل نمی‌شود (فقط تعریف تابع)
const invMod = await import(join(ROOT, 'src/lib/inventory.ts'))
const { splitFefo } = invMod as {
  splitFefo: (lots: Array<{ id: string; lotNo: string; remainingQtyBase: number; expiresAt: Date | null; createdAt: Date }>, qtyBase: number, now: Date) => {
    allocations: Array<{ lot: { id: string; lotNo: string }; takeQtyBase: number }>
    shortfallBase: number
    expiredRemainingBase: number
  }
}

const fmtMod = await import(join(ROOT, 'src/lib/format.ts'))
const { MOVEMENT_LABELS } = fmtMod as { MOVEMENT_LABELS: Record<string, string> }

const NOW = new Date('2026-12-01T10:00:00Z')
const D = (iso: string) => new Date(iso)
const C = (iso: string) => D(iso) // createdAt

function mkLot(id: string, lotNo: string, remainingQtyBase: number, expiresAt: Date | null, createdAt: string) {
  return { id, lotNo, remainingQtyBase, expiresAt, createdAt: C(createdAt) }
}

function readSrc(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

// ─── ۱) تابع خالص splitFefo ───

test('splitFefo — تک‌لات با موجودی کافی: کل مقدار از همان لات برداشته می‌شود', () => {
  const lots = [mkLot('L1', 'LOT-A', 100, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = splitFefo(lots, 40, NOW)
  assert.equal(r.allocations.length, 1)
  assert.equal(r.allocations[0].lot.id, 'L1')
  assert.equal(r.allocations[0].takeQtyBase, 40)
  assert.equal(r.shortfallBase, 0)
  assert.equal(r.expiredRemainingBase, 0)
})

test('splitFefo — تقسیم روی دو لات: انقضای نزدیک‌تر اول (FEFO)', () => {
  const lots = [
    mkLot('L-far', 'LOT-FAR', 50, D('2027-06-01'), '2026-11-01T00:00:00Z'),
    mkLot('L-near', 'LOT-NEAR', 30, D('2027-01-01'), '2026-11-02T00:00:00Z'),
  ]
  const r = splitFefo(lots, 60, NOW)
  assert.equal(r.allocations.length, 2)
  assert.equal(r.allocations[0].lot.id, 'L-near') // انقضا نزدیک‌تر همهٔ ۳۰ واحدش می‌رود
  assert.equal(r.allocations[0].takeQtyBase, 30)
  assert.equal(r.allocations[1].lot.id, 'L-far') // باقی ۳۰ واحد از لات دور
  assert.equal(r.allocations[1].takeQtyBase, 30)
  assert.equal(r.shortfallBase, 0)
})

test('splitFefo — لات بی‌انقضا در انتها (NULLS LAST — هم‌تراز issueStockFEFO)', () => {
  const lots = [
    mkLot('L-null', 'LOT-NULL', 99, null, '2026-10-01T00:00:00Z'),
    mkLot('L-exp', 'LOT-EXP', 10, D('2027-02-01'), '2026-10-02T00:00:00Z'),
  ]
  const r = splitFefo(lots, 15, NOW)
  assert.equal(r.allocations[0].lot.id, 'L-exp')
  assert.equal(r.allocations[0].takeQtyBase, 10)
  assert.equal(r.allocations[1].lot.id, 'L-null')
  assert.equal(r.allocations[1].takeQtyBase, 5)
})

test('splitFefo — هم‌انقضا: createdAt قدیمی‌تر اول', () => {
  const lots = [
    mkLot('L-new', 'LOT-NEW', 20, D('2027-03-01'), '2026-11-20T00:00:00Z'),
    mkLot('L-old', 'LOT-OLD', 20, D('2027-03-01'), '2026-11-01T00:00:00Z'),
  ]
  const r = splitFefo(lots, 25, NOW)
  assert.equal(r.allocations[0].lot.id, 'L-old')
  assert.equal(r.allocations[0].takeQtyBase, 20)
  assert.equal(r.allocations[1].lot.id, 'L-new')
  assert.equal(r.allocations[1].takeQtyBase, 5)
})

test('splitFefo — کمبود: shortfallBase گزارش می‌شود و کمتر از درخواست برداشته می‌شود', () => {
  const lots = [mkLot('L1', 'LOT-A', 12, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = splitFefo(lots, 30, NOW)
  assert.equal(r.allocations[0].takeQtyBase, 12)
  assert.equal(r.shortfallBase, 18)
})

test('splitFefo — لات منقضی کاندید نیست و expiredRemainingBase جمع می‌شود (مبنای EXPIRED_LOT)', () => {
  const lots = [
    mkLot('L-exp1', 'LOT-EX1', 15, D('2026-11-20'), '2026-10-01T00:00:00Z'), // منقضی
    mkLot('L-exp2', 'LOT-EX2', 5, D('2026-11-25'), '2026-10-02T00:00:00Z'), // منقضی
    mkLot('L-ok', 'LOT-OK', 8, D('2027-01-01'), '2026-10-03T00:00:00Z'),
  ]
  const r = splitFefo(lots, 10, NOW)
  // فقط لات سالم کاندید است — ۸ واحد از آن برمی‌دارد
  assert.equal(r.allocations.length, 1)
  assert.equal(r.allocations[0].lot.id, 'L-ok')
  assert.equal(r.allocations[0].takeQtyBase, 8)
  assert.equal(r.shortfallBase, 2)
  assert.equal(r.expiredRemainingBase, 20) // 15+5 — کمبود را پوشش می‌دهد → caller باید EXPIRED_LOT بدهد
})

test('splitFefo — کمبود واقعی (بدون لات منقضی): مبنای INSUFFICIENT_STOCK', () => {
  const lots = [mkLot('L1', 'LOT-A', 5, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = splitFefo(lots, 10, NOW)
  assert.equal(r.shortfallBase, 5)
  assert.equal(r.expiredRemainingBase, 0) // هیچ لات منقضی‌ای نیست → کمبود واقعی است
})

test('splitFefo — مقدار صفر: بدون برداشت و بدون کمبود (گارد qty≥1 در لایهٔ API است)', () => {
  const lots = [mkLot('L1', 'LOT-A', 10, D('2027-01-01'), '2026-11-01T00:00:00Z')]
  const r = splitFefo(lots, 0, NOW)
  assert.deepEqual(r.allocations, [])
  assert.equal(r.shortfallBase, 0)
})

test('splitFefo — لات با موجودی صفر نادیده گرفته می‌شود', () => {
  const lots = [
    mkLot('L-empty', 'LOT-EMPTY', 0, D('2026-12-15'), '2026-11-01T00:00:00Z'),
    mkLot('L-real', 'LOT-REAL', 7, D('2027-01-01'), '2026-11-02T00:00:00Z'),
  ]
  const r = splitFefo(lots, 7, NOW)
  assert.equal(r.allocations.length, 1)
  assert.equal(r.allocations[0].lot.id, 'L-real')
})

// ─── ۲) قفل قراردادهای سورس (الگوی partner-scope.test.mts) ───

test('قرارداد برچسب‌ها — TRANSFER_OUT/TRANSFER_IN فارسی در MOVEMENT_LABELS آماده است', () => {
  assert.equal(MOVEMENT_LABELS['TRANSFER_OUT'], 'انتقال خروجی')
  assert.equal(MOVEMENT_LABELS['TRANSFER_IN'], 'انتقال ورودی')
})

test('قرارداد schema — دو مدل جدید + Warehouse.isActive فقط به‌صورت additive', () => {
  const schema = readSrc('prisma/schema.prisma')
  assert.match(schema, /model StockTransfer \{/)
  assert.match(schema, /model StockTransferItem \{/)
  assert.match(schema, /code\s+String\s+@unique \/\/ TRF/)
  assert.match(schema, /status\s+String\s+@default\("POSTED"\)/)
  assert.match(schema, /createdById\s+String\?/)
  // isActive روی Warehouse با default true — انبارهای موجود فعال می‌مانند
  assert.match(schema, /isActive\s+Boolean\s+@default\(true\)[^\n]*فاز ۳ بخش C/)
  // روابط معکوس additive
  assert.match(schema, /transfersOut StockTransfer\[\] @relation\("TransfersOut"\)/)
  assert.match(schema, /transfersIn\s+StockTransfer\[\] @relation\("TransfersIn"\)/)
  assert.match(schema, /transferItems StockTransferItem\[\]/)
  // onDelete قلم‌ها — حذف انتقال اقلام را حذف می‌کند
  assert.match(schema, /transfer StockTransfer @relation\(fields: \[transferId\], references: \[id\], onDelete: Cascade\)/)
})

test('قرارداد migration — فقط ADD COLUMN / CREATE TABLE / CREATE INDEX / FK؛ بدون DROP', () => {
  const sql = readSrc('prisma/migrations/20261201090000_phase3_warehouse_transfer/migration.sql')
  assert.match(sql, /ALTER TABLE "Warehouse" ADD COLUMN\s+"isActive" BOOLEAN NOT NULL DEFAULT true/)
  assert.match(sql, /CREATE TABLE "StockTransfer"/)
  assert.match(sql, /CREATE TABLE "StockTransferItem"/)
  assert.match(sql, /CREATE UNIQUE INDEX "StockTransfer_code_key"/)
  assert.match(sql, /FOREIGN KEY \("createdById"\) REFERENCES "User"\("id"\) ON DELETE SET NULL/)
  assert.match(sql, /FOREIGN KEY \("transferId"\) REFERENCES "StockTransfer"\("id"\) ON DELETE CASCADE/)
  // قاعدهٔ additive: هیچ حذف یا تغییر ستونی مجاز نیست
  assert.doesNotMatch(sql, /DROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)/i)
  assert.doesNotMatch(sql, /ALTER COLUMN/i)
})

test('قرارداد seed — مجوز inventory.transfer فقط برای WAREHOUSE_MANAGER + انبار WH-BRANCH', () => {
  const seed = readSrc('scripts/seed.ts')
  assert.match(seed, /\['inventory.transfer', 'انتقال موجودی بین انبارها'\]/)
  // در نقش WAREHOUSE_MANAGER هست…
  const wmLine = seed.split('\n').find(l => l.includes('WAREHOUSE_MANAGER:'))
  assert.ok(wmLine && wmLine.includes("'inventory.transfer'"), 'WAREHOUSE_MANAGER باید inventory.transfer داشته باشد')
  // …و در هیچ نقش دیگری نیست (بجز ADMIN خودکار از PERMISSIONS)
  const roleLines = seed.split('\n').filter(l => /^\s+[A-Z_]+: \[/.test(l) && !l.includes('WAREHOUSE_MANAGER') && !l.includes('ADMIN:'))
  for (const l of roleLines) {
    assert.ok(!l.includes("'inventory.transfer'"), `نقش غیرمجاز inventory.transfer را گرفته: ${l.slice(0, 40)}`)
  }
  // انبار شعبه — idempotent و هرگز پیش‌فرض
  assert.match(seed, /code: 'WH-BRANCH'/)
  const branchLine = seed.split('\n').find(l => l.includes("code: 'WH-BRANCH'") && l.includes('create:'))
  assert.ok(branchLine && branchLine.includes('isDefault: false'))
})

// ─── ۳) c2 — مرز انقضا و پوشش جزئی (additive) ───

test('splitFefo — مرز انقضا: expiresAt دقیقاً برابر now کاندید انتقال است (>= now)', () => {
  const lots = [mkLot('L-edge', 'LOT-EDGE', 10, D('2026-12-01T10:00:00Z'), '2026-11-01T00:00:00Z')] // == NOW
  const r = splitFefo(lots, 10, NOW)
  assert.equal(r.allocations.length, 1)
  assert.equal(r.allocations[0].takeQtyBase, 10)
  assert.equal(r.shortfallBase, 0)
  assert.equal(r.expiredRemainingBase, 0, 'در مرز، لات منقضی محسوب نمی‌شود')
})

test('splitFefo — پوشش جزئی: لات منقضی کمتر از کمبود است → مبنای INSUFFICIENT_STOCK نه EXPIRED_LOT', () => {
  const lots = [
    mkLot('L-exp', 'LOT-EXP', 3, D('2026-11-20'), '2026-10-01T00:00:00Z'), // منقضی — فقط ۳ واحد
    mkLot('L-ok', 'LOT-OK', 5, D('2027-01-01'), '2026-10-02T00:00:00Z'),
  ]
  const r = splitFefo(lots, 10, NOW)
  assert.equal(r.shortfallBase, 5)
  assert.equal(r.expiredRemainingBase, 3, '۳ < ۵ — caller باید INSUFFICIENT_STOCK بدهد، نه EXPIRED_LOT')
})

// ─── ۴) قفل قرارداد c2 — transferStock و APIها ───

test('قرارداد c2 — transferStock با قفل FOR UPDATE + کدهای خطای تأییدشده', () => {
  const inv = readSrc('src/lib/inventory.ts')
  assert.match(inv, /export async function transferStock\(/)
  // هم‌زمانی — قفل ردیف Balance مبدأ قبل از خواندن لات‌ها (پاسخ تأییدشدهٔ کارفرما)
  assert.match(inv, /FOR UPDATE/)
  // کدهای خطا — قرارداد API
  assert.match(inv, /'SAME_WAREHOUSE'/)
  assert.match(inv, /'WAREHOUSE_INACTIVE'/)
  assert.match(inv, /'EXPIRED_LOT'/)
  assert.match(inv, /'INSUFFICIENT_STOCK'/)
  // سند با nextNumber TRF و فقط POSTED
  assert.match(inv, /nextNumber\(tx, 'TRF'\)/)
  assert.match(inv, /status: 'POSTED'/)
  // دو ردیف Ledger با refId مشترک
  assert.match(inv, /movement: 'TRANSFER_OUT'/)
  assert.match(inv, /movement: 'TRANSFER_IN'/)
  assert.match(inv, /refType: 'TRANSFER', refId: transfer\.id/)
})

test('قرارداد c2 — API انتقال با مجوزهای تأییدشده + فیلتر additive انبار', () => {
  const route = readSrc('src/app/api/stock-transfers/route.ts')
  assert.match(route, /requirePerm\(req, 'inventory\.transfer'\)/, 'POST باید inventory.transfer بخواهد')
  assert.match(route, /requireScopedPerm\(req, 'inventory\.view', 'inventory\.view\.own'\)/, 'GET باید scoped-view باشد')
  assert.match(route, /fromWarehouseId === args\.|fromWarehouseId: z\.string\(\)/)
  assert.match(route, /items: z\.array/)
  const invRoute = readSrc('src/app/api/inventory/route.ts')
  assert.match(invRoute, /url\.searchParams\.get\('warehouseId'\)/)
  // سه حالت همه فیلتر انبار دارند (تعداد سه occurrence)
  const occurrences = invRoute.split('\n').filter(l => l.includes("...(warehouseId ? { warehouseId } : {})")).length
  assert.equal(occurrences, 3, 'فیلتر warehouseId باید در هر سه حالت balances/lots/ledger باشد')
  const receive = readSrc('src/app/api/inventory/receive/route.ts')
  assert.match(receive, /WAREHOUSE_INACTIVE/, 'گارد انبار غیرفعال در receive')
})
