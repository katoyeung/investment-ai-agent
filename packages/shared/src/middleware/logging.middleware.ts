import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

// Extend Express Request type to include requestId
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/**
 * Request logging middleware that logs all incoming HTTP requests
 * Logs method, URL, status code, and response time
 */
@Injectable()
export class LoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    const { method, url, ip } = req;

    // Extract user agent
    const userAgent = req.get('user-agent') || 'Unknown';

    // Extract request ID if present
    const requestId = req.get('x-request-id') || req.get('x-correlation-id') || this.generateRequestId();

    // Add request ID to request for later use
    req['requestId'] = requestId;

    // Log incoming request
    this.logger.log(
      `[${requestId}] ${method} ${url} - ${ip} - ${userAgent.substring(0, 50)}`
    );

    // Log when response finishes
    res.on('finish', () => {
      const duration = Date.now() - start;
      const { statusCode } = res;

      const logLevel = this.getLogLevel(statusCode);
      const message = `[${requestId}] ${method} ${url} ${statusCode} ${duration}ms`;

      // Add color codes for console output
      const statusColor = this.getStatusColor(statusCode);

      if (logLevel === 'error') {
        this.logger.error(message + statusColor);
      } else if (logLevel === 'warn') {
        this.logger.warn(message + statusColor);
      } else {
        this.logger.log(message);
      }
    });

    next();
  }

  /**
   * Determine log level based on status code
   */
  private getLogLevel(statusCode: number): string {
    if (statusCode >= 500) return 'error';
    if (statusCode >= 400) return 'warn';
    return 'log';
  }

  /**
   * Get ANSI color code for status code
   */
  private getStatusColor(statusCode: number): string {
    if (statusCode >= 500) return ' \x1b[31m(Server Error)\x1b[0m';
    if (statusCode >= 400) return ' \x1b[33m(Client Error)\x1b[0m';
    if (statusCode >= 300) return ' \x1b[36m(Redirect)\x1b[0m';
    if (statusCode >= 200) return ' \x1b[32m(Success)\x1b[0m';
    return '';
  }

  /**
   * Generate a unique request ID
   */
  private generateRequestId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
  }
}

/**
 * Extended logging middleware that includes request body logging
 * WARNING: Only use in development, may log sensitive data
 */
@Injectable()
export class DevelopmentLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP-DEV');

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();

    // Log request details
    this.logger.log(`\n========== INCOMING REQUEST ==========`);
    this.logger.log(`Method: ${req.method}`);
    this.logger.log(`URL: ${req.url}`);
    this.logger.log(`Headers: ${JSON.stringify(req.headers, null, 2)}`);

    // Log body for POST, PUT, PATCH
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
      this.logger.log(`Body: ${JSON.stringify(req.body, null, 2)}`);
    }

    // Log query parameters
    if (Object.keys(req.query).length > 0) {
      this.logger.log(`Query: ${JSON.stringify(req.query, null, 2)}`);
    }

    res.on('finish', () => {
      const duration = Date.now() - start;
      this.logger.log(`Response: ${res.statusCode} (${duration}ms)`);
      this.logger.log(`========== REQUEST COMPLETE ==========\n`);
    });

    next();
  }
}

/**
 * Request timing middleware for performance monitoring
 */
@Injectable()
export class TimingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('TIMING');
  private readonly slowRequestThreshold = 1000; // 1 second

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - start;

      // Warn about slow requests
      if (duration > this.slowRequestThreshold) {
        this.logger.warn(
          `SLOW REQUEST: ${req.method} ${req.url} took ${duration}ms`
        );
      }

      // Log timing metrics for monitoring
      res.setHeader('X-Response-Time', `${duration}ms`);
    });

    next();
  }
}
