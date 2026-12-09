-- سهام‌داری شرکای تجاری — کاملاً additive (قرارداد پروژه: بدون DROP و بدون تغییر ستون‌های موجود)
-- سناریو: یک صاحب کار با دو شریک سهام‌دار — سهم هر سهام‌دار از فروش/سود شریک
-- shareBp بر نقطهٔ پایهٔ ۱۰۰۰۰ (۵۰۰۰ = ۵۰٪) — هم‌قرارداد با rateBp پورسانت

CREATE TABLE "PartnerShare" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shareBp" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerShare_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PartnerShare_partnerId_userId_key" ON "PartnerShare"("partnerId", "userId");
CREATE INDEX "PartnerShare_userId_idx" ON "PartnerShare"("userId");

ALTER TABLE "PartnerShare" ADD CONSTRAINT "PartnerShare_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PartnerShare" ADD CONSTRAINT "PartnerShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
