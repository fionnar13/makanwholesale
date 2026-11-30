-- فاز ۳ بخش A — Migration داده‌ای: Partner پیش‌فرض + اتصال محصولات بدون شریک
--
-- روی پایگاه‌های دادهٔ موجود (که کاربر ADMIN و محصول دارند): یک Partner پیش‌فرض
-- ساخته می‌شود و همهٔ محصولات بدون partnerId به آن وصل می‌شوند.
-- روی پایگاه تازه (migrate deploy قبل از seed، وقتی هنوز هیچ کاربری نیست):
-- هر دو دستور no-op هستند — سپس seed همان کار را با کاربر ادمین تازه‌ساخته انجام می‌دهد.
--
-- partnerId عمداً nullable می‌ماند — NOT NULL نکردیم چون:
--   ۱) روی پایگاه تازه تا اجرای seed هنوز Partner پیش‌فرضی وجود ندارد و
--      NOT NULL در همین نقطه محصولات seed را می‌شکند؛
--   ۲) مسیرهای ساخت کالا (API/ورود دستی) هنوز partnerId نمی‌دهند و ردیف جدید
--      بدون شریک، کل migration آینده را fail می‌کند؛
--   ۳) تصمیم MVP: ابتدا اتصال همه، سپس در فاز بعد پس از پوشش کامل کد، NOT NULL.

-- ۱) Partner پیش‌فرض به نخستین کاربر ADMIN فعال — id ثابت تا migration و seed
--    به یک ردیف واحد اشاره کنند. ON CONFLICT بدون هدف: هم id تکراری و هم userId
--    تکراری (شریکِ از پیش ساخته‌شده برای همان کاربر) بی‌سروصدا رد می‌شوند — idempotent.
INSERT INTO "Partner" ("id", "userId", "businessName", "contactPhone", "isActive", "notes", "createdAt", "updatedAt")
SELECT 'PRT-DEFAULT-0001',
       u."id",
       'Default Partner',
       NULL,
       TRUE,
       'Partner پیش‌فرض — ساخته‌شده توسط migration داده‌ای فاز ۳ برای محصولات بدون شریک',
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
FROM "User" u
JOIN "UserRole" ur ON ur."userId" = u."id"
JOIN "Role" r ON r."id" = ur."roleId"
WHERE r."name" = 'ADMIN' AND u."isActive" = TRUE
ORDER BY u."createdAt" ASC
LIMIT 1
ON CONFLICT DO NOTHING;

-- ۲) اتصال همهٔ محصولات بدون شریک به Partner پیش‌فرض — فقط اگر Partner پیش‌فرض
--    واقعاً وجود داشته باشد (روی پایگاه تازه هنوز وجود ندارد؛ seed بعداً انجام می‌دهد)
UPDATE "Product" SET "partnerId" = 'PRT-DEFAULT-0001', "updatedAt" = CURRENT_TIMESTAMP
WHERE "partnerId" IS NULL
  AND EXISTS (SELECT 1 FROM "Partner" WHERE "id" = 'PRT-DEFAULT-0001');
