import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ScheduleModule } from "@nestjs/schedule";
import { PrismaService } from "@investment-ai/database";
import { DatabaseModule } from "./modules/database/database.module";
import { ConnectorsModule } from "./modules/connectors/connector.module";
import { DataSourceProviderModule } from "./modules/data-source-provider/data-source-provider.module";
import { EmbeddingModule } from "./modules/embedding/embedding.module";
import { ProcessingModule } from "./modules/processing/processing.module";
import { ContentModule } from "./modules/content/content.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env", "../../.env"],
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    DataSourceProviderModule,
    ConnectorsModule,
    EmbeddingModule,
    ProcessingModule,
    ContentModule,
  ],
  providers: [PrismaService],
})
export class AppModule {}
