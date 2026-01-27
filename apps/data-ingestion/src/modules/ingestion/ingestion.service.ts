import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    @InjectQueue("ingestion") private ingestionQueue: Queue,
    @InjectQueue("market-data") private marketDataQueue: Queue
  ) {}

  async onModuleInit() {
    this.logger.log("Data Ingestion Service initialized");
    await this.startIngestionJobs();
  }

  private async startIngestionJobs() {
    // Queue initial data fetch jobs
    await this.ingestionQueue.add("fetch-all-positions", {}, { priority: 1 });
    await this.ingestionQueue.add("fetch-all-balances", {}, { priority: 1 });

    this.logger.log("Initial ingestion jobs queued");
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async fetchRealtimeData() {
    // Fetch real-time data every minute
    await this.marketDataQueue.add("fetch-prices", {}, { priority: 5 });
    await this.marketDataQueue.add("fetch-order-books", {}, { priority: 3 });
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async fetchHistoricalData() {
    // Fetch historical candles every 5 minutes
    await this.ingestionQueue.add("fetch-historical-candles", {}, { priority: 2 });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async fetchSlowData() {
    // Fetch slower data hourly
    await this.ingestionQueue.add("fetch-sentiment", {}, { priority: 1 });
    await this.ingestionQueue.add("fetch-on-chain", {}, { priority: 1 });
    await this.ingestionQueue.add("fetch-options-flow", {}, { priority: 1 });
  }

  async triggerManualIngestion(type: string) {
    const jobTypes = {
      positions: "fetch-all-positions",
      balances: "fetch-all-balances",
      prices: "fetch-prices",
      candles: "fetch-historical-candles",
      sentiment: "fetch-sentiment",
      onChain: "fetch-on-chain",
    };

    const jobType = jobTypes[type as keyof typeof jobTypes];
    if (!jobType) {
      throw new Error(`Unknown ingestion type: ${type}`);
    }

    const queue = type === "prices" ? this.marketDataQueue : this.ingestionQueue;
    await queue.add(jobType, {}, { priority: 10 });

    this.logger.log(`Manual ingestion triggered for ${type}`);
    return { success: true, jobType };
  }

  getIngestionStatus() {
    return {
      status: "running",
      queues: {
        ingestion: "active",
        marketData: "active",
      },
      schedules: {
        realtime: "every 1 minute",
        historical: "every 5 minutes",
        slow: "every hour",
      },
    };
  }
}
