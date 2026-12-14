-- CreateEnum
CREATE TYPE "DeviationStatus" AS ENUM ('OPEN', 'CONTAINED', 'IN_TREATMENT', 'IN_VERIFICATION', 'CLOSED');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateTable
CREATE TABLE "Deviation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT,
    "code" TEXT NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL,
    "originStep" TEXT,
    "requirement" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "impactedQuantity" DECIMAL(12,4),
    "impactedUnit" TEXT,
    "description" TEXT NOT NULL,
    "containment" TEXT,
    "cause" TEXT,
    "correctiveAction" TEXT,
    "disposition" TEXT,
    "responsible" TEXT,
    "dueAt" TIMESTAMPTZ(3),
    "status" "DeviationStatus" NOT NULL DEFAULT 'OPEN',
    "verificationMethod" TEXT,
    "verificationResult" TEXT,
    "verificationPassed" BOOLEAN,
    "evidence" TEXT,
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "reopenedAt" TIMESTAMPTZ(3),
    "newDueAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Deviation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviationEvent" (
    "id" TEXT NOT NULL,
    "deviationId" TEXT NOT NULL,
    "fromStatus" "DeviationStatus",
    "toStatus" "DeviationStatus" NOT NULL,
    "userId" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "DeviationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Deviation_restaurantId_status_openedAt_idx" ON "Deviation"("restaurantId", "status", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Deviation_restaurantId_code_key" ON "Deviation"("restaurantId", "code");

-- CreateIndex
CREATE INDEX "DeviationEvent_deviationId_at_idx" ON "DeviationEvent"("deviationId", "at");

-- AddForeignKey
ALTER TABLE "Deviation" ADD CONSTRAINT "Deviation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deviation" ADD CONSTRAINT "Deviation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviationEvent" ADD CONSTRAINT "DeviationEvent_deviationId_fkey" FOREIGN KEY ("deviationId") REFERENCES "Deviation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviationEvent" ADD CONSTRAINT "DeviationEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
