# فاز ۳ بخش D — پنل شریک تجاری | سند خلاصهٔ اجرا

> مخزن: fionnar13/makanwholesale | وضعیت مرجع: `main` در کامیت `fbc1fc0` (merge PR #19 — تاریخ `git log`: 2026-12-05)
> این سند خلاصهٔ اجرای بخش D است؛ تحلیل و طراحی در `docs/PHASE3_PARTD_PHASE0.md` (تأیید کارفرما: 2026-12-03).
> همهٔ SHAها و تاریخ‌ها از `git log` و همهٔ آمارها از `git show --stat` / `git diff --stat` mergeهای واقعی روی `origin/main` برداشته شده‌اند.

---

## ۱) نتیجه در یک نگاه

بخش D کامل و merge شد. دارایی‌های تحویل‌شده: موتور گزارش مشترک شریک (`lib/partner-reports.ts`)، دو مسیر API گزارش (خودِ شریک + شریکِ دیگر برای تیم داخلی)، پنل شش‌تبی شریک با خروجی‌های CSV/XLSX/JSON/PDF، تب «شرکای تجاری» در پنل مدیریت داده‌ها و رفع باگ nav خالی نقش PARTNER — همهٔ تغییرات **additive و بدون هیچ migration جدید** (قاعدهٔ فاز ۰). راستی‌آزمایی نهایی بخش E روی `fbc1fc0`: **unit ۱۲۷/۱۲۷، integration ۸۱/۸۱، typecheck و lint صفر خطا، build موفق، smoke ۶۶/۶۶** — جزئیات در `docs/PHASE3_SUMMARY.md`.

---

## ۲) اجرای گام‌به‌گام — شاهد git log

برنامهٔ فاز ۰ (بخش ۹) پنج کامیت d1..d5 داشت. در اجرا، محتوای UI مدیریتِ d5 (تب شرکا + PartnerReportView + رویداد تلگرام) همراه d4 در یک PR جمع شد؛ به همین دلیل بخش D با چهار merge بخش-D (+ یک merge مستقل ترمیم CI) بسته شد:

| گام | Merge | PR | تاریخ merge (git log) | محتوا | آمار diff |
| --- | --- | --- | --- | --- | --- |
| d1 — سند فاز ۰ | `276f456` | #16 | 2026-12-03 | `docs/PHASE3_PARTD_PHASE0.md` (۱۶۵ سطر) با شش تصمیم D1-D6 تأیید کارفرما | ۱ فایل، +165 |
| d2 — موتور گزارش | `2705961` | #17 | 2026-12-03 | `src/lib/partner-reports.ts` (۳۹۹ سطر) + `tests/unit/partner-reports.test.mts` (۴۳۷ سطر — ۲۸ تست) | ۲ فایل، +836 |
| d3 — API additive | `0ebe199` | #18 | 2026-12-05 | پارامترهای `reasons/pl/expiry/format` در `me/reports` + مسیر جدید `partners/[id]/reports` + لایهٔ خروجی CSV/XLSX + ۹ تست integration (۳۸۳ سطر) + توسعهٔ تست unit (+۱۴۷ سطر) — کامیت اصلی `77485e3` | ۶ فایل، +775/−115 |
| fix/ci-restore — ترمیم CI | `c3b37c8` | #20 | 2026-12-05 | بازگرداندن ۳ تست حذف‌شدهٔ d3 + رفع BOM در `callMeFile` + فعال‌سازی دوبارهٔ Typecheck/Lint + انتظار سالم PostgreSQL با pg_isready | ۴ فایل، +64/−14 |
| d4 — UI شریک و مدیریت | `fbc1fc0` | #19 | 2026-12-05 | `PartnerDashboard` + `PartnerReportPanel` + `PartnerReportView` + تب شرکا در `AdminDataView` + nav/`resolveInitialView` + `lib/partner-report-ui` + ۱۳ تست unit + رویداد تلگرام PARTNER_REPORT (rebase شده روی `c3b37c8`) | ۷ فایل، +1302/−33 |

جمع بخش D (شامل fix/ci-restore): **+3,142 / −162 سطر** در پنج merge.

### حادثهٔ d3 و بازسازی CI (صادقانه)

شاخهٔ d3 در میانهٔ راه CI قرمز شد و برای عبور، typecheck/lint موقتاً غیرفعال و ۳ تست integration موقتاً حذف شدند (کامیت‌های 2026-12-04 مانند `9c448e8` و `e1c96bc`). این مسیر به‌درستی از سوی کارفرما رد شد و شاخهٔ مستقل `fix/ci-restore` ساخته شد که:

- علت واقعی شکست را با بازتولید محلی مشخص کرد: تست ۵ (نه تست ۹)؛ ریشه: **خواندن دوبارهٔ body** در `callMeFile` به‌همراه **حذف BOM** توسط `TextDecoder` پیش‌فرض؛ رفع نهایی: `new TextDecoder('utf-8', { ignoreBOM: true })` (کامیت `ef1c197`، 2026-12-05).
- ۳ تست حذف‌شده را عیناً بازگرداند و Typecheck/Lint را دوباره گیت کرد (کامیت `1a731da`).

نتیجه: CI روی main پس از `c3b37c8` کاملاً سبز شد و امروز هیچ گیت کیفیت فعلی از کار نیفتاده است.

---

## ۳) دارایی‌های تحویل‌شده با شاهد سطری

| دارایی | مکان | شاهد / توضیح |
| --- | --- | --- |
| موتور گزارش مشترک | `src/lib/partner-reports.ts` | `buildPartnerReport` + `parsePartnerReportQuery` + خروجی CSV/XLSX؛ هدر فایل (سطر ۱-۲۴) قراردادهای D2/D3/D5 و گیت سازگاری «بدون پارامتر = پاسخ قبلی» را مستند می‌کند |
| مسیر خود شریک | `src/app/api/partners/me/reports/route.ts` | additive: `reasons=1`، `pl=1`، `expiry=1&horizon=30|60|90`، `format=csv|xlsx` |
| مسیر شریکِ دیگر | `src/app/api/partners/[id]/reports/route.ts` | جدید (۵۲ سطر) — گیت `partners.manage` (تصمیم D6) |
| پنل شریک تجاری | `src/components/app/PartnerDashboard.tsx` → `PartnerReportPanel.tsx` (۴۲۴ سطر) | شش تب خلاصه/موجودی/فروش/عودت/سود-زیان/انقضا + خروجی‌ها؛ scoping سمت سرور با `lib/partner-scope.ts` |
| گزارش شریکِ دیگر (UI) | `src/components/app/PartnerReportView.tsx` (۳۶۲ سطر) + تب «شرکای تجاری» در `AdminDataView.tsx` | برای ADMIN / SALES_MANAGER |
| nav و نقطهٔ ورود شریک | `src/components/app/App.tsx` سطر ۸۳ و ۱۹۱ | آیتم nav با `roles:['PARTNER']` + `resolveInitialView` → نمای partner (رفع باگ nav خالی — کشف ۱.۲-۱ فاز ۰) |
| فرمول سود تخمینی | هدر `partner-reports.ts` | `grossEstimatedRls = (revenueRls − returnsValueRls) − (cogsRls − returnsCogsRls)`؛ `returnsCogsRls` فقط RESTOCK؛ لات‌های بدون cost در `cogsUnavailableQtyBase` شمرده می‌شوند (شفاف، نه صفرِ بی‌صدا) |
| تلگرام | `partner-reports.ts` — رویداد `PARTNER_REPORT` | کانال داخلی با sendDocument — مطابق تصمیم D4 (ارسال مستقیم به خود شریک: فاز بعد) |

---

## ۴) تست‌های اضافه‌شدهٔ بخش D

| لایه | فایل | تعداد تست (شمارش `grep -E '^\s*(test|it)\('`) |
| --- | --- | --- |
| unit — موتور گزارش (d2+d3) | `tests/unit/partner-reports.test.mts` | ۲۸ |
| unit — UI گزارش (d4) | `tests/unit/partner-report-ui.test.mts` | ۱۳ |
| integration — API گزارش (d3) | `tests/integration/partd-reports-api.test.mts` | ۹ |
| **جمع بخش D** | | **۵۰** (۴۱ unit + ۹ integration) |

بخش D دقیقاً ۱۳ تست unit به main اضافه کرد که شمار کل unit را از ۱۱۴ به ۱۲۷ رساند (هر دو عدد با اجرای واقعی راستی‌آزمایی شده است).

---

## ۵) مرزهای فعلی (صادقانه)

1. موجودی per-warehouse رزرو شده است (تصمیم D2) — MVP فقط تجمیع همهٔ انبارها؛ پارامتر `warehouse=1` هنوز نادیده گرفته می‌شود.
2. ارسال مستقیم تلگرام به خود شریک نیازمند `Partner.telegramChatId` است — به فاز بعد موکول شد (تصمیم D4).
3. سود-زیان شریک «تخمینی» است و به `costRls` لات‌ها وابسته است؛ لات‌های بدون هزینه در `cogsUnavailableQtyBase` شمرده می‌شوند.
4. پنل شریک (d4) راستی‌آزمایی مرورگری مستقل نداشته است — پوشش فعلی: ۱۳ تست unit + گیت‌های CI؛ توصیه: بررسی مرورگری پس از استقرار.
