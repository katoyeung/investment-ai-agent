-- AlterTable: Add Today's P&L fields to positions
ALTER TABLE "positions" ADD COLUMN "previous_close_price" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "previous_day_market_value" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "previous_day_unrealized_pnl" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "last_snapshotted_at" TIMESTAMP(3);
ALTER TABLE "positions" ADD COLUMN "today_pl_val" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "today_buy_qty" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "today_buy_val" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "today_sell_qty" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "today_sell_val" DOUBLE PRECISION;
ALTER TABLE "positions" ADD COLUMN "today_trd_val" DOUBLE PRECISION;

-- CreateTable: Daily position snapshots
CREATE TABLE "daily_position_snapshots" (
    "id" TEXT NOT NULL,
    "position_id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "avg_cost" DOUBLE PRECISION NOT NULL,
    "close_price" DOUBLE PRECISION NOT NULL,
    "market_value" DOUBLE PRECISION NOT NULL,
    "unrealized_pnl" DOUBLE PRECISION NOT NULL,
    "previous_close" DOUBLE PRECISION,
    "open_price" DOUBLE PRECISION,
    "high_price" DOUBLE PRECISION,
    "low_price" DOUBLE PRECISION,
    "volume" DOUBLE PRECISION,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_position_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_position_snapshots_position_id_date_key" ON "daily_position_snapshots"("position_id", "date");
CREATE INDEX "daily_position_snapshots_symbol_date_idx" ON "daily_position_snapshots"("symbol", "date" DESC);
CREATE INDEX "daily_position_snapshots_date_idx" ON "daily_position_snapshots"("date" DESC);

-- AddForeignKey
ALTER TABLE "daily_position_snapshots" ADD CONSTRAINT "daily_position_snapshots_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
