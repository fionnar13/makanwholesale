# ظرفیت‌های مدیریتی سامانه — پاسخ مستند به شواهد کد

> مخزن: `fionnar13/makanwholesale` | شاخهٔ مرجع: `main` در کامیت `89edc38`
> تاریخ تهیه: ۱۴۰۵/۰۹/۱۸ (۲۰۲۶-۱۲-۰۹ تهران)
> روش: هر پاسخ با شمارهٔ فایل/خط/تابع از کدِ همین کامیت داده شده است؛ موارد نامطمئن صریحاً «نامشخص» یا «وجود ندارد» ثبت شده‌اند. شمارهٔ خطوط از خواندن مستقیم فایل‌ها در همین session استخراج شده است.

---

## ۱) آیا صاحب کار می‌تواند چند شریک داشته باشد؟

**وضعیت: نیمه‌کاره — چند شریکِ مستقل بله؛ «سهم درصدی» و «چند شریک زیر یک پروفایل» خیر.**

**شواهد کد:**
- `prisma/schema.prisma:86-98` — مدل `Partner` یک جدول عادی است (نه singleton): ساخت دو رکورد «شرکت الف» و «شرکت ب» کاملاً ممکن است.
- `prisma/schema.prisma:88` — `userId String @unique` و `prisma/schema.prisma:43` — کامنت مدل User: «هر کاربر حداکثر یک پروفایل شریک تجاری (رابطهٔ یک‌به‌یک)» → هر Partner دقیقاً به یک User وصل است؛ یک User نمی‌تواند دو Partner داشته باشد.
- `prisma/schema.prisma:252` و `256` — `Product.partnerId String?` با رابطهٔ SetNull → هر کالا فقط یک شریک دارد.
- `src/app/api/partners/route.ts:49,63-65,71,83-85` — POST /api/partners: انتخاب کاربر الزامی است، تکراری‌بودن `userId` چک می‌شود، نقش PARTNER خودکار assign می‌شود، Audit ثبت می‌شود.
- `src/components/app/PartnerReportView.tsx:49,202,211,234,260,293` — تب «شرکای تجاری» در پنل مدیریت داده‌ها: دیالوگ «ایجاد شریک» با انتخاب User از لیست (POST /api/partners).
- هیچ فیلد سهم/درصد (share) در schema وجود ندارد (grep «share|percent|سهم|درصد» روی schema: بدون نتیجه).

**نحوهٔ استفاده:** مدیر (مجوز `partners.manage`) → پنل مدیریت داده‌ها → تب «شرکای تجاری» → «ایجاد شریک»؛ برای سناریوی کارفرما دو بار: شرکت الف (با Userِ ۱) و شرکت ب (با Userِ ۲). هر شریک با کاربر خودش وارد `پنل شریک تجاری` می‌شود و فقط کالاهای خودش را می‌بیند (scoping: `src/lib/partner-scope.ts:26,52,70`).

**پاسخ به سناریوی مثال (علی، الف ۵۰٪، ب ۵۰٪، یک انبار):**
- دو Partner مستقل: **پشتیبانی می‌شود**
- هر دو در یک انبار: **پشتیبانی می‌شود** — `InventoryBalance` بُعد partner ندارد (`schema.prisma:346-357`) و گزارش شریک «تجمیع روی همهٔ انبارها» است (`src/lib/partner-reports.ts:155-157`)
- درصدهای ۵۰/۵۰: **پشتیبانی نمی‌شود** — فیلد سهم در schema نیست و هیچ محاسبه‌ای بر مبنای سهم انجام نمی‌شود
- «دو شریک زیر یک ورود واحد»: **پشتیبانی نمی‌شود** — رابطهٔ یک‌به‌یک است

**شکاف:** فیلد سهم شراکت + تقسیم خودکار سود بر اساس سهم.
**پیشنهاد:** فاز ۴ — یک migration additive (`sharePercent Int?` روی Partner، بدون DROP) + نمایش سهم در گزارش سود-زیان شریک؛ برای «دو شریک زیر یک ورود» اگر واقعاً نیاز شد، مدل `PartnerMember` (کاربران عضو یک Partner) — اما توصیهٔ فعلی همان دو Partner مستقل است چون scoping و گزارش‌ها امروز با آن درست کار می‌کند.

---

## ۲) آیا می‌توان چند انبار تعریف کرد؟

**وضعیت: پیاده‌سازی شده — کامل.**

**شواهد کد:**
- `prisma/schema.prisma:308-318` — مدل `Warehouse`: `code @unique`، `isDefault`، و `isActive` (کامنت: «انبار غیرفعال = بستهٔ نرم؛ مبدأ/مقصد انتقال و مقصد receive جدید نیست»).
- `prisma/schema.prisma:346-357` — `InventoryBalance` با `@@unique([productId, warehouseId])` → موجودی به‌ازای هر انبار جدا نگه‌داری می‌شود.
- `prisma/schema.prisma:384-403` — مدل `StockTransfer` (fromWarehouseId/toWarehouseId، وضعیت POSTED اتمیک) + `StockTransferItem:404`.
- `src/lib/inventory.ts:281,339` — `transferStock` با قفل `SELECT … FOR UPDATE` روی Balance مبدأ (ضد فروش اضافه در انتقال هم‌زمان).
- `src/components/app/AdminDataView.tsx:58,82,425-543` — تب «انبارها»: لیست از `/api/admin/warehouses`، حذف (خط ۴۳۵)، toggle پیش‌فرض (۴۴۶)، toggle فعال/غیرفعال (۴۵۵)، ویرایش (۵۴۰)، ایجاد (۵۴۳).
- `scripts/seed.ts:386-388` و `393-395` — seed دو انبار `WH-MAIN` (انبار اصلی بنکداری، isDefault) و `WH-BRANCH` (انبار شعبه) را می‌سازد → **حداقل ۲ انبار در MVP تایید می‌شود**.
- راستی‌آزمایی عملی: انتقال موفق `TRF-20261205-0001` از UI بین همین دو انبار (مستند در `docs/STATUS.md` بخش ۳).

**نحوهٔ استفاده:** مدیر کل → پنل مدیریت داده‌ها → تب «انبارها» (CRUD کامل)؛ انباردار/مدیر → دیالوگ «انتقال بین انبارها» (مجوز `inventory.transfer` فقط WAREHOUSE_MANAGER/ADMIN — تست واحد «قرارداد seed»).

**شکاف:** ندارد؛ فقط توجه: روی انبارِ غیرفعال، انتقال جدید/دریافت به آن بسته است (by design).

---

## ۳) آیا فروش کالاهای هر شریک جداگانه محاسبه می‌شود؟

**وضعیت: پیاده‌سازی شده (per Partner) — گزارش تجمیعی «همهٔ شرکا در یک صفحه» ندارد.**

**شواهد کد:**
- `src/lib/partner-reports.ts:147` (`buildPartnerReport`) — همهٔ کوئری‌ها با فیلتر `product: { partnerId }`: موجودی (خط ۱۵۷)، فروش (خط ۱۸۵ با شرط `order.status in ['DELIVERED','COMPLETED']` و بازهٔ `createdAt gte/lte` خط ۱۸۶-۱۸۸)، عودت (خط ~۲۰۷).
- خروجی فروش: `sales.totals` + `sales.byProduct` (خط ۳۹۴ — آرایهٔ productId/name/sku/qtyBase/revenueRls مرتب بر اساس درآمد).
- مسیر شریک: `src/app/api/partners/me/reports/route.ts:22` — `requireAnyPerm(req, 'reports.view', 'reports.view.own')` و گارد 403 برای غیرشریک (خط ۳۲).
- مسیر تیم داخلی: `src/app/api/partners/[id]/reports/route.ts:18` — `requirePerm(req, 'partners.manage')` (طبق کامیت: ADMIN خودکار + SALES_MANAGER در seed).
- خروجی: CSV/XLSX چندشیت — `partnerReportWorkbook` (`partner-reports.ts:563-575`، شیت‌های موجودی/فروش/عودت + additive دلایل/QC/سود-زیان/انقضا).
- UI: `src/components/app/PartnerDashboard.tsx:3` — شش تب (خلاصه/موجودی/فروش/عودت/سود-زیان/انقضا)؛ نمای داخلی در `PartnerReportView`.
- **تایید سوال:** ADMIN می‌تواند فروش هر Partner را جدا ببیند؛ اما «همهٔ شرکا در یک جدول مقایسه‌ای» وجود ندارد — `/api/reports` فقط `groupBy=product|customer|visitor|territory|day` دارد (`src/app/api/reports/route.ts:93-141`) و `partner` میان آن‌ها نیست.

**نحوهٔ استفاده:** شریک: پنل شریک تجاری → تب «فروش» (+ دکمه‌های CSV/Excel/JSON/PDF و پس از d5 «ارسال به کانال»). تیم داخلی: تب «شرکای تجاری» → انتخاب شریک → گزارش (یا `GET /api/partners/[id]/reports?from=&to=&pl=1`).

**شکاف:** ستون/سطر تجمیعی همهٔ شرکا.
**پیشنهاد:** افزودن `groupBy=partner` به `/api/reports?type=sales` (additive، join از `OrderItem→Product.partnerId`، حدود نیم روز کار) + ستون مقایسه‌ای در تب شرکا.

---

## ۴) آیا سود و زیان کلی و per Partner محاسبه می‌شود؟

**وضعیت: per Partner پیاده‌سازی شده (سود «تخمینی» با شفافیت)؛ گزارش کلیِ بازه‌ای با کسر هزینه — ندارد؛ سود خالص ماهِ جاریِ کل کسب‌وکار (بدون هزینه) در داشبورد هست.**

**شواهد کد:**
- فرمول D3 دقیقاً پیاده شده: `src/lib/partner-reports.ts:11` (کامنت سربرگ) و `:77` در `calcProfitLoss`: `grossEstimatedRls: revenueRls - returnsValueRls - (cogsRls - returnsCogsRls)` — عین فرمول `(درآمد − ارزش عودت) − (COGS − COGS عودت)`.
- `cogs` از لات‌ها: `InventoryLot.costRls` (`schema.prisma:330` — «بهای تمام‌شده هر واحد پایه — مبنای سود ناخالص تخمینی»)؛ جمع COGS در `partner-reports.ts:262-270` و در داشبورد `src/app/api/dashboard/route.ts:63` (`Σ |physDelta| × lot.costRls`).
- `returnsCogsRls` فقط برای عودت RESTOCK: `partner-reports.ts:70` (`r.qtyBase * (r.unitCostRls ?? 0)` — لات RETURN با costRls).
- `cogsUnavailableQtyBase`: `partner-reports.ts:20` (قاعدهٔ «به‌جای صفرِ بی‌صدا»)، `:252` (در خروجی)، `:266` (شمارش)، `:350` (بازگشت در پاسخ) → **کالاهای بدون cost گزارش می‌شوند** .
- سود-زیان per کالا هم هست: `byProduct` با همان type در `partner-reports.ts:251` و محاسبه در `:341-349`.
- در هر دو مسیر (me و [id]) با `pl=1` فعال می‌شود — `parsePartnerReportQuery` در `:436`؛ استفادهٔ مشابه در مسیر ارسال d5 (`src/lib/partner-report-send.ts` — `u.searchParams.set('pl', '1')`).
- **کلی:** `dashboard/route.ts:99-103` — `salesMonthRls`، `cogsMonthRls`، `grossProfitMonthRls = فروش ماه − COGS ماه` (فقط ماه جاری، بدون کسر هزینه)؛ هزینهٔ ماه در `src/app/api/finance/route.ts:50,83` (`monthExpensesRls`) **جداگانه** گزارش می‌شود — هیچ گزارشی این سه را در یک P&L کلی بازه‌ای ترکیب نمی‌کند (grep «profit-loss|grossEstimated» خارج از partner-reports: بدون نتیجه).

**نحوهٔ استفاده:** per Partner: پنل شریک تب «سود-زیان تخمینی» یا `GET /api/partners/[id]/reports?pl=1&from=&to=` (بازهٔ دلخواه: روزانه/ماهانه/فصلی). کلی: داشبورد (سود ناخالص ماه) + مالی (هزینهٔ ماه).

**شکاف:** P&L کلی بازه‌ای (فروش − COGS − هزینه‌ها) و P&L تجمیعی همهٔ شرکا.
**پیشنهاد:** endpoint additive `GET /api/reports/profit-loss?from=&to=` که همان `calcProfitLoss` را برای همهٔ شرکا + `db.expense.aggregate` در همان بازه صدا بزند (۱-۲ روز). عنوان «تخمینی» باید حفظ شود: لات‌های بدون cost در `cogsUnavailableQtyBase` شمرده می‌شوند و بهای تمام‌شدهٔ واقعی (فاکتور خرید) هنوز وارد نشده است.

---

## ۵) آیا «حقوق ثابت ویزیتور = ۰ (فقط پورسانت)» تعریف شده؟

**وضعیت: وجود ندارد — نه فیلد حقوق، نه مدل پورسانت؛ اما سناریوی «حقوق ۰» عملاً بدون تنظیم برقرار است.**

**شواهد کد:**
- `prisma/schema.prisma:22-49` — مدل `User` هیچ فیلد `salary`/`baseSalary`/`commissionRate` ندارد (grep «salary|commission|پورسانت|حقوق» روی schema: تنها نتیجه، کامنت دستهٔ Payment است).
- هیچ مدل `Commission`/`CommissionRule`/`Visitor`/`SalesRep` در ۴۹ مدل schema نیست (لیست کامل مدل‌ها بررسی شد) — ویزیتور فقط نقش `VISITOR` در seed است.
- `prisma/schema.prisma:688-694` — `SaleTarget { userId, periodYm, amountRls }` با `@@unique([userId, periodYm])` → فقط «هدف فروش ماهانه» تعریف می‌شود، نه پورسانت.
- `prisma/schema.prisma:604` — `Payment.category` با کامنت `SUPPLIER | EXPENSE | SALARY`؛ و `src/app/api/finance/payments/route.ts:12,52-54` — پرداخت با دستهٔ SALARY هم یک `Payment` و هم یک ردیف `Expense` («حقوق — سند …») می‌سازد → پرداخت حقوق به‌صورت دستی قابل ثبت است.
- `docs/STATUS.md` بخش ۲: «پورسانت ۲۰٪ — اهداف و تحقق موجود؛ قانون پورسانت و محاسبات Snapshot فاز بعد» → تایید می‌شود که فقط هدف/تحقق هست و موتور پورسانت نیست.

**پاسخ به سناریو (احمد: حقوق ۰، پورسانت ۵٪):**
- حقوق ثابت ۰: **برقرار است** — چون پرداخت حقوق کاملاً دستی است، کافی است هیچ Payment با دستهٔ SALARY برای او ثبت نشود؛ هیچ مبلغ پایه‌ای در سیستم به ویزیتور تعلق نمی‌گیرد.
- پورسانت ۵٪ خودکار: **وجود ندارد** — پورسانت امروز باید دستی حساب/پرداخت شود (خروجی فروش ویزیتور برای مبنای محاسبه موجود است).

**نحوهٔ استفاده (وضع موجود):** تعریف هدف: تب اهداف (SaleTarget)؛ مبنای محاسبهٔ دستی: `/api/reports?type=sales&groupBy=visitor&from&to`؛ ثبت پرداخت: مالی → پرداخت با دستهٔ SALARY.

**شکاف:** موتور پورسانت (قانون درصدی/وصولی/پلکانی، Snapshot، معکوس‌سازی در مرجوعی).
**پیشنهاد:** دقیقاً گزینهٔ «پورسانت کامل» نقشه راه STATUS — تخمین ۳-۵ روز: مدل `CommissionRule` (additive migration) + محاسبهٔ snapshot از سفارش‌های COMPLETED + رویداد معکوس روی مرجوعی + گزارش پورسانت ماهانه per ویزیتور + فیلد تأیید مدیر.

---

## ۶) آیا «عملکرد ویزیتور per Partner» (ویزیت/سفارش/فروش/لغو) گزارش دارد؟

**وضعیت: نیمه‌کاره — فروش و سفارش per ویزیتور هست؛ ابعاد partner و لغو و ویزیتِ خواسته‌شده در آن گزارش نیست.**

**شواهد کد:**
- `src/app/api/reports/route.ts:112-120` — `groupBy=visitor`: از سفارش‌های `DELIVERED/COMPLETED` (خط ۷۹) فقط `orders` (تعداد) و `revenueRls` per ویزیتور برمی‌گرداند؛ **بدون** تفکیک partner، **بدون** سفارش‌های CANCELLED، **بدون** تعداد ویزیت.
- UI همین گزارش: `src/components/app/ReportsView.tsx:34,37,58` — گزینهٔ «به تفکیک ویزیتور» با فیلتر from/to.
- مدل `Visit`: `schema.prisma:658-674` — `visitorId`، `customerId`، `result` (ORDERED | PAYMENT_COLLECTED | NO_ORDER | NOT_PRESENT در خط ۶۶۵) — **بدون productId و بدون partnerId** → «ویزیت per partner» مستقیماً قابل استخراج نیست؛ فقط ویزیت per مشتری داریم.
- نرخ تبدیل: فقط نمای خودِ ویزیتور — `src/components/app/VisitorApp.tsx:301` (`conversionPct`، «نرخ تبدیل بازدید»)؛ گزارش مدیریتیِ نرخ تبدیل جداگانه‌ای یافت نشد.
- قطعات join برای جدول خواسته‌شده در schema **موجودند**: `Order.visitorId` (`schema.prisma:429`)، `OrderItem.productId` (۴۶۱+)، `Product.partnerId` (۲۵۲)؛ و وضعیت `CANCELLED` هم واقعی است (`src/lib/orders.ts:19` در فهرست وضعیت‌ها + schema خط ۴۲۷ status رشته‌ای) — فقط گزارشِ join‌شده ساخته نشده.
- نکتهٔ دامنه: scoping شریک روی همین گزارش اعمال است — شریک اجازهٔ groupBy غیر از product/day را ندارد (`reports/route.ts:21-27`)؛ این گزارش مخصوص تیم داخلی است.

**نحوهٔ استفاده (وضع موجود):** گزارش‌ها → «فروش به تفکیک ویزیتور» با بازه (سفارش موفق + فروش ریالی per ویزیتور).

**پاسخ به جدول نمونهٔ کارفرما (ویزیتور × Partner × ویزیت/سفارش/فروش/لغو):** امروز **وجود ندارد**؛ ستون‌های سفارش/فروش/لغو per partner از دادهٔ موجود قابل ساخت است؛ ستون «ویزیت» per partner نیازمند تصمیم است (ویزیت به مشتری ثبت می‌شود نه به کالا؛ استناد partner به سفارش‌های همان مشتری، استنتاج/حدس می‌شود).

**شکاف:** groupBy=partner روی گزارش ویزیتور، شمارش CANCELLED، اتصال ویزیت به partner.
**پیشنهاد:** گزارش additive «عملکرد ویزیتور × شریک» از join `Order→items→product.partnerId` با چهار ستون (سفارش موفق/فروش/لغو/نرخ) — ۱-۲ روز؛ برای ستون ویزیت، `Visit.partnerId` nullable additive با ثبت هنگام بازدید (یا نمایش ویزیت per مشتری به‌جای per partner) — پیشنهاد تصمیم با کارفرما.

---

## ۷) هزینه‌های کسب‌وکار، قیمت تمام‌شده و سود فروش در بازه‌های زمانی

**وضعیت: نیمه‌کاره — ثبت هزینه بله؛ COGS بله؛ «گزارش سود خالص بازه‌ای کلی + per Partner در یک جدول» خیر.**

**شواهد کد:**
- مدل هزینه: `prisma/schema.prisma:614-620` — `Expense { category, amountRls, description, userId, createdAt }`؛ و دستهٔ `EXPENSE|SALARY` در Payment (`:604`) با دوبل‌نویسی Expense (`payments/route.ts:52-54`) → اجاره/حمل/حقوق با note ثبت می‌شوند.
- خواندن هزینه: `src/app/api/finance/route.ts:50,83` — `db.expense.aggregate({ where: { createdAt: { gte: startMonth } } })` → `monthExpensesRls` — **فقط ماه جاری**، بدون فیلتر from/to در این خروجی.
- COGS: از لات‌ها — `dashboard/route.ts:63` (کل کسب‌وکار، ماه جاری) و `partner-reports.ts` (per partner، بازهٔ دلخواه).
- فروش بازه‌ای دلخواه: `/api/reports?type=sales&from&to` (`route.ts:13-18`) با گروه‌بندی روز/کالا/مشتری/ویزیتور/منطقه؛ per Partner هم بازهٔ دلخواه در گزارش شریک.
- سود: `dashboard/route.ts:103` — `grossProfitMonthRls = فروش ماه − COGS ماه` (بدون کسر هزینه)؛ per partner: `grossEstimatedRls` بازهٔ دلخواه (بند ۴).
- `Receipt` (`schema.prisma:585-600`) و `CustomerLedger` (۵۵۵+) در محاسبهٔ سود نقش ندارند — سود تعهدی از سفارش است؛ آن دو برای مطالبات/گردش مشتری‌اند (`route.ts:62-73` گزارش مطالبات با مانده و آخرین دریافت).
- کسر حقوق در سود: چون Payment SALARY ردیف Expense می‌سازد، در یک P&L کلیِ آینده خودکار لحاظ می‌شود — اما چون آن گزارش هنوز ترکیبی نیست، امروز کسر نمی‌شود.

**پاسخ به جدول نمونهٔ کارفرما (بازه × فروش/COGS/هزینه/سود خالص/per partner):** امروز به‌صورت یکجا **وجود ندارد**؛ همهٔ اجزای داده‌اش موجود است (فروش بازه‌ای، COGS بازه‌ای per partner، Expense بازه‌ای از `Expense.createdAt`).

**نحوهٔ استفاده (وضع موجود):** هزینه: مالی → پرداخت (دستهٔ EXPENSE/SALARY)؛ COGS/سود کل: داشبورد؛ per partner: گزارش شریک با pl=1.

**شکاف:** P&L بازه‌ای ترکیبی (فروش − COGS − هزینه = سود خالص) با تفکیک per partner؛ انتخاب بازهٔ مالی (فصل/سال مالی).
**پیشنهاد:** همان endpoint پیشنهادی بند ۴ (`/api/reports/profit-loss?from&to`) + ستون per partner؛ همچنین بنا به STATUS، «فاکتور خرید رسمی» (فاز ۴: خرید و تأمین) بهای تمام‌شدهٔ واقعی لات را جایگزین ورود دستی costRls می‌کند و کیفیت سود تخمینی را به سود واقعی می‌رساند (۱-۲ هفته برای کل بستهٔ خرید).

---

## ۸) موارد از قلم افتاده — ارزیابی ۱۲ پیشنهاد + موارد تکمیلی

| # | مورد | وضعیت | شواهد کد | پیشنهاد | اولویت |
|---|---|---|---|---|---|
| 1 | موجودی per Partner | **پیاده‌سازی شده** | `partner-reports.ts:155-181` + `reports/route.ts:30-43` (فیلتر `partnerProductFilter`) + تب «موجودی» پنل شریک | — | — |
| 2 | انقضای per Partner | **پیاده‌سازی شده** | شیت `expiry` (`partner-reports.ts:575`) + `reports/route.ts:44-59` (nearExpiry/expired با افق ۹۰ روز) + تب «انقضا» | — | — |
| 3 | فروش per ویزیتور | **پیاده‌سازی شده** | `reports/route.ts:112-120` + `ReportsView.tsx:58` | افزودن تعداد لغو و partner (بند ۶ سند) | بالا |
| 4 | پورسانت ویزیتور | **وجود ندارد** | بدون مدل Commission (بند ۵) | موتور پورسانت کامل (۳-۵ روز) | بالا |
| 5 | تسویهٔ Partner («چقدر بدهکاریم») | **وجود ندارد** | مدل PartnerLedger در schema نیست (grep: صفر نتیجه)؛ `Payment.supplierId` فقط به `Supplier` وصل است (`schema.prisma:603`) نه Partner | مدل `PartnerLedger` additive + ثبت تحویل/پرداخت + گزارش مانده per شریک (۲-۳ روز) — مکمل مستقیم سود تخمینی | بالا |
| 6 | گزارش مالی کامل (سود خالص/نقدینگی) | **نیمه‌کاره** | اجزا هست (فروش/COGS/هزینه/دریافت‌ها)؛ ترکیب نیست (بند ۷)؛ STATUS: مالی ۹۰٪ (دفتر رسمی نیست) | endpoint P&L بازه‌ای + بعداً دفاتر رسمی (۱-۲ روز / دفاتر: طبق فاز ۴) | بالا |
| 7 | aging موجودی (کالای بی‌گردش) | **وجود ندارد** | فقط انقضا-محور است (`route.ts:44-59`)؛ آخرین حرکت لات گزارش نمی‌شود | گزارش «آخرین خروج per کالا» از `InventoryLedger` (۱-۲ روز) | متوسط |
| 8 | تحلیل ABC | **وجود ندارد** | grep ABC در src: بدون نتیجهٔ مرتبط | دسته‌بندی A/B/C از فروش بازهٔ ۹۰ روز (۱-۲ روز) | متوسط |
| 9 | راندمان/نرخ تبدیل ویزیتور | **نیمه‌کاره** | فقط self-view: `VisitorApp.tsx:301` (`conversionPct`)؛ گزارش مدیریتی ندارد | افزودن conversion per ویزیتور به گزارش عملکرد (نیم روز، پس از بند ۶ سند) | متوسط |
| 10 | RFM مشتریان | **وجود ندارد** | grep RFM: بدون نتیجه؛ داده لازم موجود است (سفارش per مشتری + `lastReceiptAt` در مطالبات `route.ts:66-73`) | امتیازدهی R/F/M در گزارش مشتریان (۱-۲ روز) | متوسط |
| 11 | پیش‌بینی فروش AI | **وجود ندارد** | لایهٔ AI فعلاً برای پارس سفارش است (`tests/unit/ai-parse.test.mts`، پنل یکپارچه‌سازی)؛ هیچ کد forecast | پس از انباشت دادهٔ ۶+ ماه؛ وابسته به کلید AI واقعی | پایین |
| 12 | مقایسه با دورهٔ قبل | **وجود ندارد** | گزارش‌ها فقط from/to دستی؛ داشبورد نمودار ۱۴ روزه دارد | افزودن «دورهٔ معادل قبلی» به پاسخ گزارش‌ها (۱ روز) | متوسط |

**موارد تکمیلی که امروز هست و کارفرما شاید نداند:** کم‌موجودی با `belowReorder` (`route.ts:51-56`)، مطالبات سررسید با مانده و آخرین دریافت (`route.ts:62-73`)، سقف اعتبار و `CREDIT_EXCEEDED` (تست‌های یکپارچه)، Audit کامل روی عملیات حساس، اعلان LOW_STOCK/EXPIRY رویدادمحور (`schema.prisma:705+` نوع‌های Notification)، بکاپ خودکار Drive + هشدار توقف.

---

## جدول خلاصهٔ پاسخ به ۷ سوال

| سوال | وضعیت یک‌خطی |
|---|---|
| ۱. چند شریک | چند Partner مستقل — سهم درصدی: ندارد — یک‌به‌یک User و Partner |
| ۲. چند انبار | کامل  (CRUD + انتقال FOR UPDATE + WH-MAIN/WH-BRANCH در seed) |
| ۳. فروش per Partner | کامل per Partner  — جدول تجمیعی همهٔ شرکا  |
| ۴. سود/زیان | per Partner بازهٔ دلخواه  (فرمول D3، شفافیت cogsUnavailable) — P&L کلی بازه‌ای  |
| ۵. حقوق ۰ + پورسانت | حقوق ۰ عملاً  — پورسانت خودکار  (فقط SaleTarget) |
| ۶. عملکرد ویزیتور × Partner | فروش/سفارش per ویزیتور  — partner/لغو/ویزیت  |
| ۷. هزینه + COGS + سود بازه‌ای | ثبت هزینه ، COGS ، P&L ترکیبی بازه‌ای  |

## نقشهٔ پیشنهادی (به‌ترتیب اولویت کسب‌وکار)

1. **P&L کلی بازه‌ای + تفکیک شرکا** — `GET /api/reports/profit-loss` (۱-۲ روز) — پاسخ هم‌زمان به سوال‌های ۳، ۴ و ۷.
2. **تسویهٔ Partner (PartnerLedger)** — ۲-۳ روز — جواب عملیاتی «چقدر به هر شریک بدهکاریم».
3. **موتور پورسانت** — ۳-۵ روز — تکمیل سوال ۵ با Snapshot و معکوس مرجوعی.
4. **گزارش عملکرد ویزیتور × شریک** (+ لغو و نرخ تبدیل) — ۱-۲ روز — تکمیل سوال ۶.
5. **گروه‌بندی partner در /api/reports** — نیم روز.
6. **aging / ABC / RFM / مقایسهٔ دوره** — هر یک ۱-۲ روز، پس از موارد بالا.
7. **PWA و پیش‌بینی AI** — پس از انباشت داده و پایداری عملیاتی (طبق نقشه راه STATUS).

همهٔ موارد ۱-۶ additive‌اند (بدون migration مخرب؛ فقط دو مورد نیاز به migration additive دارند: `PartnerLedger` و `CommissionRule`) و روی همین معماری گزارش/seed/تست‌های موجود سوار می‌شوند.
