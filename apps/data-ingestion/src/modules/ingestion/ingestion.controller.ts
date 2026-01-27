import { Controller, Get, Post, Param, HttpCode, HttpStatus } from "@nestjs/common";
import { IngestionService } from "./ingestion.service";

@Controller("api/ingestion")
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Get("status")
  getStatus() {
    return this.ingestionService.getIngestionStatus();
  }

  @Post("trigger/:type")
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerIngestion(@Param("type") type: string) {
    return this.ingestionService.triggerManualIngestion(type);
  }
}
