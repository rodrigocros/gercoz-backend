-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ControlType" AS ENUM ('TEMPERATURE', 'TIME', 'WEIGHT', 'PH', 'SENSORY', 'OTHER');

-- CreateTable
CREATE TABLE "ProductionOrder" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "sheetRevisionId" TEXT NOT NULL,
    "status" "ProductionStatus" NOT NULL DEFAULT 'PLANNED',
    "plannedWeight" DECIMAL(12,4),
    "plannedPortions" INTEGER,
    "actualWeight" DECIMAL(12,4),
    "actualPortions" INTEGER,
    "rejectedPortions" INTEGER,
    "leftoverWeight" DECIMAL(12,4),
    "leftoverDestination" TEXT,
    "packagingCost" DECIMAL(12,4),
    "otherCosts" DECIMAL(12,4),
    "equipment" TEXT,
    "program" TEXT,
    "gn" TEXT,
    "batches" INTEGER,
    "shift" TEXT,
    "team" TEXT,
    "startAt" TIMESTAMPTZ(3),
    "endAt" TIMESTAMPTZ(3),
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "closedBy" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductionOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionConsumption" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "sourceLot" TEXT,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unit" "Unit" NOT NULL,
    "unitPrice" DECIMAL(12,4),
    "priceValidFrom" TIMESTAMPTZ(3),
    "priceMissing" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,

    CONSTRAINT "ProductionConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionControl" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "stepId" TEXT,
    "type" "ControlType" NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "value" DECIMAL(12,4) NOT NULL,
    "unit" TEXT NOT NULL,
    "limitMin" DECIMAL(12,4),
    "limitMax" DECIMAL(12,4),
    "popRef" TEXT,
    "operator" TEXT,
    "action" TEXT,
    "notes" TEXT,

    CONSTRAINT "ProductionControl_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductionOrder_restaurantId_status_startAt_idx" ON "ProductionOrder"("restaurantId", "status", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionOrder_restaurantId_code_key" ON "ProductionOrder"("restaurantId", "code");

-- CreateIndex
CREATE INDEX "ProductionConsumption_orderId_idx" ON "ProductionConsumption"("orderId");

-- CreateIndex
CREATE INDEX "ProductionControl_orderId_measuredAt_idx" ON "ProductionControl"("orderId", "measuredAt");

-- AddForeignKey
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_sheetRevisionId_fkey" FOREIGN KEY ("sheetRevisionId") REFERENCES "TechnicalSheetRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionConsumption" ADD CONSTRAINT "ProductionConsumption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionConsumption" ADD CONSTRAINT "ProductionConsumption_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionControl" ADD CONSTRAINT "ProductionControl_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
