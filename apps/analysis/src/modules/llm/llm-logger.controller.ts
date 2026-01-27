import { Controller, Get, Query, Param } from "@nestjs/common";
import { LLMLoggerService } from "./llm-logger.service";

@Controller("llm/logs")
export class LLMLoggerController {
  constructor(private readonly llmLogger: LLMLoggerService) {}

  @Get()
  async getLogs(
    @Query("taskType") taskType?: string,
    @Query("provider") provider?: string,
    @Query("model") model?: string,
    @Query("status") status?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string
  ) {
    return this.llmLogger.getRecentLogs({
      taskType,
      provider,
      model,
      status,
      limit: limit ? parseInt(limit) : 50,
      offset: offset ? parseInt(offset) : 0,
    });
  }

  @Get("statistics")
  async getStatistics(
    @Query("taskType") taskType?: string,
    @Query("provider") provider?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.llmLogger.getStatistics({
      taskType,
      provider,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });
  }

  @Get("request/:requestId")
  async getLogByRequestId(@Param("requestId") requestId: string) {
    const log = await this.llmLogger.getLogById(requestId);
    if (!log) {
      return { error: "Log not found" };
    }
    return log;
  }
}
