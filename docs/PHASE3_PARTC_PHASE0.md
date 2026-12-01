# فاز ۳ بخش C — چند انبار | سند تحلیل و طراحی (فاز ۰)

> مخزن: fionnar13/makanwholesale | شاخهٔ مرجع: `main` در کامیت `dfd7174` (merge PR شمارهٔ ۱۲، تاریخ `git log`: 2026-12-01)
> روش: همهٔ ادعاها مستقیماً روی کدِ `dfd7174` راستی‌آزمایی شده‌اند (درس تحلیل‌گر — گزارش قبلی ملاک نبوده).
> این سند فقط تحلیل و طراحی است؛ هیچ خط کدی پیش از تأیید کارفرما نوشته نمی‌شود.
> قواعد الزام‌آور: باندل بلافاصله پس از هر کامیت (نام+حجم+hash) / تطبیق manifest vs import پیش از باندل / دستور اتمیک / تاریخ فقط از git log / migration صرفاً additive / partnerId nullable در MVP.
>
> **وضعیت: تأییدشده توسط کارفرما (2026-12-01) — هر پنج نقطهٔ تصمیم بخش ۸ پاسخ داده شد + یک تصمیم ششم (EXPIRED_LOT).** اجرای بخش C مطابق بخش ۹ آغاز شد.

---

## ۱. تحلیل وضعیت فعلی (کد واقعی در `dfd7174`)

### ۱.۱ مدل‌های موجود (`prisma/schema.prisma` — ۴۷ مدل)

| مدل | وضعیت | شاهد (سطر) |
| --- | --- | --- |
| `Warehouse` | **موجود** — `code @unique` + `name` + `isDefault` | 306-313 |
| `InventoryLot` | **موجود** — لات بچ per-warehouse با انقضا/بهای تمام‌شده | 315-338 |
| `InventoryBalance` | **موجود** — `@@unique([productId, warehouseId])` + فیزیکی/رزرو | 341-351 |
| `InventoryLedger` | **موجود** — ۹ نوع حرکت از جمله `TRANSFER_OUT` و `TRANSFER_IN` | 353-372 (سطر 358) |
| `StockTransfer` | **وجود ندارد** — نه در schema، نه در هیچ route/lib/UI (grep کل `src/` خالی) | — |

### ۱.۲ پرسش‌های کارفرما — پاسخ مستند

| پرسش | پاسخ | شاهد |
| --- | --- | --- |
| آیا `StockTransfer` وجود دارد؟ | **خیر** | فهرست کامل ۴۷ مدل schema؛ grep «stock.?transfer» در کل `src/` بدون نتیجه |
| آیا انتقال بین انبارها در API هست؟ | **خیر** | هر ۷۶ فایل route فهرست شد؛ مسیر `stock-transfers` وجود ندارد؛ در `src/lib/inventory.ts` (۲۴۵ سطر) تابع انتقال نیست — فقط receive/adjust/reserve/release/issueFEFO |
| آیا Partner به انبار خاصی محدود است؟ | **خیر — طبق تصمیم قبلی، کد هم همین را می‌گوید** | `partner-scope.ts` سطر ۴: «شریک به همهٔ انبارها سرریز می‌شود — بدون اتصالی Partner به انبار»؛ `partnerProductFilter` فقط روی محصول فیلتر می‌کند نه انبار |
| آیا UI برای انتخاب انبار هست؟ | **بله، در سه نقطه + یک نقطه مدیریتی** | ① دیالوگ «ورود کالا» — Select انبار (`InventoryView.tsx:198-202`) ② دیالوگ «تعدیل» (`InventoryView.tsx:263-267`) ③ ستون «انبار» در تب موجودی و لات‌ها (`InventoryView.tsx:73,109`) ④ تب «انبارها» در پنل مدیریت داده‌ها با ایجاد/ویرایش/حذف/تغییر پیش‌فرض (`AdminDataView.tsx:404-531`) |

### ۱.۳ کشف معماری مهم — سفارش‌ها فقط از انبار پیش‌فرض رزرو می‌کنند

- `src/lib/orders.ts:36-40` → `getDefaultWarehouseId`: هر سفارشِ جدید و هر خروج فیزیکی، انبارِ `isDefault: true` را می‌گیرد (سطرهای 127-128 برای ایجاد سفارش، 255-256 برای تغییر وضعیت/تحویل).
- در `OrderCreateDialog` و `CatalogView` هیچ انتخاب انباری نیست (grep بدون نتیجه).
- `availableForProducts` در `orders.ts:393` تعریف شده اما **هیچ جا صدا زده نمی‌شود** — نمایش «قابل فروش» در کاتالوگ هنوز وصل نشده است.
- **نتیجه برای بخش C — تصمیم تأییدشدهٔ کارفرما:** در MVP سفارش‌ها فقط از انبار پیش‌فرض رزرو می‌کنند؛ بنابراین انتقال بین انبارها در این فاز **فقط دفتر انبارداری چندانباره را درست می‌کند** (ثبت صحیح موجودی فیزیکی/لات/دفتر در هر انبار) و سبد فروش همچنان از انبار پیش‌فرض کسر می‌شود. **انتخاب انبار در سفارش‌گیری موضوع فاز بعدی است** (با ستون additive `Order.warehouseId`) و در بخش C دست نمی‌خورد.

---

## ۲. Gap Analysis — پرسش‌های پنج‌گانه با شواهد

| # | پرسش | پاسخ | شاهد |
| --- | --- | --- | --- |
| ۱ | آیا `Warehouse` چندگانه است؟ | **بله — تأیید** | `code @unique` (schema:308)؛ seed فقط **یک** انبار می‌سازد: `WH-MAIN` «انبار اصلی بنکداری» با `isDefault: true` (`scripts/seed.ts:369-372`) — پس سیستم چندانباره است اما در عمل تک‌انبار |
| ۲ | آیا `InventoryBalance` per-warehouse است؟ | **بله — تأیید** | `@@unique([productId, warehouseId])` (schema:350) + `physicalQtyBase`/`reservedQtyBase` |
| ۳ | آیا `StockTransfer` بین انبارها هست؟ | **نیمه‌آماده — «زیرساخت دفتر» هست، «مدل و مسیر» نیست** | انواع حرکت `TRANSFER_OUT/TRANSFER_IN` در schema:358؛ `refType` کامنت `TRANSFER` در schema:361؛ برچسب فارسی هر دو از قبل آماده: «انتقال خروجی»/«انتقال ورودی» (`format.ts:101-102`) — اما مدل، تابع موتور، route و UI هیچ‌کدام وجود ندارند |
| ۴ | آیا API انتقال بین انبارها وجود دارد؟ | **خیر** | فهرست کامل ۷۶ route؛ هیچ مسیر مرتبطی نیست |
| ۵ | آیا CRUD انبار در API هست؟ | **بله — کامل‌تر از فرض اولیه** | `GET/POST /api/admin/warehouses` + `PATCH/DELETE /api/admin/warehouses/[id]` با گاردهای درست (حذف انبار دارای لات/موجودی → 409 `WAREHOUSE_IN_USE`؛ انبار پیش‌فرض → 400 `DEFAULT_REQUIRED`؛ یکتایی کد → 409) — همه پشت مجوز `users.manage` |

---

## ۳. طرح مدل داده

### ۳.۱ آیا migration جدید لازم است؟ **بله — یک migration، کاملاً additive**

محتوا (بدون هیچ تغییر ستون موجود، بدون backfill):

1. **ستون `isActive` روی `Warehouse`** — الان وجود ندارد (schema:306-313 فقط code/name/isDefault دارد). `ALTER TABLE "Warehouse" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;` — همهٔ انبارهای موجود فعال می‌مانند؛ رفتار فعلی بدون تغییر.
2. **جدول `StockTransfer` (سرگرفتن انتقال):**

```prisma
model StockTransfer {
  id              String   @id @default(cuid())
  code            String   @unique          // TRF-… از nextNumber موجود
  fromWarehouseId String
  toWarehouseId   String
  status          String   @default("POSTED") // MVP فقط POSTED اتمیک — بدون DRAFT
  note            String?
  createdById     String?  // nullable — قاعدهٔ MVP؛ ثبت‌کنندهٔ انتقال
  createdAt       DateTime @default(now())

  fromWarehouse Warehouse @relation("TransfersOut", fields: [fromWarehouseId], references: [id])
  toWarehouse   Warehouse @relation("TransfersIn",  fields: [toWarehouseId],   references: [id])
  createdBy     User?     @relation(fields: [createdById], references: [id])
  items         StockTransferItem[]

  @@index([createdAt])
  @@index([fromWarehouseId, createdAt])
  @@index([toWarehouseId, createdAt])
}
```

3. **جدول `StockTransferItem`:**

```prisma
model StockTransferItem {
  id         String @id @default(cuid())
  transferId String
  productId  String
  qtyBase    Int    // واحد پایه — مثبت
  transfer   StockTransfer @relation(fields: [transferId], references: [id], onDelete: Cascade)
  product    Product       @relation(fields: [productId], references: [id])

  @@index([transferId])
  @@index([productId])
}
```

4. روابط معکوس additive در `Warehouse` (`transfersOut`/`transfersIn`) و `Product` (`transferItems`).

### ۳.۲ آیا `StockTransfer` کامل است یا نیاز به توسعه دارد؟ — از صفر ساخته می‌شود، اما دو نیمهٔ آماده دارد

- برچسب‌های Ledger (`format.ts:101-102`) و انواع حرکت (schema:358) از قبل آماده‌اند — UI گردش انبار بدون هیچ تغییری انتقال‌ها را با برچسب فارسی نشان می‌دهد.
- `InventoryLot.refType` ستون رشته‌ای است؛ مقدار جدید `'TRANSFER'` فقط یک به‌روزرسانی کامنت (schema:326) است — migration نمی‌خواهد.
- لاتِ مقصد به‌صورت «آینهٔ لات مبدأ» ساخته می‌شود (همان `lotNo`، `producedAt`، `expiresAt`، `costRls`، `supplierId`) تا زنجیرهٔ FEFO و بهای تمام‌شده در انبار مقصد حفظ شود. `lotNo` در schema یکتای سراسری نیست (فقط کلید ترکیبی product+warehouse معنا دارد) — پس همین‌جا مشکل یکتایی نداریم.
- `InventoryLedger.warehouseId` ستون ساده است (بدون FK به Warehouse — schema:353-372)؛ برای دو ردیف TRANSFER_OUT/IN کافی است و دست نمی‌خوریم.

### ۳.۳ `isActive` روی `Warehouse` — خیر، نیست؛ افزودن پیشنهاد می‌شود

- کاربرد: «بستن نرم» انبارِ دارای تاریخچه (حذفش با گارد موجود `WAREHOUSE_IN_USE` از قبل مسدود است)؛ انبار غیرفعال نباید مبدأ/مقصد انتقال جدید باشد (بخش ۴) و در گارد پیشنهادی `receive` هم رد می‌شود.
- تغییر مسیرهای موجود فقط «گارد افزوده» است؛ هیچ رفتاری حذف نمی‌شود.

### ۳.۴ seed (افزودنی idempotent — اختیاری، نیازمند نظر کارفرما)

- انبار دوم دمو: `WH-BRANCH` «انبار شعبه» با `isDefault: false`، با `warehouse.upsert` (همان الگوی `WH-MAIN` در seed.ts:369-372) — تا آزمون انتقال روی محیط دمو معنای واقعی داشته باشد.
- مجوز جدید `inventory.transfer` به نقش `WAREHOUSE_MANAGER` اضافه می‌شود (ADMIN خودکار همهٔ مجوزها را می‌گیرد) — نقش‌های دیگر بدون تغییر (قاعدهٔ additive؛ همان الگوی بخش B که PARTNER را افزود و بقیه را دست نزد).

---

## ۴. طرح APIها — وضعیت واقعی هر مسیر پیشنهادی

| مسیر پیشنهادی کارفرما | وضعیت واقعی در `dfd7174` | تصمیم پیشنهادی |
| --- | --- | --- |
| `GET /api/warehouses` | **موجود** به‌صورت `GET /api/admin/warehouses` (`users.manage`) + فهرست انبارها در پاسخ `/api/inventory` برای دارندگان `inventory.view` | مسیر جدید نمی‌سازیم — موجود کافی است |
| `POST /api/warehouses` | **موجود** (`POST /api/admin/warehouses`) | بدون تغییر |
| `PUT /api/warehouses/[id]` | **موجود** به‌صورت `PATCH /api/admin/warehouses/[id]` (همان معنا؛ قاعدهٔ مخزن PATCH است) | بدون تغییر؛ فقط قبول فیلد `isActive` در همان zod موجود (افزودنی) |
| `GET /api/warehouses/[id]/inventory` | معادل کارکردی: `/api/inventory?type=balances\|lots\|ledger` که «همهٔ انبارها» را برمی‌گرداند | به‌جای مسیر جدید، **پارامتر additive `warehouseId`** به `/api/inventory` اضافه می‌شود (فیلتر اختیاری روی هر سه حالت) — بازاستفاده از `partnerFilter` موجود، بدون شکستن کلاینت فعلی |
| `POST /api/stock-transfers` | **وجود ندارد — جدید** | شرح در ۴.۱ |
| `GET /api/stock-transfers` | **وجود ندارد — جدید** | شرح در ۴.۱ |

### ۴.۱ قرارداد دو مسیر جدید

- `POST /api/stock-transfers` — مجوز **`inventory.transfer`** (جدید؛ تصمیم باز ۱):
  - بدنه: `{ fromWarehouseId, toWarehouseId, note?, items: [{ productId, qtyBase≥1 }] }` (zod؛ حداقل یک قلم)
  - اعتبارسنجی‌ها: `from !== to` (400 `SAME_WAREHOUSE`)؛ هر دو انبار موجود و `isActive` (404/409)؛ کالا موجود (404)
  - اجرا: یک `$transaction` واحد که تابع جدید `transferStock(tx, …)` در `src/lib/inventory.ts` را صدا می‌زند (همان الگوی `receiveStock`/`adjustStock`):
    1. برای هر قلم، تقسیم FEFO روی لات‌های مبدأ (`expiresAt asc, createdAt asc` — دقیقاً همان ترتیب `issueStockFEFO`)
    2. کاهش فیزیکی مبدأ با Update شرطی: فقط اگر `(physical − reserved) ≥ qty` — وگرنه 409 `INSUFFICIENT_STOCK` (کالای رزروشده قابل انتقال نیست)
    3. ایجاد لات آینه در مقصد + upsert موجودی مقصد
    4. دو ردیف Ledger به‌ازای هر لات: `TRANSFER_OUT` (مبدأ، Δفیزیکی منفی، lotId لات مبدأ) و `TRANSFER_IN` (مقصد، Δفیزیکی مثبت، lotId لات آینه)؛ هر دو با `refType: 'TRANSFER'` و `refId: id انتقال` (قابل ردیابی از گردش انبار)
  - کد انتقال از `nextNumber(tx, 'TRF')` (الگوی موجود `ORD`)
  - Audit: `inventory.transfer` با قبل/بعد
- `GET /api/stock-transfers` — مجوز `inventory.view` (فقط تیم داخلی؛ نقش PARTNER این مجوز را ندارد پس scoping partner موضوعاً منتفی است — سازگار با تصمیم فاز ۰):
  - فیلترهای additive: `take`، `warehouseId` (مبدأ یا مقصد)، `productId`؛ خروجی با اقلام + نام کالا + نام دو انبار
- `GET /api/stock-transfers/[id]` — جزئیات یک انتقال (اختیاری اما ارزان؛ برای «پیوند به گردش انبار»)

### ۴.۲ گارد `isActive` روی `receive` موجود (افزودنی — تصمیم باز ۲)

- در `POST /api/inventory/receive` یک گارد سه‌سطری: انبار `isActive=false` → 409 `WAREHOUSE_INACTIVE`. هیچ رفتار موجودی حذف نمی‌شود.

---

## ۵. طرح UI

| آیتم پیشنهادی کارفرما | وضعیت واقعی | تصمیم پیشنهادی |
| --- | --- | --- |
| `WarehousesView.tsx` (ADMIN) | **از قبل کامل است** به‌نام `WarehousesTab` داخل `AdminDataView.tsx` (فهرست + ایجاد + ویرایش + حذف + سوئیچ پیش‌فرض؛ گیت `users.manage` در `App.tsx:110`) | فایل جدید نمی‌سازیم؛ فقط **ستون و سوئیچ «فعال/غیرفعال»** به همان تب اضافه می‌شود (PATCH همان مسیر) |
| `StockTransferForm.tsx` | وجود ندارد | **جدید** — دکمهٔ «انتقال بین انبارها» در `InventoryView` (فقط برای دارندهٔ `inventory.transfer`) + دیالوگ: انتخاب مبدأ، مقصد (مقصد≠مبدأ)، ردیف‌های چندکالایی با نمایش «قابل فروش» هر کالا در انبار مبدأ (از `/api/inventory?type=balances&warehouseId=…`)، یادداشت، ثبت |
| ستون انبار در `InventoryView` | **از قبل هست** (تب موجودی و تب لات‌ها) | فقط **فیلتر انتخابی انبار** (Select) به سرِ سه تب اضافه می‌شود — با همان پارامتر جدید `warehouseId` سمت سرور |
| انتخاب انبار در `CatalogView` | وجود ندارد | **پیشنهاد: در MVP اضافه نشود** — کالا به انبار گره نخورده (`Product` فیلد انبار ندارد؛ تصمیم مستند فاز ۰ قبلی). انتخاب انبار در سفارش‌گیری، موضوع تصمیم باز ۵ است |

- `LedgerTab` گردش انبار بدون هیچ تغییری، ردیف‌های `TRANSFER_OUT/TRANSFER_IN` را با برچسب فارسی موجود نشان می‌دهد (`format.ts:101-102`).

---

## ۶. طرح تست

### ۶.۱ تست واحد (hermetic — الگوی `partner-scope.test.mts`)

- فایل جدید `tests/unit/transfer-math.test.mts` با دو دسته:
  1. **ریاضی انتقال:** تابع خالص جدید `splitFefo(lots, qtyBase)` (استخراج‌شده از منطق FEFO برای تست‌پذیری) — تقسیم دقیق روی چند لات، کمبود → خطا، مرتب‌سازی انقضا، تقسیم صفر
  2. **قفل قراردادها روی سورس:** وجود `TRANSFER_OUT/TRANSFER_IN` در `MOVEMENT_LABELS`؛ مجوز `inventory.transfer` فقط در WAREHOUSE_MANAGER/ADMIN؛ گارد `SAME_WAREHOUSE`؛ کامنت refType = `… | TRANSFER …` (همان سبک قفل‌کردن سورس که در تست‌های partner استفاده شد)

### ۶.۲ تست یکپارچه (PostgreSQL واقعی — الگوی `partner-model.test.mts` با SFX و cleanup scoped)

- فایل جدید `tests/integration/stock-transfer.test.mts` — ۱۲ سناریو:
  1. مسیر شاد یک قلم: موجودی مبدأ −، مقصد +، دو ردیف Ledger، لات آینه با همان lotNo/انقضا/بها
  2. تقسیم FEFO روی دو لات → دو جفت TRANSFER_OUT/IN با ترتیب انقضای نزدیک‌تر اول
  3. مقدار رزروشده قابل انتقال نیست → 409 `INSUFFICIENT_STOCK` و **هیچ ردی در دیتابیس نماند** (rollback تراکنش)
  4. مبدأ = مقصد → 400 `SAME_WAREHOUSE`
  5. `qtyBase ≤ 0` → 400 (zod)
  6. کالا/انبار ناموجود → 404
  7. کاربر بدون `inventory.transfer` → 403
  8. انبار غیرفعال به‌عنوان مبدأ یا مقصد → 409 (منوط به تأیید تصمیم باز ۲)
  9. مسیر فهرست: فیلتر `warehouseId`/`productId`/`take`
  10. ایجاد ردیف موجودی مقصد برای کالای تازه (upsert از صفر)
  11. ردیابی: `refType='TRANSFER'` و `refId` در Ledger به ردیف انتقال وصل است
  12. چندقلمی اتمیک: شکست قلم دوم → قلم اول هم rollback می‌شود

- انتظار تعداد پس از بخش C: integration 59 → **~71**، واحد 69 → **~75+** (هر دو باید سبز بمانند؛ اجرای integration همچنان با `--test-concurrency=1`).

---

## ۷. ریسک‌ها

| ریسک | احتمال | تأثیر | راهکار |
| --- | --- | --- | --- |
| انتقال کالای رزروشده (فروش بیش از موجودی در مبدأ) | متوسط | زیاد | Update شرطی `(physical − reserved) ≥ qty` + تست منفی سناریو ۳ |
| ناسازگاری لات آینه با FEFO مقصد | کم | متوسط | کپی کامل metadata لات + تست سناریو ۲ |
| شکست نیمهٔ انتقال چندقلمی | کم | زیاد | همه در یک `$transaction` + تست سناریو ۱۲ |
| درگیری با هم‌زمانی seed (تکرار اجرا) | کم | کم | upsert انبار دمو + گارد idempotent |
| شکستن کلاینت فعلی `/api/inventory` | کم | متوسط | پارامتر `warehouseId` اختیاری است؛ بدون آن رفتار عیناً فعلی |

---

## ۸. نقاط تصمیم — پاسخ نهایی کارفرما (تأیید 2026-12-01)

| # | تصمیم | پاسخ کارفرما |
| --- | --- | --- |
| ۱ | مجوز انتقال | ✅ **`inventory.transfer` جدید** — فقط WAREHOUSE_MANAGER (+ADMIN خودکار) |
| ۲ | گارد انبار غیرفعال در `receive` موجود | ✅ **بله** — سه سطر additive |
| ۳ | انبار دموی `WH-BRANCH` در seed | ✅ **بله** — upsert idempotent |
| ۴ | وضعیت `DRAFT` برای انتقال | ❌ **مخالف — فقط POSTED اتمیک** |
| ۵ | انتخاب انبار در سفارش‌گیری | ⚠️ **خارج از بخش C — مستند برای فاز بعد** |
| ۶ | لات مبدأ منقضی (expiresAt < now) در انتقال | ✅ **بله، مسدود می‌شود** — لات منقضی کاندید FEFO انتقال نیست؛ اگر کمبود فقط به‌خاطر لات‌های منقضی باشد خطای **`EXPIRED_LOT`** (409)، وگرنه `INSUFFICIENT_STOCK`. پیاده‌سازی: فیلتر لات‌های منقضی در `splitFefo` (c1) و خطا در `transferStock` (c2)

---

## ۹. برنامهٔ اجرایی پیشنهادی بخش C (پس از تأیید فاز ۰)

شاخه: `feat/phase3-warehouse` از `dfd7174` — سه کامیت اتمیک متوالی، هر کدام: commit + تست + باندل در یک دستور، با تطبیق manifest vs import پیش از باندل.

| کامیت | محتوا | باندل |
| --- | --- | --- |
| c1 | schema (دو مدل + روابط + `isActive`) + migration additive + seed (مجوز + انبار دمو) + تابع خالص `splitFefo` (با فیلتر لات منقضی) + تست واحد transfer-math + همین سند | `makan-phase3-b3-c1-<hash>.bundle` |
| c2 | `transferStock` در `lib/inventory.ts` (با خطای `EXPIRED_LOT`) + سه مسیر `/api/stock-transfers…` + پارامتر `warehouseId` در `/api/inventory` + گارد `isActive` در receive + تست یکپارچهٔ ۱۲ سناریویی | `makan-phase3-b3-c2-<hash>.bundle` |
| c3 | UI: سوئیچ فعال در WarehousesTab + دیالوگ انتقال + فیلتر انبار در سه تب | `makan-phase3-b3-c3-<hash>.bundle` |

- هیچ وابستگی جدید npm لازم نیست → ریسک manifest صفر، اما چک manifest vs import همچنان اجرا می‌شود.
- تعریف تمام‌شده: گذر از هفت گیت CI؛ ۱۲/۱۲ سناریوی یکپارچه سبز؛ باندل‌های اعمال‌پذیر روی `dfd7174` با clone-test (`--branch feat/phase3-warehouse`)؛ مستندات هم‌زمان با کد.

## ۱۰. گیت تأیید

نسخهٔ اولیهٔ این سند بدون تغییر کد تنظیم شد و در 2026-12-01 با پاسخ هر شش تصمیم (بخش ۸) توسط کارفرما تأیید شد؛ اجرای بخش C بر همین اساس آغاز شده است.
