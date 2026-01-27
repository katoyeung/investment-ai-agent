import { Controller, Get, Post, Put, Param, Body, Query } from "@nestjs/common";
import { IdeaAgentService } from "./idea-agent.service";
import { randomUUID } from "crypto";

@Controller("ideas")
export class IdeaAgentController {
  constructor(private readonly ideaAgentService: IdeaAgentService) {}

  @Get("pending")
  async getPendingIdeas(): Promise<any[]> {
    return this.ideaAgentService.getPendingIdeas();
  }

  @Get("job/:jobId")
  async getJobStatus(@Param("jobId") jobId: string): Promise<any> {
    return this.ideaAgentService.getJobStatus(jobId);
  }

  @Post(":id/action")
  async updateIdea(
    @Param("id") id: string,
    @Body() body: { action: string; reason?: string }
  ): Promise<any> {
    return this.ideaAgentService.updateIdeaStatus(
      id,
      body.action === "approve" ? "APPROVED" : "REJECTED",
      body.reason
    );
  }

  @Post("scan")
  async triggerScan(
    @Body() body: {
      portfolioId?: string;
      analysisType?: "TECHNICAL" | "LLM" | "HYBRID";
      symbols?: string[];
      async?: boolean;
    }
  ): Promise<{
    success: boolean;
    ideasGenerated?: number;
    message?: string;
    jobId?: string;
  }> {
    // If async mode is requested, create a job ID and start scan in background
    if (body.async) {
      const jobId = randomUUID();

      // Start scan asynchronously (fire and forget)
      this.ideaAgentService
        .scanForIdeas(body.portfolioId, body.analysisType, jobId, body.symbols)
        .catch((error) => {
          console.error(`Async scan failed for job ${jobId}:`, error);
        });

      return {
        success: true,
        message: "Scan started in background",
        jobId,
      };
    }

    // Otherwise, run synchronously (legacy behavior)
    const result = await this.ideaAgentService.scanForIdeas(
      body.portfolioId,
      body.analysisType,
      undefined,
      body.symbols
    );
    return result;
  }

  @Post("cleanup")
  async cleanupIdeas(): Promise<{
    success: boolean;
    message?: string;
    count?: number;
  }> {
    const count = await this.ideaAgentService.clearAllPendingIdeas();
    return { success: true, message: `Cleared ${count} ideas`, count };
  }
}
