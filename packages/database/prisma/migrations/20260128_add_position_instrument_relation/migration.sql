-- AlterTable
ALTER TABLE "positions" ADD COLUMN "instrumentId" INTEGER;

-- CreateIndex
CREATE INDEX "positions_instrumentId_idx" ON "positions"("instrumentId");

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "instruments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddRelationToInstruments
-- This is handled implicitly by the foreign key above
