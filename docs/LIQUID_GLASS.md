# پوستهٔ Liquid Glass (طرح کارفرما) — نصب در کنار استایل موجود

> تاریخ: ۱۴۰۵/۰۹/۲۰ (۲۰۲۶-۱۲-۱۱) | شاخهٔ کار: `main`
> طرح تحویلی کارفرما طبق `docs/DESIGN_WORKFLOW.md` (قالب الف — HTML/CSS مستقل) در دو فایل
> `liquid-glass.css` و `liquid-glass-redesign.html` دریافت و بدون تغییر مفهومی در پروژه نصب شد.

---

## ۱) خلاصه

پوستهٔ **Liquid Glass** (شیشهٔ یاسی، قرص مایع آبی، لبهٔ رنگین‌کمانی، قطره‌های مایع صحنه) به‌عنوان
یک **لایهٔ اختیاری در کنار پوستهٔ کلاسیک فعلی** نصب شده است:

- پیش‌فرض: پوستهٔ Liquid Glass فعال است (دکمهٔ قطره 💧 در هدر).
- با همان دکمه، هر کاربر می‌تواند به پوستهٔ کلاسیک برگردد؛ انتخاب در `localStorage` با کلید
  `bwh-skin` (مقادیر `liquid` / `classic`) ذخیره می‌شود.
- **صفحهٔ ورود (طرح bonakdari) عمداً دست‌نخورده می‌ماند** — پوسته فقط داخل اپِ واردشده اعمال می‌شود
  (`data-lg="on"` روی `<html>` فقط وقتی کاربر login باشد ست می‌شود).
- هیچ منطق، API یا مارک‌آپ ساختاری تغییر نکرده است؛ فقط ۴ هوک CSS و یک دکمه به هدر اضافه شد.

## ۲) معماری سه‌لایه

| لایه | فایل | نقش |
|---|---|---|
| ۱. دیزاین‌سیستم کارفرما | `src/app/liquid-glass.css` | کپی دست‌نخوردهٔ طرح (توکن‌های `--lg-*` و همهٔ کلاس‌های `lg-*`) — برای توسعه‌های بخش‌به‌بخش آینده در دسترس همهٔ صفحات است |
| ۲. پوستهٔ اجرایی | `src/app/liquid-glass-theme.css` | همهٔ قواعد زیر سقف `html[data-lg="on"]`؛ صحنهٔ پس‌زمینه + قطره‌ها، پل توکن‌های shadcn → پالت Liquid، شیشه‌ای‌کردن کروم/کارت‌ها/جدول‌ها/دیالوگ‌ها، هم‌رنگ‌سازی نمودار |
| ۳. هوک‌های مارک‌آپ | `src/components/app/App.tsx` | کلاس‌های نشانه‌گذار `.bwh-app` / `.bwh-topbar` / `.bwh-body` / `.bwh-sidebar` + دکمهٔ سوییچ پوسته |

ایمپورت (در `src/app/globals.css` بعد از Tailwind):
```css
@import "./liquid-glass.css";
@import "./liquid-glass-theme.css";
```

## ۳) مکانیزم «در کنار استایل موجود»

- بدون `data-lg="on"`: فایل لایهٔ ۲ هیچ اثری ندارد و پوستهٔ کلاسیک فعلی عیناً اجرا می‌شود.
- با `data-lg="on"`:
  - توکن‌های shadcn (`--primary`, `--border`, `--muted-foreground`, `--chart-*`, `--sidebar-*`…)
    به مقادیر پالت Liquid بازنگاشت می‌شوند ⇒ همهٔ کامپوننت‌های shadcn (Dialog/Popover/Select/
    Badge/Table/Skeleton…) خودکار هم‌خانواده می‌شوند.
  - کلاس‌های سطح فعلی نماها (`bg-card`, `bg-sidebar`, `bg-stone-50/100`, `bg-white`,
    `text-stone-*`, `bg-primary`, `bg-emerald-600` روی دکمه‌ها) به شیشه/قرص مایع تبدیل می‌شوند.
  - نمودار recharts بدون تغییر JS، فقط با CSS هم‌رنگ می‌شود:
    `[stroke="#059669"]{stroke:var(--lg-c1)}` (فروش → آبی مایع) و `#d97706` → طلایی کیت.
- نکتهٔ فنی: فایل لایهٔ ۲ خارج از `@layer` است؛ بنابراین بر utilityهای Tailwind (که لایه‌دارند)
  اولویت دارد و به `!important` نیازی نیست.

## ۴) جدول نگاشت سریع (Tailwind فعلی → معادل Liquid)

| کلاس/الگوی فعلی | رفتار زیر پوستهٔ Liquid | معادل `lg-*` برای توسعهٔ آینده |
|---|---|---|
| `bg-card rounded-xl border shadow-sm` | پنل شیشه‌ای (`--lg-glass-soft` + سایهٔ شیشه + بلور) | `.lg-panel` روی `.lg-glass` |
| `bg-sidebar` (هدر/سایدبار/شیت) | شیشهٔ اصلی با لبهٔ رنگین‌کمانی | `.lg-topbar` / `.lg-sidebar` |
| `bg-primary` (دکمه، آیتم فعال منو) | قرص مایع با گرادیان ۵-مرحله‌ای `--lg-p1…p5` | `.lg-btn--primary` / `.lg-nav-item.is-active` |
| `bg-emerald-600` فقط روی دکمه‌ها | همان قرص مایع (نشان‌های وضعیت سبز می‌مانند) | `.lg-btn--primary` |
| `bg-stone-50` سرستون جدول | گرادیان شیشه‌ای ملایم | `.lg-table thead th` |
| `text-stone-400/600/700` | جوهر `--lg-ink-3/2/2` | `.lg-faint` / `.lg-muted` |
| `border` (رنگ از توکن) | `--border → var(--lg-line)` | `.lg-divider` |
| حاشیهٔ رنگی بالای StatCard (`border-t-4`) | حفظ می‌شود (جانشین `.lg-stat__bar`) | `.lg-stat[data-tone]` |
| نمودار سبز/کهربایی | آبی مایع `--lg-c1` / طلایی `--lg-c2` (CSS-only) | سری‌های `.lg-*` با `--lg-c1/c2` |

## ۵) چیزهایی که عمداً تغییر نکرد

- صفحهٔ ورود bonakdari (قاعدهٔ DESIGN_WORKFLOW §۳: ورود دست‌نخورده مگر طرح صریح).
- نشان‌های وضعیت پاستلی (`STATUS_BADGE_CLASS`) — روی شیشه خوانا و هم‌خانواده‌اند.
- آواتار سبز (`UserAvatar`) — می‌تواند در فاز بعد به `.lg-avatar` (حباب مایع) مهاجرت کند.
- صفحات نقش‌محور (اپ ویزیتور/راننده/شریک) — فعلاً فقط با پل توکن‌ها ریسکن می‌شوند؛
  مهاجرت کامل به کلاس‌های `lg-*` طبق §۵ DESIGN_WORKFLOW باید بخش‌به‌بخش و با تأیید کارفرما انجام شود.

## ۶) نحوهٔ توسعهٔ بعدی (برای پیاده‌ساز)

1. برای هر بخش از `docs/UI_SECTIONS.md`، مارک‌آپ را با کلاس‌های `lg-*` غنی‌تر کنید
   (کلاس‌ها از همین ریپو در دسترس‌اند؛ نمونهٔ کامل استفاده: `public/design-reference/liquid-glass-redesign.html`).
2. فقط در فایل لایهٔ ۲ (`liquid-glass-theme.css`) قاعدهٔ جدید اضافه کنید و سقف
   `html[data-lg="on"]` را نگه دارید تا حالت کلاسیک سالم بماند.
3. رنگ جدید = ابتدا توکن `--lg-*` در `liquid-glass.css` (طبق طرح کارفرما)، بعد مصرف.
4. تست رگرسیون: `npm run typecheck && npm test` + اسکرین‌شات ۳۷۵/۷۶۸/۱۲۸۰ در هر دو پوسته.

## ۷) شواهد بصری (این کامیت)

- `docs/screenshots/liquid-glass-dashboard-1280.png` — داشبورد، پوستهٔ Liquid
- `docs/screenshots/liquid-glass-orders-1280.png` — سفارش‌ها (جدول شیشه‌ای + قطره‌های صحنه)
- `docs/screenshots/liquid-glass-dashboard-375.png` — موبایل ۳۷۵
- `docs/screenshots/liquid-glass-mobile-sheet-375.png` — کشوی موبایل شیشه‌ای
- `docs/screenshots/liquid-glass-dropdown-1280.png` — منوی حساب کاربری شیشه‌ای
- `docs/screenshots/classic-dashboard-after-toggle-1280.png` — همان صفحه بعد از سوییچ به کلاسیک (بدون هیچ تغییر نسب به قبل)

## ۸) نکات استقرار

- هیچ متغیر محیطی جدیدی لازم نیست؛ لیست پیش‌نمایش ایستا برای بازبینی مرورگری:
  `/design-reference/liquid-glass-redesign.html` (نمونهٔ خودکفای کارفرما)
- Vercel: بعد از push، مانند قبل Sync Fork و دیپلوی خودکار.

---

# راند پالیش — تب‌ها، نمودار دایره‌ای و سکشن‌های جامانده (۱۴۰۵/۰۹/۲۰)

## ۱) تب‌ها (قرص لغزان + قطره) — ماموریت ۱

- `src/components/ui/tabs.tsx` زیر پوستهٔ Liquid کلاس‌های کیت را می‌گیرد: لیست →
  `lg-glass lg-tabs` + عنصر قرص `.lg-tabs__pill` (شامل `<i/>` افکت قطره)؛ تب‌ها → `lg-tab`.
- موقعیت قرص از تبِ فعال اندازه‌گیری می‌شود (`offsetLeft/offsetTop/offsetWidth/offsetHeight`)
  با `MutationObserver` (تغییر `data-state` رادیکال) + `ResizeObserver` + `document.fonts.ready`
  و با transition خود CSS نرم می‌لغزد — دقیقاً مثل HTML مرجع. در تب‌های چندردیفی
  (`flex-wrap`) قرص از ردیف هم عبور می‌کند.
- هوک مشترک `src/hooks/use-lg-skin.ts` (`data-lg` روی `<html>` + MutationObserver) مرجع
  تشخیص پوسته است؛ در پوستهٔ کلاسیک هیچ کلاس `lg-*`ی به مارک‌آپ اضافه نمی‌شود.
- قواعد صیقل (خنثی‌سازی سایهٔ active شادِcn، ارتفاع، حالت چندردیفی و موبایل) در
  `liquid-glass-theme.css` §۹ و §۱۳.
- پوشش: Reports / Orders / Inventory / Finance / Users / Deliveries / Integrations /
  AdminData / DriverApp / VisitorApp / PartnerReportPanel — همه از همین `ui/tabs.tsx` استفاده می‌کنند.

## ۲) نمودارهای دایره‌ای — ماموریت ۲

- **دونات داشبورد**: نمودار خطی/سطحی (AreaChart) → `PieChart` با `innerRadius="62%"` و
  `cornerRadius` — «ترکیب فروش و وصول ۱۴ روز اخیر» با عدد مرکزی مجموع فروش و نسبت وصول.
  بدون وابستگی جدید (Recharts موجود).
- **حلقه‌های KPI**: کامپوننت `Ring` در `kit.tsx` با ساختار دقیق `.lg-ring` کیت (track/glow/
  bar/shine + `--p` + انیمیشن `is-ready`)؛ `StatCard` با پراپ `pct` حالت `.lg-stat--ring`
  می‌گیرد. درصدها فقط از دادهٔ واقعی API محاسبه می‌شوند (سهم امروز از میانگین ۱۴روزه،
  خرید/فروش ماه، حاشیهٔ سود، وصول امروز نسبت به فروش، بدهی نسبت به فروش ماه).
- **پل رنگ**: Cellهای دونات hex برند (`#059669`/`#d97706`) دارند و زیر پوستهٔ Liquid با
  `[fill=…]{fill:var(--lg-c1|c2)}` (§۱۲ + §۷) به پالت کیت بازنگاشت می‌شوند — کلاسیک
  سبز/کهربایی می‌ماند، Liquid آبی مایع/طلایی می‌شود. Legend/Tooltip هم هم‌خانواده شدند.
- نمودار میله‌ای گزارشات عمداً نمیله‌ای ماند (نمودار مقایسه‌ای است نه خطی) و فقط رنگش
  با همان پل CSS هماهنگ می‌شود.

## ۳) سکشن‌های جامانده — ماموریت ۳

- **جدول‌ها** §۱۰: `data-slot` جدول shadcn → سرستون گرادیان شیشه‌ای `.lg-table`، ردیف
  hover شیشه‌ای، تایپوگرافی ۱۳٫۵ — فقط CSS، بدون تغییر مارک‌آپ.
- **ورودی/فیلتر/فرم** §۱۱: `input` / `textarea` / `select-trigger` → جعبهٔ شیشه‌ای
  `.lg-input-box` (inset سفید + سایهٔ داخلی کیت + focus-ring مایع).
- **KPI**: `StatCard` در پوستهٔ Liquid دقیقاً `.lg-glass .lg-stat` + نوار مایع
  `.lg-stat__bar` + نشان تُن `.lg-stat__orb` (همان ساختار HTML مرجع).

## ۴) رگرسیون و شواهد

- `npm run typecheck` ✅ و `npm test` ✅ (۱۸۰/۱۸۰) — پس از تغییرات.
- `docs/screenshots/lg-polish-dashboard-1280.png` — KPI حلقه‌دار شیشه‌ای
- `docs/screenshots/lg-polish-dashboard-donut-1280.png` — دونات فروش/وصول با عدد مرکزی
- `docs/screenshots/lg-polish-reports-1280.png` — تب شیشه‌ای + قرص + فیلتر شیشه‌ای + ستون آبی
- `docs/screenshots/lg-polish-reports-tab-inventory-1280.png` — قرص پس از کلیک روی «انبار» لغزیده
- `docs/screenshots/lg-polish-integrations-1280.png` — ۷ تب با قرص لغزان + فرم شیشه‌ای
- `docs/screenshots/lg-polish-dashboard-375.png` / `lg-polish-reports-375.png` — موبایل ۳۷۵
- `docs/screenshots/lg-polish-classic-dashboard-1280.png` — رگرسیون کلاسیک: بدون حلقه،
  بدون شیشه، دونات با رنگ برند

## ۵) اصلاح جانبی

- باگ قدیمی `SalesReport` (گزارش‌ها): URL درخواست فاقد پیشوند `/api/reports?` بود و تب
  «فروش» همیشه «پاسخ سرور معتبر نیست» می‌داد — اصلاح شد (یک خط).
