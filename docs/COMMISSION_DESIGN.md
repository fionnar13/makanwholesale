# سند فاز ۰ — سیستم پورسانت چندشریکی + هزینه‌ها + تحلیل قیمت (COMMISSION_DESIGN)

> مخزن: `fionnar13/makanwholesale` | برنچ: `feat/commission-multi-partner` (از `main` در `530245c`)
> تاریخ تهیه: ۱۴۰۵/۰۹/۱۸ (۲۰۲۶-۱۲-۰۹ تهران) | درخواست‌دهنده: کارفرما (سند COMMISSION-PROMPT.md)
> قاعدهٔ اجرا: migration کاملاً additive، بدون تغییر رفتار قابلیت‌های موجود، همهٔ تست‌ها سبز پیش از commit، باندل فوری پس از هر commit.

---

## ۱) هدف

سه شفاف‌سازی در یک بستهٔ additive:
1. **پورسانت ویزیتور** بر اساس کالاهای فروخته‌شدهٔ هر شریک — با محاسبهٔ خودکار روی مسیر فروش.
2. **گزارش بدهی متقابل** «چه کسی به چه کسی چقدر بدهکار است» (مدیر ↔ شریک ↔ ویزیتور).
3. **کمک به قیمت‌گذاری** (تحلیل بهای تمام‌شده از لات‌ها) و **ثبت دسته‌بندی‌شدهٔ هزینه‌ها** + گزارش مالی جامع چندشریکی.

## ۲) پیش‌نیازهای اعلامی کارفرما — تأیید با شواهد

| پیش‌نیاز | وضعیت | شواهد |
|---|---|---|
| `530245c` روی GitHub | کامیت محلی HEAD و باندل‌شده (SHA256 باندل قبلی: `8fa9e3b4…`)؛ push/merge با کارفرماست | `git log -1`؛ باندل ۲۰۲۶-۱۲-۰۹ |
| `product.partnerId` پر است | بله — backfill فاز ۳ + seed | migration `20261130091000_phase3_partner_backfill`؛ `scripts/seed.ts:475-502` (اتصال کالاهای بی‌شریک به Partner پیش‌فرض) |
| `OrderStatus` شامل PAID/COMPLETED | بله | `src/lib/orders.ts:15-21` (`ORDER_STATUSES`) |

**نکتهٔ مهم دربارهٔ «خودم» (شریک اصلی):** در دادهٔ واقعی، کالاهای بدون شریک به «Partner پیش‌فرض» (متصل به کاربر ADMIN) تعلق دارند؛ پس ردیف «خودم» در گزارش‌ها همان Partner پیش‌فرض است (با نام و شناسهٔ واقعی)، نه `partnerId = null`. مقدار null فقط برای کالاهایی می‌ماند که به‌هیچ‌وجه شریک نداشته باشند (پس از seed عملاً نادر).

## ۳) تصمیم‌های طراحی (و دلایل انحراف از شبه‌کد پرامپت)

1. **پول با `Int` ریال، نه `Decimal`** — قاعدهٔ مستند پروژه (STATUS.md معماری): «مبالغ مالی Integer ریال». `OrderItem.lineTotalRls` در اسکیمای واقعی `Int` است (شبه‌کد پرامپت `.mul().div()` با آن کار نمی‌کند) و Decimal در JSON پرایسما به رشتهٔ `"5.00"` سری می‌شود و الگوی مشترک UI را می‌شکند. نتیجه:
   - `baseAmountRls Int`، `amountRls Int`، `minAmountRls Int?`، `maxAmountRls Int?`
   - نرخ: **`rateBp Int`** برحسب نقطهٔ پایه (۵۰۰ = ۵٪، ۵۵۰ = ۵٫۵٪؛ دقت ۰٫۰۱٪) — عدد صحیح، JSON-سازگار، بدون وابستگی Decimal.
   - فرمول: `amountRls = Math.round(baseAmountRls * rateBp / 10000)` — گرد کردن بانکی نیم‌بالا، یک‌جا در تابع خالص `calcCommissionAmount`.
2. **تجمیع per Partner در سطح سفارش، نه ساخت ردیف per Item** — قید `@@unique([orderId, visitorId, partnerId])` پرامپت با حلقهٔ per-item تناقض دارد (دو قلم از یک شریک = تخلف یکتایی). تابع `accrueCommissionsForOrder` اقلام را به‌ازای هر شریک جمع می‌کند و دقیقاً یک ردیف Commission per (سفارش، ویزیتور، شریک) می‌سازد.
3. **گیرندهٔ پورسانت** = `order.visitorId ?? order.createdById` — `visitorId` فقط برای ویزیتور واقعی ثبت می‌شود (`orders.ts:141-142`)؛ سفارش‌های مدیر/اپراتور به سازنده تعلق می‌گیرد. نقشِ قانون از نقش واقعی گیرنده خوانده می‌شود (VISITOR یا SALES_MANAGER و…)؛ اگر قانونی برای آن (شریک، نقش) نبود، پورسانتی ساخته نمی‌شود (رفتار پرامپت).
4. **نقاط تحریک — سه نقطهٔ واقعی، نه فقط transitionOrder:**
   - `transitionOrder` اکشن‌های `markPaid` (→ PAID) و `complete` (→ COMPLETED) — `orders.ts:227` و جدول TRANSITIONS خط ۲۰۶-۲۲۱.
   - مسیر نقدی راننده: `completeDelivery` در `deliveries.ts` (حدود خطوط ۲۵۸-۲۶۸) که سفارش نقدی را مستقیماً COMPLETED می‌کند — این مسیر از transitionOrder عبور نمی‌کند و بدون هوک از دست می‌رفت.
   - **معکوس:** اکشن `cancel` (که طبق TRANSITIONS از PAID هم مجاز است) همهٔ Commissionهای PENDING همان سفارش را `CANCELLED` می‌کند. `REJECTED` نیاز به معکوس ندارد (پورسانت فقط از PAID/COMPLETED ساخته می‌شود و reject فقط از SUBMITTED/RESERVED است).
   - Idempotency: اگر برای سفارش، پورسانت (غیر CANCELLED) موجود باشد، دوباره ساخته نمی‌شود؛ تسویهٔ دوبارهٔ همان سفارش ردیف تکراری نمی‌سازد.
5. **مرجوعی در این نسخه پورسانت را معکوس نمی‌کند** — خارج از دامنهٔ پرامپت؛ به‌عنوان محدودیت شناخته‌شده ثبت و برای فاز بعد پیشنهاد می‌شود (رویداد معکوس روی RESTOCK).
6. **محاسبهٔ مجدد (recalculate)** فقط PENDING را بازسازی می‌کند: حذف PENDINGهای بازهٔ سفارش‌های PAID/COMPLETED و اجرای دوبارهٔ accrual برای همان سفارش‌ها؛ ردیف‌های PAID دست‌نخورده می‌مانند.
7. **حداقل/حداکثر** مطابق شبه‌کد پرامپت روی «مبلغ پورسانت» اعمال می‌شود (نه مبلغ فروش): کمتر از min → ردیف ساخته نمی‌شود؛ بیشتر از max → سقف می‌خورد.
8. **قیمت مبنای تحلیل بهای تمام‌شده** = کمینهٔ `PriceRule` فعال با `scope='DEFAULT'` روی واحد پایه (`schema.prisma:285-306`)؛ آمار هزینه از `InventoryLot.costRls` با وزن `initialQtyBase` (حافظهٔ خرید)، به‌همراه last/min/max.

## ۴) مدل داده (additive — سه جدول جدید + دو ستون/رابطه)

```prisma
model CommissionRule {
  id            String    @id @default(cuid())
  partnerId     String?   // null = قانون پیش‌فرض همهٔ شرکا
  partner       Partner?  @relation("CommissionRules", fields: [partnerId], references: [id])
  role          String    // VISITOR | SALES_MANAGER | ...
  rateBp        Int       // نرخ برحسب نقطهٔ پایه: 500 = 5.00%
  minAmountRls  Int?      // حداقل مبلغ پورسانت برای اعمال (کمتر = رد)
  maxAmountRls  Int?      // سقف مبلغ پورسانت
  effectiveFrom DateTime  @default(now())
  effectiveTo   DateTime?
  isActive      Boolean   @default(true)
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  commissions   Commission[]
  @@index([partnerId, role, isActive, effectiveFrom])
}

model Commission {
  id             String          @id @default(cuid())
  orderId        String
  order          Order           @relation(fields: [orderId], references: [id])
  visitorId      String          // گیرنده — نام فیلد مطابق پرامپت؛ محتوا: فروشندهٔ سفارش
  visitor        User            @relation("VisitorCommissions", fields: [visitorId], references: [id])
  partnerId      String?
  partner        Partner?        @relation(fields: [partnerId], references: [id])
  ruleId         String?
  rule           CommissionRule? @relation(fields: [ruleId], references: [id])
  baseAmountRls  Int             // جمع lineTotalRls اقلام آن شریک در سفارش
  rateBp         Int             // نرخ اعمال‌شده (Snapshot)
  amountRls      Int             // مبلغ نهایی پس از min/max و گرد کردن
  role           String          // نقش گیرنده هنگام محاسبه (Snapshot)
  status         String          @default("PENDING") // PENDING | PAID | CANCELLED
  paidAt         DateTime?
  paidById       String?
  paidBy         User?           @relation("PaidCommissions", fields: [paidById], references: [id])
  notes          String?
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt
  @@unique([orderId, visitorId, partnerId])
  @@index([visitorId, status])
  @@index([partnerId, status])
  @@index([createdAt])
}

model ExpenseCategory {
  id        String    @id @default(cuid())
  name      String    @unique
  color     String?
  isActive  Boolean   @default(true)
  createdAt DateTime  @default(now())
  expenses  Expense[]
}
```

- `Expense.categoryId String?` + رابطهٔ `categoryRef` به ExpenseCategory (additive، nullable، بدون backfill اجباری).
- `Order.commissions Commission[]`، `Partner.commissionRules` و `Partner.commissions`، `User.visitorCommissions` / `User.paidCommissions` — فقط رابطهٔ معکوس؛ **هیچ ستون جدیدی روی جدول‌های موجود نیست**.
- `role` و `rateBp` روی Commission = Snapshot (تغییر قانون آتی، پورسانت‌های گذشته را بازنویسی نمی‌کند — هم‌راستا با فلسفهٔ Snapshot قیمت سفارش).
- migration: `prisma/migrations/20261209120000_commission_multi_partner/migration.sql` — سه `CREATE TABLE` + یک `ALTER TABLE "Expense" ADD COLUMN "categoryId"` + FK/INDEX؛ **بدون DROP و بدون تغییر ستون‌های موجود**.

## ۵) مجوزهای جدید (seed — مجموع ۳۸ → ۴۴)

| کد | برچسب | نقش‌ها |
|---|---|---|
| `commissions.view.own` | مشاهده پورسانت خود | VISITOR |
| `commissions.view.all` | مشاهده پورسانت همه | ADMIN، SALES_MANAGER |
| `commissions.pay` | ثبت پرداخت پورسانت | ADMIN، FINANCE_MANAGER |
| `commissions.manage` | مدیریت قوانین و محاسبهٔ مجدد | ADMIN |
| `finance.expenses.view` | مشاهده هزینه‌های کسب‌وکار | ADMIN، FINANCE_MANAGER، ACCOUNTANT |
| `finance.expenses.manage` | ثبت و ویرایش هزینه‌های کسب‌وکار | ADMIN، FINANCE_MANAGER |

Seed کاملاً idempotent/upsert است؛ اضافه‌شدن مجوز روی محیط‌های موجود هم اعمال می‌شود. **نقش PARTNER طبق قرارداد تست ۱۲ `partner-scope` دست‌نخورده می‌ماند** (دقیقاً ۴ مجوز own) — نمای «پورسانت ویزیتورها» در داشبورد شریک با مجوز موجود `reports.view.own` گیت می‌خورد و سرور آن را به `partnerId` خودِ شریک محدود می‌کند. `commissions.view.all` در آرایهٔ SALES_MANAGER پیش از `partners.manage` درج شده تا قرارداد تست ۱۲ (آخرین عضو) حفظ شود. دسترسی پنل «مدیریت داده‌ها» (App.tsx خط ۱۱۶) به `['ADMIN','SALES_MANAGER','FINANCE_MANAGER','ACCOUNTANT']` باز می‌شود و هر تبِ جدید با مجوز خودش گیت می‌خورد (تب overview فقط با users.manage).

## ۶) منطق محاسبه (توابع خالص در `src/lib/commissions.ts`)

- `resolveRule(rules, partnerId, role, date)` — اول قانون Partner-specific، بعد پیش‌فرض (`partnerId=null`)؛ فقط `isActive` و داخل پنجرهٔ اعتبار؛ تقدم با `effectiveFrom` جدیدتر.
- `calcCommissionAmount(baseRls, rateBp, minRls, maxRls)` — گرد کردن + min (رد) + max (سقف).
- `aggregateItemsByPartner(items)` — جمع `lineTotalRls` به‌ازای هر `product.partnerId ?? null`.
- `pickRecipient` / `pickRecipientRole` — گیرنده = `visitorId ?? createdById`؛ نقش با اولویت VISITOR → SALES_MANAGER → الفبایی.
- `accrueCommissionsForOrder(tx, orderId)` — گارد idempotency + resolve قانون per شریک + create؛ خروجی: تعداد ساخته‌شده/ردشده.
- `cancelCommissionsForOrder(tx, orderId, note)` — `updateMany status PENDING → CANCELLED`.
- `recalculateCommissions(db, from, to)` — ترنزکشن per سفارش: حذف PENDING → accrue مجدد.
- `parseCommissionFilters` / `commissionWhere` / `aggregateByVisitorPartner` — مشترک مسیرهای summary/report/me.

## ۷) APIها

### ۷.۱) پورسانت
| متد | مسیر | مجوز | توضیح |
|---|---|---|---|
| GET | `/api/commissions/me` | `commissions.view.own` | پورسانت خودِ کاربر (`visitorId = user.id`) با فیلتر from/to/status + خلاصهٔ paid/pending |
| GET | `/api/commissions` | `commissions.view.all` | فهرست همه؛ فیلتر visitorId/partnerId/from/to/status |
| GET | `/api/commissions/summary` | `commissions.view.all` | خلاصهٔ Visitor × Partner (فروش پایه، پورسانت، PAID، PENDING) + جمع کل |
| POST | `/api/commissions/[id]/pay` | `commissions.pay` | PENDING → PAID با paidAt/paidById + Audit؛ 409 ALREADY_SETTLED برای غیر PENDING |
| POST | `/api/commissions/recalculate?from=&to=` | `commissions.manage` | بازهٔ الزامی؛ فقط PENDING بازسازی، PAID دست‌نخورده |
| GET | `/api/commissions/report` | `commissions.view.all` یا `reports.view.own` | «چه کسی به چه کسی چقدر» به شکل byPartner[].visitorCommissions[]؛ برای شریک فقط اسلایس خودش + Audit |

### ۷.۲) قوانین پورسانت
GET/POST `/api/commission-rules`، GET/PUT/DELETE `/api/commission-rules/[id]` — همه با `commissions.manage`؛ DELETE برای قانونِ دارای سابقه، غیرفعال‌سازی منطقی (`isActive=false`) انجام می‌دهد (حفظ Snapshot)؛ بدون سابقه حذف واقعی.

### ۷.۳) هزینه‌ها
| متد | مسیر | مجوز |
|---|---|---|
| GET/POST | `/api/expenses` | `finance.expenses.view` / `finance.expenses.manage` |
| PUT/DELETE | `/api/expenses/[id]` | `finance.expenses.manage` |
| GET/POST | `/api/expenses/categories` | view / manage |
| GET | `/api/expenses/report?from&to` | view — تجمیع ماهانه per دسته + جمع بازه |

هزینه‌های مسیر قدیم (Payment دستهٔ EXPENSE/SALARY) بدون categoryId در گزارشِ «بدون دسته» می‌آیند — هیچ مهاجرت داده‌ای لازم نیست.

### ۷.۴) تحلیل قیمت
- GET `/api/pricing/cost-analysis?productId=&targetMargin=25` و `/api/pricing/cost-analysis/batch?productIds=a,b` — مجوز `products.view`.
- خروجی مطابق پرامپت: `averageCost/lastCost/min/max/currentPrice/currentMargin/suggestedPrice/marginAnalysis/lots` — ریال؛ برای کالای بدون لاتِ هزینه‌دار، `averageCost=null` و پیشنهاد قیمت صادر نمی‌شود (بدون حدس).

### ۷.۵) گزارش جامع چندشریکی
- GET `/api/reports/multi-partner?from=&to=` — تیم داخلی `reports.view`؛ شریک `reports.view.own` (فقط اسلایس خودش؛ `totalExpensesRls=null` برای شریک).
- `summary`: totalSalesRls/totalCogsRls/totalCommissionsRls/totalExpensesRls/netProfitRls/netMarginPct — و `byPartner[]`: فروش/COGS (از `buildPartnerReport` با `pl=1` — همان موتور راستی‌آموزدهٔ فاز ۳)/پورسانت‌های بازه و شکست ویزیتورها.

## ۸) UI

| نما | محل | محتوا |
|---|---|---|
| «پورسانت من» | تب جدید `VisitorApp` | جدول (تاریخ، شریک، مبلغ فروش، نرخ، پورسانت، وضعیت) + خلاصهٔ مجموع/پرداخت‌شده/در انتظار + فیلتر بازه و وضعیت |
| CommissionsView | تب «پورسانت» در `AdminDataView` (`commissions.view.all`) | جدول Visitor×Partner + ثبت پرداخت + محاسبهٔ مجدد بازه‌ای + خلاصه |
| CommissionRulesView | تب «قوانین پورسانت» در `AdminDataView` (`commissions.manage`) | CRUD قانون: شریک/پیش‌فرض، نقش، نرخ (٪)، min/max، بازهٔ اعتبار، فعال |
| ExpensesView | تب «هزینه‌ها» در `AdminDataView` (`finance.expenses.*`) | CRUD هزینه + مدیریت دسته‌ها + گزارش ماهانه per دسته |
| دیالوگ «تحلیل قیمت» | `CatalogView` | بهای تمام‌شده/قیمت فعلی/حاشیه/پیشنهاد |
| PartnerCommissionView | تب «پورسانت ویزیتورها» در `PartnerDashboard` | «چقدر به هر ویزیتور بدهکارم» + تاریخچهٔ پرداخت‌ها (scoping خودش) |

## ۹) تست‌ها

- **واحد** (`tests/unit/commission-math.test.mts` + `tests/unit/cost-analysis-math.test.mts`): resolveRule (partner vs default، پنجرهٔ اعتبار، غیرفعال، تقدم)، calcCommissionAmount (نرخ، گرد کردن، min/max، ورودی نامعتبر)، aggregateItemsByPartner، pickRecipient/Role؛ آمار بهای تمام‌شده (میانگین موزون/last/min/max/حاشیه/پیشنهاد).
- **یکپارچه** (`tests/integration/commission-flow.test.mts` — سطح کتابخانه): سفارش دو شریک + کالای بی‌شریک → markPaid → سه ردیف با مبالغ درست؛ idempotency در complete؛ cancel از PAID → CANCELLED؛ recalc با قانون جدید (PAID دست‌نخورده)؛ گزارش aggregate؛ شبیه‌سازی مسیر راننده. CRUD مسیرها در smoke پوشش داده می‌شود.
- **دود**: بخش ۲۱ smoke — ۱۱ چک (قانون ۵٪، فهرست/خلاصه/قوانین، دسته+هزینه+گزارش، تحلیل قیمت، گزارش چندشریکی، گارد 403 ویزیتور، me خالی شریک) — آخرین اجرا روی دیتابیس تازه: ۷۷/۷۷ PASS (exit 0).

## ۱۰) سناریوی مثال پرامپت — ردیابی در سیستم

قانون پیش‌فرض `rateBp=500` برای VISITOR. سفارش احمد با اقلام از الف (۱۰۰M) و ب (۵۰M) و پیش‌فرض (۲۰۰M) → `markPaid` → accrual: سه ردیف (سفارش، احمد، الف/ب/پیش‌فرض) با مبالغ ۵M/۲٫۵M/۱۰M. گزارش summary: جمع per شریک الف=۹M (با سفارش رضا)، per ویزیتور احمد=۱۷٫۵M. پرداخت جزئی (۲٫۵M ب) → status آن ردیف PAID و در گزارش «پرداخت‌شده» جدا می‌شود.

## ۱۱) محدودیت‌های شناخته‌شده

1. مرجوعی، پورسانت را معکوس نمی‌کند (فاز بعد — رویداد معکوس روی RESTOCK).
2. پورسانت در لحظهٔ PAID/COMPLETED بر پایهٔ Snapshot اقلام است؛ recalc فقط PENDING را تغییر می‌دهد.
3. سفارش‌های داخلی بدون visitorId به سازنده تعلق می‌گیرد؛ اگر قانونی برای نقش او نباشد، پورسانتی ساخته نمی‌شود (بدون خطا).
4. دسترسی FINANCE_MANAGER/ACCOUNTANT به پنل مدیریت داده‌ها باز می‌شود اما فقط تب‌های مجازشان را می‌بینند (overview با users.manage گیت می‌خورد).
