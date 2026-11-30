-- فاز ۳ بخش A — مدل Partner + ستون Product.partnerId
-- Migration کاملاً additive: یک جدول جدید + یک ستون اختیاری + ایندکس‌ها —
-- هیچ جدول یا ستون موجودی حذف یا تغییر نمی‌کند و هیچ داده‌ای بازنویسی نمی‌شود.
-- partnerId عمداً nullable است (بدون NOT NULL) — تصمیم MVP؛ در فاز بعد پس از
-- اطمینان از پوشش کامل کالاها سخت‌گیری می‌شود.

-- CreateTable
CREATE TABLE "Partner" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "contactPhone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Partner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Partner_userId_key" ON "Partner"("userId");

-- AlterTable — ستون اختیاری (بدون NOT NULL — تصمیم MVP)
ALTER TABLE "Product" ADD COLUMN "partnerId" TEXT;

-- CreateIndex — پرس‌وجوی پرتکرار فاز ۳: «کالاهای یک شریک»
CREATE INDEX "Product_partnerId_idx" ON "Product"("partnerId");

-- AddForeignKey — حذف Partner فقط این ستون را null می‌کند؛ کالا از دست نمی‌رود
ALTER TABLE "Product" ADD CONSTRAINT "Product_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey — حذف User پروفایل شریکِ او را نیز حذف می‌کند
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
