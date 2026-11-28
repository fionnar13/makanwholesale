-- فاز ۲ بخش A — مدل InvoiceDeliveryLog (تاریخچهٔ ارسال فاکتور)
-- Migration کاملاً additive: فقط ساخت جدول جدید + ایندکس — هیچ ستون یا جدول موجودی تغییر نمی‌کند
-- فاکتورهای قدیمی (INV-) دست‌نخورده می‌مانند

-- CreateTable
CREATE TABLE "InvoiceDeliveryLog" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "chatId" TEXT,
    "sentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvoiceDeliveryLog_invoiceId_createdAt_idx" ON "InvoiceDeliveryLog"("invoiceId", "createdAt");

-- AddForeignKey
ALTER TABLE "InvoiceDeliveryLog" ADD CONSTRAINT "InvoiceDeliveryLog_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
