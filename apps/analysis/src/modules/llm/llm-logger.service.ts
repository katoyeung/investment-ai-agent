import { Injectable, Logger } from "@nestjs/common";
import { prisma } from "@investment-ai/database";
import { randomUUID } from "crypto";

interface LogStartOptions {
  taskType?: string;
  provider: string;
  model: string;
  inputMessages: any[];
  temperature?: number;
  maxTokens?: number;
  metadata?: Record<string, any>;
}

interface LogCompleteOptions {
  outputContent: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

interface LogErrorOptions {
  errorMessage: string;
}

@Injectable()
export class LLMLoggerService {
  private readonly logger = new Logger(LLMLoggerService.name);

  /**
   * Start logging an LLM call
   * Returns a requestId that should be used to complete the log
   */
  async startCall(options: LogStartOptions): Promise<string> {
    const requestId = randomUUID();

    try {
      // Log to console for immediate visibility
      this.logger.log(
        `🚀 [${requestId.slice(0, 8)}] Starting LLM Call` +
        `\n    Task: ${options.taskType || 'unknown'}` +
        `\n    Provider: ${options.provider}` +
        `\n    Model: ${options.model}` +
        `\n    Messages: ${options.inputMessages.length}`
      );

      // Log the input messages in detail
      for (const [i, msg] of options.inputMessages.entries()) {
        const preview = msg.content?.substring(0, 200) || '';
        const contentPreview = preview.length >= 200 ? `${preview}...` : preview;
        this.logger.log(
          `    [${i}] ${msg.role}: ${contentPreview}`
        );
      }

      // Store in database
      await prisma.lLMCallLog.create({
        data: {
          requestId,
          taskType: options.taskType,
          provider: options.provider,
          model: options.model,
          inputMessages: options.inputMessages,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          metadata: options.metadata || {},
          status: "IN_PROGRESS",
          startTime: new Date(),
        },
      });

      return requestId;
    } catch (error) {
      this.logger.error(`Failed to start LLM call log: ${error}`);
      // Return requestId anyway so the call can proceed
      return requestId;
    }
  }

  /**
   * Complete an LLM call log with successful response
   */
  async completeCall(
    requestId: string,
    options: LogCompleteOptions
  ): Promise<void> {
    const startTime = new Date();
    try {
      // Fetch the original log to get start time
      const existingLog = await prisma.lLMCallLog.findUnique({
        where: { requestId },
      });

      if (!existingLog) {
        this.logger.warn(`Log entry not found for requestId: ${requestId}`);
        return;
      }

      const durationMs = existingLog.startTime
        ? startTime.getTime() - existingLog.startTime.getTime()
        : 0;

      // Log to console
      this.logger.log(
        `✅ [${requestId.slice(0, 8)}] LLM Call Completed` +
        `\n    Duration: ${durationMs}ms` +
        `\n    Tokens: ${options.promptTokens} prompt + ${options.completionTokens} completion = ${options.totalTokens} total`
      );

      // Log output preview
      const outputPreview = options.outputContent?.substring(0, 500) || '';
      if (outputPreview) {
        this.logger.log(
          `    Output: ${outputPreview}${outputPreview.length >= 500 ? '...' : ''}`
        );
      }

      // Update database
      await prisma.lLMCallLog.update({
        where: { requestId },
        data: {
          outputContent: options.outputContent,
          promptTokens: options.promptTokens,
          completionTokens: options.completionTokens,
          totalTokens: options.totalTokens,
          endTime: startTime,
          durationMs,
          status: "SUCCESS",
        },
      });
    } catch (error) {
      this.logger.error(`Failed to complete LLM call log: ${error}`);
    }
  }

  /**
   * Mark an LLM call as failed
   */
  async failCall(
    requestId: string,
    options: LogErrorOptions
  ): Promise<void> {
    const endTime = new Date();
    try {
      // Fetch the original log
      const existingLog = await prisma.lLMCallLog.findUnique({
        where: { requestId },
      });

      if (!existingLog) {
        this.logger.warn(`Log entry not found for requestId: ${requestId}`);
        return;
      }

      const durationMs = existingLog.startTime
        ? endTime.getTime() - existingLog.startTime.getTime()
        : 0;

      // Log to console
      this.logger.error(
        `❌ [${requestId.slice(0, 8)}] LLM Call Failed` +
        `\n    Duration: ${durationMs}ms` +
        `\n    Error: ${options.errorMessage}`
      );

      // Update database
      await prisma.lLMCallLog.update({
        where: { requestId },
        data: {
          endTime,
          durationMs,
          status: "ERROR",
          errorMessage: options.errorMessage,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        },
      });
    } catch (error) {
      this.logger.error(`Failed to fail LLM call log: ${error}`);
    }
  }

  /**
   * Get recent LLM call logs
   */
  async getRecentLogs(options: {
    taskType?: string;
    provider?: string;
    model?: string;
    status?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<any[]> {
    const { taskType, provider, model, status, limit = 50, offset = 0 } = options;

    const logs = await prisma.lLMCallLog.findMany({
      where: {
        taskType,
        provider,
        model,
        status,
      },
      orderBy: { startTime: "desc" },
      take: limit,
      skip: offset,
    });

    return logs.map((log) => ({
      id: log.id,
      requestId: log.requestId,
      taskType: log.taskType,
      provider: log.provider,
      model: log.model,
      status: log.status,
      temperature: log.temperature,
      maxTokens: log.maxTokens,
      tokenUsage: {
        prompt: log.promptTokens,
        completion: log.completionTokens,
        total: log.totalTokens,
      },
      timing: {
        start: log.startTime,
        end: log.endTime,
        durationMs: log.durationMs,
      },
      inputMessages: log.inputMessages,
      outputContent: log.outputContent,
      errorMessage: log.errorMessage,
      metadata: log.metadata,
    }));
  }

  /**
   * Get statistics about LLM usage
   */
  async getStatistics(options: {
    taskType?: string;
    provider?: string;
    startDate?: Date;
    endDate?: Date;
  } = {}): Promise<any> {
    const { taskType, provider, startDate, endDate } = options;

    const where: any = {};
    if (taskType) where.taskType = taskType;
    if (provider) where.provider = provider;
    if (startDate || endDate) {
      where.startTime = {};
      if (startDate) where.startTime.gte = startDate;
      if (endDate) where.startTime.lte = endDate;
    }

    const logs = await prisma.lLMCallLog.findMany({
      where,
      select: {
        status: true,
        promptTokens: true,
        completionTokens: true,
        totalTokens: true,
        durationMs: true,
        provider: true,
        model: true,
        taskType: true,
      },
    });

    const totalCalls = logs.length;
    const successfulCalls = logs.filter((l) => l.status === "SUCCESS").length;
    const failedCalls = logs.filter((l) => l.status === "ERROR").length;
    const inProgressCalls = logs.filter((l) => l.status === "IN_PROGRESS").length;

    const totalTokens = logs.reduce((sum, l) => sum + l.totalTokens, 0);
    const totalPromptTokens = logs.reduce((sum, l) => sum + l.promptTokens, 0);
    const totalCompletionTokens = logs.reduce((sum, l) => sum + l.completionTokens, 0);

    const avgDuration = logs.filter((l) => l.durationMs).reduce((sum, l) => sum + (l.durationMs || 0), 0) / (logs.filter((l) => l.durationMs).length || 1);

    // Usage by provider
    const byProvider: Record<string, any> = {};
    logs.forEach((log) => {
      if (!byProvider[log.provider]) {
        byProvider[log.provider] = {
          calls: 0,
          tokens: 0,
          avgDuration: 0,
        };
      }
      byProvider[log.provider].calls++;
      byProvider[log.provider].tokens += log.totalTokens;
    });

    // Calculate avg duration per provider
    Object.keys(byProvider).forEach((provider) => {
      const providerLogs = logs.filter((l) => l.provider === provider && l.durationMs);
      byProvider[provider].avgDuration =
        providerLogs.reduce((sum, l) => sum + (l.durationMs || 0), 0) / providerLogs.length;
    });

    // Usage by model
    const byModel: Record<string, any> = {};
    logs.forEach((log) => {
      if (!byModel[log.model]) {
        byModel[log.model] = {
          calls: 0,
          tokens: 0,
        };
      }
      byModel[log.model].calls++;
      byModel[log.model].tokens += log.totalTokens;
    });

    // Usage by task type
    const byTaskType: Record<string, any> = {};
    logs.forEach((log) => {
      const task = log.taskType || "unknown";
      if (!byTaskType[task]) {
        byTaskType[task] = {
          calls: 0,
          tokens: 0,
        };
      }
      byTaskType[task].calls++;
      byTaskType[task].tokens += log.totalTokens;
    });

    return {
      overview: {
        totalCalls,
        successfulCalls,
        failedCalls,
        inProgressCalls,
        successRate: totalCalls > 0 ? (successfulCalls / totalCalls) * 100 : 0,
      },
      tokens: {
        total: totalTokens,
        prompt: totalPromptTokens,
        completion: totalCompletionTokens,
      },
      performance: {
        avgDurationMs: Math.round(avgDuration),
      },
      byProvider,
      byModel,
      byTaskType,
    };
  }

  /**
   * Get a single log by requestId
   */
  async getLogById(requestId: string): Promise<any> {
    const log = await prisma.lLMCallLog.findUnique({
      where: { requestId },
    });

    if (!log) {
      return null;
    }

    return {
      id: log.id,
      requestId: log.requestId,
      taskType: log.taskType,
      provider: log.provider,
      model: log.model,
      status: log.status,
      temperature: log.temperature,
      maxTokens: log.maxTokens,
      tokenUsage: {
        prompt: log.promptTokens,
        completion: log.completionTokens,
        total: log.totalTokens,
      },
      timing: {
        start: log.startTime,
        end: log.endTime,
        durationMs: log.durationMs,
      },
      inputMessages: log.inputMessages,
      outputContent: log.outputContent,
      errorMessage: log.errorMessage,
      metadata: log.metadata,
    };
  }

  /**
   * Clean up old logs (keep last 30 days by default)
   */
  async cleanupOldLogs(daysToKeep: number = 30): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      const result = await prisma.lLMCallLog.deleteMany({
        where: {
          startTime: {
            lt: cutoffDate,
          },
        },
      });

      this.logger.log(`Cleaned up ${result.count} old LLM logs (older than ${daysToKeep} days)`);
      return result.count;
    } catch (error) {
      this.logger.error(`Failed to cleanup old logs: ${error}`);
      return 0;
    }
  }
}
