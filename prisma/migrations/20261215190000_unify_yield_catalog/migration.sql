-- DropForeignKey
ALTER TABLE "SheetItem" DROP CONSTRAINT "SheetItem_factorId_fkey";

-- DropForeignKey
ALTER TABLE "SheetItem" DROP CONSTRAINT "SheetItem_fcoFactorId_fkey";

-- DropForeignKey
ALTER TABLE "YieldFactor" DROP CONSTRAINT "YieldFactor_ingredientId_fkey";

-- DropForeignKey
ALTER TABLE "YieldFactor" DROP CONSTRAINT "YieldFactor_restaurantId_fkey";

-- AlterTable
ALTER TABLE "YieldCatalogFactor" ADD COLUMN     "isManual" BOOLEAN NOT NULL DEFAULT false;

-- DropTable
DROP TABLE "YieldFactor";

-- DropEnum
DROP TYPE "FactorKind";

-- DropEnum
DROP TYPE "FactorStatus";

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_factorId_fkey" FOREIGN KEY ("factorId") REFERENCES "YieldCatalogFactor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SheetItem" ADD CONSTRAINT "SheetItem_fcoFactorId_fkey" FOREIGN KEY ("fcoFactorId") REFERENCES "YieldCatalogFactor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

