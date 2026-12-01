-- فاز ۳ بخش C — چند انبار: مدل StockTransfer + ستون Warehouse.isActive
-- Migration کاملاً additive (تولیدشده با prisma migrate diff بین دو اسکیما):
-- یک ستون جدید روی Warehouse + دو جدول جدید + ایندکس‌ها —
-- هیچ جدول یا ستون موجودی حذف یا تغییر نمی‌کند و هیچ داده‌ای بازنویسی نمی‌شود.
-- Warehouse.isActive با DEFAULT true — همهٔ انبارهای موجود فعال می‌مانند (رفتار فعلی دست‌نخورده).
-- createdById عمداً nullable است (بدون NOT NULL) — قاعدهٔ MVP؛ تصمیم‌های تأییدشدهٔ فاز ۰.
-- وضعیت انتقال فقط POSTED اتمیک است (تصمیم کارفرما: بدون DRAFT).

-- AlterTable — انبار غیرفعال = بستهٔ نرم؛ مبدأ/مقصد انتقال و مقصد receive جدید نیست
ALTER TABLE "Warehouse" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable — سرگرفتن انتقال (کد TRF از nextNumber)
CREATE TABLE "StockTransfer" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fromWarehouseId" TEXT NOT NULL,
    "toWarehouseId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable — اقلام انتقال (هر قلم: یک کالا + مقدار مثبت واحد پایه)
CREATE TABLE "StockTransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qtyBase" INTEGER NOT NULL,

    CONSTRAINT "StockTransferItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_code_key" ON "StockTransfer"("code");

-- CreateIndex
CREATE INDEX "StockTransfer_createdAt_idx" ON "StockTransfer"("createdAt");

-- CreateIndex — «انتقال‌های یک انبار» (مبدأ)
CREATE INDEX "StockTransfer_fromWarehouseId_createdAt_idx" ON "StockTransfer"("fromWarehouseId", "createdAt");

-- CreateIndex — «انتقال‌های یک انبار» (مقصد)
CREATE INDEX "StockTransfer_toWarehouseId_createdAt_idx" ON "StockTransfer"("toWarehouseId", "createdAt");

-- CreateIndex
CREATE INDEX "StockTransferItem_transferId_idx" ON "StockTransferItem"("transferId");

-- CreateIndex
CREATE INDEX "StockTransferItem_productId_idx" ON "StockTransferItem"("productId");

-- AddForeignKey — انبار مبدأ/مقصد موجود باید باشد (RESTRICT — انبار دارای انتقال حذف‌پذیر نیست)
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_fromWarehouseId_fkey" FOREIGN KEY ("fromWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_toWarehouseId_fkey" FOREIGN KEY ("toWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey — حذف User فقط ثبت‌کننده را null می‌کند؛ خود انتقال باقی می‌ماند
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey — حذف انتقال، اقلامش را هم حذف می‌کند
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey — کالای منتقل‌شده باید موجود باشد
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
