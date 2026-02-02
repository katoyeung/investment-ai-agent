import { Module } from "@nestjs/common";
import { DataSourceProviderService } from "./data-source-provider.service";
import { DataSourceProviderController } from "./data-source-provider.controller";
import { PrismaService } from "@investment-ai/database";

@Module({
  controllers: [DataSourceProviderController],
  providers: [DataSourceProviderService, PrismaService],
  exports: [DataSourceProviderService],
})
export class DataSourceProviderModule {}
