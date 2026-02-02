import { Module } from "@nestjs/common";
import { ContentController } from "./content.controller";
import { ContentService } from "./content.service";
import { ContentSearchService } from "./content-search.service";
import { EmbeddingModule } from "../embedding/embedding.module";
import { ProcessingModule } from "../processing/processing.module";
import { ConnectorsModule } from "../connectors/connector.module";
import { DatabaseModule } from "../database/database.module";
import { PrismaService } from "@investment-ai/database";

@Module({
  imports: [EmbeddingModule, ProcessingModule, ConnectorsModule, DatabaseModule],
  controllers: [ContentController],
  providers: [PrismaService, ContentService, ContentSearchService],
  exports: [ContentService, ContentSearchService],
})
export class ContentModule {}
