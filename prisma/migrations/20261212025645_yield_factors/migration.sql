-- CreateEnum
CREATE TYPE "FactorKind" AS ENUM ('FC', 'FCO', 'GLOBAL');

-- CreateEnum
CREATE TYPE "FactorStatus" AS ENUM ('REFERENCE', 'MEASURED', 'APPROVED', 'INACTIVE');

-- AlterTable
ALTER TABLE "SheetItem" ADD COLUMN     "factorId" TEXT,
ADD COLUMN     "factorSource" TEXT,
ADD COLUMN     "fcoFactorId" TEXT;

-- CreateTable
CREATE TABLE "YieldFactor" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "ingredientId" TEXT,
    "kind" "FactorKind" NOT NULL,
    "cut" TEXT,
    "method" TEXT,
    "equipment" TEXT,
    "weighingPoint" TEXT,
    "value" DECIMAL(10,6) NOT NULL,
    "source" TEXT,
    "sourceRef" TEXT,
    "status" "FactorStatus" NOT NULL DEFAULT 'REFERENCE',
    "sampleSize" INTEGER,
    "validFrom" TIMESTAMPTZ(3),
    "validTo" TIMESTAMPTZ(3),
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldFactor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldTrial" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "sheetRevisionId" TEXT,
    "ingredientId" TEXT,
    "factorId" TEXT,
    "lotCode" TEXT,
    "performedAt" TIMESTAMPTZ(3) NOT NULL,
    "operator" TEXT,
    "method" TEXT,
    "equipment" TEXT,
    "weighingPoint" TEXT,
    "pb" DECIMAL(12,4) NOT NULL,
    "pl" DECIMAL(12,4) NOT NULL,
    "pc" DECIMAL(12,4) NOT NULL,
    "trimmings" DECIMAL(12,4),
    "broth" DECIMAL(12,4),
    "fc" DECIMAL(10,6),
    "fco" DECIMAL(10,6),
    "globalYield" DECIMAL(10,6),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldTrial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "YieldFactor_restaurantId_ingredientId_method_idx" ON "YieldFactor"("restaurantId", "ingredientId", "method");

-- CreateIndex
CREATE INDEX "YieldFactor_restaurantId_status_idx" ON "YieldFactor"("restaurantId", "status");

-- CreateIndex
CREATE INDEX "YieldTrial_restaurantId_lotCode_idx" ON "YieldTrial"("restaurantId", "lotCode");

-- CreateIndex
CREATE INDEX "YieldTrial_restaurantId_ingredientId_performedAt_idx" ON "YieldTrial"("restaurantId", "ingredientId", "performedAt");

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_factorId_fkey" FOREIGN KEY ("factorId") REFERENCES "YieldFactor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_fcoFactorId_fkey" FOREIGN KEY ("fcoFactorId") REFERENCES "YieldFactor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldFactor" ADD CONSTRAINT "YieldFactor_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldFactor" ADD CONSTRAINT "YieldFactor_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldTrial" ADD CONSTRAINT "YieldTrial_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldTrial" ADD CONSTRAINT "YieldTrial_sheetRevisionId_fkey" FOREIGN KEY ("sheetRevisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldTrial" ADD CONSTRAINT "YieldTrial_factorId_fkey" FOREIGN KEY ("factorId") REFERENCES "YieldFactor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
