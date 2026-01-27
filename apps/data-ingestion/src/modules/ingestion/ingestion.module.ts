import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { IngestionService } from "./ingestion.service";
import { IngestionController } from "./ingestion.controller";

@Module({
  imports: [
    BullModule.registerQueue(
      { name: "ingestion" },
      { name: "market-data" }
    ),
  ],
  controllers: [IngestionController],
  providers: [IngestionService],
  exports: [IngestionService],
})
export class IngestionModule {}
