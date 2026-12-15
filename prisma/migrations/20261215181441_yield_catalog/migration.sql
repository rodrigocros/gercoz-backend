-- CreateEnum
CREATE TYPE "YieldBasisKind" AS ENUM ('DENOMINATOR', 'NUMERATOR');

-- CreateTable
CREATE TABLE "YieldCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldFood" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldFoodCategory" (
    "foodId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "YieldFoodCategory_pkey" PRIMARY KEY ("foodId","categoryId")
);

-- CreateTable
CREATE TABLE "YieldMethod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldFactorType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldFactorType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldPresentation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldPresentation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldBasis" (
    "id" TEXT NOT NULL,
    "kind" "YieldBasisKind" NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldBasis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldCatalogStatus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldCatalogStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldCatalogFactor" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "descricaoOriginal" TEXT NOT NULL,
    "methodId" TEXT NOT NULL,
    "metodoOriginal" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "factorTypeId" TEXT NOT NULL,
    "fator" DECIMAL(10,6) NOT NULL,
    "rendimentoPercentual" DECIMAL(10,4) NOT NULL,
    "fatorComResiduos" DECIMAL(10,6),
    "sampleSize" INTEGER,
    "incerteza" TEXT,
    "minFactor" DECIMAL(10,6),
    "maxFactor" DECIMAL(10,6),
    "tempCentroEstudoC" TEXT,
    "denominatorId" TEXT NOT NULL,
    "numeratorId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "localizador" TEXT,
    "statusId" TEXT NOT NULL,
    "observacao" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldCatalogFactor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "YieldCategory_name_key" ON "YieldCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldFood_name_key" ON "YieldFood"("name");

-- CreateIndex
CREATE INDEX "YieldFoodCategory_categoryId_idx" ON "YieldFoodCategory"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "YieldMethod_name_key" ON "YieldMethod"("name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldFactorType_name_key" ON "YieldFactorType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldSource_name_key" ON "YieldSource"("name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldPresentation_name_key" ON "YieldPresentation"("name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldBasis_kind_name_key" ON "YieldBasis"("kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "YieldCatalogStatus_name_key" ON "YieldCatalogStatus"("name");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_categoryId_idx" ON "YieldCatalogFactor"("categoryId");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_foodId_idx" ON "YieldCatalogFactor"("foodId");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_methodId_idx" ON "YieldCatalogFactor"("methodId");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_factorTypeId_idx" ON "YieldCatalogFactor"("factorTypeId");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_sourceId_idx" ON "YieldCatalogFactor"("sourceId");

-- CreateIndex
CREATE INDEX "YieldCatalogFactor_statusId_idx" ON "YieldCatalogFactor"("statusId");

-- AddForeignKey
ALTER TABLE "YieldFoodCategory" ADD CONSTRAINT "YieldFoodCategory_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "YieldFood"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldFoodCategory" ADD CONSTRAINT "YieldFoodCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "YieldCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "YieldCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "YieldFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_methodId_fkey" FOREIGN KEY ("methodId") REFERENCES "YieldMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "YieldPresentation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_factorTypeId_fkey" FOREIGN KEY ("factorTypeId") REFERENCES "YieldFactorType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_denominatorId_fkey" FOREIGN KEY ("denominatorId") REFERENCES "YieldBasis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_numeratorId_fkey" FOREIGN KEY ("numeratorId") REFERENCES "YieldBasis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "YieldSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldCatalogFactor" ADD CONSTRAINT "YieldCatalogFactor_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "YieldCatalogStatus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
