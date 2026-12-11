-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SheetItemKind" AS ENUM ('INGREDIENT', 'SUBRECIPE');

-- CreateEnum
CREATE TYPE "MeasurementBase" AS ENUM ('PB', 'PL', 'PC');

-- CreateEnum
CREATE TYPE "LeftoverPolicy" AS ENUM ('ALL_TO_PORTIONS', 'LEFTOVER_SEPARATE', 'DISCOUNT_FROM_COST');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'CHEF';

-- CreateTable
CREATE TABLE "TechnicalSheet" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "commercialName" TEXT,
    "category" TEXT,
    "sector" TEXT,
    "productId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TechnicalSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechnicalSheetRevision" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "status" "RevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "yieldWeight" DECIMAL(12,4),
    "yieldUnit" "Unit" NOT NULL DEFAULT 'KG',
    "standardPortion" DECIMAL(12,4),
    "portionUnit" "Unit" NOT NULL DEFAULT 'G',
    "plannedPortions" INTEGER,
    "leftoverPolicy" "LeftoverPolicy" NOT NULL DEFAULT 'ALL_TO_PORTIONS',
    "packagingCost" DECIMAL(12,4),
    "otherCosts" DECIMAL(12,4),
    "changeReason" TEXT,
    "notes" TEXT,
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "validFrom" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TechnicalSheetRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SheetItem" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "kind" "SheetItemKind" NOT NULL,
    "ingredientId" TEXT,
    "subrecipeRevisionId" TEXT,
    "base" "MeasurementBase" NOT NULL,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unit" "Unit" NOT NULL,
    "fc" DECIMAL(10,6),
    "fco" DECIMAL(10,6),
    "notes" TEXT,

    CONSTRAINT "SheetItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SheetStep" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "procedure" TEXT NOT NULL,
    "parameter" TEXT,
    "controlPoint" TEXT,
    "criterion" TEXT,
    "responsible" TEXT,
    "equipment" TEXT,
    "notes" TEXT,

    CONSTRAINT "SheetStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SheetAllergen" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceItemId" TEXT,
    "crossContaminationRisk" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,

    CONSTRAINT "SheetAllergen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalSheet_productId_key" ON "TechnicalSheet"("productId");

-- CreateIndex
CREATE INDEX "TechnicalSheet_restaurantId_name_idx" ON "TechnicalSheet"("restaurantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalSheet_restaurantId_code_key" ON "TechnicalSheet"("restaurantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalSheetRevision_sheetId_revisionNumber_key" ON "TechnicalSheetRevision"("sheetId", "revisionNumber");

-- CreateIndex
CREATE INDEX "SheetItem_revisionId_sortOrder_idx" ON "SheetItem"("revisionId", "sortOrder");

-- CreateIndex
CREATE INDEX "SheetStep_revisionId_sortOrder_idx" ON "SheetStep"("revisionId", "sortOrder");

-- CreateIndex
CREATE INDEX "AuditLog_restaurantId_entity_entityId_at_idx" ON "AuditLog"("restaurantId", "entity", "entityId", "at");

-- AddForeignKey
ALTER TABLE "TechnicalSheet" ADD CONSTRAINT "TechnicalSheet_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalSheet" ADD CONSTRAINT "TechnicalSheet_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalSheetRevision" ADD CONSTRAINT "TechnicalSheetRevision_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "TechnicalSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalSheetRevision" ADD CONSTRAINT "TechnicalSheetRevision_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalSheetRevision" ADD CONSTRAINT "TechnicalSheetRevision_approvedBy_fkey" FOREIGN KEY ("approvedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_subrecipeRevisionId_fkey" FOREIGN KEY ("subrecipeRevisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetStep" ADD CONSTRAINT "SheetStep_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetAllergen" ADD CONSTRAINT "SheetAllergen_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;
