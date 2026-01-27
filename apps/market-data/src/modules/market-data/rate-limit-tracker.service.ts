import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@investment-ai/database';
import { RATE_LIMIT_CONFIG, SourceStats } from './dto/rate-limit.dto';

@Injectable()
export class RateLimitTrackerService {
  private readonly logger = new Logger(RateLimitTrackerService.name);

  // Request queue for rate-limited sources
  private requestQueues = new Map<string, Array<{ resolve: Function; reject: Function }>>();

  /**
   * Check if it's safe to fetch from the given source
   */
  async canFetch(source: string): Promise<boolean> {
    try {
      const config = RATE_LIMIT_CONFIG[source];
      if (!config) {
        this.logger.warn(`No rate limit config for source: ${source}, allowing request`);
        return true;
      }

      const status = await this.getStats(source);

      // If currently rate limited, check if backoff period has passed
      if (status.isRateLimited && status.rateLimitResetAt) {
        const now = new Date();
        if (now < status.rateLimitResetAt) {
          this.logger.debug(`Source ${source} is rate limited until ${status.rateLimitResetAt}`);
          return false;
        }
        // Backoff period over, reset the rate limit
        await this.reset(source);
      }

      // Check if approaching limit (80% threshold)
      if (config.requestsPerMinute && status.requestsLastMinute >= config.requestsPerMinute * 0.8) {
        this.logger.warn(
          `Source ${source} approaching rate limit: ${status.requestsLastMinute}/${config.requestsPerMinute} req/min`
        );
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error(`Error checking rate limit for ${source}:`, error instanceof Error ? error.message : String(error));
      return true; // Allow request on error
    }
  }

  /**
   * Record a successful request
   */
  async recordSuccess(source: string): Promise<void> {
    try {
      const now = new Date();
      const oneMinuteAgo = new Date(now.getTime() - 60000);

      // Clean old counts (requests older than 1 minute)
      await prisma.marketDataSourceStatus.update({
        where: { source },
        data: {
          requestsLastMinute: {
            increment: 1,
          },
          requestsLastHour: {
            increment: 1,
          },
          lastSuccessfulFetch: now,
          isRateLimited: false,
          errorMessage: null,
        },
      });

      this.logger.debug(`Recorded successful request for ${source}`);
    } catch (error) {
      this.logger.error(`Error recording success for ${source}:`, error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Record a failed request (rate limited or error)
   */
  async recordFailure(source: string, error?: string): Promise<void> {
    try {
      const config = RATE_LIMIT_CONFIG[source];
      if (!config) {
        this.logger.warn(`No rate limit config for source: ${source}`);
        return;
      }

      const status = await this.getStats(source);
      const consecutiveFailures = (status.metadata?.consecutiveFailures || 0) + 1;

      // Calculate exponential backoff
      const backoffSeconds = Math.min(
        Math.pow(config.backoffMultiplier ?? 1.5, consecutiveFailures) * 10,
        config.maxBackoffSeconds ?? 300
      );

      const resetAt = new Date(Date.now() + backoffSeconds * 1000);

      await prisma.marketDataSourceStatus.update({
        where: { source },
        data: {
          isRateLimited: true,
          rateLimitResetAt: resetAt,
          lastFailedFetch: new Date(),
          errorMessage: error,
          metadata: {
            ...status.metadata,
            consecutiveFailures,
          },
        },
      });

      this.logger.warn(
        `Recorded failure for ${source}, backoff for ${backoffSeconds}s until ${resetAt}`
      );
    } catch (error) {
      this.logger.error(`Error recording failure for ${source}:`, error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get statistics for a specific source
   */
  async getStats(source: string): Promise<SourceStats> {
    const status = await prisma.marketDataSourceStatus.findUnique({
      where: { source },
    });

    if (!status) {
      return {
        source,
        requestsLastMinute: 0,
        requestsLastHour: 0,
        isRateLimited: false,
      };
    }

    return {
      source: status.source,
      endpoint: status.endpoint ?? undefined,
      requestsPerMinute: status.requestsPerMinute ?? undefined,
      requestsLastMinute: status.requestsLastMinute,
      requestsLastHour: status.requestsLastHour,
      isRateLimited: status.isRateLimited,
      rateLimitResetAt: status.rateLimitResetAt ?? undefined,
      lastSuccessfulFetch: status.lastSuccessfulFetch ?? undefined,
      lastFailedFetch: status.lastFailedFetch ?? undefined,
      errorMessage: status.errorMessage ?? undefined,
      metadata: (status.metadata as Record<string, any>) ?? undefined,
    };
  }

  /**
   * Get all source statistics
   */
  async getAllStats(): Promise<SourceStats[]> {
    const sources = await prisma.marketDataSourceStatus.findMany({
      orderBy: {
        source: 'asc',
      },
    });

    return sources.map((s) => ({
      source: s.source,
      endpoint: s.endpoint ?? undefined,
      requestsPerMinute: s.requestsPerMinute ?? undefined,
      requestsLastMinute: s.requestsLastMinute,
      requestsLastHour: s.requestsLastHour,
      isRateLimited: s.isRateLimited,
      rateLimitResetAt: s.rateLimitResetAt ?? undefined,
      lastSuccessfulFetch: s.lastSuccessfulFetch ?? undefined,
      lastFailedFetch: s.lastFailedFetch ?? undefined,
      errorMessage: s.errorMessage ?? undefined,
      metadata: (s.metadata as Record<string, any>) ?? undefined,
    }));
  }

  /**
   * Reset rate limit status for a source
   */
  async reset(source: string): Promise<void> {
    try {
      await prisma.marketDataSourceStatus.update({
        where: { source },
        data: {
          isRateLimited: false,
          rateLimitResetAt: null,
          errorMessage: null,
          metadata: {
            consecutiveFailures: 0,
          },
        },
      });

      this.logger.log(`Reset rate limit for ${source}`);
    } catch (error) {
      this.logger.error(`Error resetting rate limit for ${source}:`, error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Reset rate limit counters (called every minute)
   */
  async resetCounters(): Promise<void> {
    try {
      const now = new Date();
      const oneMinuteAgo = new Date(now.getTime() - 60000);

      // Reset counters for sources that haven't had requests in the last minute
      await prisma.marketDataSourceStatus.updateMany({
        where: {
          lastSuccessfulFetch: {
            lt: oneMinuteAgo,
          },
        },
        data: {
          requestsLastMinute: 0,
        },
      });

      this.logger.debug('Reset rate limit counters for inactive sources');
    } catch (error) {
      this.logger.error('Error resetting counters:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get recommended backoff wait time in milliseconds
   */
  getBackoffWaitTime(source: string): number {
    const config = RATE_LIMIT_CONFIG[source];
    return (config?.maxBackoffSeconds ?? 60) * 1000;
  }

  /**
   * Acquire a request slot (with queueing)
   * Queues the request if rate limit is reached
   */
  async acquireSlot(source: string): Promise<void> {
    const canFetch = await this.canFetch(source);

    if (canFetch) {
      return; // Proceed immediately
    }

    // Queue the request
    return new Promise((resolve, reject) => {
      const queue = this.requestQueues.get(source) || [];
      queue.push({ resolve, reject });
      this.requestQueues.set(source, queue);

      this.logger.debug(
        `Request queued for ${source} (queue size: ${queue.length})`
      );
    });
  }

  /**
   * Process queued requests for a source
   * Called when a rate limit slot becomes available
   */
  async processQueue(source: string): Promise<void> {
    const queue = this.requestQueues.get(source);
    if (!queue || queue.length === 0) {
      return;
    }

    const canFetch = await this.canFetch(source);
    if (!canFetch) {
      return; // Still rate limited, wait for next cycle
    }

    // Process next request in queue
    const next = queue.shift();
    if (next) {
      next.resolve();
      this.requestQueues.set(source, queue);
      this.logger.debug(`Processed queued request for ${source}`);
    }
  }

  /**
   * Get queue depth for monitoring
   */
  getQueueDepth(source: string): number {
    const queue = this.requestQueues.get(source);
    return queue?.length || 0;
  }

  /**
   * Get all queue depths
   */
  getAllQueueDepths(): Record<string, number> {
    const depths: Record<string, number> = {};

    for (const [source, queue] of this.requestQueues.entries()) {
      depths[source] = queue.length;
    }

    return depths;
  }

  /**
   * Clear all queued requests for a source (emergency use)
   */
  clearQueue(source: string): void {
    const queue = this.requestQueues.get(source);
    if (queue && queue.length > 0) {
      this.logger.warn(`Clearing ${queue.length} queued requests for ${source}`);
      // Reject all queued requests
      queue.forEach(({ reject }) => {
        reject(new Error('Request queue cleared'));
      });
    }
    this.requestQueues.delete(source);
  }
}
