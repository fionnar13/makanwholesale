# راهنمای استقرار Vercel + Neon — بنکداری هوشمند

> جایگزین Render Free پس از سه مرگ مستندِ ~۱۵ دقیقه‌ای، ناتوانی در بیدار شدن با درخواست، و دو Failed کاذب deploy (شواهد کامل در تاریخچهٔ گفت‌وگو، 2026-12-06/07).
> این سند فقط مخصوص Vercel+Neon است؛ مسیرهای Render و Docker/VPS (لیارا/پارس‌پک) با `render.yaml` و `Dockerfile` دست‌نخورده حفظ شده‌اند.

## ۱) معماری

| بخش | سرویس | نکته |
|---|---|---|
| اپلیکیشن | Vercel Hobby (رایگان، بدون کارت) | Next.js 16 — Vercel خودش خروجی می‌سازد (`output: standalone` شرطی شده و روی Vercel رد می‌شود) |
| دیتابیس | Neon Free PostgreSQL | auto-suspend پس از ~۵ دقیقه بی‌کاری با cold start زیر ~۱ ثانیه — مشکلی برای کاربر ایجاد نمی‌کند |
| اسکجولر | cron-job.org → POST `/api/integrations/scheduler/tick` | با هدر `x-cron-secret`؛ روی Vercel تابع همیشه‌خواب نیست ولی serverless setInterval قابل‌اتکا نیست — cron بیرونی مرجع است (سند `docs/integrations.md`) |

مزیت جانبی: خروجی Vercel از ایران محدود نیست — برای گوگل/تلگرام/OpenRouter معمولاً دیگر به پروکسی خروجی نیاز نیست.

## ۲) گام ۱ — ساخت دیتابیس (از Vercel Storage — نه کنسول نئون)

> به‌روزرسانی 2026-12-07: اکانت نئون کارفرما فقط-سازمانی است و تنها سازمانش
> «Vercel: fionnar's projects» (org-shiny-river-66808050) است که Vercel-managed است؛
> ساخت پروژه با API نئون در آن ممنوع است:
> `ERROR: action restricted; reason:"organization is managed by Vercel"`
> خواندن از API مجاز است — پس پس از ساخت، اسکریپت `scripts/neon-setup.sh`
> رشته‌ها را خودش از API می‌خواند.

1. [vercel.com](https://vercel.com) → تیم → تب **Storage** → **Create Database** → **Neon**
   - Name: `makanwholesale-db` — Region: **Frankfurt (fra1)** — پلن رایگان
   - اگر گزینهٔ Connect to project نشان داد، پروژهٔ `makanwholesale` را انتخاب کنید
     (با اتصال، Vercel خودش envها را تزریق می‌کند)
2. Vercel هنگام اتصال این envها را تزریق می‌کند:
   - **DATABASE_URL** (pooled — شامل `-pooler`) → همان اتصال اپ
   - **DATABASE_URL_UNPOOLED** (direct) → مقدارش را در متغیر **DIRECT_URL** بگذارید (prisma db push)
3. اگر رشته‌ها را دستی بردارید، به انتهای هر دو `sslmode=require` اضافه کنید
   (اسکریپت این کار را خودکار انجام می‌دهد).

## ۳) گام ۲ — Import در Vercel

1. [vercel.com](https://vercel.com) → Sign Up با GitHub → Add New Project → Import `fionnar13/makanwholesale`
2. در همان صفحهٔ Import، متغیرهای محیطی (Environment Variables) را وارد کنید:

| کلید | مقدار | توضیح |
|---|---|---|
| `DATABASE_URL` | رشتهٔ pooled با `sslmode=require` | اتصال اپ |
| `DIRECT_URL` | رشتهٔ direct با `sslmode=require` | db push در build |
| `ADMIN_PASSWORD` | رمز واقعی مدیر | ورود با `09120000000` |
| `DEMO_USERS_PASSWORD` | رمز کاربران نمایشی | اگر خالی باشد تصادفی می‌شود |
| `INTEGRATION_SECRET_KEY` | حداقل ۳۲ کاراکتر تصادفی | هم رمزنگاری یکپارچه‌ها، هم رمز هدر cron (`x-cron-secret`) |

3. Build Command دیگر نیاز به override دستی ندارد — `vercel.json` داخل ریپو
   (کامیت‌شده) همین جریان اثبات‌شده را اعمال می‌کند:
   `npx prisma generate && npx prisma db push && npx prisma db seed && npm run build`

4. Deploy — اولین build چند دقیقه طول می‌کشد؛ `postinstall` خودش `prisma generate` را اجرا می‌کند و `post-build` روی Vercel خودکار رد می‌شود.

## ۴) گام ۳ — cron-job.org برای اسکجولر

- URL: `https://<your-app>.vercel.app/api/integrations/scheduler/tick`
- Method: **POST** + Header: `x-cron-secret: <مقدار INTEGRATION_SECRET_KEY>`
- Interval: هر ۵ دقیقه کافی است (روی Vercel مسئلهٔ «خواب» وجود ندارد؛ فقط اجرای زمان‌بندی بکاپ/Sheets مهم است)
- تست: پاسخ موفق JSON با `schedulerStatus` — بدون هدر درست، 403 می‌گیرید (رفتار موردانتظار)

## ۵) محدودیت‌های شناخته‌شدهٔ این استقرار (صادقانه)

1. **آپلود فایل:** فایل‌سیستم Vercel فقط‌خواندنی است — آپلود لوگو/آواتار/بنر/پس‌زمینه صفحهٔ ورود روز اول کار نمی‌کند (پیام `WRITE_FAILED` می‌گیرید)؛ تصاویر دموی کاتالوگ که داخل ریپو هستند سرو می‌شوند. راه حل نهایی (ذخیره در دیتابیس یا Object Storage) به‌عنوان کار کوچک بعدی تعریف شده است. توجه: روی Render هم همین آپلودها فقط تا deploy بعدی زنده می‌ماندند — پس رفتار تازه بدتر از قبل نیست، فقط صریح‌تر است.
2. **داشبورد Vercel/Neon از ایران:** ممکن است به‌خاطر تحریم، باز کردن داشبورد گاهی VPN بخواهد؛ سایت مستقر و APIها برای کاربران نهایی بدون مشکل سرو می‌شوند.
3. **مدت اجرای تابع:** پلن Hobby سقف زمانی برای هر فراخوانی دارد — فاکتور PDF و خروجی XLSX سبک‌اند و جا می‌شوند؛ بکاپ کامل سنگین اگر روزی بزرگ شد، چک‌پوینت بازبینی است.
4. **پوشهٔ uploads روی `/tmp`:** هرگز برای داده پایدار استفاده نشود.

## ۶) اگر Vercel هم جواب نداد

- **هاست ایرانی (Docker):** `Dockerfile` آماده است — لیارا (۱۵۰ هزار تومان/ماه) یا پارس‌پک؛ بدون تحریم، فایل‌سیستم کامل، بدون cold start. `docs/render-deploy.md` و `راهنمای-نصب-و-راه-اندازی.md` مرجع‌اند.
- **بازگشت به Render پولی:** `render.yaml` دست‌نخورده است.

## ۷) عیب‌یابی: Deploy موفق اما دیتابیس خالی (جداول وجود ندارند)

زنجیرهٔ علت (شواهد واقعی 2026-12-08):

1. متغیرهای Store نئون در Vercel با نام‌های `POSTGRES_PRISMA_URL` / `POSTGRES_URL_NON_POOLING` تزریق می‌شوند،
   اما Prisma (خطوط ۱۶-۱۷ اسکیما) دو نام دیگر می‌خواهد: `DATABASE_URL` و `DIRECT_URL` — بدون Alias،
   Prisma در زمان build با «Environment variable not found» شکست می‌خورد.
2. `vercel.json` (buildCommand شامل `prisma db push` و `db seed`) فقط از کامیت `d847a9a` به بعد در ریپو است؛
   اگر شاخهٔ deploy شده این کامیت را نداشته باشد، هیچ‌وقت `db push` اجرا نشده — پس جداول ساخته نمی‌شوند.
   استدلال قطعی: اگر این کامیت مستقر بود و `DATABASE_URL` غیب بود، build به‌خاطر همان خطا FAIL می‌شد،
   در حالی که Deploy با موفقیت READY شده است — پس کامیتِ vercel.json در کدِ مستقر نیست و bundle باید merge شود.
3. از کامیت `df0135c` به بعد، seed بدون `ADMIN_PASSWORD` روی Vercel عمداً fail-fast می‌شود
   (پیام راهنما به‌جای کرش مبهم) — پس قبل از Redeploy حتماً `ADMIN_PASSWORD` را ست کنید.

چک‌لیست پنج متغیر لازم (هر سه Target: Production + Preview + Development):

| متغیر | منبع مقدار |
|---|---|
| `DATABASE_URL` | Alias از `POSTGRES_PRISMA_URL` (pooled، شامل `-pooler`) |
| `DIRECT_URL` | Alias از `POSTGRES_URL_NON_POOLING` |
| `ADMIN_PASSWORD` | رمز واقعی مدیر — بدون آن seed روی Vercel fail-fast می‌شود |
| `DEMO_USERS_PASSWORD` | رمز کاربران نمایشی (پیش‌فرض seed همین است اگر ست نشود) |
| `INTEGRATION_SECRET_KEY` | حداقل ۳۲ کاراکتر تصادفی — رمزنگاری یکپارچه‌ها + هدر `x-cron-secret` |

ابزارهای کمکی (هر دو مقدارها را از `download/vercel-env-vars.txt` می‌خوانند و هیچ رمزی چاپ نمی‌کنند):

- `bash scripts/vercel-env-audit.sh` — با توکن فقط-خواندنی: لیست متغیرها + تست خوانش مقدار +
  مقایسهٔ SHA آخرین deployment با کامیت vercel.json
- `bash scripts/vercel-set-env.sh` — با توکن دارای نوشتن: upsert پنج متغیر + Redeploy خودکار

ترتیب درست: merge bundle → ست پنج متغیر → Redeploy → در build جداول با `db push` و دادهٔ نمایشی با `seed` ساخته می‌شوند. توجه: توکن‌ها فقط در فایل‌های gitignored نگه داشته می‌شوند و بین sessionها پاک می‌گردند — اگر ممیزی/ست خودکار می‌خواهید باید دوباره در `.env.vercel-cli` بگذارید.
