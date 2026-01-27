import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

/**
 * Retry configuration options
 */
export interface RetryConfig {
  maxAttempts?: number;    // Maximum number of retry attempts (default: 3)
  baseDelayMs?: number;     // Initial delay before first retry (default: 1000ms)
  maxDelayMs?: number;      // Maximum delay between retries (default: 30000ms)
  backoffMultiplier?: number; // Multiplier for exponential backoff (default: 2)
}

/**
 * Request context for tracking
 */
interface RequestContext {
  requestId: string;
  source: string;
  operation: string;
  symbol?: string;
  attemptNumber: number;
}

/**
 * Circuit breaker state
 */
interface CircuitBreakerState {
  isOpen: boolean;
  openedAt: number;
  failures: number;
}

const DEFAULT_RETRY_CONFIG: Required<RetryConfig> = {
  maxAttempts: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
};

const CIRCUIT_BREAKER_THRESHOLD = 5; // Open circuit after 5 consecutive failures
const CIRCUIT_BREAKER_COOLDOWN = 60000; // 1 minute cooldown

/**
 * RetryOrchestrator Service
 *
 * Provides intelligent retry logic with:
 * - Exponential backoff
 * - Circuit breaker pattern
 * - Request deduplication
 * - Comprehensive API call logging
 */
@Injectable()
export class RetryOrchestrator {
  private readonly logger = new Logger(RetryOrchestrator.name);

  // Track pending requests for deduplication
  private readonly pendingRequests = new Map<string, Promise<any>>();

  // Circuit breaker state per source
  private readonly circuitBreakers = new Map<string, CircuitBreakerState>();

  /**
   * Execute a function with automatic retry logic
   *
   * @param source Data source identifier (e.g., 'polygon', 'yahoo-finance')
   * @param operation Operation name (e.g., 'getFinancialData')
   * @param fn Function to execute (should return Promise<T>)
   * @param config Retry configuration
   * @param symbol Symbol being fetched (for logging)
   * @returns Result from successful execution
   */
  async executeWithRetry<T>(
    source: string,
    operation: string,
    fn: () => Promise<T>,
    config: Partial<RetryConfig> = {},
    symbol?: string
  ): Promise<T> {
    const requestId = randomUUID();
    const finalConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
    const context: RequestContext = { requestId, source, operation, symbol, attemptNumber: 0 };

    // Check circuit breaker
    if (this.isCircuitBreakerOpen(source)) {
      const msg = `Circuit breaker open for ${source}, rejecting request`;
      this.logger.warn(msg);
      throw new Error(msg);
    }

    // Check for duplicate request (deduplication)
    const dedupeKey = `${source}:${operation}:${symbol || 'global'}`;
    const existing = this.pendingRequests.get(dedupeKey);
    if (existing) {
      this.logger.debug(`Deduplicating request: ${dedupeKey}`);
      return existing;
    }

    const promise = this.executeAttempt(fn, finalConfig, context);
    this.pendingRequests.set(dedupeKey, promise);

    try {
      return await promise;
    } finally {
      this.pendingRequests.delete(dedupeKey);
    }
  }

  /**
   * Execute a single attempt with retry logic
   */
  private async executeAttempt<T>(
    fn: () => Promise<T>,
    config: Required<RetryConfig>,
    context: RequestContext
  ): Promise<T> {
    const startTime = Date.now();
    let lastError: any;

    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
      context.attemptNumber = attempt;

      try {
        const result = await fn();
        const latency = Date.now() - startTime;

        // Success - log it
        await this.logApiCall(context, null, latency, true, null, null, result);

        // Reset circuit breaker on success
        this.resetCircuitBreaker(context.source);

        this.logger.debug(
          `Request succeeded on attempt ${attempt}/${config.maxAttempts} ` +
          `for ${context.source}${context.symbol ? ':' + context.symbol : ''}`
        );

        return result;

      } catch (error: any) {
        lastError = error;
        const latency = Date.now() - startTime;
        const statusCode = error?.response?.status || error?.code || 'UNKNOWN';
        const errorMessage = error?.message || String(error);

        // Log failure
        await this.logApiCall(
          context,
          statusCode,
          latency,
          false,
          typeof statusCode === 'number' ? statusCode.toString() : statusCode,
          errorMessage
        );

        // Check if we should retry
        const shouldRetry = attempt < config.maxAttempts && this.isRetryableError(error);

        if (shouldRetry) {
          const delay = Math.min(
            config.baseDelayMs * Math.pow(config.backoffMultiplier, attempt - 1),
            config.maxDelayMs
          );

          this.logger.warn(
            `Attempt ${attempt}/${config.maxAttempts} failed for ${context.source}` +
            `${context.symbol ? ':' + context.symbol : ''}, retrying in ${delay}ms: ` +
            `${errorMessage}`
          );

          await this.sleep(delay);
          continue;
        }

        // All attempts failed or non-retryable error
        this.recordFailure(context.source);

        if (!this.isRetryableError(error)) {
          this.logger.error(
            `Non-retryable error for ${context.source}` +
            `${context.symbol ? ':' + context.symbol : ''}: ${errorMessage}`
          );
          throw error;
        }
      }
    }

    // All retry attempts failed
    this.logger.error(
      `All ${config.maxAttempts} attempts failed for ${context.source}` +
      `${context.symbol ? ':' + context.symbol : ''}: ${lastError?.message}`
    );

    throw lastError;
  }

  /**
   * Determine if an error is retryable
   */
  private isRetryableError(error: any): boolean {
    const code = error?.response?.status || error?.code;

    // Don't retry client errors (4xx) except 429 (rate limit)
    if (typeof code === 'number') {
      if (code >= 400 && code < 500 && code !== 429) {
        return false;
      }
    }

    // Retry on server errors (5xx), rate limits (429), and network errors
    return true;
  }

  /**
   * Check if circuit breaker is open for a source
   */
  private isCircuitBreakerOpen(source: string): boolean {
    const breaker = this.circuitBreakers.get(source);
    if (!breaker) return false;

    const timeSinceOpen = Date.now() - breaker.openedAt;

    // Auto-close after cooldown period
    if (timeSinceOpen > CIRCUIT_BREAKER_COOLDOWN) {
      this.circuitBreakers.delete(source);
      this.logger.log(`Circuit breaker auto-closed for ${source}`);
      return false;
    }

    return breaker.isOpen;
  }

  /**
   * Record a failure for circuit breaker tracking
   */
  private recordFailure(source: string): void {
    const breaker = this.circuitBreakers.get(source) || {
      isOpen: false,
      openedAt: 0,
      failures: 0
    };

    breaker.failures++;

    // Open circuit breaker after threshold
    if (breaker.failures >= CIRCUIT_BREAKER_THRESHOLD) {
      breaker.isOpen = true;
      breaker.openedAt = Date.now();
      this.logger.warn(
        `Circuit breaker OPENED for ${source} after ${breaker.failures} consecutive failures`
      );
    }

    this.circuitBreakers.set(source, breaker);
  }

  /**
   * Reset circuit breaker on successful request
   */
  private resetCircuitBreaker(source: string): void {
    const breaker = this.circuitBreakers.get(source);
    if (breaker && breaker.failures > 0) {
      this.logger.debug(`Circuit breaker reset for ${source}`);
    }
    this.circuitBreakers.delete(source);
  }

  /**
   * Log API call to database
   */
  private async logApiCall(
    context: RequestContext,
    statusCode: number | null,
    latencyMs: number | null,
    success: boolean,
    errorCode: string | null,
    errorMessage: string | null,
    result?: any
  ): Promise<void> {
    // Import prisma dynamically to avoid initialization issues
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      await prisma.apiCallLog.create({
        data: {
          id: randomUUID(),
          requestId: context.requestId,
          source: context.source,
          method: context.operation,
          symbol: context.symbol,
          statusCode,
          latencyMs,
          success,
          errorCode,
          errorMessage,
          retryAttempt: context.attemptNumber - 1,
          timestamp: new Date(),
          metadata: result ? { hasResult: true } : undefined,
        },
      });

      await prisma.$disconnect();
    } catch (error) {
      // Don't fail the request if logging fails
      this.logger.error('Failed to log API call:', error);
    }
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get circuit breaker status for all sources
   */
  getCircuitBreakerStatus(): Record<string, any> {
    const status: Record<string, any> = {};

    for (const [source, breaker] of this.circuitBreakers.entries()) {
      status[source] = {
        isOpen: breaker.isOpen,
        failures: breaker.failures,
        openedAt: breaker.openedAt ? new Date(breaker.openedAt) : null,
      };
    }

    return status;
  }

  /**
   * Manually reset circuit breaker for a source
   */
  resetCircuitBreakerFor(source: string): void {
    this.circuitBreakers.delete(source);
    this.logger.log(`Circuit breaker manually reset for ${source}`);
  }

  /**
   * Get pending request count
   */
  getPendingRequestCount(): number {
    return this.pendingRequests.size;
  }
}
