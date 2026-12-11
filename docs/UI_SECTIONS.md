# نقشهٔ بخش‌های رابط کاربری — نسخهٔ فعلی (Classic) برای بازطراحی کارفرما

> شاخه: `main` | تاریخ: ۱۴۰۵/۰۹/۲۰ (۲۰۲۶-۱۲-۱۱) | شاخهٔ Tunely حذف شده است
> هدف: کارفرما هر بخش را با کلاس‌های فعلی‌اش ببیند و طرح جدید را **دقیقاً برای همین بخش‌ها** تحویل دهد.
> سند مکمل: `docs/DESIGN_WORKFLOW.md` (روش تحویل طرح) و `public/design-reference/dashboard-current.html` (نمونهٔ زندهٔ داشبورد)

---

## ۰) معماری فنی و توکن‌های طراحی (نقطهٔ شروع هر طرح)

| مورد | مقدار فعلی |
|---|---|
| فریم‌ورک | Next.js 16 (App Router) + React 19 + TypeScript |
| استایل | **Tailwind CSS 4** + متغیرهای CSS به سبک shadcn/ui (`@theme inline`) |
| فونت | **Vazirmatn** (از پکیج npm، بارگذاری در `src/app/layout.tsx`) |
| جهت | **RTL کامل** — همهٔ فاصله‌ها منطقی یا فیزیکی (`ml-1` برای آیکون، `text-right`) |
| اعداد و مبلغ | ارقام فارسی با `Intl.NumberFormat('fa-IR')` — مبالغ همیشه «تومان» |
| آیکون‌ها | `lucide-react` (stroke 2px، `h-4 w-4` یا `h-3.5 w-3.5`) |
| کامپوننت پایه | کیت shadcn/ui در `src/components/ui/` (۴۰ فایل) |
| شعاع پیش‌فرض | `--radius: 0.625rem` → کارت `rounded-xl`، دکمه/ورودی `rounded-md` |

### فایل تعریف توکن‌ها: `src/app/globals.css`

| متغیر | مقدار oklch | معادل پالت | کاربرد فعلی |
|---|---|---|---|
| `--primary` | `oklch(0.596 0.145 163.225)` | **emerald-600 ≈ `#059669`** | دکمه اصلی، آیتم فعال منو، بج، آواتار |
| `--primary-foreground` | `oklch(0.985 0 0)` | سفید | متن روی primary |
| `--ring` | `oklch(0.696 0.17 162.48)` | emerald-500 ≈ `#10b981` | حلقهٔ فوکوس |
| `--background` | `oklch(1 0 0)` | سفید | پس‌زمینهٔ body |
| `--foreground` | `oklch(0.145 0 0)` | neutral-950 ≈ `#0a0a0a` | متن اصلی |
| `--card` | `oklch(1 0 0)` | سفید | همهٔ کارت‌ها و جدول‌ها |
| `--muted` / `--secondary` | `oklch(0.97 0 0)` | neutral-100 ≈ `#f5f5f5` | سرستون جدول، بج ثانویه |
| `--muted-foreground` | `oklch(0.556 0 0)` | neutral-500 ≈ `#737373` | متن کم‌رنگ |
| `--destructive` | `oklch(0.577 0.245 27.325)` | red-500 ≈ `#ef4444` | دکمهٔ حذف، خطا |
| `--sidebar` | `oklch(0.205 0 0)` | neutral-900 ≈ `#171717` | **سایدبار و هدر تیره** |
| `--sidebar-foreground` | `oklch(0.97 0 0)` | روشن | متن روی سایدبار |
| `--sidebar-accent` | `oklch(0.32 0 0)` | خاکستری تیره | hover آیتم منو |
| `--border` / `--input` | `oklch(0.922 0 0)` | neutral-200 ≈ `#e5e5e5` | حاشیه‌ها |

پس‌زمینهٔ پوستهٔ برنامه با کلاس `bg-stone-100` (`#f5f5f4` گرم) داده می‌شود — کارت‌های سفید روی زمینهٔ سنگی.

---

## ۱) پوستهٔ اپلیکیشن (App Shell)

### 1.1 Layout ریشه
- **File:** `src/components/app/App.tsx` (خط ۳۵۳)
- **Description:** کل پوسته — هدر بالا، سایدبار تیره در ابتدای خط RTL، محتوای اسکرول‌شونده؛ ارتفاع همیشه `h-dvh` بدون اسکرول صفحه.
- **Classes:** `h-dvh overflow-hidden flex flex-col bg-stone-100`

### 1.2 Header (Topbar)
- **File:** `src/components/app/App.tsx` (خط ۳۵۵)
- **Description:** نوار بالای صفحه — تیره (هم‌رنگ سایدبار)؛ شامل دکمهٔ منوی موبایل، لوگو و نام سایت، جستجوی سراسری، زنگ اعلان‌ها (با شمارندهٔ قرمز)، منوی حساب کاربری.
- **Classes:** `sticky top-0 z-40 h-14 bg-sidebar text-sidebar-foreground shadow-sm flex items-center gap-3 px-3 md:px-5`
- جزئیات: جستجو `flex items-center gap-2 rounded-lg bg-sidebar-accent px-3 h-9 text-sm` — شمارندهٔ اعلان `absolute -top-0.5 -left-0.5 grid place-items-center h-5 min-w-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold`

### 1.3 Sidebar دسکتاپ
- **File:** `src/components/app/App.tsx` (خط ۴۸۱) + `SidebarNav` (خط ۵۵۳)
- **Description:** منوی عمودی تیره، عرض ثابت، اسکرول نامرئی؛ گروه‌بندی ۴گانه: عملیات روزانه / پایه و کاتالوگ / مالی و تحلیل / سیستم (۲۲ آیتم، از `NAV` در همین فایل).
- **Classes:** `hidden lg:flex flex-col w-60 shrink-0 bg-sidebar text-sidebar-foreground overflow-hidden`
- گروه: `px-2 pb-1.5 text-[10px] font-bold text-sidebar-foreground/50 tracking-wide`
- آیتم منو: `group flex items-center gap-2.5 rounded-lg px-2 h-10 text-sm transition-colors` + فعال: `bg-primary text-primary-foreground font-medium` + عادی: `text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground`
- قاب آیکون: `grid place-items-center h-7 w-7 rounded-lg shrink-0` + فعال `bg-white/20 text-white` + عادی: رنگ تُن‌محور از `ICON_TONE` (مثلاً `bg-emerald-100 text-emerald-700`)

### 1.4 Sidebar موبایل (Sheet)
- **File:** `src/components/app/App.tsx` (خط ۳۶۳)
- **Description:** همان منو در کشوی Radix از سمت راست، زیر `lg` نمایان.
- **Classes:** `bg-sidebar text-sidebar-foreground border-sidebar-border p-0 w-72 flex flex-col overflow-hidden scrollbar-none`

### 1.5 Main + Container + Footer
- **File:** `src/components/app/App.tsx` (خط ۴۸۷)
- **Description:** محتوای هر View داخل ظرف مرکزی با حداکثر عرض ۱۴۰۰؛ فوتر ثابت پایین همهٔ صفحات.
- **Classes:** `main: flex-1 min-w-0 overflow-y-auto scrollbar-none` — container: `p-4 md:p-6 max-w-[1400px] mx-auto` — footer: `mt-auto pt-8 pb-4 text-center text-xs text-stone-400`

### 1.6 جستجوی سراسری (Dialog)
- **File:** `src/components/app/App.tsx` (خط ۴۹۸)
- **Description:** مودال جستجوی مشتری/کالا/سفارش با نتیجه‌های گروه‌بندی‌شده.
- **Classes:** `DialogContent: p-0 max-w-xl` — ردیف نتیجه: `w-full text-right px-3 py-2 rounded-lg hover:bg-stone-100`

---

## ۲) کیت مشترک (`src/components/app/kit.tsx`) — Used در همهٔ صفحات

### 2.1 PageHeader (سرصفحهٔ هر صفحه)
- **Classes:** `flex flex-wrap items-start justify-between gap-3 mb-5` — عنوان: `text-xl font-bold` — توضیح: `text-sm text-muted-foreground mt-1` — ناحیهٔ دکمه‌ها: `flex flex-wrap items-center gap-2`

### 2.2 StatCard (کارت آمار/KPI)
- **File:** `kit.tsx` (خط ۳۰۴)
- **Description:** کارت شاخص با نوار رنگی بالای کارت بر اساس وضعیت (خوب/هشدار/بد).
- **Classes:** `rounded-xl border border-t-4 bg-card p-4 shadow-sm` — تُن‌ها: `border-t-stone-300` | `border-t-emerald-500` | `border-t-amber-500` | `border-t-rose-500` — برچسب: `text-xs text-muted-foreground` — مقدار: `text-lg font-bold mt-1.5` — راهنما: `text-xs text-muted-foreground mt-1`

### 2.3 DataTable (جدول استاندارد)
- **File:** `kit.tsx` (خط ۳۷۲)
- **Description:** قاب کارت‌مانند دور جدول؛ سرستون خاکستری روشن، ردیف‌ها با خط زیرین و hover ملایم.
- **Classes:** قاب: `rounded-xl border bg-card overflow-hidden` — سرستون: `bg-stone-50 hover:bg-stone-50`

### 2.4 StatusBadge (نشان وضعیت سفارش/مأموریت)
- **File:** `kit.tsx` (خط ۲۷۵) + نقشهٔ رنگ‌ها در `src/lib/format.ts` (خط ۱۴۷)
- **Classes:** پایه: `inline-flex items-center rounded-md border border-transparent px-2 py-0.5 text-xs font-medium` — نقشه: `SUBMITTED: bg-amber-100 text-amber-800` | `CONFIRMED: bg-emerald-100 text-emerald-800` | `PAID: bg-emerald-600 text-white` | `DISPATCHED: bg-violet-100 text-violet-800` | `CANCELLED: bg-rose-100 text-rose-800` | … (۱۹ وضعیت)

### 2.5 وضعیت‌های خالی/خطا/بارگذاری
- **Classes:** خالی: `flex flex-col items-center justify-center gap-2 py-12 text-muted-foreground` — خطا: `text-sm text-rose-600` — Skeleton: `h-4 w-full max-w-24` (در جدول)

### 2.6 Field (برچسب فرم)
- **Classes:** `grid gap-1.5` — برچسب: `text-xs font-medium text-muted-foreground` — اجباری: `<span className="text-rose-500">*</span>`

### 2.7 UserAvatar
- **Classes:** `grid place-items-center rounded-full bg-emerald-600 text-white font-bold shrink-0 h-7 w-7 text-xs`

---

## ۳) کیت پایهٔ shadcn/ui (`src/components/ui/`)

| کامپوننت | File | کلاس‌های کلیدی |
|---|---|---|
| Button | `ui/button.tsx` | پایه: `inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium h-9 px-4 py-2` — primary: `bg-primary text-primary-foreground shadow-xs hover:bg-primary/90` — outline: `border bg-background hover:bg-accent` — ghost: `hover:bg-accent` — destructive: `bg-destructive text-white` |
| Card | `ui/card.tsx` | `bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm` |
| Input | `ui/input.tsx` | `h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs` + فوکوس: `focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]` |
| Table | `ui/table.tsx` | جدول: `w-full caption-bottom text-sm` — ردیف: `hover:bg-muted/50 border-b transition-colors` — سلول: `p-2 align-middle whitespace-nowrap` — سرستون: `h-10 px-2 text-left font-medium` |
| Badge | `ui/badge.tsx` | `inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium` |
| Dialog | `ui/dialog.tsx` | مودال مرکز با backdrop تیره؛ اندازه‌های پرکاربرد در Viewها: `max-w-md` تا `max-w-3xl max-h-[92vh] overflow-y-auto` |
| Select / Switch / Tabs / Popover / DropdownMenu / Sheet | `ui/*.tsx` | استاندارد shadcn بدون سفارشی‌سازی رنگ؛ همه با توکن‌های جدول ۰ |

---

## ۴) صفحات اصلی (Views) — همه در `src/components/app/`

> الگوی مشترک همهٔ صفحات: `PageHeader` → نوار فیلتر (`flex flex-wrap items-end gap-2 mb-3`) → کارت آمار (`grid grid-cols-2 md:grid-cols-4 gap-3`) → `DataTable` یا جدول دستی (`rounded-xl border overflow-x-auto` + سرستون `bg-muted/50 text-xs text-muted-foreground`)

### 4.1 Dashboard (داشبورد) — ⭐ نمونهٔ زنده در `public/design-reference/dashboard-current.html`
- **File:** `src/components/app/DashboardView.tsx`
- **Description:** ۸ کارت KPI، نوار وضعیت ۱۲گانهٔ سفارش‌ها، نمودار سطحی ۱۴روزه (recharts)، جدول کم‌موجودی، فهرست انقضا، جدول عملکرد ویزیتورها.
- **Classes:** شبکهٔ KPI: `grid grid-cols-2 md:grid-cols-4 gap-3` — پنل: `rounded-xl border bg-card p-4` — چیپ وضعیت: `flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 bg-stone-50` — نمودار: رنگ‌های `#059669` (فروش) و `#d97706` (وصول) روی شبکهٔ `#e7e5e4`

### 4.2 Orders (سفارش‌ها)
- **File:** `src/components/app/OrdersView.tsx`
- **Description:** فیلتر شماره سفارش (`mb-3 max-w-56`)، برد کرال در ۶ ستون (`grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3` هر ستون `rounded-xl border p-2`)، جدول سفارش‌ها با `StatusBadge`، مودال ایجاد سفارش.
- **Classes:** فیلتر: `h-8 text-xs w-36` — شماره سفارش: `font-mono text-xs hover:underline`

### 4.3 OrderCreateDialog (ثبت سفارش)
- **File:** `src/components/app/OrderCreateDialog.tsx`
- **Classes:** `max-w-3xl max-h-[92vh] overflow-y-auto` — فیلد کالا: `grid sm:grid-cols-4 gap-2 items-end` — خلاصه: `rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2 text-xs`

### 4.4 Customers (مشتریان)
- **File:** `src/components/app/CustomersView.tsx`
- **Description:** جدول مشتریان با کد (`font-mono text-xs`)، ماندهٔ بدهی رنگی (`text-sm font-bold` سبز/سرخ)، مودال تفصیل دوستونه (`grid sm:grid-cols-2 gap-3`).
- **Classes:** جستجو: `mb-3 max-w-64`

### 4.5 Catalog (کاتالوگ محصولات)
- **File:** `src/components/app/CatalogView.tsx`
- **Description:** جدول کالاها با موجودی/نقطهٔ سفارش و برچسب‌های تُن‌محور (`flex flex-wrap gap-1`)، موجودی بحرانی سرخ.
- **Classes:** `text-xs font-bold text-emerald-700` — `text-sm font-bold` با شرط `rose-600`

### 4.6 Inventory (انبار و موجودی)
- **File:** `src/components/app/InventoryView.tsx`
- **Classes:** جستجو `mb-3 max-w-56`، فیلترچیپ‌ها `mb-3 flex flex-wrap gap-2 max-w-96`، تعداد بحرانی `text-sm font-black` + بج `border-transparent bg-rose-100 text-rose-800`، کد بچ `font-mono text-[11px]`

### 4.7 Deliveries (مأموریت‌های پخش)
- **File:** `src/components/app/DeliveriesView.tsx`
- **Description:** ۵ کارت خلاصه (`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-5`، هرکدام `rounded-xl border p-3`)، تب‌های وضعیت (`h-11 max-w-md grid grid-cols-2`)، شمارنده روی آیکون (`rounded-full bg-orange-100 text-orange-800 px-1.5 text-[10px] font-bold`).
- **Classes:** کد مأموریت `font-mono text-xs`

### 4.8 Returns (مرجوعی)
- **File:** `src/components/app/ReturnsView.tsx`
- **Classes:** مودال `max-w-xl max-h-[92vh] overflow-y-auto`، فهرست اقلام `rounded-xl border overflow-hidden` با زمینهٔ `bg-stone-50`، توضیح کوتاه `text-xs text-muted-foreground line-clamp-1`

### 4.9 Finance (مالی و حساب‌ها)
- **File:** `src/components/app/FinanceView.tsx`
- **Description:** ۴ کارت KPI، پنل هشدار بدهی‌های سرخ‌گون (`rounded-xl border border-rose-200 bg-rose-50`، سرصفحه `px-4 py-2.5 text-sm font-bold text-rose-800 border-b border-rose-200`، ردیف `bg-rose-100/50`)، پنل عادی با سرصفحهٔ `bg-stone-50`.

### 4.10 Expenses / Commissions / CommissionRules
- **File:** `src/components/app/ExpensesView.tsx`، `CommissionsView.tsx`، `CommissionRulesView.tsx`
- **Classes:** الگوی مشترک: نوار دورهٔ مالی `flex flex-wrap items-end gap-2 mb-3` + `h-8 text-xs w-36`، KPI دوتایی `grid grid-cols-2 gap-2 mb-3`، جدول `rounded-lg border overflow-x-auto mb-5` + سرستون `bg-muted/50 text-xs text-muted-foreground` + سلول `p-2 text-right`، سطر فعال با `border-t` رنگی

### 4.11 Reports (گزارش‌ها)
- **File:** `src/components/app/ReportsView.tsx`
- **Classes:** چیپ‌های انتخاب گزارش `flex flex-wrap gap-2 mb-4`، خروجی هر گزارش در پنل `rounded-xl border bg-card p-4`

### 4.12 Visits (بازدیدها و حضور)
- **File:** `src/components/app/VisitsView.tsx`
- **Classes:** سه پنل `grid lg:grid-cols-3 gap-4 mb-5` (هرکدام `rounded-xl border bg-card p-4`)، سرصفحهٔ پنل `text-sm font-bold mb-2`

### 4.13 Messages (پیام‌ها)
- **File:** `src/components/app/MessagesView.tsx`
- **Description:** چت دوپنلی — فهرست مخاطبان + رشتهٔ پیام.
- **Classes:** `grid md:grid-cols-[280px_1fr] gap-4 h-[calc(100vh-260px)] min-h-96` — ردیف مخاطب: `w-full text-right px-4 py-3 border-b hover:bg-stone-50` + انتخاب‌شده با شرط — شمارندهٔ نخوانده: `border-transparent bg-rose-500 text-white text-[10px]`

### 4.14 Users (کاربران و نقش‌ها)
- **File:** `src/components/app/UsersView.tsx`
- **Classes:** جدول با ستون چسبان راست: `sticky right-0 bg-stone-50 min-w-32` (سرستون) / `sticky right-0 bg-card text-xs min-w-32` (سلول)، بج‌های نقش `flex flex-wrap gap-1`

### 4.15 Territories / Suppliers / Audit
- **File:** `TerritoriesView.tsx`، `SuppliersView.tsx`، `AuditView.tsx`
- **Classes:** مودال‌های فرم `max-w-lg max-h-[92vh] overflow-y-auto` و `grid grid-cols-2 gap-2`؛ Audit با کدهای `font-mono text-[11px]`

### 4.16 Integrations (تنظیمات یکپارچه‌سازی)
- **File:** `src/components/app/IntegrationsView.tsx` (۱۱۴۲ خط — پنل تب‌دار بزرگ: تلگرام/گوگل‌درایو/شیت/هوش مصنوعی/وب‌سایت/صفحهٔ ورود)
- **Classes:** راهنمای هر تب: `px-3 pb-3 pt-1 text-[12px] leading-6 text-stone-600 space-y-1.5` — کادر وضعیت: `flex items-start gap-2 rounded-lg border px-3 py-2 text-xs` — نقطهٔ وضعیت: `mt-1 h-2 w-2 shrink-0 rounded-full` — بج وصل: `gap-1 bg-emerald-100 text-emerald-800`

### 4.17 AdminData (پنل مدیریت داده‌ها)
- **File:** `src/components/app/AdminDataView.tsx` (۱۹۶۸ خط)
- **Description:** شبکهٔ کارت ابزارها (`grid gap-3 sm:grid-cols-2 lg:grid-cols-3`)؛ هر کارت `rounded-xl border bg-card p-4 text-right shadow-sm transition-colors`؛ اسکلت لودینگ `h-24 rounded-xl bg-stone-100 animate-pulse`

---

## ۵) صفحات نقش‌محور (خارج از پوستهٔ مدیریت)

### 5.1 PartnerDashboard / PartnerReportView / PartnerReportPanel
- **File:** `PartnerDashboard.tsx` (۲۲ خط — ر wrapper)، `PartnerReportView.tsx`، `PartnerReportPanel.tsx`
- **Classes:** نوار ابزار `flex flex-wrap items-center gap-2 mb-3` + `w-36 h-9 text-xs`؛ دکمهٔ ارسال `h-9 border-emerald-200 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900`؛ جدول پورسانت `grid grid-cols-3 gap-2 mb-2`؛ بج فعال `border-transparent text-[10px]` تُن‌محور

### 5.2 VisitorApp (اپ ویزیتور — موبایل)
- **File:** `src/components/app/VisitorApp.tsx`
- **Classes:** قاب موبایل `mx-auto max-w-md pb-8`، شبکهٔ منو `w-full grid` چندستونه شرطی، کارت‌ها `rounded-xl border bg-card p-3`، `flex items-start justify-between`

### 5.3 DriverApp (اپ راننده — موبایل)
- **File:** `src/components/app/DriverApp.tsx`
- **Classes:** `mx-auto max-w-md pb-8`، تب‌های پایین `w-full grid grid-cols-2 h-11`، کارت مأموریت `grid gap-3`، دکمهٔ بازگشت `h-9 px-2.5 rounded-lg text-xs text-muted-foreground flex items-center gap-1 hover:bg-stone-100`

### 5.4 Storefront (فروشگاه محصولات)
- **File:** `StorefrontView.tsx`، `StoreHero.tsx`، `StoreCompare.tsx`، `StoreOrderCart.tsx`، `StoreShared.tsx`
- **Classes:** هدر گرادیانتی: `rounded-2xl overflow-hidden bg-gradient-to-l from-emerald-800 via-emerald-600 to-teal-500 text-white shadow-md mb-5` + داخل: `p-5 md:p-6 flex flex-col md:flex-row md:items-center gap-4` — جستجو روی گرادیانت: `bg-white/95 text-stone-800 border-0 pr-9 placeholder:text-stone-400` — هیرو: عنوان `text-lg sm:text-xl md:text-2xl font-black text-white leading-8`، CTA `rounded-full bg-white/95 text-stone-900 text-xs font-bold px-4 py-2 hover:bg-emerald-50`، نقطه‌های اسلایدر `h-1.5 rounded-full transition-all duration-300` — مقایسه قیمت: `max-w-5xl max-h-[92vh] overflow-auto` — سبد خرید: `max-w-2xl max-h-[92vh] overflow-y-auto`
- **پوستهٔ Liquid (فقط `data-lg="on"`):** بنر پیش‌فرض → `.lg-hero` با `.lg-hero__title` و حباب‌های `.lg-bubble .lg-float` (§5.4 کیت) — فیلتر دسته‌بندی/برند → دو `SelectTrigger.lg-chip` (حالت فعال `.is-active`) با منوی `SelectContent.lg-glass` و گزینه‌های `SelectItem.lg-option`؛ قواعد CSS در `liquid-glass-theme.css` §۱۳ (جایگزین ردیف‌های چیپ سبز قبلی) — چیپ‌های وضعیت داشبورد: `.lg-chips > .lg-chip` + شمارندهٔ `.lg-chip__count`

### 5.5 VisitorCommissionsView
- **File:** `src/components/app/VisitorCommissionsView.tsx`
- **Classes:** سه KPI `grid grid-cols-3 gap-2 mb-3` + جدول پورسانت با الگوی استاندارد

---

## ۶) صفحهٔ ورود (طرح ثابت bonakdari — خارج از پوسته)

### 6.1 Login
- **File:** `src/components/app/Login.tsx`
- **Description:** دوستونه (در RTL: ستون معرفی راست، ستون فرم چپ)؛ رنگ/شفافیت/محو کارت و متن‌ها از پنل مدیریت تنظیم می‌شود؛ نسخهٔ موبایل با گرادیانت متحرک.
- **Classes:** پوسته: `h-dvh overflow-hidden flex bg-stone-100` — لوگو: `h-12 w-12 rounded-xl object-cover` یا `grid place-items-center h-12 w-12 rounded-xl bg-primary text-primary-foreground text-2xl font-black` — تیتر: `text-2xl font-black` — بولت‌ها: `flex items-start gap-2.5` با `mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full` — گرادیانت موبایل: `.bwh-login-gradient` در `globals.css` (رنگ‌های `#34d399 → #0d9488 → #10b981 → #065f46`، `--lg-speed: 14s`)
- **تنظیم‌پذیر از پنل:** `LoginConfig` در `kit.tsx` — رنگ کارت HEX + شفافیت ۰-۱۰۰٪ + blur ۰-۲۴px (`hexToRgba`)

---

## ۷) دیالوگ‌ها و اجزای فرعی مشترک

| بخش | File | Classes |
|---|---|---|
| گفتگوی تصویر پروفایل | `ProfileAvatarDialog.tsx` | `max-w-sm` + `grid justify-items-center gap-4 py-1` + انتخاب‌ها `flex flex-wrap justify-center gap-2` |
| تحلیل بهای تمام‌شده | `CostAnalysisDialog.tsx` | `max-w-2xl` + `grid grid-cols-2 md:grid-cols-4 gap-2 mb-3` + جدول اسکرولی `rounded-lg border overflow-x-auto max-h-48` |
| لایت‌باکس تصویر | `ImageLightbox.tsx` | fullscreen با backdrop تیره |

---

## پیوست الف — الگوهای تکرارشونده (چیپ‌شیت بازطراحی)

| الگو | کلاس فعلی |
|---|---|
| کارت/پنل | `rounded-xl border bg-card p-4 shadow-sm` |
| جدول قاب‌دار | `rounded-xl border overflow-x-auto` (سرستون `bg-stone-50` یا `bg-muted/50`) |
| نوار فیلتر | `flex flex-wrap items-end gap-2 mb-3` |
| شبکهٔ KPI | `grid grid-cols-2 md:grid-cols-4 gap-3` |
| مودال بزرگ | `max-w-xl…3xl max-h-[92vh] overflow-y-auto` |
| آیکون درون‌متنی | `h-4 w-4 ml-1` (یا `h-3.5 w-3.5`) |
| رنگ مثبت/منفی | `text-emerald-700` / `text-rose-600` |
| کد و شماره | `font-mono text-xs` (یا `text-[11px]`) |
| متن کم‌رنگ | `text-xs text-muted-foreground` |

## پیوست ب — چه چیزی تغییر نکرده و در اختیار بازطراح است

- هیچ قید طراحی جدیدی اضافه نشده؛ سیستم فعلی دقیقاً همان Tailwind 4 + توکن‌های جدول ۰ است.
- شاخهٔ `feature/tunely-inspired-redesign` حذف شده و هیچ کدی از آن در `main` نیست (تأیید با جستجوی `tunely` و `data-theme` — صفر نتیجه).
- آرشیو تاریخی Tunely فقط بیرون از مخزن (باندل دانلودی) نگهداری می‌شود و وارد بازطراحی نمی‌شود.
