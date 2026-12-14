/*
  Warnings:

  - Made the column `responsible` on table `Deviation` required. This step will fail if there are existing NULL values in that column.
  - Made the column `dueAt` on table `Deviation` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Deviation" ALTER COLUMN "responsible" SET NOT NULL,
ALTER COLUMN "dueAt" SET NOT NULL;
