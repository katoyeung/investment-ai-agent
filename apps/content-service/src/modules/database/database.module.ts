import { Module } from "@nestjs/common";
import { MigrationService } from "./migration.service";
import { PrismaService } from "@investment-ai/database";

@Module({
  providers: [PrismaService, MigrationService],
  exports: [MigrationService],
})
export class DatabaseModule {}
