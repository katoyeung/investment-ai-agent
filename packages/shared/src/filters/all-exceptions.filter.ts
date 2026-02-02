import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { errorResponse, ErrorCode } from '../dtos/api-response.dto';

/**
 * Global exception filter that catches all exceptions and returns standardized error responses
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.message
        : 'Internal server error';

    const errorDetails =
      exception instanceof HttpException
        ? exception.getResponse()
        : { exception };

    // Extract error code
    let errorCode: string = ErrorCode.INTERNAL_ERROR;
    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'object' && 'code' in exceptionResponse) {
        errorCode = (exceptionResponse as any).code as string;
      } else if (status === HttpStatus.NOT_FOUND) {
        errorCode = ErrorCode.NOT_FOUND;
      } else if (status === HttpStatus.UNAUTHORIZED) {
        errorCode = ErrorCode.UNAUTHORIZED;
      } else if (status === HttpStatus.FORBIDDEN) {
        errorCode = ErrorCode.FORBIDDEN;
      } else if (status === HttpStatus.CONFLICT) {
        errorCode = ErrorCode.CONFLICT;
      } else if (status === HttpStatus.BAD_REQUEST) {
        errorCode = ErrorCode.VALIDATION_ERROR;
      }
    }

    // Log error with context
    this.logger.error(
      `${request.method} ${request.url} - Status: ${status} - Error: ${message}`,
      exception instanceof Error ? exception.stack : String(exception)
    );

    // Build error response
    const errorResponseData = errorResponse(
      errorCode,
      message,
      process.env.NODE_ENV === 'development' ? errorDetails : undefined,
      {
        requestId: this.getRequestId(request),
        timestamp: new Date().toISOString(),
      }
    );

    response.status(status).json(errorResponseData);
  }

  /**
   * Extract or generate request ID
   */
  private getRequestId(request: Request): string {
    return (request.headers['x-request-id'] as string) ||
           (request.headers['x-correlation-id'] as string) ||
           this.generateRequestId();
  }

  /**
   * Generate a unique request ID
   */
  private generateRequestId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
  }
}

/**
 * HTTP exception filter for known HTTP exceptions
 */
@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : (exceptionResponse as any).message || exception.message;

    // Log warning for 4xx, error for 5xx
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} - Status: ${status}`,
        exception.stack
      );
    } else {
      this.logger.warn(
        `${request.method} ${request.url} - Status: ${status} - Message: ${message}`
      );
    }

    const errorResponseData = errorResponse(
      status.toString(),
      Array.isArray(message) ? message.join(', ') : message,
      process.env.NODE_ENV === 'development' ? exceptionResponse : undefined
    );

    response.status(status).json(errorResponseData);
  }
}
