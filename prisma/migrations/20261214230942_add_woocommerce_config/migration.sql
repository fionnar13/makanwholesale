-- CreateTable
CREATE TABLE "WooCommerceConfig" (
    "id" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "consumerKey" TEXT NOT NULL,
    "consumerSecretEnc" TEXT NOT NULL,
    "syncEnabled" BOOLEAN NOT NULL DEFAULT false,
    "syncIntervalMinutes" INTEGER NOT NULL DEFAULT 0,
    "priceMultiplier" INTEGER NOT NULL DEFAULT 1,
    "nextSyncAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncStatsJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WooCommerceConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WooCommerceConfig_syncEnabled_idx" ON "WooCommerceConfig"("syncEnabled");
