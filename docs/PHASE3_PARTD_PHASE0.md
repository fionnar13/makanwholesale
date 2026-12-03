# فاز ۳ بخش D — پنل شریک تجاری | سند تحلیل و طراحی (فاز ۰)

> مخزن: fionnar13/makanwholesale | شاخهٔ مرجع: `main` در کامیت `ef48545` (merge PR شمارهٔ ۱۵ — بخش C/c3، تاریخ `git log`: 2026-12-03)
> روش: همهٔ ادعاها مستقیماً روی کدِ `ef48545` راستی‌آزمایی شده‌اند (درس تحلیل‌گر — گزارش قبلی ملاک نبوده).
> این سند فقط تحلیل و طراحی است؛ هیچ خط کدی پیش از تأیید کارفرما نوشته نمی‌شود.
> قواعد الزام‌آور: باندل بلافاصله پس از هر کامیت (نام+حجم+hash) / تطبیق manifest vs import پیش از باندل / دستور اتمیک / تاریخ فقط از git log / **بدون migration جدید** (استثنا فقط با تصمیم آیندهٔ D4).
>
> **وضعیت: تأییدشده توسط کارفرما (2026-12-03) — هر شش نقطهٔ تصمیم بخش ۸ (D1 تا D6) پاسخ داده شد.** اجرای بخش D مطابق بخش ۹ آغاز شد.

---

## ۱. تحلیل وضعیت فعلی (کد واقعی در `ef48545`)

### ۱.۱ دارایی‌های موجود از بخش‌های A و B

| دارایی | وضعیت | شاهد |
| --- | --- | --- |
| مدل `Partner` | **موجود** — `userId @unique` + `businessName` + `isActive` + رابطهٔ معکوس `products[]` | schema.prisma:86-97 |
| `Product.partnerId` | **موجود** — اتصال کالا به شریک؛ مبنای همهٔ فیلترهای scoping | schema (مدل Product) |
| `partner-scope.ts` (۷۲ سطر) | **موجود و تست‌شده** — `resolveScoping` خالص + `getScopingFilter` + `requireScopedPerm(adminPerm, ownPerm)` (سطر ۵۲) + `partnerProductFilter` (سطر ۷۰)؛ خطاهای صریح `NO_PARTNER_PROFILE` / `PARTNER_INACTIVE` | فایل کامل + `tests/unit/partner-scope.test.mts` |
| APIهای own-scoped | **موجود** — `products(+[id])`، `inventory`، `orders(+[id])`، `deliveries(+[id])`، `reports`، `stock-transfers`، `partners/me/reports` | git grep `view.own` در `src/app/api/` — ده فایل |
| `GET /api/partners` + `[id]` | **موجود** — CRUD کامل شرکا (فهرست با جست‌وجو، ایجاد، ویرایش، حذف فقط ADMIN) پشت مجوز `partners.manage` | route.ts:14,60 و [id]/route.ts:17,54,86 |
| `GET /api/partners/me/reports` (۱۱۸ سطر) | **موجود** — موجودی تجمیعی per product (سطر ۴۳+)، فروش بازه‌ای per product + جمع (سطر ۶۶+، از سفارش‌های `DELIVERED/COMPLETED`، درآمد = `lineTotalRls`)، عودت بازه‌ای per product + تعداد (سطر ~۸۳+)؛ پیش‌فرض بازه: اول ماه تا امروز (سطر ۳۴) | فایل کامل |
| `/api/reports` داخلی | **موجود با شاخهٔ شریک** — در scope شریک فقط `type=inventory` یا `type=sales` با groupBy `product/day` مجاز است | route.ts:23-25 |

### ۱.۲ سه کشف کلیدی (مبنای طرح این بخش)

1. **شریک تجاری هیچ آیتم منویی نمی‌بیند — باگ UX جدی.**
   فیلتر nav در `App.tsx:286-288` فقط مطابقت دقیق مجوز دارد: `it.perm ? user.permissions.includes(it.perm) : …`. همهٔ آیتم‌های nav مجوزِ بدون پسوند دارند (مثل «گزارش‌ها» با `perm: 'reports.view'` در سطر ۱۰۳) در حالی که نقش PARTNER طبق seed فقط چهار مجوز `.own` دارد (`scripts/seed.ts:97`). نتیجه: سایدبار شریک **خالی** است. `resolveInitialView` (سطر ۱۷۸) هم فقط برای VISITOR و DRIVER حالت خاص دارد (سطر ۱۸۱-۱۸۲) — شریک به نمای پیش‌فرض `dashboard` می‌رود که برای او داده ندارد.
   `git grep -il partner src/components/` → **بدون هیچ نتیجه‌ای**؛ هیچ کامپوننت شریکی وجود ندارد.
2. **`partners.manage` فقط API دارد، UI ندارد.**
   `git grep -rn "api/partners" src/components/` → بدون نتیجه. APIهای کامل CRUD بخش B به هیچ کامپوننتی وصل نیستند؛ پنل `admin-data` هم تب شرکا ندارد. مجوز در seed تعریف شده (سطر ۷۵) و فقط به ADMIN (همهٔ مجوزها) و SALES_MANAGER (سطر ۸۴) داده شده است.
3. **الگوی COGS آمادهٔ استفاده.**
   `/api/dashboard` سطر ۶۳: `cogsMonth = Σ |physDelta| × lot.costRls` روی حرکت‌های خروجی Ledger و سطر ۱۰۳: `grossProfitMonthRls = فروش ماه − cogsMonth`. همین الگو برای سود-زیان شریک بازاستفاده می‌شود؛ فیلد `costRls` روی `InventoryLot` (schema:320+) موجود است.

### ۱.۳ فیلدهای دادهٔ لازم برای شش بخش داشبورد — همه موجود

| دادهٔ لازم | فیلد موجود | شاهد |
| --- | --- | --- |
| درآمد | `OrderItem.lineTotalRls` | schema:470 |
| بهای تمام‌شده | `InventoryLot.costRls` | schema:320+ |
| قیمت مرجع عودت | `OrderItem.unitPriceRls` + `ReturnRequest.orderId` | schema:468 و 625+ |
| دلیل عودت | `ReturnItem.reason` (سطر ۶۵۰) + `ReturnRequest.reason` (سطر ۶۳۱) + `ReturnItem.disposition` (`PENDING/RESTOCK/SCRAP/QUARANTINE`) | schema:643+ |
| انقضا | `InventoryLot.expiresAt` + محاسبهٔ `state` (OK/NEAR_EXPIRY/EXPIRED) در `/api/inventory?type=lots` | inventory/route.ts |

**نتیجه: هیچ migration جدیدی برای بخش D لازم نیست.**

---

## ۲. Gap Analysis — شش‌گانه با شواهد

| # | قابلیت | وضعیت | جزئیات |
| --- | --- | --- | --- |
| ۱ | داشبورد شریک | ❌ ندارد | nav خالی برای PARTNER (کشف ۱.۲-۱)؛ کامپوننتی نیست |
| ۲ | گزارش موجودی | ⚠️ ناقص | در API هست ولی تجمیعیِ همهٔ انبارها (تصمیم فاز ۰ بخش B: شریک به انبار گره نمی‌خورد)؛ per-warehouse نیست |
| ۳ | فروش (بازه/per product/مجموع) | ✅ در API | UI ندارد |
| ۴ | عودت (بازه/per product/دلایل) | ⚠️ ناقص | مقدار و تعداد هست؛ `reason` و `disposition` در ریسپانس نمی‌آیند و تفکیک per-reason نیست |
| ۵ | سود-زیان | ❌ ندارد | الگوی COGS آماده (کشف ۱.۲-۳) |
| ۶ | انقضا | ❌ برای شریک | `/api/inventory?type=lots` با scope شریک کار می‌کند و `state` می‌سازد؛ ولی گزارش/تب اختصاصی انقضا نیست |
| ۷ | خروجی CSV/XLSX/JSON | ✅ زیرساخت / ❌ مسیر شریک | `datasets.ts` (رجیستری `DATASETS` سطر ۲۲۵+) + `exporters.ts` (`toCSV` سطر ۳۲، `toJSON` سطر ۴۰، XLSX با exceljs، `exportFiles` سطر ۱۱۲)؛ اما `/api/integrations/export` با `users.manage` گیت شده (سطر ۱۶) — شریک هرگز به آن نمی‌رسد |
| ۸ | PDF | ⚠️ الگو هست | `@react-pdf/renderer` فقط برای فاکتور (`src/lib/invoice-pdf.tsx`)؛ گزارش PDF شریک نیست |
| ۹ | تلگرام | ⚠️ فقط کانال داخلی | `telegramSendMessage` (سطر ۵۰)، `telegramSendDocument` (سطر ۶۴)، `emitTelegramEvent` (سطر ۸۹) با الگوی `{{placeholders}}` و `TELEGRAM_EVENTS` (سطر ۷+)؛ مقصد یکتاست — ارسال مستقیم به شریک نیازمند فیلد schema است (خارج از این بخش) |

---

## ۳. مدل داده — بدون migration جدید

همهٔ فیلدهای لازم در schema موجودند (جدول ۱.۳). تنها استثنا: `Partner.telegramChatId` (nullable) برای ارسال مستقیم گزارش به خود شریک — **خارج از بخش D** و منوط به تصمیم فاز بعد (D4). اگر فعال شود: یک migration additive کوچک.

---

## ۴. طرح APIها — کاملاً additive

### ۴.۱ توسعهٔ `GET /api/partners/me/reports` (D1 — بدون endpoint جدید)

پارامترهای جدید؛ **پاسخ بدون پارامترهای جدید بایت‌به‌بایت همان پاسخ فعلی می‌ماند** (گیت سازگاری — فقط کلیدهای جدید اضافه می‌شوند):

| پارامتر | اثر |
| --- | --- |
| `reasons=1` | `returns.byProduct[].reasons[]` (`{reason, qtyBase, count}` — از `ReturnItem.reason` با fallback به `ReturnRequest.reason`، برچسب «نامشخص» برای null) + `returns.dispositions[]` (RESTOCK/SCRAP/QUARANTINE/PENDING) |
| `pl=1` | `pl`: `revenueRls`، `cogsRls`، `returnsValueRls`، `returnsCogsRls`، `grossEstimatedRls`، `byProduct[]`، `cogsUnavailableQtyBase` (لات‌های بدون `costRls` — شفاف، نه صفرِ بی‌صدا) |
| `expiry=1` + `horizon=30|60|90` | `expiry`: `near[]` (لات‌های نزدیک‌انقضا) و `expired[]` با `state` و horizon انتخابی (پیش‌فرض ۹۰) |
| `warehouse=1` | **رزرو‌شده — در MVP نادیده گرفته می‌شود** (D2: فقط تجمیع)؛ فاز بعد: `inventory[].perWarehouse[]` |
| `format=CSV|XLSX|JSON` | خروجی فایل از همان مسیر، با بازاستفادهٔ `exporters.ts`؛ بدون پارامتر = JSON مانند قبل |

### ۴.۲ `GET /api/partners/[id]/reports` (D6 — جدید)

- مجوز: `partners.manage`؛ همان سازندهٔ گزارش با `partnerId` صریح.
- توابع مشترک در `src/lib/partner-reports.ts`: `calcProfitLoss`، `aggregateReturnsByReason`، `buildPartnerReport(partnerId, from, to, opts)` — هر دو route از همین سازنده می‌خوانند؛ scoping فقط در route «me» اعمال می‌شود و route مدیریتی با مجوز گیت می‌شود.
- پارامترهای `reasons/pl/expiry/format` دقیقاً همان جدول ۴.۱.

---

## ۵. طرح UI

### ۵.۱ `PartnerDashboard.tsx` (نقش PARTNER — رفع باگ nav)

- آیتم nav جدید «داشبورد من» با `roles: ['PARTNER']` — فیلتر nav از قبل `roles` را پشتیبانی می‌کند (`App.tsx:287`)؛ بدون تغییر زیرساخت.
- `resolveInitialView`: شریک → مستقیم به داشبورد خودش (همان الگوی VISITOR/DRIVER، سطر ۱۸۱-۱۸۲).
- `ViewKey` جدید `partner-dashboard`.
- شش تب: **خلاصه** (KPI: قابل‌فروش کل، فروش بازه، عودت، سود تخمینی) / **موجودی** (per product، تجمیع — D2) / **فروش** (بازه، per product، جمع) / **عودت** (per product + per reason + disposition) / **سود-زیان** (با برچسب «تخمینی») / **انقضا** (۳۰/۶۰/۹۰ + منقضی‌ها).
- دکمه‌های خروجی CSV/XLSX/JSON/PDF در هر تب.

### ۵.۲ مدیریت شرکا + `PartnerReportView.tsx` (ADMIN / SALES_MANAGER)

- تب جدید «شرکای تجاری» در پنل `admin-data`: فهرست/ایجاد/ویرایش/سوئیچ فعال/حذف (فقط ADMIN) — وصل به APIهای موجود بخش B (بستن Gap ۱.۲-۲).
- دکمهٔ «گزارش این شریک» → `PartnerReportView` با `partnerId` انتخابی: همان شش بخش داشبورد شریک + دکمه‌های خروجی؛ وصل به `GET /api/partners/[id]/reports`.

---

## ۶. طرح تست

| لایه | محتوا |
| --- | --- |
| unit (hermetic — بدون DB، الگوی `transfer-math`) | `calcProfitLoss` (حالت‌های مرزی: لات بدون cost → `cogsUnavailableQtyBase`، عودت RESTOCK در برابر SCRAP، بازهٔ خالی)، `aggregateReturnsByReason` (null → «نامشخص»، مرتب‌سازی نزولی) |
| integration (الگوی `partb-scope-api.test.mts`) | scoping گزارش‌های جدید: شریک فقط کالاهای خودش؛ شریک بدون پروفایل/غیرفعال → 403 صریح؛ `/api/partners/[id]/reports` بدون `partners.manage` → 403 و با آن → 200؛ VISITOR → 403؛ درست‌بودن کلیدهای additive؛ فرمت‌های خروجی |

گیت‌های CI (`.github/workflows/ci.yml`): typecheck → lint → unit → integration (پستگرس) → build → seed → smoke.

---

## ۷. ریسک‌ها و مهار

| ریسک | مهار |
| --- | --- |
| `costRls` نال روی برخی لات‌ها → COGS ناقص | شمارش در `cogsUnavailableQtyBase` + نمایش «سود تخمینی» با پانوشت (الگوی dashboard `?? 0` حفظ می‌شود اما شفاف گزارش می‌شود) |
| حجم ریسپانس در بازه‌های بلند | کالاهای شریک مجموعه‌ای بسته است (per partner)؛ `take` روی فهرست‌های لات؛ سری‌های روزانه نداریم |
| فونت فارسی در PDF | بازاستفادهٔ مستقیم تنظیمات فونت از `invoice-pdf.tsx` |
| شکستن سازگاری گزارش موجود | گیت «پاسخ بدون پارامتر جدید = همان قبلی» + تست integration موجود بخش B دست‌نخورده |
| ارسال تلگرام پرحجم | فقط `telegramSendDocument` (فایل CSV/XLSX) به کانال داخلی؛ متن کوتاه با `renderTemplate` |

---

## ۸. نقاط تصمیم — پاسخ نهایی کارفرما (تأیید 2026-12-03)

| # | تصمیم | پاسخ کارفرما |
| --- | --- | --- |
| D1 | ساختار API | ✅ **additive در همان `/api/partners/me/reports`** — بدون endpoint جدید (به‌جز D6) |
| D2 | موجودی per-warehouse | ⚠️ **پیش‌فرض تجمیع؛ per-warehouse فقط additive با `warehouse=1`؛ در MVP فقط تجمیع** (پارامتر رزرو می‌شود) |
| D3 | فرمول سود-زیان | ✅ **درآمد − COGS ± عودت** با برچسب «تخمینی» — دقیق: `grossEstimatedRls = (revenueRls − returnsValueRls) − (cogsRls − returnsCogsRls)`؛ `returnsValueRls = Σ qtyBase × unitPriceRls سفارش مرجع`؛ `returnsCogsRls` فقط برای عودت `RESTOCK` (کالا برگشته)؛ SCRAP کامل در زیان می‌ماند |
| D4 | تلگرام per-partner | ✅ **این فاز فقط کانال داخلی (بدون migration)**؛ `Partner.telegramChatId` و ارسال مستقیم → فاز بعد در صورت نیاز |
| D5 | بازهٔ پیش‌فرض / horizon انقضا | ✅ **اول ماه تا امروز؛ انقضا ۳۰/۶۰/۹۰ + منقضی‌ها** |
| D6 | گزارش شریکِ دیگر | ✅ **`GET /api/partners/[id]/reports` با `partners.manage`** |

---

## ۹. برنامهٔ اجرایی پیشنهادی بخش D (پس از تأیید فاز ۰)

شاخه: `feat/phase3-partner-d` از `ef48545` — پنج کامیت اتمیک متوالی، هر کدام: commit + تست + باندل در یک دستور، با تطبیق manifest vs import پیش از باندل. بدون وابستگی npm جدید (exceljs، `@react-pdf/renderer`، exceljs و همهٔ کتابخانه‌های لازم موجودند).

| کامیت | محتوا | باندل |
| --- | --- | --- |
| d1 | همین سند فاز ۰ | `makan-phase3-partner-d1-<hash>.bundle` |
| d2 | `lib/partner-reports.ts` — توابع خالص (`calcProfitLoss`، `aggregateReturnsByReason`، تجمیع‌سازها) + تست واحد hermetic | `makan-phase3-partner-d2-<hash>.bundle` |
| d3 | API additive: پارامترهای `reasons/pl/expiry/format` در `me/reports` + مسیر `[id]/reports` + تست یکپارچهٔ scoping | `makan-phase3-partner-d3-<hash>.bundle` |
| d4 | UI شریک: `PartnerDashboard.tsx` (شش تب) + nav با `roles:['PARTNER']` + `resolveInitialView` + خروجی‌ها | `makan-phase3-partner-d4-<hash>.bundle` |
| d5 | UI مدیریت: تب «شرکای تجاری» در admin-data + `PartnerReportView.tsx` + تلگرام `PARTNER_REPORT` (کانال داخلی، sendDocument) | `makan-phase3-partner-d5-<hash>.bundle` |

- تعریف تمام‌شده: گذر از هفت گیت CI؛ پاسخ بدون پارامتر جدید در گزارش شریک بایت‌به‌بایت همان قبل؛ باندل‌های اعمال‌پذیر روی `ef48545`؛ **هیچ migration جدید**.

---

## ۱۰. گیت تأیید

نسخهٔ اولیهٔ این سند بدون تغییر کد تنظیم شد و در **2026-12-03** با پاسخ هر شش تصمیم (بخش ۸) توسط کارفرما تأیید شد؛ اجرای بخش D بر همین اساس آغاز شده است.
