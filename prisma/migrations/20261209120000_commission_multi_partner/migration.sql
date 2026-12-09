-- پورسانت چندشریکی — کاملاً additive (قرارداد پروژه: بدون DROP و بدون تغییر ستون‌های موجود)
-- طراحی: docs/COMMISSION_DESIGN.md | پول: Int ریال | نرخ: rateBp (۵۰۰ = ۵٪)

-- ۱) دسته‌بندی هزینه‌ها
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ExpenseCategory_name_key" ON "ExpenseCategory"("name");

-- ۲) قانون پورسانت
CREATE TABLE "CommissionRule" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT,
    "role" TEXT NOT NULL,
    "rateBp" INTEGER NOT NULL,
    "minAmountRls" INTEGER,
    "maxAmountRls" INTEGER,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CommissionRule_partnerId_role_isActive_effectiveFrom_idx" ON "CommissionRule"("partnerId", "role", "isActive", "effectiveFrom");

-- ۳) پورسانت محاسبه‌شده (Snapshot نرخ و نقش)
CREATE TABLE "Commission" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "partnerId" TEXT,
    "ruleId" TEXT,
    "baseAmountRls" INTEGER NOT NULL,
    "rateBp" INTEGER NOT NULL,
    "amountRls" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "paidById" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Commission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Commission_orderId_visitorId_partnerId_key" ON "Commission"("orderId", "visitorId", "partnerId");
CREATE INDEX "Commission_visitorId_status_idx" ON "Commission"("visitorId", "status");
CREATE INDEX "Commission_partnerId_status_idx" ON "Commission"("partnerId", "status");
CREATE INDEX "Commission_createdAt_idx" ON "Commission"("createdAt");

-- ۴) پیوند دستهٔ جدید هزینه (nullable — رکوردهای قدیمی بدون دسته می‌مانند)
ALTER TABLE "Expense" ADD COLUMN "categoryId" TEXT;

-- ۵) کلیدهای خارجی
ALTER TABLE "CommissionRule" ADD CONSTRAINT "CommissionRule_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Commission" ADD CONSTRAINT "Commission_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Commission" ADD CONSTRAINT "Commission_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Commission" ADD CONSTRAINT "Commission_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Commission" ADD CONSTRAINT "Commission_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CommissionRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Commission" ADD CONSTRAINT "Commission_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
