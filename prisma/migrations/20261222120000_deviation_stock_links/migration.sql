-- AlterTable
ALTER TABLE "Deviation" ADD COLUMN "ingredientId" TEXT;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN "deviationId" TEXT;

-- CreateIndex
CREATE INDEX "Deviation_ingredientId_idx" ON "Deviation"("ingredientId");

-- CreateIndex
CREATE INDEX "StockMovement_deviationId_idx" ON "StockMovement"("deviationId");

-- AddForeignKey
ALTER TABLE "Deviation" ADD CONSTRAINT "Deviation_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_deviationId_fkey" FOREIGN KEY ("deviationId") REFERENCES "Deviation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
