import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, JobOptions } from 'bull';
import { MarketDataJob } from './market-data-queue.processor';

@Injectable()
export class MarketDataQueueService {
  private readonly logger = new Logger(MarketDataQueueService.name);

  constructor(
    @InjectQueue('market-data') private readonly marketDataQueue: Queue,
  ) {
    this.logger.log('🚀 Market Data Queue Service initialized');
  }

  /**
   * Add immediate quote fetch job to queue
   * Used when user adds a new position
   */
  async addFetchQuoteJob(jobData: MarketDataJob, options?: JobOptions) {
    const defaultOptions: JobOptions = {
      attempts: 3,              // Retry 3 times on failure
      backoff: {
        type: 'exponential',
        delay: 2000,            // Start with 2s delay, then exponential
      },
      timeout: 30000,           // 30 second timeout
      removeOnComplete: false,  // Keep completed jobs for debugging
      removeOnFail: false,      // Keep failed jobs for inspection
      priority: 10,             // High priority for user-triggered jobs
      ...options,
    };

    try {
      const job = await this.marketDataQueue.add('fetch-quote', jobData, defaultOptions);

      this.logger.log(`✅ Added fetch-quote job for ${jobData.symbol} (ID: ${job.id})`);

      return job;
    } catch (error) {
      this.logger.error(`Failed to add job for ${jobData.symbol}:`, error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  /**
   * Add batch quote fetch job to queue
   * Used by scheduler for bulk updates
   */
  async addBatchFetchJob(symbols: string[], options?: JobOptions) {
    const defaultOptions: JobOptions = {
      attempts: 2,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
      timeout: 60000,           // 60 second timeout for batches
      priority: 5,              // Lower priority for scheduled jobs
      ...options,
    };

    const job = await this.marketDataQueue.add('fetch-batch-quotes', { symbols }, defaultOptions);

    this.logger.log(`✅ Added batch fetch job for ${symbols.length} symbols (ID: ${job.id})`);

    return job;
  }

  /**
   * Add monitoring list sync job to queue
   */
  async addSyncMonitoringListJob(options?: JobOptions) {
    const defaultOptions: JobOptions = {
      attempts: 1,
      timeout: 30000,
      priority: 1,              // Lowest priority
      ...options,
    };

    const job = await this.marketDataQueue.add('sync-monitoring-list', {}, defaultOptions);

    this.logger.log(`✅ Added monitoring list sync job (ID: ${job.id})`);

    return job;
  }

  /**
   * Get job by ID
   */
  async getJob(jobId: string) {
    return await this.marketDataQueue.getJob(jobId);
  }

  /**
   * Get job state
   */
  async getJobState(jobId: string) {
    const job = await this.getJob(jobId);
    if (!job) return null;

    return {
      id: job.id,
      name: job.name,
      data: job.data,
      progress: job.progress(),
      state: await job.getState(),
      finishedOn: job.finishedOn,
      failedReason: job.failedReason,
      returnvalue: job.returnvalue,
      attemptsMade: job.attemptsMade,
    };
  }

  /**
   * Get active jobs
   */
  async getActiveJobs() {
    return await this.marketDataQueue.getActive();
  }

  /**
   * Get waiting jobs
   */
  async getWaitingJobs() {
    return await this.marketDataQueue.getWaiting();
  }

  /**
   * Get completed jobs
   */
  async getCompletedJobs(limit = 50) {
    return await this.marketDataQueue.getCompleted(0, limit);
  }

  /**
   * Get failed jobs
   */
  async getFailedJobs(limit = 50) {
    return await this.marketDataQueue.getFailed(0, limit);
  }

  /**
   * Get queue stats
   */
  async getQueueStats() {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.marketDataQueue.getWaitingCount(),
      this.marketDataQueue.getActiveCount(),
      this.marketDataQueue.getCompletedCount(),
      this.marketDataQueue.getFailedCount(),
      this.marketDataQueue.getDelayedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
      total: waiting + active + delayed,
    };
  }

  /**
   * Clean old jobs
   */
  async cleanOldJobs(age: number = 24 * 60 * 60 * 1000) { // 24 hours default
    await this.marketDataQueue.clean(age, 'completed', 1000);
    await this.marketDataQueue.clean(age, 'failed', 100);

    this.logger.log(`🧹 Cleaned jobs older than ${age}ms`);
  }

  /**
   * Retry failed job
   */
  async retryJob(jobId: string) {
    const job = await this.getJob(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    await job.retry();
    this.logger.log(`🔄 Retrying job ${jobId}`);

    return job;
  }

  /**
   * Remove job from queue
   */
  async removeJob(jobId: string) {
    const job = await this.getJob(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    await job.remove();
    this.logger.log(`🗑️  Removed job ${jobId}`);

    return { success: true, jobId };
  }
}
